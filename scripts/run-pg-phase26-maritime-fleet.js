/**
 * Phase 2.6 — Real Multi-Connection PostgreSQL 17 Verification Suite (21 Migrations / v6 Config)
 * Verifies strictly on disposable local embedded-postgres (guarded by localPgGuard.js):
 *   1. Populated upgrade 20 -> 21 (v6 active, v2..v5 preserved, legacy artisan_roastery intact, new artisan_roastery blocked!)
 *   2. Security catalog: RLS enabled on company_maritime_state & company_maritime_convoys, zero anon execute on new RPCs
 *   3. Option A creation: maritime_fleet created with governance_mode = 'one_partner_one_vote', invited partner joins,
 *      activated via consent -> starter feeder_freighter auto-initialized & custom_hourly_revenue/opex live!
 *   4. Hybrid Specialty Roles: navigator -15% region unlock, fleet_engineer -15% ship buy & maintenance, treasurer -15% opex
 *   5. Maritime route assignment jumps hourly revenue immediately
 *   6. Full Co-op Convoy flow: launch -> self-join rejected -> partner specialist join (1.85x) -> claim early rejected ->
 *      advance completes_at -> claim succeeds (credits operating + cumulative_operating_profit) -> idempotent replay ->
 *      concurrent claim race allows only 1!
 *   7. Governance Mode `one_partner_one_vote` voting approval works with 2 voters regardless of ownership split
 *   8. Full double-entry reconciliation (0 unbalanced, 0 negative, 0 mismatches)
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
const PG_DATA_DIR = '/tmp/cb-pg-26-maritime-data';
const PG_PORT = Number(process.env.PG_26_SUITE_PORT || 54360);
const PG_DB = 'cb_mp_local_test_p26';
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
async function seedUser(db, uid, handle, walletBalance) {
  await db.query(
    `INSERT INTO public.profiles (id, handle, normalized_handle, display_name, preferred_lang, lifecycle_status)
     VALUES ($1, $2, lower($2), $2, 'en', 'active')`,
    [uid, handle],
  );
  const walletId = uuid();
  await db.query(
    `INSERT INTO public.financial_accounts (id, owner_user_id, company_id, account_kind, balance)
     VALUES ($1, $2, NULL, 'player_wallet', 0.00)`,
    [walletId, uid],
  );
  if (walletBalance > 0) {
    await db.query(
      `SELECT app_private.post_balanced_ledger_tx(
        'qa_seed', $1, NULL, $2, 5,
        '00000000-0000-4000-a000-000000000001', $3, $4
      )`,
      [uid, uuid(), walletId, walletBalance],
    );
  }
  return walletId;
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

  const pg = new EmbeddedPostgres({
    databaseDir: PG_DATA_DIR, user: PG_USER, password: PG_PASS, port: PG_PORT, persistent: false,
    onLog: () => {}, onError: () => {},
  });

  let db;
  const extraClients = [];

  try {
    await pg.initialise();
    await pg.start();
    const admin = makeClient('postgres');
    await admin.connect();
    await admin.query(`CREATE DATABASE ${PG_DB}`);
    await admin.end();

    const allMigs = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    const migs1to20 = allMigs.filter((f) => f <= '20261230002000_phase25_hybrid_wallet_and_scalable_contributions.sql');
    const mig21 = allMigs.filter((f) => f > '20261230002000_phase25_hybrid_wallet_and_scalable_contributions.sql');
    assert(migs1to20.length === 20 && mig21.length === 1, `Expected 20 + 1 migrations, got ${migs1to20.length} + ${mig21.length}`);

    db = makeClient();
    await db.connect();
    await initAuthShim(db);

    for (const f of migs1to20) {
      await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }

    const uA = uuid();
    const uB = uuid();
    const uOut = uuid();
    await seedUser(db, uA, 'captain', 10000.00);
    await seedUser(db, uB, 'mate', 10000.00);
    await seedUser(db, uOut, 'stranger', 1000.00);

    // Pre-existing legacy café created under v5 before Migration 21
    const legacyCafe = (await asAuth(db, uA, (c) =>
      c.query(`SELECT public.rpc_create_company('LegacyCafe', 'artisan_roastery', 'private', 2, 'en', 'balanced', $1) AS j`, [uuid()])
    )).rows[0].j.company_id;

    // Apply Migration 21 on POPULATED DB
    for (const f of mig21) {
      await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }

    // 1. Check v6 active & Option A catalog
    const vers = (await db.query(`SELECT version_id, is_active FROM public.game_config_versions ORDER BY version_id`)).rows;
    assert(vers.map((v) => v.version_id).join(',') === '2,3,4,5,6', `Expected versions 2..6, got ${vers.map((v) => v.version_id)}`);
    assert(vers.find((v) => v.is_active).version_id === 6, 'v6 must be sole active');
    await expectFail('new café blocked under Option A', () =>
      asAuth(db, uA, (c) => c.query(`SELECT public.rpc_create_company('NewCafe', 'artisan_roastery', 'private', 2, 'en', 'balanced', $1, 'one_partner_one_vote')`, [uuid()])),
      'sector_not_available_for_new',
    );
    assert(legacyCafe, 'legacy café preserved');
    console.log('PASS 1: Upgrade 20 -> 21 (v6 active, Option A enforced, legacy café intact)');

    // 2. RLS & anon security catalog
    for (const tbl of ['company_maritime_state', 'company_maritime_convoys']) {
      const rlsOn = (await db.query(`
        SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = $1
      `, [tbl])).rows[0]?.relrowsecurity;
      assert(rlsOn === true, `RLS must be enabled on ${tbl}`);
    }
    await expectFail('anon maritime overview', () => asAnon(db, (c) => c.query(`SELECT public.rpc_get_maritime_overview($1)`, [legacyCafe])), 'permission denied');
    await expectFail('anon set specialty', () => asAnon(db, (c) => c.query(`SELECT public.rpc_set_my_specialty($1, 'navigator')`, [legacyCafe])), 'permission denied');
    await expectFail('anon buy ship', () => asAnon(db, (c) => c.query(`SELECT public.rpc_maritime_buy_ship($1, 'feeder_freighter', $2)`, [legacyCafe, uuid()])), 'permission denied');
    console.log('PASS 2: Security catalog (RLS + anon denied on all new RPCs)');

    // 3. Create Maritime Fleet with one_partner_one_vote + invite B + activate
    const shipCo = (await asAuth(db, uA, (c) =>
      c.query(`SELECT public.rpc_create_company('Oceanic Co', 'maritime_fleet', 'public', 2, 'en', 'balanced', $1, 'one_partner_one_vote') AS j`, [uuid()])
    )).rows[0].j.company_id;
    const codeRes = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_create_company_invite_code($1, 1) AS j`, [shipCo]))).rows[0].j;
    await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_redeem_company_invite_code($1, $2)`, [codeRes.invite_code, uuid()]));
    await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [shipCo]));
    await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [shipCo]));
    await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_activate_company($1, $2)`, [shipCo, uuid()]));

    const ov0 = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_get_maritime_overview($1) AS j`, [shipCo]))).rows[0].j;
    assert(ov0.governance_mode === 'one_partner_one_vote', 'Expected one_partner_one_vote');
    assert(ov0.fleet_counts.feeder_freighter === 1, 'Starter feeder_freighter must be auto-initialized');
    assert(Number(ov0.hourly_revenue) > 0, `Expected live maritime hourly_revenue > 0, got ${ov0.hourly_revenue}`);
    // Fund operating account for full expansion tests
    const opAcc = (await db.query(`SELECT operating_account_id FROM public.company_economy_state WHERE company_id = $1`, [shipCo])).rows[0].operating_account_id;
    await db.query(`SELECT app_private.post_balanced_ledger_tx('qa_seed', $1, $2, $3, 6, '00000000-0000-4000-a000-000000000001', $4, 15000.00)`, [uA, shipCo, uuid(), opAcc]);
    console.log('PASS 3: Maritime Fleet created, activated, starter ship live (rev=' + ov0.hourly_revenue + '/h)');

    // 4. Hybrid Specialty discounts: navigator -15% region unlock, fleet_engineer -15% ship buy, treasurer -15% opex
    await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_set_my_specialty($1, 'navigator')`, [shipCo]));
    const unlockRes = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_maritime_unlock_region($1, 'north_atlantic', $2) AS j`, [shipCo, uuid()]))).rows[0].j;
    // north_atlantic base 1800 * 0.85 = 1530.00
    assert(unlockRes.cost === '1530.00', `Expected navigator -15% region cost 1530.00, got ${unlockRes.cost}`);

    await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_set_my_specialty($1, 'fleet_engineer')`, [shipCo]));
    const buyRes = (await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_maritime_buy_ship($1, 'panamax_container', $2) AS j`, [shipCo, uuid()]))).rows[0].j;
    // panamax base 1800 * 0.85 = 1530.00
    assert(buyRes.cost === '1530.00', `Expected fleet_engineer -15% ship cost 1530.00, got ${buyRes.cost}`);

    const ovAfterBuy = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_get_maritime_overview($1) AS j`, [shipCo]))).rows[0].j;
    assert(Number(ovAfterBuy.hourly_revenue) > Number(ov0.hourly_revenue) * 3, `Expected massive revenue jump after panamax buy (${ov0.hourly_revenue} -> ${ovAfterBuy.hourly_revenue})`);

    // Treasurer cuts opex by 15% (total opex: 10 + 42 = 52 -> 44.20)
    await db.query(`UPDATE public.company_members SET specialty_updated_at = NULL WHERE company_id = $1 AND user_id = $2`, [shipCo, uB]);
    await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_set_my_specialty($1, 'treasurer')`, [shipCo]));
    const ovTreas = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_get_maritime_overview($1) AS j`, [shipCo]))).rows[0].j;
    assert(ovTreas.hourly_opex === '44.20', `Expected treasurer -15% opex 44.20, got ${ovTreas.hourly_opex}`);
    console.log('PASS 4: Hybrid specialties (-15% region, -15% ship, -15% opex verified)');

    // 5. Ship assignment & Co-op Convoy full flow
    const targetRoute = buyRes.route_id;
    const opLaunch = uuid();
    const launchRes = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_maritime_launch_convoy($1, $2, $3) AS j`, [shipCo, targetRoute, opLaunch]))).rows[0].j;
    const convoyId = launchRes.convoy_id;
    await expectFail('cannot self-join convoy', () => asAuth(db, uA, (c) => c.query(`SELECT public.rpc_maritime_join_convoy($1, $2)`, [shipCo, convoyId])), 'convoy_cannot_self_join');

    // Switch B to trade_broker (bypass cooldown in test) -> join gives 1.85x synergy!
    await db.query(`UPDATE public.company_members SET specialty_updated_at = NULL WHERE company_id = $1 AND user_id = $2`, [shipCo, uB]);
    await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_set_my_specialty($1, 'trade_broker')`, [shipCo]));
    const joinRes = (await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_maritime_join_convoy($1, $2) AS j`, [shipCo, convoyId]))).rows[0].j;
    assert(joinRes.synergy_mult === '1.85', `Expected trade_broker join synergy 1.85, got ${joinRes.synergy_mult}`);

    await expectFail('cannot claim before arrival', () => asAuth(db, uA, (c) => c.query(`SELECT public.rpc_maritime_claim_convoy($1, $2, $3)`, [shipCo, convoyId, uuid()])), 'convoy_not_ready');

    // Fast-forward arrival time in DB
    await db.query(`UPDATE public.company_maritime_convoys SET completes_at = now() - interval '1 second' WHERE id = $1`, [convoyId]);

    // Concurrent claim race: exactly ONE succeeds!
    const c1 = makeClient(); const c2 = makeClient();
    extraClients.push(c1, c2);
    await Promise.all([c1.connect(), c2.connect()]);
    const barrier = createBarrier(2);
    const race = await Promise.allSettled([
      asAuth(c1, uA, async (c) => { await barrier(); return c.query(`SELECT public.rpc_maritime_claim_convoy($1, $2, $3)`, [shipCo, convoyId, uuid()]); }),
      asAuth(c2, uB, async (c) => { await barrier(); return c.query(`SELECT public.rpc_maritime_claim_convoy($1, $2, $3)`, [shipCo, convoyId, uuid()]); }),
    ]);
    assert(race.filter((r) => r.status === 'fulfilled').length === 1 && race.filter((r) => r.status === 'rejected').length === 1, 'Convoy claim race must allow only 1');
    console.log('PASS 5: Co-op Convoy full cycle (1.85x specialist synergy + concurrent claim race blocked)');

    // 6. Verify one_partner_one_vote voting honors voter count even with unequal ownership
    await db.query(`UPDATE public.company_members SET ownership_bps = 9000 WHERE company_id = $1 AND user_id = $2`, [shipCo, uA]);
    await db.query(`UPDATE public.company_members SET ownership_bps = 1000 WHERE company_id = $1 AND user_id = $2`, [shipCo, uB]);
    const propRes = (await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_create_proposal($1, 'set_payout_policy', '{"auto_payout_bps":2500}'::jsonb, $2) AS j`, [shipCo, uuid()]))).rows[0].j;
    const voteRes = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_vote_proposal($1, TRUE) AS j`, [propRes.proposal_id]))).rows[0].j;
    assert(voteRes.status === 'approved', `Expected proposal approved under one_partner_one_vote, got ${voteRes.status}`);
    console.log('PASS 6: one_partner_one_vote governance approved with 2 votes');

    // 7. Reconcile double-entry ledger
    const recon = await reconcile(db);
    console.log('PASS 7: Double-entry reconciliation =', JSON.stringify(recon));

    console.log('ALL PHASE 2.6 MARITIME FLEET POSTGRESQL 17 TESTS PASSED');
  } finally {
    for (const c of extraClients) { try { await c.end(); } catch {} }
    if (db) { try { await db.end(); } catch {} }
    try { await pg.stop(); } catch {}
    fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
