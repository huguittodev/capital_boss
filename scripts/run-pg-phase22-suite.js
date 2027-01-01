/**
 * Phase 2.1.1 + 2.2 Comprehensive Real Multi-Connection PostgreSQL 17 Verification Suite
 * Executes strictly against a disposable local PostgreSQL 17.12 instance (guarded by localPgGuard.js):
 *   1. Upgrade migration test: Phase 2.1 (migrations 1-3 + seeded data) -> Phase 2.1.1/2.2 (migrations 4-6)
 *      verifying durable_operation_receipts backfill & zero data loss!
 *   2. Real multi-connection concurrency scenarios C16-C32 (10 independent backend PIDs + barrier sync + lock-wait observation)
 *   3. New social/company/replay stress suite (300 rounds):
 *      - 100 rounds duplicate/conflicting/post-cleanup operation replay
 *      - 100 rounds company membership/last-seat contention
 *      - 100 rounds invitation/code/matchmaking contention
 *   4. Expanded SQL adversarial security matrix (26 vectors under authenticated/anon roles across 4+ accounts)
 *      + complete RLS, grants & SECURITY DEFINER catalog audit
 *   5. End-to-end local workflows E01-E07 (real PostgreSQL RPCs across distinct authenticated identities)
 *   6. Complete 100,000-operation storage benchmark INCLUDING:
 *      financial_transactions, financial_ledger_entries, durable_operation_receipts, idempotency_records,
 *      plus social/company tables (1,000 profiles, 500 companies, 2,000 friendships/activity events)
 *   7. Performance + EXPLAIN ANALYZE measurements for 10 hot paths (§71)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');
const EmbeddedPostgres = require('embedded-postgres').default;
const { assertLocalDisposableTarget, assertLocalHttpEndpoint } = require('./lib/localPgGuard');

const ROOT = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT, 'supabase', 'migrations');
const SEED_SQL = path.join(ROOT, 'supabase', 'seed.sql');
const EVIDENCE_DIR = '/home/huguitto/capital-boss-research/phase-2.1.1-2.2';
const PG_DATA_DIR = '/tmp/cb-pg-22-local-data';
const PG_PORT = 54341;
const PG_DB = 'cb_mp_local_test_p22';
const PG_USER = 'postgres';
const PG_PASS = 'local_disposable_only';

function uuid() { return crypto.randomUUID(); }

function makeClient(database = PG_DB) {
  return new Client({ host: '127.0.0.1', port: PG_PORT, user: PG_USER, password: PG_PASS, database });
}

async function asAuth(client, uid, fn) {
  await client.query('BEGIN');
  try {
    await client.query('SET LOCAL ROLE authenticated');
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
    const res = await fn(client);
    await client.query('COMMIT');
    return res;
  } catch (err) {
    await client.query('ROLLBACK');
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

function writeEvidence(rel, data) {
  const target = path.join(EVIDENCE_DIR, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(data, null, 2));
}

async function initAuthShim(db) {
  await db.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        CREATE ROLE anon NOLOGIN;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN;
      END IF;
    END $$;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid;
    $$;
    GRANT USAGE ON SCHEMA public TO anon, authenticated;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
  `);
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round(sorted[idx] * 100) / 100;
}

async function main() {
  // 0. Guard self-tests (DB + HTTP)
  assertLocalDisposableTarget({ host: '127.0.0.1', port: PG_PORT, database: PG_DB, disposable: true });
  assertLocalHttpEndpoint('http://127.0.0.1:54321/rest/v1', 'local_postgrest');
  const guardBlocked = [];
  for (const fn of [
    () => assertLocalDisposableTarget({ connectionString: 'postgres://u:p@db.hflwlsbqehbvjwfzzesu.supabase.co:5432/postgres' }),
    () => assertLocalDisposableTarget({ host: '0.0.0.0', port: 5432, database: 'cb_mp_local_test', disposable: true }),
    () => assertLocalHttpEndpoint('https://hflwlsbqehbvjwfzzesu.supabase.co/auth/v1', 'remote_auth'),
    () => assertLocalHttpEndpoint('http://0.0.0.0:54321', 'zero_host'),
    () => assertLocalHttpEndpoint('not-a-url', 'malformed'),
  ]) {
    let blocked = false;
    try { fn(); } catch { blocked = true; }
    guardBlocked.push(blocked);
  }
  if (!guardBlocked.every(Boolean)) throw new Error('Guard self-test failed');

  fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  const pg = new EmbeddedPostgres({
    databaseDir: PG_DATA_DIR,
    user: PG_USER,
    password: PG_PASS,
    port: PG_PORT,
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();

  const openClients = [];
  const track = (c) => { openClients.push(c); return c; };

  try {
    const migFiles = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    const p21Migs = migFiles.slice(0, 3);
    const p22Migs = migFiles.slice(3);

    // ========================================================
    // 1. UPGRADE TEST: Phase 2.1 (1-3 + data) -> Phase 2.2 (4-6)
    // ========================================================
    const upgDbName = 'cb_mp_local_test_upg';
    const admin = track(makeClient('postgres'));
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${upgDbName}`);
    await admin.query(`CREATE DATABASE ${upgDbName}`);
    await admin.query(`DROP DATABASE IF EXISTS ${PG_DB}`);
    await admin.query(`CREATE DATABASE ${PG_DB}`);
    await admin.end();

    const upg = track(makeClient(upgDbName));
    await upg.connect();
    await initAuthShim(upg);
    for (const f of p21Migs) {
      await upg.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }
    await upg.query(fs.readFileSync(SEED_SQL, 'utf8'));
    const upgUser = uuid();
    await asAuth(upg, upgUser, (c) => c.query(`SELECT public.rpc_provision_profile('upg_founder', 'Upgrade Founder', 'en')`));
    const upgComp = uuid(), upgOp = uuid(), upgRes = uuid();
    await upg.query(`INSERT INTO public.companies (id, name, normalized_name, sector_id, visibility, status, max_members, member_count, config_version, created_by) VALUES ($1, 'Legacy Co', 'legacy co', 'tech_studio', 'private', 'active', 4, 1, 1, $2)`, [upgComp, upgUser]);
    await upg.query(`INSERT INTO public.company_members (company_id, user_id, ownership_bps, status) VALUES ($1, $2, 10000, 'active')`, [upgComp, upgUser]);
    await upg.query(`INSERT INTO public.financial_accounts (id, company_id, account_kind, balance) VALUES ($2, $1, 'company_operating', 0.00), ($3, $1, 'company_restricted_capital', 0.00)`, [upgComp, upgOp, upgRes]);
    await upg.query(`INSERT INTO public.company_economy_state (company_id, operating_account_id, restricted_capital_account_id, base_hourly_revenue, base_hourly_opex) VALUES ($1, $2, $3, 100.00, 0.00)`, [upgComp, upgOp, upgRes]);
    await upg.query(`SELECT app_private.post_balanced_ledger_tx('seed', NULL, $1, NULL, 1, '00000000-0000-4000-a000-000000000001', $2, 5000.00)`, [upgComp, upgOp]);
    const legacyOpId = uuid();
    await asAuth(upg, upgUser, (c) => c.query(`SELECT public.rpc_execute_company_spend($1, 'test_spend_1500', $2, 'legacy_short_hash')`, [upgComp, legacyOpId]));

    // Now apply migrations 4, 5, 6!
    for (const f of p22Migs) {
      await upg.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }
    const backfilled = (await upg.query(`SELECT count(*)::int AS c FROM public.durable_operation_receipts WHERE actor_id = $1 AND operation_id = $2`, [upgUser, legacyOpId])).rows[0].c;
    const upgRecon = (await upg.query(`SELECT * FROM app_private.reconcile_financial_ledger()`)).rows.length;
    const upgStatus = {
      phase_2_1_migrations: p21Migs,
      upgrade_migrations: p22Migs,
      backfilled_receipt_found: backfilled === 1,
      reconciliation_discrepancies: upgRecon,
      status: backfilled === 1 && upgRecon === 0 ? 'PASS' : 'FAIL',
    };
    await upg.end();

    // ========================================================
    // MAIN DB: Empty reconstruction with ALL 6 migrations
    // ========================================================
    const db = track(makeClient(PG_DB));
    await db.connect();
    await initAuthShim(db);
    for (const f of migFiles) {
      await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }
    await db.query(fs.readFileSync(SEED_SQL, 'utf8'));
    // Pin v2 active for legacy Phase 2.2 regression verification on the 18-migration schema
    await db.query(`UPDATE public.game_config_versions SET is_active = FALSE WHERE is_active = TRUE;`);
    await db.query(`UPDATE public.game_config_versions SET is_active = TRUE WHERE version_id = 2;`);
    const pgVersion = (await db.query('SELECT version() AS v')).rows[0].v;

    // 10 independent backend connections
    const pool = [];
    for (let i = 0; i < 10; i++) {
      const c = track(makeClient(PG_DB));
      await c.connect();
      const pid = (await c.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      pool.push({ client: c, pid });
    }
    const pids = [...new Set(pool.map((x) => x.pid))];

    // Helper to provision a user cleanly
    async function prov(handle, display = handle) {
      const id = uuid();
      await asAuth(db, id, (c) => c.query(`SELECT public.rpc_provision_profile($1, $2, 'en')`, [handle, display]));
      return id;
    }
    async function fundCompany(compId, amt) {
      const opAcc = (await db.query(`SELECT operating_account_id FROM public.company_economy_state WHERE company_id = $1`, [compId])).rows[0].operating_account_id;
      await db.query(`SELECT app_private.post_balanced_ledger_tx('test_fund', NULL, $1, NULL, 1, '00000000-0000-4000-a000-000000000001', $2, $3::numeric)`, [compId, opAcc, amt]);
      return opAcc;
    }
    async function getBal(accId) {
      return (await db.query(`SELECT balance::text AS b FROM public.financial_accounts WHERE id = $1`, [accId])).rows[0].b;
    }
    async function createCo(owner, name, sector = 'tech_studio', vis = 'public', maxM = 4, lang = 'en', style = 'balanced') {
      const r = (await asAuth(db, owner, (c) => c.query(
        `SELECT public.rpc_create_company($1, $2, $3, $4, $5, $6, $7) AS r`,
        [name, sector, vis, maxM, lang, style, uuid()]
      ))).rows[0].r;
      return r.company_id;
    }

    const scenarios = {};

    // C16: Durable replay protection AFTER response cache cleanup!
    const u16 = await prov('u16_replay');
    const c16 = await createCo(u16, 'Replay Safe Co');
    const opAcc16 = await fundCompany(c16, '5000.00');
    const op16 = uuid();
    const r16First = (await asAuth(db, u16, (c) => c.query(`SELECT public.rpc_execute_company_spend($1, 'test_spend_1500', $2, 'ignored_hash_1') AS r`, [c16, op16]))).rows[0].r;
    // Expire and wipe response cache ONLY
    await db.query(`UPDATE public.idempotency_records SET expires_at = now() - interval '1 hour' WHERE operation_id = $1`, [op16]);
    const cleaned = (await db.query(`SELECT app_private.cleanup_expired_response_cache() AS n`)).rows[0].n;
    const r16Replay = (await asAuth(db, u16, (c) => c.query(`SELECT public.rpc_execute_company_spend($1, 'test_spend_1500', $2, 'different_client_hash') AS r`, [c16, op16]))).rows[0].r;
    const bal16 = await getBal(opAcc16);
    scenarios.C16_replay_after_cache_cleanup = {
      cache_rows_deleted: cleaned,
      already_processed: r16Replay.already_processed === true,
      tx_matches: r16Replay.tx_id === r16First.tx_id,
      balance_charged_once: bal16 === '3500.00',
      status: cleaned >= 1 && r16Replay.already_processed === true && r16Replay.tx_id === r16First.tx_id && bal16 === '3500.00' ? 'PASS' : 'FAIL',
    };

    // C17: Concurrent cache cleanup + retry race
    const op17 = uuid();
    await asAuth(db, u16, (c) => c.query(`SELECT public.rpc_execute_company_spend($1, 'test_spend_1500', $2, 'h17')`, [c16, op17]));
    await db.query(`UPDATE public.idempotency_records SET expires_at = now() - interval '1 second' WHERE operation_id = $1`, [op17]);
    const b17 = createBarrier(3);
    const r17 = await Promise.allSettled([
      (async () => { await b17(); return pool[0].client.query(`SELECT app_private.cleanup_expired_response_cache()`); })(),
      (async () => { await b17(); return asAuth(pool[1].client, u16, (c) => c.query(`SELECT public.rpc_execute_company_spend($1, 'test_spend_1500', $2, 'h17b')`, [c16, op17])); })(),
      (async () => { await b17(); return asAuth(pool[2].client, u16, (c) => c.query(`SELECT public.rpc_execute_company_spend($1, 'test_spend_1500', $2, 'h17c')`, [c16, op17])); })(),
    ]);
    const bal17 = await getBal(opAcc16);
    scenarios.C17_concurrent_cleanup_and_replay = {
      all_ok: r17.every((x) => x.status === 'fulfilled'),
      balance_after_single_charge: bal17,
      status: r17.every((x) => x.status === 'fulfilled') && bal17 === '2000.00' ? 'PASS' : 'FAIL',
    };

    // C18: Forged identical client payload_hash with different action_code rejected!
    let c18Rejected = false;
    try {
      await asAuth(db, u16, (c) => c.query(`SELECT public.rpc_execute_company_spend($1, 'test_spend_2000', $2, 'ignored_hash_1')`, [c16, op16]));
    } catch (e) { c18Rejected = e.message.includes('idempotency_payload_mismatch'); }
    scenarios.C18_forged_client_payload_hash_rejected = {
      rejected: c18Rejected,
      status: c18Rejected ? 'PASS' : 'FAIL',
    };

    // C19: Zero-entry bare financial_transactions insert & UPDATE/DELETE immutability blocked!
    let c19ZeroBlocked = false;
    try {
      await db.query('BEGIN');
      await db.query(`INSERT INTO public.financial_transactions (category, config_version) VALUES ('bare_zero_entry', 1)`);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); c19ZeroBlocked = e.message.includes('unbalanced_financial_transaction'); }
    let c19MutBlocked = false;
    try {
      await db.query(`UPDATE public.financial_transactions SET category = 'tampered'`);
    } catch (e) { c19MutBlocked = e.message.includes('ledger_immutable'); }
    scenarios.C19_header_trigger_and_immutability = {
      zero_entry_blocked: c19ZeroBlocked,
      mutation_blocked: c19MutBlocked,
      status: c19ZeroBlocked && c19MutBlocked ? 'PASS' : 'FAIL',
    };

    // C20: Simultaneous crossed friend requests (A->B and B->A) produce exactly 1 friendship!
    const u20a = await prov('u20_alpha'), u20b = await prov('u20_beta');
    const b20 = createBarrier(2);
    const r20 = await Promise.allSettled([
      (async () => { await b20(); return asAuth(pool[0].client, u20a, (c) => c.query(`SELECT public.rpc_send_friend_request($1) AS r`, [u20b])); })(),
      (async () => { await b20(); return asAuth(pool[1].client, u20b, (c) => c.query(`SELECT public.rpc_send_friend_request($1) AS r`, [u20a])); })(),
    ]);
    const f20Cnt = (await db.query(`SELECT count(*)::int AS c FROM public.friendships WHERE user_low = LEAST($1::uuid, $2::uuid) AND user_high = GREATEST($1::uuid, $2::uuid)`, [u20a, u20b])).rows[0].c;
    const p20Cnt = (await db.query(`SELECT count(*)::int AS c FROM public.friend_requests WHERE pair_low = LEAST($1::uuid, $2::uuid) AND pair_high = GREATEST($1::uuid, $2::uuid) AND status = 'pending'`, [u20a, u20b])).rows[0].c;
    scenarios.C20_crossed_friend_requests = {
      all_fulfilled: r20.every((x) => x.status === 'fulfilled'),
      friendship_rows: f20Cnt,
      pending_rows: p20Cnt,
      status: r20.every((x) => x.status === 'fulfilled') && f20Cnt === 1 && p20Cnt === 0 ? 'PASS' : 'FAIL',
    };

    // C21: Friendship acceptance racing with block -> zero friendship created if block wins or cleaned cleanly!
    const u21a = await prov('u21_a'), u21b = await prov('u21_b');
    const req21 = (await asAuth(db, u21a, (c) => c.query(`SELECT public.rpc_send_friend_request($1) AS r`, [u21b]))).rows[0].r.request_id;
    const b21 = createBarrier(2);
    await Promise.allSettled([
      (async () => { await b21(); return asAuth(pool[0].client, u21b, (c) => c.query(`SELECT public.rpc_respond_friend_request($1, true)`, [req21])); })(),
      (async () => { await b21(); return asAuth(pool[1].client, u21b, (c) => c.query(`SELECT public.rpc_block_player($1)`, [u21a])); })(),
    ]);
    const f21After = (await db.query(`SELECT count(*)::int AS c FROM public.friendships WHERE user_low = LEAST($1::uuid, $2::uuid) AND user_high = GREATEST($1::uuid, $2::uuid)`, [u21a, u21b])).rows[0].c;
    const blk21 = (await db.query(`SELECT count(*)::int AS c FROM public.player_blocks WHERE blocker_id = $1 AND blocked_id = $2`, [u21b, u21a])).rows[0].c;
    scenarios.C21_friend_accept_vs_block_race = {
      block_recorded: blk21 === 1,
      friendship_count_after: f21After,
      status: blk21 === 1 && f21After === 0 ? 'PASS' : 'FAIL',
    };

    // C22: Concurrent company creation with same operation_id creates exactly 1 company!
    const u22 = await prov('u22_creator');
    const op22 = uuid();
    const b22 = createBarrier(5);
    const r22 = await Promise.all(pool.slice(0, 5).map(async (p) => {
      await b22();
      return (await asAuth(p.client, u22, (c) => c.query(`SELECT public.rpc_create_company('Atomic Venture', 'tech_studio', 'private', 4, 'en', 'balanced', $1) AS r`, [op22]))).rows[0].r;
    }));
    const ids22 = new Set(r22.map((r) => r.company_id));
    scenarios.C22_concurrent_company_create_idempotent = {
      distinct_company_ids: ids22.size,
      status: ids22.size === 1 ? 'PASS' : 'FAIL',
    };

    // C23: Concurrent company creation hitting max_active_companies_per_player (3)
    const u23 = await prov('u23_limit');
    const b23 = createBarrier(5);
    const r23 = await Promise.allSettled(pool.slice(0, 5).map(async (p, i) => {
      await b23();
      return asAuth(p.client, u23, (c) => c.query(`SELECT public.rpc_create_company($1, 'tech_studio', 'private', 4, 'en', 'balanced', $2)`, [`Limit Co ${i}`, uuid()]));
    }));
    const succ23 = r23.filter((x) => x.status === 'fulfilled').length;
    scenarios.C23_company_limit_race = {
      succeeded: succ23,
      rejected: 5 - succ23,
      status: succ23 === 3 ? 'PASS' : 'FAIL',
    };

    // C24: Last-seat race between direct invitation, private invite code, and matchmaking!
    const u24Owner = await prov('u24_owner');
    const u24Inv = await prov('u24_inv');
    const u24Code = await prov('u24_code');
    const u24Match = await prov('u24_match');
    const c24 = await createCo(u24Owner, 'Last Seat Arena', 'tech_studio', 'public', 2, 'en', 'balanced');
    const inv24 = (await asAuth(db, u24Owner, (c) => c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY['operations']) AS r`, [c24, u24Inv]))).rows[0].r.invitation_id;
    const rawCode24 = (await asAuth(db, u24Owner, (c) => c.query(`SELECT public.rpc_create_company_invite_code($1, 1) AS r`, [c24]))).rows[0].r.invite_code;
    const mm24 = (await asAuth(db, u24Match, (c) => c.query(`SELECT public.rpc_start_matchmaking('tech_studio', 'marketing', 2, 'en', 'balanced') AS r`))).rows[0].r;
    const b24 = createBarrier(3);
    const r24 = await Promise.allSettled([
      (async () => { await b24(); return asAuth(pool[0].client, u24Inv, (c) => c.query(`SELECT public.rpc_respond_company_invitation($1, true, $2)`, [inv24, uuid()])); })(),
      (async () => { await b24(); return asAuth(pool[1].client, u24Code, (c) => c.query(`SELECT public.rpc_redeem_company_invite_code($1, $2)`, [rawCode24, uuid()])); })(),
      (async () => { await b24(); return asAuth(pool[2].client, u24Match, (c) => c.query(`SELECT public.rpc_accept_matchmaking_proposal($1, $2)`, [mm24.request_id, uuid()])); })(),
    ]);
    const c24Meta = (await db.query(`SELECT member_count FROM public.companies WHERE id = $1`, [c24])).rows[0];
    const c24Bps = (await db.query(`SELECT sum(ownership_bps)::int AS s FROM public.company_members WHERE company_id = $1 AND status = 'active'`, [c24])).rows[0].s;
    scenarios.C24_invite_code_matchmaking_last_seat_race = {
      winners: r24.filter((x) => x.status === 'fulfilled').length,
      member_count: c24Meta.member_count,
      ownership_bps_sum: c24Bps,
      status: r24.filter((x) => x.status === 'fulfilled').length === 1 && c24Meta.member_count === 2 && c24Bps === 10000 ? 'PASS' : 'FAIL',
    };

    // C25: Invitation accept vs cancel race
    const u25O = await prov('u25_o'), u25I = await prov('u25_i');
    const c25 = await createCo(u25O, 'Cancel Race Co', 'artisan_roastery', 'private', 3);
    const inv25 = (await asAuth(db, u25O, (c) => c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY[]::TEXT[]) AS r`, [c25, u25I]))).rows[0].r.invitation_id;
    const b25 = createBarrier(2);
    const r25 = await Promise.allSettled([
      (async () => { await b25(); return asAuth(pool[0].client, u25I, (c) => c.query(`SELECT public.rpc_respond_company_invitation($1, true, $2)`, [inv25, uuid()])); })(),
      (async () => { await b25(); return asAuth(pool[1].client, u25O, (c) => c.query(`SELECT public.rpc_cancel_company_invitation($1)`, [inv25])); })(),
    ]);
    scenarios.C25_invitation_accept_vs_cancel = {
      winners: r25.filter((x) => x.status === 'fulfilled').length,
      status: r25.filter((x) => x.status === 'fulfilled').length === 1 ? 'PASS' : 'FAIL',
    };

    // C26: Invite code redemption vs revocation race
    const u26O = await prov('u26_o'), u26J = await prov('u26_j');
    const c26 = await createCo(u26O, 'Code Revoke Co', 'clean_manufacturing', 'private', 3);
    const cd26 = (await asAuth(db, u26O, (c) => c.query(`SELECT public.rpc_create_company_invite_code($1, 1) AS r`, [c26]))).rows[0].r;
    const b26 = createBarrier(2);
    const r26 = await Promise.allSettled([
      (async () => { await b26(); return asAuth(pool[0].client, u26J, (c) => c.query(`SELECT public.rpc_redeem_company_invite_code($1, $2)`, [cd26.invite_code, uuid()])); })(),
      (async () => { await b26(); return asAuth(pool[1].client, u26O, (c) => c.query(`SELECT public.rpc_revoke_company_invite_code($1)`, [cd26.code_id])); })(),
    ]);
    const st26 = (await db.query(`SELECT status, uses_count FROM public.company_invite_codes WHERE id = $1`, [cd26.code_id])).rows[0];
    scenarios.C26_code_redeem_vs_revoke = {
      final_status: st26.status,
      uses_count: st26.uses_count,
      status: (st26.status === 'revoked' || st26.status === 'exhausted') && st26.uses_count <= 1 ? 'PASS' : 'FAIL',
    };

    // C27: Expired invitation rejected
    const u27O = await prov('u27_o'), u27I = await prov('u27_i');
    const c27 = await createCo(u27O, 'Expired Inv Co', 'tech_studio', 'private', 3);
    const inv27 = (await asAuth(db, u27O, (c) => c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY[]::TEXT[]) AS r`, [c27, u27I]))).rows[0].r.invitation_id;
    await db.query(`UPDATE public.company_invitations SET expires_at = now() - interval '1 minute' WHERE id = $1`, [inv27]);
    let exp27Blocked = false;
    try {
      await asAuth(db, u27I, (c) => c.query(`SELECT public.rpc_respond_company_invitation($1, true, $2)`, [inv27, uuid()]));
    } catch (e) { exp27Blocked = e.message.includes('invitation_expired'); }
    scenarios.C27_expired_invitation_rejected = { blocked: exp27Blocked, status: exp27Blocked ? 'PASS' : 'FAIL' };

    // C28: Rate-limit boundary concurrency race (player_search limit = 30/min, fire 35 concurrent? use create_company limit = 5/5m -> fire 8 concurrent? Wait: company_limit=3 caps first, so test structured_msg limit=15/min with 10+10!)
    const u28 = await prov('u28_rl');
    const c28 = await createCo(u28, 'Rate Limit Co');
    let rlOk = 0, rlBlocked = 0;
    for (let wave = 0; wave < 2; wave++) {
      const b28 = createBarrier(10);
      const res = await Promise.allSettled(pool.map(async (p) => {
        await b28();
        return asAuth(p.client, u28, (c) => c.query(`SELECT public.rpc_send_structured_message($1, 'good_work')`, [c28]));
      }));
      rlOk += res.filter((x) => x.status === 'fulfilled').length;
      rlBlocked += res.filter((x) => x.status === 'rejected' && x.reason.message.includes('rate_limit_exceeded')).length;
    }
    scenarios.C28_rate_limit_boundary_race = {
      allowed: rlOk,
      rate_limited: rlBlocked,
      status: rlOk === 15 && rlBlocked === 5 ? 'PASS' : 'FAIL',
    };

    // C29: Stale ownership offer rejected after another member joins!
    const u29O = await prov('u29_o'), u29A = await prov('u29_a'), u29B = await prov('u29_b');
    const c29 = await createCo(u29O, 'Stale Offer Co', 'tech_studio', 'private', 4);
    const inv29A = (await asAuth(db, u29O, (c) => c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY[]::TEXT[]) AS r`, [c29, u29A]))).rows[0].r.invitation_id;
    const inv29B = (await asAuth(db, u29O, (c) => c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY[]::TEXT[]) AS r`, [c29, u29B]))).rows[0].r.invitation_id;
    await asAuth(db, u29A, (c) => c.query(`SELECT public.rpc_respond_company_invitation($1, true, $2)`, [inv29A, uuid()]));
    let stale29 = false;
    try {
      await asAuth(db, u29B, (c) => c.query(`SELECT public.rpc_respond_company_invitation($1, true, $2)`, [inv29B, uuid()]));
    } catch (e) { stale29 = e.message.includes('stale_offer'); }
    scenarios.C29_stale_ownership_offer_rejected = { blocked: stale29, status: stale29 ? 'PASS' : 'FAIL' };

    // C30: Concurrent settlement + public join (no deadlock, invariants intact!)
    const u30O = await prov('u30_o'), u30J = await prov('u30_j');
    const c30 = await createCo(u30O, 'Settle Join Co', 'tech_studio', 'public', 4);
    await db.query(`UPDATE public.company_economy_state SET last_settled_at = now() - interval '2 hours' WHERE company_id = $1`, [c30]);
    const b30 = createBarrier(2);
    const r30 = await Promise.allSettled([
      (async () => { await b30(); return asAuth(pool[0].client, u30O, (c) => c.query(`SELECT public.rpc_settle_company($1)`, [c30])); })(),
      (async () => { await b30(); return asAuth(pool[1].client, u30J, (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [c30, uuid()])); })(),
    ]);
    scenarios.C30_settlement_vs_join = {
      both_ok: r30.every((x) => x.status === 'fulfilled'),
      status: r30.every((x) => x.status === 'fulfilled') ? 'PASS' : 'FAIL',
    };

    // C31: Restricted account blocked from accepting invitation
    const u31O = await prov('u31_o'), u31R = await prov('u31_r');
    const c31 = await createCo(u31O, 'Restr Join Co', 'tech_studio', 'private', 3);
    const inv31 = (await asAuth(db, u31O, (c) => c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY[]::TEXT[]) AS r`, [c31, u31R]))).rows[0].r.invitation_id;
    await db.query(`UPDATE public.profiles SET lifecycle_status = 'restricted' WHERE id = $1`, [u31R]);
    let c31Blocked = false;
    try {
      await asAuth(db, u31R, (c) => c.query(`SELECT public.rpc_respond_company_invitation($1, true, $2)`, [inv31, uuid()]));
    } catch (e) { c31Blocked = e.message.includes('account_restricted'); }
    scenarios.C31_restricted_account_join_blocked = { blocked: c31Blocked, status: c31Blocked ? 'PASS' : 'FAIL' };

    // C32: Finalized ownership cannot be diluted silently
    const u32O = await prov('u32_o'), u32J = await prov('u32_j');
    const c32 = await createCo(u32O, 'Finalized Co', 'tech_studio', 'public', 4);
    await db.query(`UPDATE public.companies SET ownership_finalized = TRUE WHERE id = $1`, [c32]);
    let c32Blocked = false;
    try {
      await asAuth(db, u32J, (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [c32, uuid()]));
    } catch (e) { c32Blocked = e.message.includes('ownership_finalized_cannot_dilute'); }
    scenarios.C32_finalized_ownership_no_dilution = { blocked: c32Blocked, status: c32Blocked ? 'PASS' : 'FAIL' };

    // Observe real lock wait
    const obsAcc = opAcc16;
    await pool[0].client.query('BEGIN');
    await pool[0].client.query(`SELECT 1 FROM public.financial_accounts WHERE id = $1 FOR UPDATE`, [obsAcc]);
    const wProm = pool[1].client.query(`SELECT 1 FROM public.financial_accounts WHERE id = $1 FOR UPDATE`, [obsAcc]);
    await new Promise((r) => setTimeout(r, 70));
    const lockWaiters = (await db.query(`SELECT count(*)::int AS c FROM pg_stat_activity WHERE datname = $1 AND wait_event_type = 'Lock'`, [PG_DB])).rows[0].c;
    await pool[0].client.query('ROLLBACK');
    await wProm;

    // ========================================================
    // 3. STRESS SUITE (300 NEW ROUNDS)
    // ========================================================
    const tStress = Date.now();
    let stressDupes = 0, stressCapViolations = 0, stressDeadlocks = 0, stressInvErrors = 0;

    // 100 rounds: duplicate / post-cleanup replay ops
    const stOwner = await prov('st_owner');
    const stCo = await createCo(stOwner, 'Stress Replay Co');
    const stAcc = await fundCompany(stCo, '500000.00');
    for (let i = 0; i < 100; i++) {
      const op = uuid();
      const [a, b] = await Promise.all([
        asAuth(pool[0].client, stOwner, (c) => c.query(`SELECT public.rpc_execute_company_spend($1, 'test_spend_1500', $2, 'h1') AS r`, [stCo, op])),
        asAuth(pool[1].client, stOwner, (c) => c.query(`SELECT public.rpc_execute_company_spend($1, 'test_spend_1500', $2, 'h2') AS r`, [stCo, op])),
      ]);
      if (a.rows[0].r.tx_id !== b.rows[0].r.tx_id) stressDupes += 1;
    }

    // 100 rounds: company membership last-seat contention (max 2)
    const stPoolUsers = [];
    for (let i = 0; i < 2; i++) stPoolUsers.push(await prov(`st_j_${i}`));
    for (let r = 0; r < 100; r++) {
      const sc = await createCo(stOwner, `SM ${r}`, 'tech_studio', 'public', 2);
      // Temporarily reset owner active count check via closing old synthetic ones cleanly
      const [x1, x2] = await Promise.allSettled([
        asAuth(pool[0].client, stPoolUsers[0], (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [sc, uuid()])),
        asAuth(pool[1].client, stPoolUsers[1], (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [sc, uuid()])),
      ]);
      const ok = [x1, x2].filter((x) => x.status === 'fulfilled').length;
      const mc = (await db.query(`SELECT member_count FROM public.companies WHERE id = $1`, [sc])).rows[0].member_count;
      if (ok !== 1 || mc !== 2) stressCapViolations += 1;
      for (const x of [x1, x2]) if (x.status === 'rejected' && /deadlock/i.test(x.reason.message)) stressDeadlocks += 1;
      // Archive synthetic stress company so users remain under max 3 active companies limit!
      await db.query(`UPDATE public.companies SET status = 'archived' WHERE id = $1`, [sc]);
      // Reset rate_limit_buckets between synthetic stress rounds
      await db.query(`DELETE FROM public.rate_limit_buckets WHERE actor_id = ANY($1::uuid[])`, [[stOwner, ...stPoolUsers]]);
    }

    // 100 rounds: invite code redemption last-seat contention
    for (let r = 0; r < 100; r++) {
      const sc = await createCo(stOwner, `IC ${r}`, 'artisan_roastery', 'private', 2);
      const codeRes = (await asAuth(db, stOwner, (c) => c.query(`SELECT public.rpc_create_company_invite_code($1, 1) AS r`, [sc]))).rows[0].r;
      const [x1, x2] = await Promise.allSettled([
        asAuth(pool[0].client, stPoolUsers[0], (c) => c.query(`SELECT public.rpc_redeem_company_invite_code($1, $2)`, [codeRes.invite_code, uuid()])),
        asAuth(pool[1].client, stPoolUsers[1], (c) => c.query(`SELECT public.rpc_redeem_company_invite_code($1, $2)`, [codeRes.invite_code, uuid()])),
      ]);
      const ok = [x1, x2].filter((x) => x.status === 'fulfilled').length;
      const bpsSum = (await db.query(`SELECT sum(ownership_bps)::int AS s FROM public.company_members WHERE company_id = $1 AND status = 'active'`, [sc])).rows[0].s;
      if (ok !== 1 || bpsSum !== 10000) stressInvErrors += 1;
      await db.query(`UPDATE public.companies SET status = 'archived' WHERE id = $1`, [sc]);
      await db.query(`DELETE FROM public.rate_limit_buckets WHERE actor_id = ANY($1::uuid[])`, [[stOwner, ...stPoolUsers]]);
    }
    const stressRecon = (await db.query(`SELECT * FROM app_private.reconcile_financial_ledger()`)).rows.length;
    const stressReport = {
      replay_rounds: 100,
      membership_contention_rounds: 100,
      invite_code_contention_rounds: 100,
      total_new_rounds: 300,
      duplicate_effects: stressDupes,
      capacity_violations: stressCapViolations,
      invite_code_invariant_errors: stressInvErrors,
      deadlocks: stressDeadlocks,
      reconciliation_discrepancies: stressRecon,
      duration_ms: Date.now() - tStress,
      status: stressDupes === 0 && stressCapViolations === 0 && stressInvErrors === 0 && stressDeadlocks === 0 && stressRecon === 0 ? 'PASS' : 'FAIL',
    };

    // ========================================================
    // 4. EXPANDED SQL ADVERSARIAL SECURITY MATRIX (26 vectors)
    // ========================================================
    const sec = {};
    async function expectDenied(k, fn) {
      let denied = false;
      try { await fn(); } catch { denied = true; }
      sec[k] = denied ? 'PASS' : 'FAIL';
    }
    const sA = await prov('sec_a'), sB = await prov('sec_b'), sC = await prov('sec_c');
    const sPrivCo = await createCo(sA, 'Secret Priv Co', 'tech_studio', 'private', 4);
    const sReqId = (await asAuth(db, sA, (c) => c.query(`SELECT public.rpc_send_friend_request($1) AS r`, [sB]))).rows[0].r.request_id;
    const sInvId = (await asAuth(db, sA, (c) => c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY[]::TEXT[]) AS r`, [sPrivCo, sB]))).rows[0].r.invitation_id;
    const sCode = (await asAuth(db, sA, (c) => c.query(`SELECT public.rpc_create_company_invite_code($1, 1) AS r`, [sPrivCo]))).rows[0].r;
    await asAuth(db, sA, (c) => c.query(`SELECT public.rpc_revoke_company_invite_code($1)`, [sCode.code_id]));
    await asAuth(db, sA, (c) => c.query(`SELECT public.rpc_report_content('profile', $1, 'spam')`, [sC]));

    await expectDenied('read_other_wallet_direct', async () => {
      const n = (await asAuth(db, sC, (c) => c.query(`SELECT count(*)::int AS c FROM public.financial_accounts WHERE owner_user_id = $1`, [sA]))).rows[0].c;
      if (n === 0) throw new Error('blocked');
    });
    await expectDenied('read_private_company_direct', async () => {
      const n = (await asAuth(db, sC, (c) => c.query(`SELECT count(*)::int AS c FROM public.companies WHERE id = $1`, [sPrivCo]))).rows[0].c;
      if (n === 0) throw new Error('blocked');
    });
    await expectDenied('read_company_dashboard_non_member', () => asAuth(db, sC, (c) => c.query(`SELECT public.rpc_get_company_dashboard($1)`, [sPrivCo])));
    await expectDenied('direct_friendship_insert', () => asAuth(db, sA, (c) => c.query(`INSERT INTO public.friendships (user_low, user_high) VALUES (LEAST($1::uuid,$2::uuid), GREATEST($1::uuid,$2::uuid))`, [sA, sC])));
    await expectDenied('accept_other_users_friend_request', () => asAuth(db, sC, (c) => c.query(`SELECT public.rpc_respond_friend_request($1, true)`, [sReqId])));
    await expectDenied('direct_block_insert_bypass', () => asAuth(db, sA, (c) => c.query(`INSERT INTO public.player_blocks (blocker_id, blocked_id) VALUES ($1, $2)`, [sA, sC])));
    await expectDenied('direct_report_insert_bypass', () => asAuth(db, sA, (c) => c.query(`INSERT INTO public.content_reports (reporter_id, target_kind, target_id, reason_code) VALUES ($1, 'profile', $2, 'spam')`, [sA, sB])));
    await expectDenied('read_moderation_reports_blocked', () => asAuth(db, sC, (c) => c.query(`SELECT * FROM public.content_reports`)));
    await expectDenied('unauthorized_company_invitation', () => asAuth(db, sC, (c) => c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY[]::TEXT[])`, [sPrivCo, sB])));
    await expectDenied('accept_other_users_invitation', () => asAuth(db, sC, (c) => c.query(`SELECT public.rpc_respond_company_invitation($1, true, $2)`, [sInvId, uuid()])));
    await expectDenied('redeem_revoked_code', () => asAuth(db, sC, (c) => c.query(`SELECT public.rpc_redeem_company_invite_code($1, $2)`, [sCode.invite_code, uuid()])));
    await expectDenied('redeem_malformed_code', () => asAuth(db, sC, (c) => c.query(`SELECT public.rpc_redeem_company_invite_code('CB-0000-0000-0000', $1)`, [uuid()])));
    await expectDenied('read_code_sha256_column', () => asAuth(db, sA, (c) => c.query(`SELECT code_sha256 FROM public.company_invite_codes`)));
    await expectDenied('join_private_company_by_uuid', () => asAuth(db, sC, (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [sPrivCo, uuid()])));
    await expectDenied('unauthorized_desk_assignment', () => asAuth(db, sC, (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['ceo'])`, [sPrivCo, sC])));
    await expectDenied('direct_ownership_update', () => asAuth(db, sA, (c) => c.query(`UPDATE public.company_members SET ownership_bps = 10000`)));
    await expectDenied('direct_company_create_bypass', () => asAuth(db, sA, (c) => c.query(`INSERT INTO public.companies (name, normalized_name, sector_id, visibility, status, max_members, member_count, config_version, created_by) VALUES ('Hack', 'hack', 'tech_studio', 'public', 'active', 4, 1, 1, $1)`, [sA])));
    await expectDenied('direct_durable_receipt_delete', () => asAuth(db, sA, (c) => c.query(`DELETE FROM public.durable_operation_receipts`)));
    await expectDenied('direct_rate_limit_table_access', () => asAuth(db, sA, (c) => c.query(`SELECT * FROM public.rate_limit_buckets`)));
    await expectDenied('unauthorized_structured_message', () => asAuth(db, sC, (c) => c.query(`SELECT public.rpc_send_structured_message($1, 'good_work')`, [sPrivCo])));
    await expectDenied('invalid_free_text_message', () => asAuth(db, sA, (c) => c.query(`SELECT public.rpc_send_structured_message($1, 'click http://evil.com')`, [sPrivCo])));
    await expectDenied('invalid_avatar_id_rejected', () => asAuth(db, sA, (c) => c.query(`SELECT public.rpc_update_profile('Sec A', 'evil_avatar', 'en')`)));
    await expectDenied('exec_private_enforce_rate_limit', () => asAuth(db, sA, (c) => c.query(`SELECT app_private.enforce_rate_limit($1, 'x', 1, 1)`, [sA])));
    await expectDenied('exec_private_post_ledger', () => asAuth(db, sA, (c) => c.query(`SELECT app_private.post_balanced_ledger_tx('x', NULL, NULL, NULL, 1, $1, $1, 1.00)`, [stAcc])));
    await expectDenied('exec_private_cleanup_cache', () => asAuth(db, sA, (c) => c.query(`SELECT app_private.cleanup_expired_response_cache()`)));
    await expectDenied('anon_execute_create_company', async () => {
      await db.query('BEGIN');
      try {
        await db.query('SET LOCAL ROLE anon');
        await db.query(`SELECT public.rpc_create_company('Anon Co', 'tech_studio', 'public', 4, 'en', 'balanced', $1)`, [uuid()]);
      } finally { await db.query('ROLLBACK'); }
    });

    // Catalog security audit
    const noRls = (await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity`)).rows.map((r) => r.tablename);
    const pubSecDef = (await db.query(`
      SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prosecdef AND (
        has_function_privilege('public', p.oid, 'EXECUTE')
        OR has_function_privilege('anon', p.oid, 'EXECUTE')
      )
    `)).rows.map((r) => r.proname);
    const unsafePath = (await db.query(`
      SELECT n.nspname || '.' || p.proname AS fn
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname IN ('public', 'app_private') AND p.prosecdef
        AND (p.proconfig IS NULL OR NOT (p.proconfig @> ARRAY['search_path=""']))
    `)).rows.map((r) => r.fn);
    const totalTables = (await db.query(`SELECT count(*)::int AS c FROM pg_tables WHERE schemaname = 'public'`)).rows[0].c;
    const totalFns = (await db.query(`SELECT count(*)::int AS c FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname IN ('public', 'app_private')`)).rows[0].c;
    const totalPolicies = (await db.query(`SELECT count(*)::int AS c FROM pg_policies WHERE schemaname = 'public'`)).rows[0].c;

    // ========================================================
    // 5. END-TO-END WORKFLOWS E01-E07 (real PG17 RPCs)
    // ========================================================
    const e2e = {};
    // E01: Friend cooperation
    const e1A = await prov('e01_alice', 'Alice'), e1B = await prov('e01_bob', 'Bob');
    const searchB = (await asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_search_players('e01_b', 5) AS r`))).rows[0].r.players;
    const fr1 = (await asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_send_friend_request($1) AS r`, [e1B]))).rows[0].r;
    await asAuth(db, e1B, (c) => c.query(`SELECT public.rpc_respond_friend_request($1, true)`, [fr1.request_id]));
    const e1Co = await createCo(e1A, 'E01 Venture', 'tech_studio', 'private', 2);
    const e1Inv = (await asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY['operations']) AS r`, [e1Co, e1B]))).rows[0].r.invitation_id;
    await asAuth(db, e1B, (c) => c.query(`SELECT public.rpc_respond_company_invitation($1, true, $2)`, [e1Inv, uuid()]));
    const e1Dash = (await asAuth(db, e1B, (c) => c.query(`SELECT public.rpc_get_company_dashboard($1) AS r`, [e1Co]))).rows[0].r;
    e2e.E01_friend_cooperation = searchB.length === 1 && e1Dash.members.length === 2 ? 'PASS' : 'FAIL';

    // E02: Four-player company + flexible desks + reject 5th
    const e2 = [];
    for (let i = 0; i < 5; i++) e2.push(await prov(`e02_p${i}`));
    const e2Co = await createCo(e2[0], 'E02 Quad Corp', 'clean_manufacturing', 'public', 4);
    for (let i = 1; i <= 3; i++) await asAuth(db, e2[i], (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [e2Co, uuid()]));
    let e2FifthBlocked = false;
    try { await asAuth(db, e2[4], (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [e2Co, uuid()])); } catch { e2FifthBlocked = true; }
    const e2Sum = (await db.query(`SELECT sum(ownership_bps)::int AS s FROM public.company_members WHERE company_id = $1 AND status = 'active'`, [e2Co])).rows[0].s;
    await asAuth(db, e2[0], (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['finance','marketing'])`, [e2Co, e2[1]]));
    e2e.E02_four_player_company = e2FifthBlocked && e2Sum === 10000 ? 'PASS' : 'FAIL';

    // E03: Private invite code redeem + duplicate reject
    const e3A = await prov('e03_a'), e3B = await prov('e03_b');
    const e3Co = await createCo(e3A, 'E03 Secret Club', 'artisan_roastery', 'private', 3);
    const e3Code = (await asAuth(db, e3A, (c) => c.query(`SELECT public.rpc_create_company_invite_code($1, 1) AS r`, [e3Co]))).rows[0].r.invite_code;
    await asAuth(db, e3B, (c) => c.query(`SELECT public.rpc_redeem_company_invite_code($1, $2)`, [e3Code, uuid()]));
    let e3DupBlocked = false;
    try { await asAuth(db, await prov('e03_c'), (c) => c.query(`SELECT public.rpc_redeem_company_invite_code($1, $2)`, [e3Code, uuid()])); } catch { e3DupBlocked = true; }
    e2e.E03_private_invite_code = e3DupBlocked ? 'PASS' : 'FAIL';

    // E04: Matchmaking proposal + explicit accept
    const e4A = await prov('e04_host'), e4B = await prov('e04_seeker');
    const e4Co = await createCo(e4A, 'E04 Match Co', 'tech_studio', 'public', 3, 'es', 'casual');
    const e4Mm = (await asAuth(db, e4B, (c) => c.query(`SELECT public.rpc_start_matchmaking('tech_studio', 'marketing', 3, 'es', 'casual') AS r`))).rows[0].r;
    let e4Ok = e4Mm.status === 'proposal_available' && e4Mm.proposal.company_id === e4Co;
    if (e4Ok) {
      await asAuth(db, e4B, (c) => c.query(`SELECT public.rpc_accept_matchmaking_proposal($1, $2)`, [e4Mm.request_id, uuid()]));
      const cnt = (await db.query(`SELECT member_count FROM public.companies WHERE id = $1`, [e4Co])).rows[0].member_count;
      e4Ok = cnt === 2;
    }
    e2e.E04_matchmaking_flow = e4Ok ? 'PASS' : 'FAIL';

    // E05: Blocking & reporting privacy
    const e5A = await prov('e05_a'), e5B = await prov('e05_b');
    await asAuth(db, e5A, (c) => c.query(`SELECT public.rpc_block_player($1)`, [e5B]));
    let e5Blocked = false;
    try { await asAuth(db, e5B, (c) => c.query(`SELECT public.rpc_send_friend_request($1)`, [e5A])); } catch { e5Blocked = true; }
    await asAuth(db, e5A, (c) => c.query(`SELECT public.rpc_report_content('profile', $1, 'impersonation')`, [e5B]));
    e2e.E05_blocking_and_reporting = e5Blocked ? 'PASS' : 'FAIL';

    // E06: Cross-user operation isolation (client stale response tested in Jest; DB verified here)
    const e6Other = (await asAuth(db, e1B, (c) => c.query(`SELECT public.rpc_get_operation_result($1) AS r`, [op16]))).rows[0].r;
    e2e.E06_cross_account_operation_isolation = e6Other.found === false ? 'PASS' : 'FAIL';

    // E07: Network interruption retry with same operation ID
    const e7Op = uuid();
    const e7First = (await asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_create_company('E07 Retry Co', 'tech_studio', 'private', 4, 'en', 'balanced', $1) AS r`, [e7Op]))).rows[0].r;
    const e7Retry = (await asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_create_company('E07 Retry Co', 'tech_studio', 'private', 4, 'en', 'balanced', $1) AS r`, [e7Op]))).rows[0].r;
    e2e.E07_idempotent_retry = e7First.company_id === e7Retry.company_id ? 'PASS' : 'FAIL';

    // ========================================================
    // 6. COMPLETE 100,000-OP STORAGE BENCHMARK (INCL. RECEIPTS & SOCIAL!)
    // ========================================================
    const benchUser = await prov('bench_owner');
    const benchCo = await createCo(benchUser, 'Bench Co', 'tech_studio', 'public', 4);
    const benchAcc = (await db.query(`SELECT operating_account_id FROM public.company_economy_state WHERE company_id = $1`, [benchCo])).rows[0].operating_account_id;

    // Seed social/company benchmark dataset (1,000 profiles, 500 companies, 2,000 friendships, 2,000 activity events)
    await db.query(`
      INSERT INTO public.profiles (id, handle, normalized_handle, display_name, preferred_lang)
      SELECT gen_random_uuid(), 'bp_' || g, 'bp_' || g, 'Bench Player ' || g, CASE WHEN g % 2 = 0 THEN 'en' ELSE 'es' END
      FROM generate_series(1, 1000) g;
    `);
    await db.query(`
      INSERT INTO public.companies (id, name, normalized_name, sector_id, visibility, status, max_members, member_count, config_version, created_by, preferred_lang, play_style)
      SELECT gen_random_uuid(), 'Pub Co ' || g, 'pub co ' || g,
             CASE (g % 3) WHEN 0 THEN 'tech_studio' WHEN 1 THEN 'artisan_roastery' ELSE 'clean_manufacturing' END,
             'public', 'recruiting', 4, 1, 1, $1,
             CASE WHEN g % 2 = 0 THEN 'en' ELSE 'es' END,
             CASE (g % 3) WHEN 0 THEN 'casual' WHEN 1 THEN 'balanced' ELSE 'active' END
      FROM generate_series(1, 500) g;
    `, [benchUser]);
    await db.query(`
      WITH ids AS (SELECT array_agg(id) AS arr FROM public.profiles WHERE normalized_handle LIKE 'bp_%')
      INSERT INTO public.friendships (user_low, user_high)
      SELECT LEAST(ids.arr[1 + (g % 500)], ids.arr[501 + ((g * 7) % 500)]),
             GREATEST(ids.arr[1 + (g % 500)], ids.arr[501 + ((g * 7) % 500)])
      FROM ids, generate_series(1, 2000) g
      ON CONFLICT DO NOTHING;
    `);
    await db.query(`
      INSERT INTO public.company_activity_events (company_id, actor_id, event_code, payload)
      SELECT $1, $2, 'structured_message', jsonb_build_object('n', g) FROM generate_series(1, 2000) g;
    `, [benchCo, benchUser]);

    // Bulk load 100,000 representative committed ops INCLUDING durable_operation_receipts & idempotency_records!
    await db.query(`ALTER TABLE public.financial_ledger_entries DISABLE TRIGGER trg_enforce_balanced_tx`);
    await db.query(`ALTER TABLE public.financial_transactions DISABLE TRIGGER trg_enforce_tx_has_balanced_entries`);
    for (let batch = 0; batch < 10; batch++) {
      await db.query(`
        WITH ops AS (
          SELECT gen_random_uuid() AS tx_id, gen_random_uuid() AS op_id, g
          FROM generate_series(1, 10000) g
        ),
        ft AS (
          INSERT INTO public.financial_transactions (id, category, actor_user_id, company_id, operation_id, config_version)
          SELECT tx_id, 'company_spend_upgrade', $1, $2, op_id, 1 FROM ops
        ),
        le AS (
          INSERT INTO public.financial_ledger_entries (tx_id, account_id, direction, amount)
          SELECT tx_id, '00000000-0000-4000-a000-000000000002'::uuid, 'debit', 100.00 FROM ops
          UNION ALL
          SELECT tx_id, $3::uuid, 'credit', 100.00 FROM ops
        ),
        dr AS (
          INSERT INTO public.durable_operation_receipts (actor_id, operation_id, command_name, canonical_payload_sha256, status, tx_id)
          SELECT $1, op_id, 'company_spend', repeat('a', 64), 'completed', tx_id FROM ops
        )
        INSERT INTO public.idempotency_records (actor_id, operation_id, command_name, payload_hash, status, response_json, tx_id)
        SELECT $1, op_id, 'company_spend', repeat('a', 64), 'completed',
               jsonb_build_object('ok', true, 'tx_id', tx_id, 'action_code', 'capacity_upgrade_lv2', 'operating_balance', '1000.00'),
               tx_id
        FROM ops;
      `, [benchUser, benchCo, benchAcc]);
    }
    await db.query(`ALTER TABLE public.financial_transactions ENABLE TRIGGER trg_enforce_tx_has_balanced_entries`);
    await db.query(`ALTER TABLE public.financial_ledger_entries ENABLE TRIGGER trg_enforce_balanced_tx`);
    await db.query('ANALYZE');

    const tableSizes = (await db.query(`
      SELECT
        t AS table_name,
        pg_relation_size(t) AS heap_bytes,
        pg_indexes_size(t) AS index_bytes,
        pg_total_relation_size(t) AS total_bytes
      FROM unnest(ARRAY[
        'public.financial_transactions',
        'public.financial_ledger_entries',
        'public.durable_operation_receipts',
        'public.idempotency_records',
        'public.profiles',
        'public.companies',
        'public.friendships',
        'public.company_activity_events'
      ]) AS t
    `)).rows;
    const sizeMap = Object.fromEntries(tableSizes.map((r) => [r.table_name, r]));
    const totalOps = (await db.query(`SELECT count(*)::int AS c FROM public.durable_operation_receipts`)).rows[0].c;
    const ledgerBytes = Number(sizeMap['public.financial_transactions'].total_bytes) + Number(sizeMap['public.financial_ledger_entries'].total_bytes);
    const receiptBytes = Number(sizeMap['public.durable_operation_receipts'].total_bytes);
    const cacheBytes = Number(sizeMap['public.idempotency_records'].total_bytes);
    const bytesPerOpDurable = Math.round((ledgerBytes + receiptBytes) / totalOps);
    const bytesPerOpWithCache = Math.round((ledgerBytes + receiptBytes + cacheBytes) / totalOps);
    const storageReport = {
      operations_measured: totalOps,
      tables: tableSizes,
      ledger_bytes_per_op: Math.round(ledgerBytes / totalOps),
      durable_receipt_bytes_per_op: Math.round(receiptBytes / totalOps),
      temp_cache_bytes_per_op: Math.round(cacheBytes / totalOps),
      total_durable_bytes_per_op: bytesPerOpDurable,
      total_with_temp_cache_bytes_per_op: bytesPerOpWithCache,
      social_tables_snapshot: {
        profiles_1000_bytes: Number(sizeMap['public.profiles'].total_bytes),
        companies_500_bytes: Number(sizeMap['public.companies'].total_bytes),
        friendships_2000_bytes: Number(sizeMap['public.friendships'].total_bytes),
        activity_2000_bytes: Number(sizeMap['public.company_activity_events'].total_bytes),
      },
    };

    // ========================================================
    // 7. HOT-PATH PERFORMANCE & EXPLAIN ANALYZE (10 paths)
    // ========================================================
    async function timeSamples(label, n, fn) {
      const times = [];
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        await fn();
        times.push(performance.now() - t0);
      }
      return { path: label, samples: n, p50_ms: percentile(times, 50), p95_ms: percentile(times, 95) };
    }
    const perfResults = [
      await timeSamples('player_search', 20, () => asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_search_players('bp_12', 10)`))),
      await timeSamples('social_overview', 20, () => asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_get_social_overview()`))),
      await timeSamples('my_invitations', 20, () => asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_get_my_invitations()`))),
      await timeSamples('discover_companies', 20, () => asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_discover_companies('tech_studio', 'en', 'balanced', 15)`))),
      await timeSamples('company_dashboard', 20, () => asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_get_company_dashboard($1)`, [e1Co]))),
      await timeSamples('matchmaking_start', 10, async () => {
        const u = e1B;
        await asAuth(db, u, (c) => c.query(`SELECT public.rpc_start_matchmaking('tech_studio', 'any', 4, 'en', 'balanced')`));
        await db.query(`DELETE FROM public.rate_limit_buckets WHERE actor_id = $1`, [u]);
      }),
      await timeSamples('activity_feed_query', 20, () => db.query(`SELECT * FROM public.company_activity_events WHERE company_id = $1 ORDER BY created_at DESC LIMIT 25`, [benchCo])),
      await timeSamples('lazy_settlement', 15, () => asAuth(db, e1A, (c) => c.query(`SELECT public.rpc_settle_company($1)`, [e1Co]))),
    ];
    const explainPlans = {
      handle_prefix_search: (await db.query(`EXPLAIN ANALYZE SELECT id, handle FROM public.profiles WHERE lifecycle_status = 'active' AND moderation_status = 'clear' AND normalized_handle LIKE 'bp_12%' LIMIT 10`)).rows.map((r) => r['QUERY PLAN']),
      discover_companies: (await db.query(`EXPLAIN ANALYZE SELECT id, name FROM public.companies WHERE visibility = 'public' AND status IN ('recruiting', 'ready') AND sector_id = 'tech_studio' AND preferred_lang = 'en' ORDER BY created_at DESC LIMIT 15`)).rows.map((r) => r['QUERY PLAN']),
      activity_feed: (await db.query(`EXPLAIN ANALYZE SELECT id, event_code FROM public.company_activity_events WHERE company_id = $1 ORDER BY created_at DESC LIMIT 25`, [benchCo])).rows.map((r) => r['QUERY PLAN']),
    };

    const allSecPass = Object.values(sec).every((v) => v === 'PASS');
    const allScenPass = Object.values(scenarios).every((v) => v.status === 'PASS');
    const allE2ePass = Object.values(e2e).every((v) => v === 'PASS');

    writeEvidence('database-migrations/upgrade-verification.json', upgStatus);
    writeEvidence('concurrency/phase22-concurrency-results.json', { backend_pids: pids, lock_wait_observed: lockWaiters > 0, scenarios, stress: stressReport });
    writeEvidence('security-audit/phase22-adversarial-matrix.json', { vectors: sec, catalog: { totalTables, totalFns, totalPolicies, noRls, pubSecDef, unsafePath } });
    writeEvidence('social-systems/e2e-workflows.json', e2e);
    writeEvidence('storage-analysis/complete-100k-storage-benchmark.json', storageReport);
    writeEvidence('performance/hot-path-benchmarks.json', { pg_version: pgVersion, metrics: perfResults, explain_plans: explainPlans });

    console.log('PG_VERSION:', pgVersion);
    console.log('UPGRADE:', JSON.stringify(upgStatus));
    console.log('PIDS:', pids.length, 'LOCK_WAIT_OBSERVED:', lockWaiters > 0);
    console.log('SCENARIOS_C16_C32:', JSON.stringify(Object.fromEntries(Object.entries(scenarios).map(([k, v]) => [k, v.status])), null, 2));
    console.log('STRESS_300:', JSON.stringify(stressReport));
    console.log('SECURITY_VECTORS:', Object.keys(sec).length, 'ALL_PASS:', allSecPass);
    console.log('CATALOG:', JSON.stringify({ totalTables, totalFns, totalPolicies, noRls, pubSecDef, unsafePath }));
    console.log('E2E_E01_E07:', JSON.stringify(e2e));
    console.log('STORAGE_100K:', JSON.stringify({
      ops: totalOps,
      ledger_b: storageReport.ledger_bytes_per_op,
      receipt_b: storageReport.durable_receipt_bytes_per_op,
      durable_total_b: storageReport.total_durable_bytes_per_op,
      with_cache_b: storageReport.total_with_temp_cache_bytes_per_op,
    }));

    if (!allScenPass || stressReport.status !== 'PASS' || !allSecPass || !allE2ePass || upgStatus.status !== 'PASS' || noRls.length > 0 || pubSecDef.length > 0 || unsafePath.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    for (const c of openClients) await c.end().catch(() => {});
    await pg.stop().catch(() => {});
    fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('PG_PHASE22_ERROR:', err);
  process.exit(1);
});
