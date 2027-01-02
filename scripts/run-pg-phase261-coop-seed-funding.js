/**
 * Phase 2.6.1 — Real Multi-Connection PostgreSQL 17 Verification Suite (22 Migrations / v7 Config)
 * Verifies strictly on disposable local embedded-postgres (guarded by localPgGuard.js):
 *   1. Populated upgrade 21 -> 22 (v7 active, v2..v6 preserved, starter_work_order_reward = 1250.00)
 *   2. Security catalog: RLS enabled on player_wallet_seed_transfers & player_backup_gigs, zero anon execute
 *   3. Brand-new $0 players earn $1,250 each via Starter Work Order and immediately activate a $2,500 Maritime Fleet!
 *   4. Capped Solo -> Co-op Wallet Seed Top-Up: ceiling ($1,250), daily cap ($1,250), over-limit errors, idempotent replay
 *   5. Concurrent seed race (3 parallel $700 transfers) -> strictly 1 succeeds, 2 reject, wallet never exceeds $1,250
 *   6. Repeatable Anti-Soft-Lock Backup Gig: gated before starter claim, rejected with active company,
 *      ALLOWED inside a recruiting lobby, early claim rejected, 30s claim clamps to $1,250, 5th daily rejected
 *   7. Full double-entry ledger reconciliation (0 unbalanced, 0 negative, 0 mismatches)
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
const PG_DATA_DIR = '/tmp/cb-pg-261-seed-funding-data';
const PG_PORT = Number(process.env.PG_261_SUITE_PORT || 54361);
const PG_DB = 'cb_mp_local_test_p261';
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
        'qa_seed', $1, NULL, $2, 6,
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
    const migs1to21 = allMigs.filter((f) => f <= '20261230002100_phase26_maritime_fleet_and_hybrid_roles.sql');
    const mig22 = allMigs.filter((f) => f > '20261230002100_phase26_maritime_fleet_and_hybrid_roles.sql');
    assert(migs1to21.length === 21 && mig22.length === 1, `Expected 21 + 1 migrations, got ${migs1to21.length} + ${mig22.length}`);

    db = makeClient();
    await db.connect();
    await initAuthShim(db);

    for (const f of migs1to21) {
      await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }

    const uA = uuid();
    const uB = uuid();
    const uSeed = uuid();
    const uRace = uuid();
    const uGig = uuid();
    await seedUser(db, uA, 'newbie_a', 0.00);
    await seedUser(db, uB, 'newbie_b', 0.00);
    await seedUser(db, uSeed, 'seeder', 0.00);
    await seedUser(db, uRace, 'racer', 0.00);
    await seedUser(db, uGig, 'gigger', 0.00);

    // Apply Migration 22 on populated DB
    for (const f of mig22) {
      await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }

    // 1. Check v7 active & reward updated to $1,250.00
    const vers = (await db.query(`SELECT version_id, is_active, params->>'starter_work_order_reward' AS sr FROM public.game_config_versions ORDER BY version_id`)).rows;
    assert(vers.map((v) => v.version_id).join(',') === '2,3,4,5,6,7', `Expected versions 2..7, got ${vers.map((v) => v.version_id)}`);
    const v7 = vers.find((v) => v.version_id === 7);
    assert(v7 && v7.is_active === true && v7.sr === '1250.00', `v7 invalid: ${JSON.stringify(v7)}`);
    console.log('PASS 1: Populated upgrade 21 -> 22 (v7 active, starter_work_order_reward = 1250.00)');

    // 2. Security catalog: RLS & zero anon execute
    const rlsRows = (await db.query(`
      SELECT relname, relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND relname IN ('player_wallet_seed_transfers', 'player_backup_gigs')
    `)).rows;
    assert(rlsRows.length === 2 && rlsRows.every((r) => r.relrowsecurity === true), 'RLS must be enabled on new tables');

    const newRpcs = [
      'public.rpc_get_coop_seed_funding_status()',
      'public.rpc_fund_coop_wallet_from_solo(numeric, uuid)',
      'public.rpc_start_backup_gig()',
      'public.rpc_claim_backup_gig(uuid)',
    ];
    for (const sig of newRpcs) {
      const priv = (await db.query(`
        SELECT has_function_privilege('anon', $1, 'EXECUTE') AS anon_exec,
               has_function_privilege('authenticated', $1, 'EXECUTE') AS auth_exec
      `, [sig])).rows[0];
      assert(priv.anon_exec === false && priv.auth_exec === true, `Bad grants on ${sig}: ${JSON.stringify(priv)}`);
    }
    await expectFail('anon seed status blocked', () =>
      asAnon(db, (c) => c.query(`SELECT public.rpc_get_coop_seed_funding_status()`)),
      'permission denied',
    );
    console.log('PASS 2: Security catalog verified (RLS on, anon execute revoked, authenticated granted)');

    // 3. Brand-new $0 players earn $1,250 each via Starter Work Order and activate a $2,500 Maritime Fleet!
    const stA0 = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_get_starter_work_order() AS j`))).rows[0].j;
    assert(stA0.eligible === true && stA0.reward_amount === '1250.00', `Expected $1,250 starter reward, got ${JSON.stringify(stA0)}`);
    await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_start_starter_work_order()`));
    await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_start_starter_work_order()`));
    await db.query(`UPDATE public.player_starter_orders SET completes_at = clock_timestamp() - interval '2 seconds' WHERE user_id IN ($1, $2)`, [uA, uB]);
    const clA = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1) AS j`, [uuid()]))).rows[0].j;
    const clB = (await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1) AS j`, [uuid()]))).rows[0].j;
    assert(clA.wallet_balance === '1250.00' && clB.wallet_balance === '1250.00', 'Both newbies should hold $1,250.00');

    const compId = (await asAuth(db, uA, (c) =>
      c.query(`SELECT public.rpc_create_company('FreshFleet', 'maritime_fleet', 'private', 2, 'en', 'balanced', $1, 'one_partner_one_vote') AS j`, [uuid()])
    )).rows[0].j.company_id;
    const invCode = (await asAuth(db, uA, (c) =>
      c.query(`SELECT public.rpc_create_company_invite_code($1, 1) AS j`, [compId])
    )).rows[0].j.invite_code;
    await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_redeem_company_invite_code($1, $2)`, [invCode, uuid()]));
    await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [compId]));
    await asAuth(db, uB, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [compId]));
    const act = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_activate_company($1, $2) AS j`, [compId, uuid()]))).rows[0].j;
    assert(act.status === 'active', `Expected active Maritime Fleet, got ${JSON.stringify(act)}`);
    console.log('PASS 3: Two brand-new $0 players earned $1,250 each and launched a $2,500 Global Maritime Fleet');

    // 4. Solo -> Co-op Wallet Seed Top-Up caps, errors, and idempotent replay
    const sf0 = (await asAuth(db, uSeed, (c) => c.query(`SELECT public.rpc_get_coop_seed_funding_status() AS j`))).rows[0].j;
    assert(sf0.max_fundable === '1250.00' && sf0.wallet_balance === '0.00', `Unexpected initial seed status: ${JSON.stringify(sf0)}`);

    const seedOp1 = uuid();
    const f1 = (await asAuth(db, uSeed, (c) => c.query(`SELECT public.rpc_fund_coop_wallet_from_solo(750.00, $1) AS j`, [seedOp1]))).rows[0].j;
    assert(f1.wallet_balance === '750.00' && f1.max_fundable === '500.00' && f1.daily_remaining === '500.00', `Unexpected f1: ${JSON.stringify(f1)}`);
    // Idempotent replay
    const f1r = (await asAuth(db, uSeed, (c) => c.query(`SELECT public.rpc_fund_coop_wallet_from_solo(750.00, $1) AS j`, [seedOp1]))).rows[0].j;
    assert(f1r.wallet_balance === '750.00' && f1r.tx_id === f1.tx_id, 'Idempotent replay must return identical receipt');

    await expectFail('exceeds remaining seed limit', () =>
      asAuth(db, uSeed, (c) => c.query(`SELECT public.rpc_fund_coop_wallet_from_solo(600.00, $1)`, [uuid()])),
      'seed_amount_exceeds_limit',
    );
    const f2 = (await asAuth(db, uSeed, (c) => c.query(`SELECT public.rpc_fund_coop_wallet_from_solo(500.00, $1) AS j`, [uuid()]))).rows[0].j;
    assert(f2.wallet_balance === '1250.00' && f2.max_fundable === '0.00' && f2.daily_remaining === '0.00', `Unexpected f2: ${JSON.stringify(f2)}`);

    await expectFail('wallet ceiling reached', () =>
      asAuth(db, uSeed, (c) => c.query(`SELECT public.rpc_fund_coop_wallet_from_solo(1.00, $1)`, [uuid()])),
      'seed_wallet_ceiling_reached',
    );
    // Withdraw all to Solo and try again same UTC day -> daily cap reached!
    await asAuth(db, uSeed, (c) => c.query(`SELECT public.rpc_withdraw_coop_to_solo(1250.00, $1)`, [uuid()]));
    await expectFail('daily cap reached after withdraw', () =>
      asAuth(db, uSeed, (c) => c.query(`SELECT public.rpc_fund_coop_wallet_from_solo(1.00, $1)`, [uuid()])),
      'seed_daily_cap_reached',
    );
    console.log('PASS 4: Solo -> Co-op seed top-up ceiling, daily cap, idempotency, and post-withdraw lock verified');

    // 5. Concurrent race: 3 parallel $700 seed top-ups -> strictly 1 succeeds
    const barrier = createBarrier(3);
    const raceClients = [makeClient(), makeClient(), makeClient()];
    extraClients.push(...raceClients);
    await Promise.all(raceClients.map((c) => c.connect()));
    const raceResults = await Promise.allSettled(
      raceClients.map(async (c) => {
        await barrier();
        return asAuth(c, uRace, (tc) =>
          tc.query(`SELECT public.rpc_fund_coop_wallet_from_solo(700.00, $1) AS j`, [uuid()]),
        );
      }),
    );
    const raceOk = raceResults.filter((r) => r.status === 'fulfilled');
    const raceFail = raceResults.filter((r) => r.status === 'rejected');
    assert(raceOk.length === 1 && raceFail.length === 2, `Expected 1 win / 2 fails, got ${raceOk.length}/${raceFail.length}`);
    const raceBal = (await db.query(`SELECT balance::text AS b FROM public.financial_accounts WHERE owner_user_id = $1 AND account_kind = 'player_wallet'`, [uRace])).rows[0].b;
    assert(raceBal === '700.00', `Expected wallet 700.00 after race, got ${raceBal}`);
    console.log('PASS 5: Concurrent seed race (3x $700) strictly allowed 1 winner and prevented over-cap');

    // 6. Repeatable Anti-Soft-Lock Backup Gig rules
    // 6a. Rejected before starter order claimed
    await expectFail('backup gig blocked before starter claim', () =>
      asAuth(db, uGig, (c) => c.query(`SELECT public.rpc_start_backup_gig()`)),
      'starter_order_available',
    );
    // 6b. Rejected for active company member (uA)
    await expectFail('backup gig blocked with active company', () =>
      asAuth(db, uA, (c) => c.query(`SELECT public.rpc_start_backup_gig()`)),
      'backup_gig_not_eligible',
    );
    // Claim starter order for uGig, then withdraw to $0 so backup gig is needed!
    await asAuth(db, uGig, (c) => c.query(`SELECT public.rpc_start_starter_work_order()`));
    await db.query(`UPDATE public.player_starter_orders SET completes_at = clock_timestamp() - interval '2 seconds' WHERE user_id = $1`, [uGig]);
    await asAuth(db, uGig, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1)`, [uuid()]));
    await asAuth(db, uGig, (c) => c.query(`SELECT public.rpc_withdraw_coop_to_solo(1250.00, $1)`, [uuid()]));

    // 6c. Put uGig into a RECRUITING lobby -> must STILL allow backup gigs!
    await asAuth(db, uGig, (c) =>
      c.query(`SELECT public.rpc_create_company('DraftFleet', 'maritime_fleet', 'private', 2, 'en', 'balanced', $1, 'one_partner_one_vote')`, [uuid()]),
    );
    // 6d. Run 4 backup gigs: $350 + $350 + $350 + clamped $200 = exact $1,250.00!
    let lastBal = '0.00';
    for (let i = 1; i <= 4; i += 1) {
      const sg = (await asAuth(db, uGig, (c) => c.query(`SELECT public.rpc_start_backup_gig() AS j`))).rows[0].j;
      if (i === 1) {
        await expectFail('early claim rejected', () =>
          asAuth(db, uGig, (c) => c.query(`SELECT public.rpc_claim_backup_gig($1)`, [uuid()])),
          'backup_gig_not_ready',
        );
      }
      await db.query(`UPDATE public.player_backup_gigs SET completes_at = clock_timestamp() - interval '2 seconds' WHERE id = $1`, [sg.id]);
      const claimOp = uuid();
      const cg = (await asAuth(db, uGig, (c) => c.query(`SELECT public.rpc_claim_backup_gig($1) AS j`, [claimOp]))).rows[0].j;
      if (i === 4) {
        assert(cg.reward_amount === '200.00', `4th gig must clamp to $200.00, got ${cg.reward_amount}`);
        // Idempotent replay on 4th gig
        const cgr = (await asAuth(db, uGig, (c) => c.query(`SELECT public.rpc_claim_backup_gig($1) AS j`, [claimOp]))).rows[0].j;
        assert(cgr.tx_id === cg.tx_id && cgr.wallet_balance === '1250.00', 'Backup gig claim replay mismatch');
      } else {
        assert(cg.reward_amount === '350.00', `Gig ${i} must pay $350.00, got ${cg.reward_amount}`);
      }
      lastBal = cg.wallet_balance;
    }
    assert(lastBal === '1250.00', `Final wallet after 4 gigs must be $1,250.00, got ${lastBal}`);

    // Withdraw again and verify 5th gig same UTC day is blocked by daily count cap!
    await asAuth(db, uGig, (c) => c.query(`SELECT public.rpc_withdraw_coop_to_solo(500.00, $1)`, [uuid()]));
    await expectFail('5th backup gig blocked by daily cap', () =>
      asAuth(db, uGig, (c) => c.query(`SELECT public.rpc_start_backup_gig()`)),
      'backup_gig_daily_cap_reached',
    );
    console.log('PASS 6: Backup gigs gating, recruiting-lobby allowance, early-claim lock, clamp to $1,250, replay & daily cap verified');

    // 7. Full double-entry ledger reconciliation
    const rec = await reconcile(db);
    console.log('PASS 7: Full ledger reconciliation clean', rec);
    console.log('ALL PHASE 2.6.1 POSTGRES 17 CHECKS PASSED (7/7)');
  } finally {
    await Promise.allSettled(extraClients.map((c) => c.end()));
    if (db) await db.end().catch(() => {});
    await pg.stop().catch(() => {});
    fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
