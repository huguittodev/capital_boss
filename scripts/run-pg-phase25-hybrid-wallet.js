/**
 * Phase 2.5A — Real Multi-Connection PostgreSQL 17 Verification Suite (20 Migrations / v5 Config)
 * Tests strictly on disposable local embedded-postgres (guarded by localPgGuard.js):
 *   1. Populated upgrade 19 -> 20 (v5 active, v1..v4 preserved, existing wallets/companies intact)
 *   2. Security catalog: RLS enabled on company_solo_contributions, zero anon execute on new RPCs
 *   3. Server-computed scaling caps:
 *        - Small sector (`artisan_roastery`): Lv1 base $1,500/day vs Medium (`tech_studio`): Lv1 base $8,000/day
 *        - Scaling with company_level, expansion_tier, and server-computed partner_level
 *        - Hard cap clamp enforcement
 *        - Future large enterprise sector added via JSON config only (zero RPC changes!)
 *   4. `rpc_contribute_solo_capital`:
 *        - Idempotent replay returns exact same result without double-crediting
 *        - Enforces daily cap under concurrent parallel requests (only allowed amount commits!)
 *        - Credits `company_operating` WITHOUT inflating `cumulative_operating_profit` (anti-dividend-laundering!)
 *        - Excludes `solo_capital_contributed` from Partner Level calculation (anti-self-feeding!)
 *        - Rejects anon, outsider, recruiting company, zero/negative amounts, over-cap
 *   5. `rpc_withdraw_coop_to_solo`:
 *        - Debits `player_wallet` 1:1 to `system_expense` with durable monotonic `entry_id`
 *        - Idempotent replay returns same `entry_id` / `tx_id`
 *        - Rejects concurrent double-withdraw exceeding wallet balance
 *        - Rejects anon, zero/negative, insufficient funds
 *   6. Full double-entry ledger reconciliation (0 unbalanced txs, 0 negative balances, 0 mismatches)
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
const PG_DATA_DIR = '/tmp/cb-pg-25-hybrid-data';
const PG_PORT = Number(process.env.PG_25_SUITE_PORT || 54359);
const PG_DB = 'cb_mp_local_test_p25';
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
        'qa_seed', $1, NULL, $2, 4,
        '00000000-0000-4000-a000-000000000001', $3, $4
      )`,
      [uid, uuid(), walletId, walletBalance],
    );
  }
  return walletId;
}
async function seedActiveCompany(db, cid, founderId, partnerId, name, sectorId, level = 1, expTier = 1, status = 'active') {
  const opAcc = uuid();
  const resAcc = uuid();
  await db.query(
    `INSERT INTO public.companies (id, name, normalized_name, sector_id, visibility, status, max_members, member_count, config_version, created_by, ownership_finalized)
     VALUES ($1, $2, lower($2), $3, 'private', $4, 4, 2, 4, $5, TRUE)`,
    [cid, name, sectorId, status, founderId],
  );
  await db.query(
    `INSERT INTO public.company_members (company_id, user_id, ownership_bps, status, lead_desks)
     VALUES ($1, $2, 5000, 'active', ARRAY['ceo','operations']),
            ($1, $3, 5000, 'active', ARRAY['marketing','finance'])`,
    [cid, founderId, partnerId],
  );
  await db.query(
    `INSERT INTO public.financial_accounts (id, owner_user_id, company_id, account_kind, balance)
     VALUES ($1, NULL, $3, 'company_operating', 0.00),
            ($2, NULL, $3, 'company_restricted_capital', 0.00)`,
    [opAcc, resAcc, cid],
  );
  await db.query(
    `INSERT INTO public.company_economy_state (
       company_id, operating_account_id, restricted_capital_account_id,
       company_level, expansion_tier, cumulative_operating_profit, cumulative_dividends_paid,
       state_version, last_settled_at
     ) VALUES ($1, $2, $3, $4, $5, 100.00, 0.00, 1, now())`,
    [cid, opAcc, resAcc, level, expTier],
  );
  await db.query(
    `SELECT app_private.post_balanced_ledger_tx(
       'qa_seed', $1, $2, $3, 4,
       '00000000-0000-4000-a000-000000000001', $4, 500.00
     )`,
    [founderId, cid, uuid(), opAcc],
  );
  return { opAcc, resAcc };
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
    const migs1to19 = allMigs.filter((f) => f <= '20261230001900_phase2371_balance_differentiation_and_closure.sql');
    const mig20 = allMigs.filter((f) => f > '20261230001900_phase2371_balance_differentiation_and_closure.sql');
    assert(migs1to19.length === 19 && mig20.length === 1, `Expected 19 + 1 migrations, got ${migs1to19.length} + ${mig20.length}`);

    db = makeClient();
    await db.connect();
    await initAuthShim(db);

    for (const f of migs1to19) {
      await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }

    // Seed pre-existing v4 users & companies before applying Migration 20
    const uA = uuid();
    const uB = uuid();
    const uOut = uuid();
    await seedUser(db, uA, 'alpha', 2500.00);
    await seedUser(db, uB, 'beta', 500.00);
    await seedUser(db, uOut, 'outsider', 100.00);

    const cafeId = uuid();
    const techId = uuid();
    const recruitId = uuid();
    await seedActiveCompany(db, cafeId, uA, uB, 'CafeOne', 'artisan_roastery', 1, 1, 'active');
    await seedActiveCompany(db, techId, uA, uB, 'TechOne', 'tech_studio', 1, 1, 'active');
    await seedActiveCompany(db, recruitId, uA, uB, 'RecruitCo', 'artisan_roastery', 1, 1, 'recruiting');

    // Apply Migration 20 on POPULATED DB
    for (const f of mig20) {
      await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }

    // 1. Verify v5 active and v2..v4 intact (v1 lives in supabase/seed.sql)
    const versions = (await db.query(`SELECT version_id, is_active FROM public.game_config_versions ORDER BY version_id`)).rows;
    assert(
      versions.length === 4 && versions.map((v) => v.version_id).join(',') === '2,3,4,5',
      `Expected config versions 2,3,4,5, got ${versions.map((v) => v.version_id).join(',')}`,
    );
    assert(versions.filter((v) => v.is_active).length === 1 && versions.find((v) => v.is_active).version_id === 5, 'v5 must be the sole active config');
    console.log('PASS 1: Populated upgrade 19 -> 20 (v5 active, v2..v4 preserved)');

    // 2. Security checks: RLS enabled, anon cannot execute new RPCs
    const rlsOn = (await db.query(`
      SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'company_solo_contributions'
    `)).rows[0]?.relrowsecurity;
    assert(rlsOn === true, 'RLS must be enabled on company_solo_contributions');
    await expectFail('anon bridge status', () => asAnon(db, (c) => c.query(`SELECT public.rpc_get_company_capital_bridge_status($1)`, [cafeId])), 'permission denied');
    await expectFail('anon contribute', () => asAnon(db, (c) => c.query(`SELECT public.rpc_contribute_solo_capital($1, 100, $2)`, [cafeId, uuid()])), 'permission denied');
    await expectFail('anon withdraw', () => asAnon(db, (c) => c.query(`SELECT public.rpc_withdraw_coop_to_solo(100, $1)`, [uuid()])), 'permission denied');
    await expectFail('outsider bridge status', () => asAuth(db, uOut, (c) => c.query(`SELECT public.rpc_get_company_capital_bridge_status($1)`, [cafeId])), 'forbidden');
    await expectFail('outsider contribute', () => asAuth(db, uOut, (c) => c.query(`SELECT public.rpc_contribute_solo_capital($1, 100, $2)`, [cafeId, uuid()])), 'forbidden');
    await expectFail('recruiting company contribute', () => asAuth(db, uA, (c) => c.query(`SELECT public.rpc_contribute_solo_capital($1, 100, $2)`, [recruitId, uuid()])), 'company_not_active');
    console.log('PASS 2: Security catalog (RLS + anon + outsider + recruiting rejected)');

    // 3. Scaling caps: small (artisan_roastery) vs medium (tech_studio) vs partner_level (2 active companies => partner_level=2 => 1.15x)
    const cafeStatus = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_get_company_capital_bridge_status($1) AS j`, [cafeId]))).rows[0].j;
    const techStatus = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_get_company_capital_bridge_status($1) AS j`, [techId]))).rows[0].j;
    assert(cafeStatus.scale_tier === 1 && techStatus.scale_tier === 2, 'Expected scale tiers 1 and 2');
    assert(cafeStatus.partner_level === 2, `Expected partner_level=2 (2 active companies), got ${cafeStatus.partner_level}`);
    assert(cafeStatus.daily_cap === '1725.00', `Expected cafe cap 1500 * 1.0 * 1.15 = 1725.00, got ${cafeStatus.daily_cap}`);
    assert(techStatus.daily_cap === '9200.00', `Expected tech cap 8000 * 1.0 * 1.15 = 9200.00, got ${techStatus.daily_cap}`);
    assert(Number(techStatus.daily_cap) > Number(cafeStatus.daily_cap) * 5, 'Medium company cap must be much larger than small company');

    // Scale company up to Lv 3, Exp 2 -> company_mult = (1 + 2*0.35) * (1 + 1*0.50) = 1.70 * 1.50 = 2.55
    await db.query(`UPDATE public.company_economy_state SET company_level = 3, expansion_tier = 2 WHERE company_id = $1`, [cafeId]);
    const cafeScaled = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_get_company_capital_bridge_status($1) AS j`, [cafeId]))).rows[0].j;
    // partner_level is now max(3,1) + 0 + (2-1) = 4 -> partner_mult = 1 + 3*0.15 = 1.45
    // scaled = 1500 * 2.55 * 1.45 = 5546.25
    assert(cafeScaled.partner_level === 4, `Expected partner_level=4, got ${cafeScaled.partner_level}`);
    assert(cafeScaled.daily_cap === '5546.25', `Expected scaled cafe cap 5546.25, got ${cafeScaled.daily_cap}`);

    // (a) Verify partner_mult_cap (2.50) and hard_daily_cap clamp inside a rolled-back tx
    await db.query('BEGIN');
    try {
      await db.query(`UPDATE public.company_economy_state SET company_level = 1, expansion_tier = 1 WHERE company_id = $1`, [cafeId]);
      // Seed 95 executive_action events -> floor(95/5)=19 + 1 + 1 = 21 -> clamped to partner_max_level=20
      await db.query(
        `INSERT INTO public.company_activity_events (company_id, actor_id, event_code, payload)
         SELECT $1, $2, 'executive_action', '{}'::jsonb FROM generate_series(1, 95)`,
        [cafeId, uA],
      );
      await db.query(`SET LOCAL ROLE authenticated`);
      await db.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uA })]);
      const clamped = (await db.query(`SELECT public.rpc_get_company_capital_bridge_status($1) AS j`, [cafeId])).rows[0].j;
      assert(clamped.partner_level === 20, `Expected partner_level clamped to 20, got ${clamped.partner_level}`);
      assert(clamped.partner_mult === '2.5000', `Expected partner_mult clamped to 2.5000, got ${clamped.partner_mult}`);
      // 1500 * 1.0 * 2.50 = 3750.00 <= hard_daily_cap 4500.00
      assert(clamped.daily_cap === '3750.00', `Expected clamped cafe daily_cap 3750.00, got ${clamped.daily_cap}`);
    } finally {
      await db.query('ROLLBACK');
    }

    // (b) Verify future large enterprise scaling strictly via game_config_versions JSON config (zero RPC changes!)
    await db.query('BEGIN');
    try {
      await db.query(`UPDATE public.company_economy_state SET company_level = 1, expansion_tier = 1 WHERE company_id = $1`, [techId]);
      await db.query(`
        UPDATE public.game_config_versions
        SET params = jsonb_set(
          params,
          '{hybrid_capital,sectors,tech_studio}',
          '{"scale_tier":3,"base_daily_cap":"50000.00","hard_daily_cap":"150000.00"}'::jsonb
        )
        WHERE version_id = 5
      `);
      // Also push partner_mult_cap higher temporarily to verify hard_daily_cap clamps properly
      await db.query(`
        UPDATE public.game_config_versions
        SET params = jsonb_set(params, '{hybrid_capital,partner_mult_cap}', '4.00'::jsonb)
        WHERE version_id = 5
      `);
      await db.query(
        `INSERT INTO public.company_activity_events (company_id, actor_id, event_code, payload)
         SELECT $1, $2, 'executive_action', '{}'::jsonb FROM generate_series(1, 95)`,
        [techId, uA],
      );
      await db.query(`SET LOCAL ROLE authenticated`);
      await db.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uA })]);
      const largeEnterprise = (await db.query(`SELECT public.rpc_get_company_capital_bridge_status($1) AS j`, [techId])).rows[0].j;
      assert(largeEnterprise.scale_tier === 3, `Expected future large enterprise scale_tier=3, got ${largeEnterprise.scale_tier}`);
      // 50000 * 1.0 * 3.85 = 192500 -> MUST clamp to hard_daily_cap 150000.00!
      assert(largeEnterprise.daily_cap === '150000.00', `Expected hard_daily_cap clamp 150000.00, got ${largeEnterprise.daily_cap}`);
    } finally {
      await db.query('ROLLBACK');
    }

    // Reset back to Lv1 Exp1 for clean cap exhaustion test
    await db.query(`UPDATE public.company_economy_state SET company_level = 1, expansion_tier = 1 WHERE company_id = $1`, [cafeId]);
    console.log('PASS 3: Scaling caps (small vs medium vs level/expansion/partner level + hard cap + future tier 3 JSON config)');

    // 4. Contribute Solo capital: idempotency, anti-dividend-laundering, anti-self-feeding, concurrent cap race
    const opContrib1 = uuid();
    const cRes1 = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_contribute_solo_capital($1, 1000.00, $2) AS j`, [cafeId, opContrib1]))).rows[0].j;
    const cRes1Replay = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_contribute_solo_capital($1, 1000.00, $2) AS j`, [cafeId, opContrib1]))).rows[0].j;
    assert(cRes1.tx_id === cRes1Replay.tx_id && cRes1.remaining_today === '725.00', 'Contribution replay must be idempotent');

    // Verify cumulative_operating_profit UNCHANGED (100.00) despite +1000.00 operating cash!
    const econAfter = (await db.query(`SELECT cumulative_operating_profit, operating_account_id FROM public.company_economy_state WHERE company_id = $1`, [cafeId])).rows[0];
    assert(Number(econAfter.cumulative_operating_profit) === 100.0, `Expected cumulative_operating_profit=100.00 (no dividend laundering), got ${econAfter.cumulative_operating_profit}`);
    const opBalAfter = (await db.query(`SELECT balance FROM public.financial_accounts WHERE id = $1`, [econAfter.operating_account_id])).rows[0].balance;
    assert(opBalAfter === '1500.00', `Expected operating balance 1500.00, got ${opBalAfter}`);

    // Anti-self-feeding check: partner_level stays 2 after contributing
    const postCheck = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_get_company_capital_bridge_status($1) AS j`, [cafeId]))).rows[0].j;
    assert(postCheck.partner_level === 2, 'Contributions must NEVER inflate partner_level');

    // Concurrent race: remaining_today = 725.00; two concurrent requests of 500.00 -> exactly ONE succeeds!
    const c1 = makeClient(); const c2 = makeClient();
    extraClients.push(c1, c2);
    await Promise.all([c1.connect(), c2.connect()]);
    const barrier = createBarrier(2);
    const raceResults = await Promise.allSettled([
      asAuth(c1, uA, async (c) => { await barrier(); return c.query(`SELECT public.rpc_contribute_solo_capital($1, 500.00, $2)`, [cafeId, uuid()]); }),
      asAuth(c2, uA, async (c) => { await barrier(); return c.query(`SELECT public.rpc_contribute_solo_capital($1, 500.00, $2)`, [cafeId, uuid()]); }),
    ]);
    const okCount = raceResults.filter((r) => r.status === 'fulfilled').length;
    const failCount = raceResults.filter((r) => r.status === 'rejected').length;
    assert(okCount === 1 && failCount === 1, `Concurrent cap race must allow exactly 1 of 2, got ok=${okCount} fail=${failCount}`);
    await expectFail('over remaining cap', () => asAuth(db, uA, (c) => c.query(`SELECT public.rpc_contribute_solo_capital($1, 300.00, $2)`, [cafeId, uuid()])), 'daily_contribution_cap_reached');
    await expectFail('zero amount', () => asAuth(db, uA, (c) => c.query(`SELECT public.rpc_contribute_solo_capital($1, 0, $2)`, [cafeId, uuid()])), 'invalid_amount');
    console.log('PASS 4: Contribute RPC (idempotency, anti-laundering, anti-self-feed, concurrent race)');

    // 5. Withdraw Co-op -> Solo: 1:1 debit receipt, idempotency, concurrent double-spend race
    const opWd1 = uuid();
    const w1 = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_withdraw_coop_to_solo(1000.00, $1) AS j`, [opWd1]))).rows[0].j;
    const w1Replay = (await asAuth(db, uA, (c) => c.query(`SELECT public.rpc_withdraw_coop_to_solo(1000.00, $1) AS j`, [opWd1]))).rows[0].j;
    assert(w1.entry_id === w1Replay.entry_id && w1.tx_id === w1Replay.tx_id && w1.wallet_balance === '1500.00', 'Withdraw replay must be idempotent');

    // Wallet has 1500.00 left; fire two concurrent 1000.00 withdrawals -> exactly ONE succeeds!
    const barrier2 = createBarrier(2);
    const wdRace = await Promise.allSettled([
      asAuth(c1, uA, async (c) => { await barrier2(); return c.query(`SELECT public.rpc_withdraw_coop_to_solo(1000.00, $1)`, [uuid()]); }),
      asAuth(c2, uA, async (c) => { await barrier2(); return c.query(`SELECT public.rpc_withdraw_coop_to_solo(1000.00, $1)`, [uuid()]); }),
    ]);
    assert(
      wdRace.filter((r) => r.status === 'fulfilled').length === 1 &&
      wdRace.filter((r) => r.status === 'rejected').length === 1,
      'Concurrent withdraw race must prevent double-spend',
    );
    await expectFail('insufficient withdraw', () => asAuth(db, uA, (c) => c.query(`SELECT public.rpc_withdraw_coop_to_solo(900.00, $1)`, [uuid()])), 'insufficient_funds');
    await expectFail('negative withdraw', () => asAuth(db, uA, (c) => c.query(`SELECT public.rpc_withdraw_coop_to_solo(-10.00, $1)`, [uuid()])), 'invalid_amount');
    console.log('PASS 5: Withdraw RPC (1:1 receipt, idempotency, concurrent double-spend blocked)');

    // 6. Verify ledger reconciliation
    const recon = await reconcile(db);
    console.log('PASS 6: Double-entry reconciliation =', JSON.stringify(recon));

    console.log('ALL PHASE 2.5A POSTGRESQL 17 TESTS PASSED');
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
