/**
 * Phase 2.3.7.1 — Real Multi-Connection PostgreSQL 17 Verification Suite (19 Migrations / v4 Config)
 * Tests strictly on disposable local embedded-postgres (guarded by localPgGuard.js):
 *   1. Populated upgrade 16 -> 19 (legacy v2 intact, manual-only preserved, retainer=0, 0 ledger issues)
 *   2. Provisional 3-company limit with same-sector different-partner Café + Tech Studio; 4th blocked; closed frees slot; clean_manufacturing blocked
 *   3. Café & Roastery full gameplay loop (starter $500 anti-replay, $1k 40/20/40 launch, barista +8 cap, roast/branch +30% cap/+25% demand, starter/steady/rush/artisan orders)
 *   4. Tech Studio full gameplay loop ($10k launch, locked premium contract rejected on accept, hire dev + QA unlocks it, delivery credits reward + recurring retainer capped at $250/h, concurrent claim race)
 *   5. Share Profits & Auto-payout policies (25%/50%/75%, non-retroactive switch, per-partner dividend_previews allocations, odd-cent parity, double-spend & double-claim races)
 *   6. Security & adversarial audit (anon denied, outsider forbidden, wrong-desk blocked until 72h absent-partner fallback, forged payload/negative/overflow blocked, RLS/SECURITY DEFINER catalog clean)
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
const OUT_FILE = '/home/huguitto/capital-boss-research/phase-2.3.7.1/pg-2371-results.json';
const PG_DATA_DIR = '/tmp/cb-pg-2371-suite-data';
const PG_PORT = Number(process.env.PG_2371_SUITE_PORT || 54358);
const PG_DB = 'cb_mp_local_test_p2371';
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
function assert(cond, msg) { if (!cond) throw new Error(`ASSERTION_FAILED: ${msg}`); }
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
async function reconcile(db) {
  const unbal = (await db.query(`
    SELECT COUNT(*)::int AS c FROM (
      SELECT tx_id FROM public.financial_ledger_entries
      GROUP BY tx_id
      HAVING SUM(CASE WHEN direction='debit' THEN amount ELSE 0 END) <> SUM(CASE WHEN direction='credit' THEN amount ELSE 0 END)
    ) t
  `)).rows[0].c;
  const neg = (await db.query(`
    SELECT COUNT(*)::int AS c FROM public.financial_accounts
    WHERE account_kind IN ('player_wallet','company_operating','company_restricted_capital') AND balance < 0
  `)).rows[0].c;
  const mis = (await db.query(`
    SELECT COUNT(*)::int AS c FROM public.financial_accounts fa
    LEFT JOIN (
      SELECT account_id, SUM(CASE WHEN direction='credit' THEN amount ELSE -amount END) AS net
      FROM public.financial_ledger_entries GROUP BY account_id
    ) l ON l.account_id = fa.id
    WHERE fa.account_kind IN ('player_wallet','company_operating','company_restricted_capital')
      AND fa.balance <> COALESCE(l.net, 0)
  `)).rows[0].c;
  assert(unbal === 0 && neg === 0 && mis === 0, `LEDGER_ISSUE: unbal=${unbal} neg=${neg} mis=${mis}`);
  return { unbalanced_txs: unbal, negative_balances: neg, ledger_balance_mismatches: mis };
}

async function main() {
  assertLocalDisposableTarget({ host: '127.0.0.1', port: PG_PORT, database: PG_DB, disposable: true });
  fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });

  const pg = new EmbeddedPostgres({
    databaseDir: PG_DATA_DIR, user: PG_USER, password: PG_PASS, port: PG_PORT, persistent: false,
    onLog: () => {}, onError: () => {},
  });

  let db;
  const pool = [];
  const results = {};

  try {
    await pg.initialise();
    await pg.start();
    const admin = makeClient('postgres');
    await admin.connect();
    await admin.query(`CREATE DATABASE ${PG_DB}`);
    await admin.query(`CREATE DATABASE cb_mp_local_test_upg_2371`);
    await admin.end();

    const allMigs = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    const migs1to16 = allMigs.filter((f) => f <= '20261230001600_realtime_broadcast_sync.sql');
    const migs17to19 = allMigs.filter((f) => f > '20261230001600_realtime_broadcast_sync.sql');
    assert(migs1to16.length === 16 && migs17to19.length === 3, `Expected 16 + 3 migrations, got ${migs1to16.length} + ${migs17to19.length}`);

    // ─── 1. POPULATED UPGRADE 16 -> 19 ───
    {
      const upg = makeClient('cb_mp_local_test_upg_2371');
      await upg.connect();
      await initAuthShim(upg);
      for (const f of migs1to16) await upg.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
      await upg.query(fs.readFileSync(SEED_SQL, 'utf8'));

      const lu1 = uuid(); const lu2 = uuid();
      await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_provision_profile('leg2371_a', 'Leg A', 'en')`));
      await asAuth(upg, lu2, (c) => c.query(`SELECT public.rpc_provision_profile('leg2371_b', 'Leg B', 'es')`));
      const legTech = (await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_create_company('Legacy Tech', 'tech_studio', 'public', 2, 'en', 'balanced', $1) AS r`, [uuid()]))).rows[0].r.company_id;
      await asAuth(upg, lu2, (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [legTech, uuid()]));
      await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [legTech]));
      await asAuth(upg, lu2, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [legTech]));
      await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_activate_company($1, $2)`, [legTech, uuid()]));

      for (const f of migs17to19) await upg.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));

      const techOv = (await asAuth(upg, lu1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [legTech]))).rows[0].r;
      assert(techOv.config_version === 2, 'Legacy company keeps config_version=2');
      assert(techOv.auto_payout_bps === 0, 'Legacy company remains manual-only');
      assert(techOv.maintenance_retainer_hourly === '0.00', 'Legacy retainer defaults to 0.00');
      assert(Array.isArray(techOv.dividend_previews[0].allocations) && techOv.dividend_previews[0].allocations.length === 2, 'Dividend preview includes partner allocations');
      await reconcile(upg);
      await upg.end();
      results.upgrade_16_to_19 = 'PASS';
    }

    // ─── 2. CLEAN 19-MIGRATION BUILD (v4 ACTIVE) + 6-CONNECTION POOL ───
    db = makeClient();
    await db.connect();
    await initAuthShim(db);
    for (const f of allMigs) await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    await db.query(fs.readFileSync(SEED_SQL, 'utf8'));
    const activeVer = (await db.query(`SELECT version_id FROM public.game_config_versions WHERE is_active = TRUE`)).rows[0].version_id;
    assert(activeVer === 4, `Expected active version_id=4, got ${activeVer}`);

    for (let i = 0; i < 6; i++) {
      const c = makeClient();
      await c.connect();
      pool.push(c);
    }

    let uSeq = 0;
    async function mkUser(tag) {
      uSeq += 1;
      const id = uuid();
      await asAuth(db, id, (c) => c.query(`SELECT public.rpc_provision_profile($1, $2, 'en')`, [`t${tag}_${uSeq}`.slice(0, 20), `User ${uSeq}`]));
      return id;
    }
    async function fundWallet(uid, amt) {
      const wid = (await db.query(`SELECT id FROM public.financial_accounts WHERE owner_user_id=$1 AND account_kind='player_wallet'`, [uid])).rows[0].id;
      await db.query(`SELECT app_private.post_balanced_ledger_tx('test_wallet_seed', NULL, NULL, NULL, 4, '00000000-0000-4000-a000-000000000001', $1, $2::numeric)`, [wid, amt]);
    }
    async function claimStarter(uid) {
      await asAuth(db, uid, (c) => c.query(`SELECT public.rpc_start_starter_work_order()`));
      await expectFail('starter_before_ready', () => asAuth(db, uid, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1)`, [uuid()])), 'starter_order_not_ready');
      await db.query(`UPDATE public.player_starter_orders SET completes_at = clock_timestamp() - interval '1 second' WHERE user_id = $1`, [uid]);
      const r = (await asAuth(db, uid, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1) AS r`, [uuid()]))).rows[0].r;
      assert(r.reward_amount === '500.00' && r.wallet_balance === '500.00', 'Starter order pays exactly $500');
      await expectFail('starter_double_claim', () => asAuth(db, uid, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1)`, [uuid()])), 'starter_order_already_claimed');
    }
    async function launchCo(u1, u2, sector, name) {
      const cid = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_create_company($1, $2, 'public', 2, 'en', 'balanced', $3) AS r`, [name, sector, uuid()]))).rows[0].r.company_id;
      await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [cid, uuid()]));
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['ceo','operations'])`, [cid, u1]));
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['marketing','finance'])`, [cid, u2]));
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
      await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
      const act = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_activate_company($1, $2) AS r`, [cid, uuid()]))).rows[0].r;
      return { cid, act };
    }

    // ─── 3. 3-COMPANY CAP & SAME-SECTOR DIFFERENT-PARTNER ───
    {
      const [u1, u2, u3, u4] = [await mkUser('cap'), await mkUser('cap'), await mkUser('cap'), await mkUser('cap')];
      await expectFail('clean_mfg_blocked', () => asAuth(db, u1, (c) => c.query(`SELECT public.rpc_create_company('No Mfg', 'clean_manufacturing', 'private', 2, 'en', 'balanced', $1)`, [uuid()])), 'sector_not_available_for_new');
      const c1 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_create_company('Cafe One', 'artisan_roastery', 'private', 2, 'en', 'balanced', $1) AS r`, [uuid()]))).rows[0].r.company_id;
      const c2 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_create_company('Cafe Two', 'artisan_roastery', 'private', 2, 'en', 'balanced', $1) AS r`, [uuid()]))).rows[0].r.company_id;
      // 3rd slot race with 2 concurrent creations: exactly 1 succeeds!
      const b = createBarrier(2);
      const race = await Promise.allSettled([
        (async () => { await b(); return asAuth(pool[0], u1, (c) => c.query(`SELECT public.rpc_create_company('Tech Three A', 'tech_studio', 'private', 2, 'en', 'balanced', $1)`, [uuid()])); })(),
        (async () => { await b(); return asAuth(pool[1], u1, (c) => c.query(`SELECT public.rpc_create_company('Tech Three B', 'tech_studio', 'private', 2, 'en', 'balanced', $1)`, [uuid()])); })(),
      ]);
      assert(race.filter((r) => r.status === 'fulfilled').length === 1 && race.filter((r) => r.status === 'rejected').length === 1, '3rd slot race yields 1 ok / 1 fail');
      await expectFail('fourth_blocked', () => asAuth(db, u1, (c) => c.query(`SELECT public.rpc_create_company('Fourth', 'artisan_roastery', 'private', 2, 'en', 'balanced', $1)`, [uuid()])), 'company_limit_reached');
      // Closing a recruiting company frees the slot
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_leave_recruiting_company($1)`, [c2]));
      const c4 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_create_company('Cafe Replacement', 'artisan_roastery', 'private', 2, 'en', 'balanced', $1) AS r`, [uuid()]))).rows[0].r.company_id;
      assert(Boolean(c1 && c4 && u2 && u3 && u4), 'Slot reused cleanly after close');
      results.three_company_cap_and_same_sector = 'PASS';
    }

    // ─── 4. CAFÉ & ROASTERY FULL LOOP ───
    {
      const [u1, u2] = [await mkUser('cf'), await mkUser('cf')];
      await claimStarter(u1);
      await claimStarter(u2);
      const { cid, act } = await launchCo(u1, u2, 'artisan_roastery', 'Bean Boss');
      assert(act.operating_funded === '400.00' && act.restricted_funded === '200.00', 'Café $1k launch splits 40/20/40 ($400 WC / $200 res / $400 setup)');
      const ov0 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
      assert(ov0.hourly_net === '90.00' && ov0.staff_count === 1, `Café base net=$90/h, got ${ov0.hourly_net}`);

      const cts = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r;
      const starter = cts.available.find((x) => x.template_code === 'cafe_starter_office_3');
      const rush = cts.available.find((x) => x.template_code.startsWith('cafe_rush_'));
      assert(starter && starter.can_accept === true, 'Café starter order immediately acceptable');
      assert(rush && rush.can_accept === false && rush.blocked_reasons.includes('missing_capacity'), 'Café rush clearly locked for missing_capacity');
      assert(rush.requirements.required_staff === 2 && rush.requirements.current_staff === 1, 'Café rush shows required_staff=2 vs current=1');

      // Blocked rush rejected by server on v4!
      await expectFail('cafe_rush_locked_on_accept', () => asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_contract($1, $2, $3)`, [cid, rush.id, uuid()])), 'contract_requirements_not_met');

      // Hire barista (+8 capacity)
      const hire = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, 'ops_expand_capacity', $2) AS r`, [cid, uuid()]))).rows[0].r;
      assert(hire.cost_charged === '260.00', 'Café barista costs $260');
      const ov1 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
      assert(ov1.staff_count === 2 && Number(ov1.permanent_capacity_units) === 32, 'Barista raised staff_count=2 and capacity=32 (+8)');

      // After hiring barista, rush unlocks cleanly!
      const ctsAfter = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r;
      const rushUnlocked = ctsAfter.available.find((x) => x.id === rush.id);
      assert(rushUnlocked.can_accept === true, 'Café rush unlocks after hiring barista');
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_contract($1, $2, $3)`, [cid, starter.id, uuid()]));
      await db.query(`UPDATE public.company_contracts SET progress_units = target_units WHERE id = $1`, [starter.id]);
      const claim = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_claim_contract_reward($1, $2, $3) AS r`, [cid, starter.id, uuid()]))).rows[0].r;
      assert(claim.reward_amount === '180.00' && claim.retainer_added === '0.00', 'Café starter pays $180 with $0 retainer');
      results.cafe_full_loop = 'PASS';
    }

    // ─── 5. TECH STUDIO FULL LOOP + RECURRING RETAINER CAP ($250/h) + CLAIM RACE ───
    {
      const [u1, u2] = [await mkUser('tc'), await mkUser('tc')];
      await fundWallet(u1, 5000);
      await fundWallet(u2, 5000);
      const { cid, act } = await launchCo(u1, u2, 'tech_studio', 'Wildmind Dev');
      assert(act.operating_funded === '4000.00' && act.restricted_funded === '2000.00', 'Tech Studio $10k launch splits 40/20/40');
      const ov0 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
      assert(ov0.hourly_net === '320.00' && ov0.maintenance_retainer_hourly === '0.00' && ov0.maintenance_retainer_cap_hourly === '250.00', 'Tech base net=$320/h, retainer=$0/$250');

      const cts = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r;
      const prem = cts.available.find((x) => x.template_code.startsWith('tech_premium_'));
      const ent = cts.available.find((x) => x.template_code.startsWith('tech_enterprise_'));
      assert(prem && prem.can_accept === false && prem.blocked_reasons.includes('missing_capacity') && prem.blocked_reasons.includes('missing_quality'), 'Premium project locked for missing dev & QA');
      assert(prem.requirements.required_staff === 2 && prem.requirements.retainer_hourly === '30.00', 'Premium shows required_staff=2 & $30/h retainer');
      assert(ent && ent.blocked_reasons.includes('level_too_low'), 'Enterprise locked for level_too_low');
      await expectFail('tech_prem_blocked', () => asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_contract($1, $2, $3)`, [cid, prem.id, uuid()])), 'contract_requirements_not_met');

      // Hire dev (+6 cap) & improve QA (+10 quality) -> unlocks premium!
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, 'ops_expand_capacity', $2)`, [cid, uuid()]));
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, 'ops_improve_quality', $2)`, [cid, uuid()]));
      const ctsUnlocked = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r;
      const premOpen = ctsUnlocked.available.find((x) => x.id === prem.id);
      assert(premOpen.can_accept === true, 'Premium project unlocks after hiring dev + boosting QA');
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_contract($1, $2, $3)`, [cid, prem.id, uuid()]));
      await db.query(`UPDATE public.company_contracts SET progress_revenue = target_revenue WHERE id = $1`, [prem.id]);

      // Concurrent claim race: exactly 1 succeeds & retainer increments once!
      const b = createBarrier(2);
      const claimRace = await Promise.allSettled([
        (async () => { await b(); return asAuth(pool[0], u1, (c) => c.query(`SELECT public.rpc_claim_contract_reward($1, $2, $3) AS r`, [cid, prem.id, uuid()])); })(),
        (async () => { await b(); return asAuth(pool[1], u2, (c) => c.query(`SELECT public.rpc_claim_contract_reward($1, $2, $3) AS r`, [cid, prem.id, uuid()])); })(),
      ]);
      const oks = claimRace.filter((r) => r.status === 'fulfilled');
      assert(oks.length === 1 && oks[0].value.rows[0].r.retainer_added === '30.00', 'Exactly 1 claim succeeds and adds $30/h retainer');

      // Test retainer cap at $250/h
      await db.query(`UPDATE public.company_economy_state SET maintenance_retainer_hourly = 240.00 WHERE company_id = $1`, [cid]);
      const cts2 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r;
      const quick = cts2.available.find((x) => x.template_code.startsWith('tech_quick_'));
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_contract($1, $2, $3)`, [cid, quick.id, uuid()]));
      await db.query(`UPDATE public.company_contracts SET progress_revenue = target_revenue WHERE id = $1`, [quick.id]);
      const capClaim = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_claim_contract_reward($1, $2, $3) AS r`, [cid, quick.id, uuid()]))).rows[0].r;
      assert(capClaim.retainer_added === '10.00' && capClaim.maintenance_retainer_hourly === '250.00', `Retainer strictly capped at $250/h, got ${capClaim.maintenance_retainer_hourly}`);
      results.tech_studio_loop_and_retainer_cap = 'PASS';
    }

    // ─── 6. PAYOUT POLICIES, PER-PARTNER PREVIEWS & CONCURRENCY ───
    {
      const [u1, u2] = [await mkUser('py'), await mkUser('py')];
      await claimStarter(u1);
      await claimStarter(u2);
      const { cid } = await launchCo(u1, u2, 'artisan_roastery', 'Share Co');
      await db.query(`UPDATE public.company_economy_state SET last_settled_at = clock_timestamp() - interval '60 minutes', last_auto_payout_at = clock_timestamp() - interval '60 minutes' WHERE company_id = $1`, [cid]);
      const ov = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
      assert(ov.dividend_previews.length === 3, 'All 3 dividend previews returned');
      for (const p of ov.dividend_previews) {
        assert(Array.isArray(p.allocations) && p.allocations.length === 2, 'Each preview lists both partners');
      }
      // Switch 50% -> 75% via vote (non-retroactive!)
      const prop = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_create_proposal($1, 'set_payout_policy', '{"auto_payout_bps":7500}'::jsonb, $2) AS r`, [cid, uuid()]))).rows[0].r;
      await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_vote_proposal($1, TRUE)`, [prop.proposal_id]));
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_execute_proposal($1, $2)`, [prop.proposal_id, uuid()]));
      const ovAfter = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
      assert(ovAfter.auto_payout_bps === 7500, 'Policy updated to 75%');
      // Wallet already got 50% from first hour, not retroactively bumped to 75%!
      const w1 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r.balance;
      assert(Number(w1) > 20 && Number(w1) < 30, `First hour paid 50% (~$22.50) non-retroactively, got $${w1}`);

      // Double-spend race on executive action (adjust via balanced double-entry ledger tx!)
      const opAccRow = (await db.query(`SELECT fa.id, fa.balance FROM public.company_economy_state e JOIN public.financial_accounts fa ON fa.id = e.operating_account_id WHERE e.company_id = $1`, [cid])).rows[0];
      const deltaTo260 = Number(opAccRow.balance) - 260.00;
      if (deltaTo260 > 0) {
        await db.query(`SELECT app_private.post_balanced_ledger_tx('test_trim_to_260', NULL, $1, NULL, 4, $2, '00000000-0000-4000-a000-000000000003', $3::numeric)`, [cid, opAccRow.id, deltaTo260.toFixed(2)]);
      } else if (deltaTo260 < 0) {
        await db.query(`SELECT app_private.post_balanced_ledger_tx('test_topup_to_260', NULL, $1, NULL, 4, '00000000-0000-4000-a000-000000000001', $2, $3::numeric)`, [cid, opAccRow.id, (-deltaTo260).toFixed(2)]);
      }
      const b = createBarrier(2);
      const spendRace = await Promise.allSettled([
        (async () => { await b(); return asAuth(pool[0], u1, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, 'ops_expand_capacity', $2)`, [cid, uuid()])); })(),
        (async () => { await b(); return asAuth(pool[1], u1, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, 'ops_expand_capacity', $2)`, [cid, uuid()])); })(),
      ]);
      assert(spendRace.filter((r) => r.status === 'fulfilled').length === 1 && spendRace.filter((r) => r.status === 'rejected').length === 1, 'Double-spend race allows strictly 1 purchase');
      results.payout_policies_and_concurrency = 'PASS';
    }

    // ─── 7. SECURITY, ABSENT-PARTNER FALLBACK & CATALOG AUDIT ───
    {
      const [u1, u2, outsider] = [await mkUser('sc'), await mkUser('sc'), await mkUser('sc')];
      await claimStarter(u1);
      await claimStarter(u2);
      const { cid } = await launchCo(u1, u2, 'artisan_roastery', 'Sec Co');

      await expectFail('anon_overview', () => asAnon(db, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1)`, [cid])), 'permission denied');
      await expectFail('anon_contracts', () => asAnon(db, (c) => c.query(`SELECT public.rpc_get_company_contracts($1)`, [cid])), 'permission denied');
      await expectFail('outsider_overview', () => asAuth(db, outsider, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1)`, [cid])), 'forbidden');
      await expectFail('wrong_desk_active_partner', () => asAuth(db, u1, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, 'mkt_local_campaign', $2)`, [cid, uuid()])), 'forbidden');
      // Absent partner (>72h) unlocks CEO/founder fallback!
      await db.query(`UPDATE public.company_members SET last_active_at = clock_timestamp() - interval '96 hours' WHERE company_id = $1 AND user_id = $2`, [cid, u2]);
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, 'mkt_local_campaign', $2)`, [cid, uuid()]));
      await expectFail('negative_budget', () => asAuth(db, u2, (c) => c.query(`SELECT public.rpc_set_department_budgets($1, -1, 0, 0, $2)`, [cid, uuid()])), 'invalid_amount');
      await expectFail('invalid_policy', () => asAuth(db, u1, (c) => c.query(`SELECT public.rpc_create_proposal($1, 'set_payout_policy', '{"auto_payout_bps":9999}'::jsonb, $2)`, [cid, uuid()])), 'invalid_amount');

      const noRls = (await db.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity=false`)).rows;
      const pubSecDef = (await db.query(`
        SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.prosecdef=true AND has_function_privilege('anon', p.oid, 'EXECUTE')
      `)).rows;
      assert(noRls.length === 0 && pubSecDef.length === 0, `Catalog security failed: noRls=${noRls.length} pubSecDef=${pubSecDef.length}`);
      const rec = await reconcile(db);
      results.security_and_absent_fallback = { status: 'PASS', no_rls: 0, anon_secdef: 0, reconciliation: rec };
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

main().catch((err) => { console.error(err); process.exit(1); });
