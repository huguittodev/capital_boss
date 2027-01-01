/**
 * Phase 2.3.7 Comprehensive Real Multi-Connection PostgreSQL 17 Verification Suite.
 * Strictly local & disposable (guarded by localPgGuard.js).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');
const EmbeddedPostgres = require('embedded-postgres').default;
const { assertLocalDisposableTarget } = require('./lib/localPgGuard');

const ROOT = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT, 'supabase', 'migrations');
const SEED_SQL = path.join(ROOT, 'supabase', 'seed.sql');
const OUT_FILE = '/home/huguitto/capital-boss-research/phase-2.3.7/pg-suite-results.json';
const PG_DATA_DIR = '/tmp/cb-pg-237-suite-data';
const PG_PORT = Number(process.env.PG_237_PORT || 54353);
const PG_DB = 'cb_mp_local_test_p237';
const PG_UPG_DB = 'cb_mp_local_test_p237_upg';
const PG_USER = 'postgres';
const PG_PASS = 'local_disposable_only';

function uuid() { return crypto.randomUUID(); }
function makeClient(db = PG_DB) {
  const c = new Client({ host: '127.0.0.1', port: PG_PORT, user: PG_USER, password: PG_PASS, database: db });
  c.on('error', () => {});
  return c;
}
async function asAuth(c, uid, fn) {
  await c.query('BEGIN');
  try {
    await c.query('SET LOCAL ROLE authenticated');
    await c.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
    const res = await fn(c);
    await c.query('COMMIT');
    return res;
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  }
}
async function asAnon(c, fn) {
  await c.query('BEGIN');
  try {
    await c.query('SET LOCAL ROLE anon');
    await c.query(`SELECT set_config('request.jwt.claims', '{}', true)`);
    const res = await fn(c);
    await c.query('COMMIT');
    return res;
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  }
}
function createBarrier(count) {
  let arrived = 0;
  let release;
  const p = new Promise((res) => { release = res; });
  return async () => {
    arrived += 1;
    if (arrived >= count) release();
    return p;
  };
}
function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION_FAILED: ${msg}`);
}
async function initAuthShim(db) {
  await db.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    END $$;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid;
    $$;
    GRANT USAGE ON SCHEMA public TO anon, authenticated;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
  `);
}
async function expectFail(label, fn, substr) {
  try {
    await fn();
  } catch (err) {
    if (!substr || String(err.message || err).toLowerCase().includes(substr.toLowerCase())) {
      return String(err.message || err);
    }
    throw new Error(`ASSERTION_FAILED: ${label} threw "${err.message}", expected "${substr}"`);
  }
  throw new Error(`ASSERTION_FAILED: ${label} unexpectedly succeeded`);
}
async function reconcile(db) {
  const rows = (await db.query(`SELECT * FROM app_private.reconcile_financial_ledger()`)).rows;
  assert(rows.length === 0, `Ledger reconciliation failed: ${JSON.stringify(rows)}`);
  return rows.length;
}

async function main() {
  assertLocalDisposableTarget({ host: '127.0.0.1', port: PG_PORT, database: PG_DB, disposable: true });
  assertLocalDisposableTarget({ host: '127.0.0.1', port: PG_PORT, database: PG_UPG_DB, disposable: true });
  fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });

  const pg = new EmbeddedPostgres({
    databaseDir: PG_DATA_DIR, user: PG_USER, password: PG_PASS, port: PG_PORT, persistent: false,
    onLog: () => {}, onError: (m) => { if (process.env.PG_DEBUG) console.error('PG:', m); },
  });

  const results = {};
  let db;
  const pool = [];

  try {
    await pg.initialise();
    await pg.start();
    const admin = makeClient('postgres');
    await admin.connect();
    await admin.query(`CREATE DATABASE ${PG_DB}`);
    await admin.query(`CREATE DATABASE ${PG_UPG_DB}`);
    await admin.end();

    const allMigs = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    const migs1to16 = allMigs.filter((f) => f <= '20261230001600_realtime_broadcast_sync.sql');
    const migs17to18 = allMigs.filter((f) => f > '20261230001600_realtime_broadcast_sync.sql');
    assert(migs1to16.length === 16 && migs17to18.length >= 2, `Expected 16 + >=2 migrations, got ${migs1to16.length} + ${migs17to18.length}`);

    // 1. POPULATED 16 -> 18 UPGRADE (preserving legacy Tech Studio, clean_manufacturing, 3-company membership & auto_payout=0!)
    {
      const upg = makeClient(PG_UPG_DB);
      await upg.connect();
      await initAuthShim(upg);
      for (const f of migs1to16) await upg.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
      await upg.query(fs.readFileSync(SEED_SQL, 'utf8'));

      const lu1 = uuid();
      const lu2 = uuid();
      await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_provision_profile('leg_u1', 'Legacy One', 'en')`));
      await asAuth(upg, lu2, (c) => c.query(`SELECT public.rpc_provision_profile('leg_u2', 'Legacy Two', 'es')`));

      const makeLegacyCo = async (name, sector) => {
        const cid = (await asAuth(upg, lu1, (c) =>
          c.query(`SELECT public.rpc_create_company($1, $2, 'public', 2, 'en', 'balanced', $3) AS r`, [name, sector, uuid()])
        )).rows[0].r.company_id;
        await asAuth(upg, lu2, (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [cid, uuid()]));
        await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
        await asAuth(upg, lu2, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
        await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_activate_company($1, $2)`, [cid, uuid()]));
        return cid;
      };
      const legTech = await makeLegacyCo('Legacy Tech', 'tech_studio');
      const legCafe = await makeLegacyCo('Legacy Cafe', 'artisan_roastery');
      const legMfg = await makeLegacyCo('Legacy Mfg', 'clean_manufacturing');

      // Now upgrade 16 -> 19 on populated DB and pin v3 active for Phase 2.3.7 legacy regression!
      for (const f of migs17to18) await upg.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
      await upg.query(`UPDATE public.game_config_versions SET is_active = FALSE WHERE is_active = TRUE;`);
      await upg.query(`UPDATE public.game_config_versions SET is_active = TRUE WHERE version_id = 3;`);

      const myCos = (await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_get_my_companies() AS r`))).rows[0].r.companies;
      assert(myCos.length === 3, `Grandfathered 3 legacy companies preserved, got ${myCos.length}`);

      const techOv = (await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [legTech]))).rows[0].r;
      assert(techOv.auto_payout_bps === 0, 'Legacy Tech Studio MUST remain manual-only (auto_payout_bps=0)');
      const mfgOv = (await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [legMfg]))).rows[0].r;
      assert(mfgOv.auto_payout_bps === 0 && mfgOv.operating_balance !== undefined, 'Legacy clean_manufacturing remains intact');

      // Policy change via vote works for legacy company!
      const pRes = (await asAuth(upg, lu1, (c) =>
        c.query(`SELECT public.rpc_create_proposal($1, 'set_payout_policy', '{"auto_payout_bps":5000}'::jsonb, $2) AS r`, [legTech, uuid()])
      )).rows[0].r;
      await asAuth(upg, lu2, (c) => c.query(`SELECT public.rpc_vote_proposal($1, TRUE)`, [pRes.proposal_id]));
      await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_execute_proposal($1, $2)`, [pRes.proposal_id, uuid()]));
      const techOvAfter = (await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [legTech]))).rows[0].r;
      assert(techOvAfter.auto_payout_bps === 5000, 'Policy updated via partner vote');

      // Legacy founder who already received v2 grant CANNOT claim starter work order!
      const stCheck = (await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_get_starter_work_order() AS r`))).rows[0].r;
      assert(stCheck.eligible === false && stCheck.already_claimed_lifetime === true, 'Legacy founder blocked from starter order farming');
      await expectFail('legacy_founder_start_starter', () => asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_start_starter_work_order()`)), 'starter_order_already_claimed');

      // Catalog restriction & grandfathered cap block creating a 4th or clean_manufacturing company
      await expectFail('new_clean_mfg_blocked', () =>
        asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_create_company('Blocked Mfg', 'clean_manufacturing', 'private', 2, 'en', 'balanced', $1)`, [uuid()])),
        'sector_not_available_for_new'
      );
      await expectFail('new_over_cap_blocked', () =>
        asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_create_company('Over Cap Cafe', 'artisan_roastery', 'private', 2, 'en', 'balanced', $1)`, [uuid()])),
        'company_limit_reached'
      );

      // Legacy legCafe still readable
      const cafeOv = (await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [legCafe]))).rows[0].r;
      assert(cafeOv.ok === true, 'Legacy cafe intact');

      await reconcile(upg);
      await upg.end();
      results.upgrade_16_to_18 = 'PASS';
    }

    // 2. CLEAN 18-MIGRATION BUILD + 6-CONNECTION POOL
    db = makeClient();
    await db.connect();
    await initAuthShim(db);
    for (const f of allMigs) await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    await db.query(fs.readFileSync(SEED_SQL, 'utf8'));
    await db.query(`UPDATE public.game_config_versions SET is_active = FALSE WHERE is_active = TRUE;`);
    await db.query(`UPDATE public.game_config_versions SET is_active = TRUE WHERE version_id = 3;`);

    for (let i = 0; i < 6; i++) {
      const c = makeClient();
      await c.connect();
      pool.push(c);
    }

    let uSeq = 0;
    async function mkUser(prefix = 'p') {
      uSeq += 1;
      const id = uuid();
      await asAuth(db, id, (c) => c.query(`SELECT public.rpc_provision_profile($1, $2, 'en')`, [`${prefix}_${uSeq}`.slice(0, 20), `User ${uSeq}`]));
      return id;
    }
    async function fundWallet(uid, amount) {
      const wid = (await db.query(`SELECT id FROM public.financial_accounts WHERE owner_user_id = $1 AND account_kind = 'player_wallet'`, [uid])).rows[0].id;
      await db.query(`SELECT app_private.post_balanced_ledger_tx('test_fund', $1, NULL, NULL, 3, '00000000-0000-4000-a000-000000000001', $2, $3::numeric)`, [uid, wid, amount]);
    }
    async function launchV3(users, sector, desks = {}) {
      const cid = (await asAuth(db, users[0], (c) =>
        c.query(`SELECT public.rpc_create_company($1, $2, 'public', $3, 'en', 'balanced', $4) AS r`, [`Co ${sector} ${Math.floor(Math.random() * 1e5)}`, sector, users.length, uuid()])
      )).rows[0].r.company_id;
      for (let i = 1; i < users.length; i++) {
        await asAuth(db, users[i], (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [cid, uuid()]));
      }
      for (const [u, ds] of Object.entries(desks)) {
        await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, $3::text[])`, [cid, u, ds]));
      }
      for (const u of users) await asAuth(db, u, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
      const act = (await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_activate_company($1, $2) AS r`, [cid, uuid()]))).rows[0].r;
      return { cid, act };
    }

    // 3. STARTER WORK ORDER: wallet starts at 0, completes once, simultaneous claim race yields 1 grant!
    {
      const su = await mkUser('st');
      const w0 = (await asAuth(db, su, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;
      assert(w0.balance === '0.00', 'New wallet MUST start at 0.00');
      const start1 = (await asAuth(db, su, (c) => c.query(`SELECT public.rpc_start_starter_work_order() AS r`))).rows[0].r;
      const start2 = (await asAuth(db, su, (c) => c.query(`SELECT public.rpc_start_starter_work_order() AS r`))).rows[0].r;
      assert(start1.status === 'in_progress' && start2.completes_at === start1.completes_at, 'Start starter order is idempotent');
      await expectFail('starter_claim_early', () => asAuth(db, su, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1)`, [uuid()])), 'starter_order_not_ready');

      await db.query(`UPDATE public.player_starter_orders SET completes_at = clock_timestamp() - interval '1 second' WHERE user_id = $1`, [su]);
      const barrier = createBarrier(2);
      const race = await Promise.allSettled([
        (async () => { await barrier(); return asAuth(pool[0], su, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1) AS r`, [uuid()])); })(),
        (async () => { await barrier(); return asAuth(pool[1], su, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1) AS r`, [uuid()])); })(),
      ]);
      assert(race.filter((r) => r.status === 'fulfilled').length === 1, 'Simultaneous starter order claim must succeed exactly once');
      const w1 = (await asAuth(db, su, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;
      assert(w1.balance === '500.00', `Expected $500.00 starter wallet, got ${w1.balance}`);
      results.starter_work_order_and_race = 'PASS';
    }

    // 4. LAUNCH COST SPLIT ($1,000 Cafe = $500/$500), CONSENT INVALIDATION, INSUFFICIENT PARTNER, SIMULTANEOUS LAUNCH
    {
      const a = await mkUser('la');
      const b = await mkUser('lb');
      await fundWallet(a, 500);
      // b has $0 -> activation MUST fail with partner_insufficient_funds and charge $0!
      const cid = (await asAuth(db, a, (c) =>
        c.query(`SELECT public.rpc_create_company('Launch Cafe', 'artisan_roastery', 'public', 2, 'en', 'balanced', $1) AS r`, [uuid()])
      )).rows[0].r.company_id;
      await asAuth(db, b, (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [cid, uuid()]));
      await asAuth(db, a, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
      await asAuth(db, b, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));

      const preOv = (await asAuth(db, a, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
      assert(preOv.activation.launch_cost_total === '1000.00' && preOv.activation.my_launch_share === '500.00', 'Launch cost split visible');
      const fr = preOv.activation.members_funding_ready;
      assert(fr.length === 2 && !('balance' in fr[0]) && fr.find((x) => x.user_id === a).ready === true && fr.find((x) => x.user_id === b).ready === false, 'Funding readiness boolean-only (no balance leak!)');

      await expectFail('activate_unfunded_partner', () => asAuth(db, a, (c) => c.query(`SELECT public.rpc_activate_company($1, $2)`, [cid, uuid()])), 'partner_insufficient_funds');
      const waCheck = (await asAuth(db, a, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;
      assert(waCheck.balance === '500.00', 'Failed activation charged $0');

      // Changing desks invalidates prior consents!
      await asAuth(db, a, (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['ceo','operations'])`, [cid, a]));
      const staleOv = (await asAuth(db, a, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
      assert(staleOv.activation.accepted_user_ids.length === 0, 'Changing terms invalidates consents');

      await fundWallet(b, 500);
      await asAuth(db, a, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
      await asAuth(db, b, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));

      // Two simultaneous launch attempts -> exactly 1 activates, 1 charge per founder!
      const bar = createBarrier(2);
      const lRace = await Promise.allSettled([
        (async () => { await bar(); return asAuth(pool[0], a, (c) => c.query(`SELECT public.rpc_activate_company($1, $2) AS r`, [cid, uuid()])); })(),
        (async () => { await bar(); return asAuth(pool[1], b, (c) => c.query(`SELECT public.rpc_activate_company($1, $2) AS r`, [cid, uuid()])); })(),
      ]);
      assert(lRace.filter((r) => r.status === 'fulfilled').length === 1, 'Simultaneous launch activates exactly once');

      const waAfter = (await asAuth(db, a, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;
      const wbAfter = (await asAuth(db, b, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;
      assert(waAfter.balance === '0.00' && wbAfter.balance === '0.00', 'Each founder charged $500 exactly once');

      const ovAct = (await asAuth(db, a, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
      assert(ovAct.operating_balance === '400.00' && ovAct.restricted_balance === '200.00', '40% working capital ($400) & 20% restricted ($200) funded');
      assert(ovAct.distributable_earnings === '0.00', 'Launch capital NEVER withdrawable as dividends');
      assert(ovAct.auto_payout_bps === 5000, 'New v3 company defaults to 50% auto payout');
      results.launch_cost_consent_race = 'PASS';
    }

    // 5. LIVE 10-MINUTE PROJECTION, FULL-HOUR $206.00 RECONCILIATION & 15-MIN AUTO-PAYOUT ($51.50/$51.50/$103.00!)
    {
      const t1 = await mkUser('t1');
      const t2 = await mkUser('t2');
      await fundWallet(t1, 5000);
      await fundWallet(t2, 5000);
      const { cid } = await launchV3([t1, t2], 'tech_studio', { [t1]: ['ceo', 'operations'], [t2]: ['marketing', 'finance'] });

      // Fix base timestamp for deterministic exact math
      const base = new Date('2027-01-01T10:00:00Z');
      await db.query(`
        UPDATE public.company_economy_state
        SET last_settled_at = $2, last_auto_payout_at = $2
        WHERE company_id = $1
      `, [cid, base.toISOString()]);

      // Advance 10m without settling -> live read MUST project +$34.33!
      const tenMinProj = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [cid, new Date(base.getTime() + 600_000).toISOString()])).rows[0].p;
      assert(tenMinProj.pending_net_credit === '34.33', `Expected $34.33 pending after 10m, got ${tenMinProj.pending_net_credit}`);
      assert(tenMinProj.effective_operating_balance === '4034.33', `Expected $4034.33 live eff bal, got ${tenMinProj.effective_operating_balance}`);

      // Verify exact 6x10m full-hour settlement = EXACTLY $206.00 (zero penny drift!)
      let sum6 = 0;
      for (let i = 1; i <= 6; i++) {
        const cr = (await db.query(`SELECT app_private.settle_company_locked($1, $2::timestamptz, 72) AS c`, [cid, new Date(base.getTime() + i * 600_000).toISOString()])).rows[0].c;
        sum6 += Math.round(Number(cr) * 100);
      }
      assert(sum6 === 20600, `Expected exact 20600 cents ($206.00) over 6x10m, got ${sum6}`);

      // Verify 4x15m auto-payouts over 1h -> $25.75/15m rotating ($12.88/$12.87 then $12.87/$12.88) -> exact $51.50/$51.50 & $103 retained!
      const t3 = await mkUser('t3');
      const t4 = await mkUser('t4');
      await fundWallet(t3, 5000);
      await fundWallet(t4, 5000);
      const { cid: cid2 } = await launchV3([t3, t4], 'tech_studio');
      await db.query(`UPDATE public.company_economy_state SET last_settled_at = $2, last_auto_payout_at = $2 WHERE company_id = $1`, [cid2, base.toISOString()]);
      for (let i = 1; i <= 4; i++) {
        await db.query(`SELECT app_private.settle_company_locked($1, $2::timestamptz, 72)`, [cid2, new Date(base.getTime() + i * 900_000).toISOString()]);
      }
      const w3 = (await asAuth(db, t3, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;
      const w4 = (await asAuth(db, t4, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;
      const ov2 = (await asAuth(db, t3, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid2]))).rows[0].r;
      const settledBal2 = (await db.query(`SELECT balance::text AS b FROM public.financial_accounts fa JOIN public.company_economy_state e ON e.operating_account_id = fa.id WHERE e.company_id = $1`, [cid2])).rows[0].b;
      assert(w3.balance === '51.50' && w4.balance === '51.50', `Expected $51.50/$51.50 auto-payout after 1h, got ${w3.balance}/${w4.balance}`);
      assert(settledBal2 === '4103.00', `Expected $4103.00 settled ($4000 WC + $103 retained), got ${settledBal2}`);
      assert(Number(ov2.operating_balance) >= 4103.00, `Live overview reflects post-1h earnings, got ${ov2.operating_balance}`);

      // On-demand wallet sync (opening wallet BEFORE company triggers due payout!)
      await db.query(`UPDATE public.company_economy_state SET last_settled_at = clock_timestamp() - interval '20 minutes', last_auto_payout_at = clock_timestamp() - interval '20 minutes' WHERE company_id = $1`, [cid2]);
      const syncRes = (await asAuth(db, t3, (c) => c.query(`SELECT public.rpc_sync_my_coop_earnings() AS r`))).rows[0].r;
      assert(Number(syncRes.credited_this_sync) > 0, `Expected wallet sync credit > 0, got ${syncRes.credited_this_sync}`);
      results.live_projection_and_auto_payout = 'PASS';
    }

    // 6. 3-PLAYER & 4-PLAYER ODD-CENT LAUNCH & PAYOUT SPLITS
    {
      for (const n of [3, 4]) {
        const us = [];
        for (let i = 0; i < n; i++) {
          const u = await mkUser(`m${n}`);
          await fundWallet(u, 1000);
          us.push(u);
        }
        const { cid } = await launchV3(us, 'artisan_roastery');
        const base = new Date('2027-01-01T08:00:00Z');
        await db.query(`UPDATE public.company_economy_state SET last_settled_at = $2, last_auto_payout_at = $2 WHERE company_id = $1`, [cid, base.toISOString()]);
        await db.query(`SELECT app_private.settle_company_locked($1, $2::timestamptz, 72)`, [cid, new Date(base.getTime() + 3600_000).toISOString()]);
        await reconcile(db);
      }
      results.odd_cent_3_and_4_players = 'PASS';
    }

    // 7. ACTION AVAILABILITY (exact shortfall $74.05 / $409.05, active campaign, +0 gain cap upgrade)
    {
      const a1 = await mkUser('a1');
      const a2 = await mkUser('a2');
      await fundWallet(a1, 5000);
      await fundWallet(a2, 5000);
      const { cid } = await launchV3([a1, a2], 'artisan_roastery', { [a1]: ['ceo', 'operations'], [a2]: ['marketing', 'finance'] });
      // Set operating cash to exact $445.95
      const accId = (await db.query(`SELECT operating_account_id FROM public.company_economy_state WHERE company_id = $1`, [cid])).rows[0].operating_account_id;
      const curBal = Number((await db.query(`SELECT balance FROM public.financial_accounts WHERE id = $1`, [accId])).rows[0].balance);
      const delta = Math.round((445.95 - curBal) * 100) / 100;
      if (delta > 0) {
        await db.query(`SELECT app_private.post_balanced_ledger_tx('test_adj', $1, $2, NULL, 3, '00000000-0000-4000-a000-000000000002', $3, $4::numeric)`, [a1, cid, accId, delta]);
      } else if (delta < 0) {
        await db.query(`SELECT app_private.post_balanced_ledger_tx('test_adj', $1, $2, NULL, 3, $3, '00000000-0000-4000-a000-000000000003', $4::numeric)`, [a1, cid, accId, -delta]);
      }
      await db.query(`UPDATE public.company_economy_state SET last_settled_at = clock_timestamp() WHERE company_id = $1`, [cid]);
      const ov = (await asAuth(db, a1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
      const brand = ov.action_states.find((x) => x.code === 'mkt_brand_campaign');
      const cap = ov.action_states.find((x) => x.code === 'ops_expand_capacity');
      assert(brand.shortfall === '74.05', `Expected shortfall 74.05 for $520 vs $445.95, got ${brand.shortfall}`);
      assert(cap.estimated_delta_orders === 0 && cap.estimated_delta_hourly_net === '0.00', `Capacity upgrade with demand < cap must show +0 gain, got ${cap.estimated_delta_orders}/${cap.estimated_delta_hourly_net}`);

      // Competing purchases race (only $445.95 cash, two $400/$420 purchases -> only 1 succeeds!)
      const bar = createBarrier(2);
      const buyRace = await Promise.allSettled([
        (async () => { await bar(); return asAuth(pool[0], a1, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, 'ops_boost_efficiency', $2)`, [cid, uuid()])); })(),
        (async () => { await bar(); return asAuth(pool[1], a1, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, 'ops_improve_quality', $2)`, [cid, uuid()])); })(),
      ]);
      assert(buyRace.filter((r) => r.status === 'fulfilled').length === 1, 'Competing purchases must let only 1 succeed');
      results.action_states_and_purchase_race = 'PASS';
    }

    // 8. CONTRACTS: STARTER CAFE ORDER, OFFLINE COMPLETION BEFORE DEADLINE, DOUBLE-CLAIM RACE, IMPOSSIBLE OFFER GUARD
    {
      const c1 = await mkUser('c1');
      const c2 = await mkUser('c2');
      await fundWallet(c1, 500);
      await fundWallet(c2, 500);
      const { cid } = await launchV3([c1, c2], 'artisan_roastery');
      const cts = (await asAuth(db, c1, (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r;
      const starter = cts.available.find((x) => x.template_code === 'cafe_starter_office_3');
      assert(Boolean(starter) && starter.target_units === 3, 'Cafe starter order (3 coffees) generated');
      await asAuth(db, c1, (c) => c.query(`SELECT public.rpc_accept_contract($1, $2, $3)`, [cid, starter.id, uuid()]));

      // Simulate offline return AFTER 4h expiry where sales met target 3 coffees in first ~7 min!
      await db.query(`
        UPDATE public.company_economy_state
        SET last_settled_at = clock_timestamp() - interval '5 hours',
            last_auto_payout_at = clock_timestamp() - interval '5 hours'
        WHERE company_id = $1
      `, [cid]);
      await db.query(`
        UPDATE public.company_contracts
        SET accepted_at = clock_timestamp() - interval '5 hours',
            expires_at = clock_timestamp() - interval '1 hour'
        WHERE id = $1
      `, [starter.id]);

      const bar = createBarrier(2);
      const claimRace = await Promise.allSettled([
        (async () => { await bar(); return asAuth(pool[0], c1, (c) => c.query(`SELECT public.rpc_claim_contract_reward($1, $2, $3)`, [cid, starter.id, uuid()])); })(),
        (async () => { await bar(); return asAuth(pool[1], c2, (c) => c.query(`SELECT public.rpc_claim_contract_reward($1, $2, $3)`, [cid, starter.id, uuid()])); })(),
      ]);
      assert(claimRace.filter((r) => r.status === 'fulfilled').length === 1, 'Offline-completed contract claimed ONCE across simultaneous claims');

      // Impossible offer blocked
      const impId = (await db.query(`
        INSERT INTO public.company_contracts (company_id, template_code, archetype, config_version, min_quality, reward_amount, xp_reward, duration_hours)
        VALUES ($1, 'impossible_qual', 'quality_standard', 3, 150, 1000.00, 100, 24)
        RETURNING id
      `, [cid])).rows[0].id;
      await db.query(`UPDATE public.company_economy_state SET ops_qual_level = 10, quality_score = 120 WHERE company_id = $1`, [cid]);
      await expectFail('impossible_contract_blocked', () => asAuth(db, c1, (c) => c.query(`SELECT public.rpc_accept_contract($1, $2, $3)`, [cid, impId, uuid()])), 'contract_requirements_impossible');

      results.contracts_offline_and_guards = 'PASS';
    }

    // 9. AUTO VS MANUAL DISTRIBUTION RACE + SECURITY AUDIT
    {
      const d1 = await mkUser('d1');
      const d2 = await mkUser('d2');
      await fundWallet(d1, 5000);
      await fundWallet(d2, 5000);
      const { cid } = await launchV3([d1, d2], 'tech_studio');
      await db.query(`
        UPDATE public.company_economy_state
        SET last_settled_at = clock_timestamp() - interval '2 hours',
            last_auto_payout_at = clock_timestamp() - interval '2 hours'
        WHERE company_id = $1
      `, [cid]);
      // Create manual dividend proposal for $50 and execute concurrently with auto-payout sync!
      const p = (await asAuth(db, d1, (c) => c.query(`SELECT public.rpc_create_proposal($1, 'dividend_distribution', '{"amount":"50.00"}'::jsonb, $2) AS r`, [cid, uuid()]))).rows[0].r;
      await asAuth(db, d2, (c) => c.query(`SELECT public.rpc_vote_proposal($1, TRUE)`, [p.proposal_id]));
      const bar = createBarrier(2);
      await Promise.allSettled([
        (async () => { await bar(); return asAuth(pool[0], d1, (c) => c.query(`SELECT public.rpc_execute_proposal($1, $2)`, [p.proposal_id, uuid()])); })(),
        (async () => { await bar(); return asAuth(pool[1], d2, (c) => c.query(`SELECT public.rpc_sync_my_coop_earnings()`)); })(),
      ]);
      // Check security: anon denied on all new RPCs
      await expectFail('anon_sync', () => asAnon(db, (c) => c.query(`SELECT public.rpc_sync_my_coop_earnings()`)), 'permission denied');
      await expectFail('anon_starter', () => asAnon(db, (c) => c.query(`SELECT public.rpc_get_starter_work_order()`)), 'permission denied');
      await expectFail('anon_start_starter', () => asAnon(db, (c) => c.query(`SELECT public.rpc_start_starter_work_order()`)), 'permission denied');
      await expectFail('anon_claim_starter', () => asAnon(db, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1)`, [uuid()])), 'permission denied');

      const ledgerIssues = await reconcile(db);
      results.auto_vs_manual_and_security = { status: 'PASS', ledger_issues: ledgerIssues };
    }

    // Final duplicate-sector check
    {
      const x1 = await mkUser('x1');
      const x2 = await mkUser('x2');
      await fundWallet(x1, 2000);
      await fundWallet(x2, 2000);
      await launchV3([x1, x2], 'artisan_roastery');
      await expectFail('duplicate_sector_blocked', () =>
        asAuth(db, x1, (c) => c.query(`SELECT public.rpc_create_company('Second Cafe', 'artisan_roastery', 'private', 2, 'en', 'balanced', $1)`, [uuid()])),
        'duplicate_sector_not_allowed'
      );
      results.distinct_sector_enforcement = 'PASS';
    }

    fs.writeFileSync(OUT_FILE, JSON.stringify({ status: 'PASS', results }, null, 2));
    console.log(JSON.stringify({ status: 'PASS', results }, null, 2));
  } finally {
    for (const c of pool) await c.end().catch(() => {});
    if (db) await db.end().catch(() => {});
    await pg.stop().catch(() => {});
    fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
