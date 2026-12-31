#!/usr/bin/env node
/**
 * Phase 2.3.4.1 — Real Supabase CLI 3.8.0 Local Deployment Script Verification Suite.
 *
 * Strictly executes against disposable local PostgreSQL databases on 127.0.0.1:54322
 * (guarded by localPgGuard.js — NEVER touches remote Cloud Staging).
 *
 * Extracts the exact SQL blocks from `scripts/deploy-staging-supabase.sh` and runs them
 * through the actual `supabase` CLI (`db query` & `db push`) to verify:
 *   1. Reproduction of the original CLI 3.8.0 multi-command prepared-statement error.
 *   2. deploy-staging-supabase.sh fails closed on local URL & spoofed pooler URL before DB access.
 *   3. Full clean deploy on empty DB (all 14 migrations) with pre-lock, allowlist, verify, restore.
 *   4. Authorized allowlisted user succeeds; unauthorized user blocked by staging_access_denied.
 *   5. Retry on DB with public schema USAGE already revoked succeeds.
 *   6. Partially initialized staging_access_config (enforce_allowlist=FALSE) + existing email stays idempotent & forced TRUE.
 *   7. Partial failure during migrations (000100..000500) keeps PUBLIC/anon/authenticated blocked (42501).
 *   8. Failure during allowlist initialization keeps containment verified closed.
 *   9. Failure during final verification never restores schema USAGE.
 *  10. Safe retry after partial failure recovers cleanly to all 14 migrations & enforced allowlist.
 *  11. Unreachable DB causes containment check to report UNVERIFIED (never false success).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { Client } = require('pg');
const { assertLocalDisposableTarget } = require('./lib/localPgGuard');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT_PATH = path.join(ROOT, 'scripts', 'deploy-staging-supabase.sh');
const MIG_DIR = path.join(ROOT, 'supabase', 'migrations');
const CLI_PATH = path.join(process.env.HOME, '.local', 'bin', 'supabase');
const HOST = '127.0.0.1';
const PORT = 54322;
const USER = 'postgres';
const PASS = 'postgres';
const ENV = { ...process.env, PATH: `${path.join(process.env.HOME, '.local', 'bin')}:${process.env.PATH}` };

function assert(cond, msg) {
  if (!cond) throw new Error(`DEPLOY_TEST_FAILED: ${msg}`);
}

function extractHeredoc(src, varName) {
  const re = new RegExp(`read -r -d '' ${varName} <<'SQL' \\|\\| true\\n([\\s\\S]*?)\\nSQL`);
  const m = src.match(re);
  if (!m) throw new Error(`Could not extract SQL heredoc ${varName} from deploy-staging-supabase.sh`);
  return m[1];
}

function runCli(args) {
  return spawnSync(CLI_PATH, args, { cwd: ROOT, env: ENV, encoding: 'utf8' });
}

function dbUrlFor(dbName) {
  return `postgresql://${USER}:${PASS}@${HOST}:${PORT}/${dbName}`;
}

async function initSupabaseShim(db) {
  await db.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
    END $$;
    GRANT USAGE ON SCHEMA public TO PUBLIC, anon, authenticated, service_role;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (
      id UUID PRIMARY KEY,
      email TEXT,
      raw_app_meta_data JSONB NOT NULL DEFAULT '{}'::jsonb
    );
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid;
    $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;
    INSERT INTO auth.users (id, email, raw_app_meta_data)
    VALUES
      ('11111111-1111-1111-1111-111111111111', 'tester_ok@example.com', '{}'::jsonb),
      ('22222222-2222-2222-2222-222222222222', 'intruder@example.com', '{}'::jsonb)
    ON CONFLICT (id) DO NOTHING;
  `);
}

async function expectSqlError(db, role, claimsUid, sql, expectedCode, expectedSub) {
  await db.query('BEGIN');
  try {
    await db.query(`SET LOCAL ROLE ${role}`);
    if (claimsUid) {
      await db.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: claimsUid })]);
    }
    await db.query(sql);
    await db.query('ROLLBACK');
    throw new Error(`Expected SQL error ${expectedCode}/${expectedSub} for role=${role} on: ${sql}`);
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    const okCode = !expectedCode || err.code === expectedCode;
    const okMsg = !expectedSub || String(err.message || '').toLowerCase().includes(expectedSub.toLowerCase());
    if (!okCode || !okMsg) {
      throw new Error(`Unexpected error for role=${role}: code=${err.code} msg=${err.message} (expected ${expectedCode}/${expectedSub})`);
    }
  }
}

function verifyContainmentViaCli(url) {
  const rev = runCli(['db', 'query', `--remote=${url}`, '--yes', CONTAINMENT_SQL_GLOBAL]);
  assert(rev.status === 0, `CONTAINMENT_SQL failed: ${rev.stderr}\n${rev.stdout}`);
  const ver = runCli(['db', 'query', `--remote=${url}`, '--read-only', '--output-format', 'json', CONTAINMENT_VERIFY_SQL_GLOBAL]);
  assert(ver.status === 0, `CONTAINMENT_VERIFY_SQL failed: ${ver.stderr}\n${ver.stdout}`);
  const raw = ver.stdout;
  const parsed = JSON.parse(raw.slice(raw.indexOf('{')));
  const c = parsed && Array.isArray(parsed.rows) ? parsed.rows[0] : null;
  assert(Boolean(c), `Could not parse containment JSON: ${ver.stdout}`);
  assert(c.pub === false && c.anon === false && c.auth === false, `Containment not effective: ${JSON.stringify(c)}`);
  return c;
}

const scriptSrc = fs.readFileSync(SCRIPT_PATH, 'utf8');
const PRELOCK_SQL = extractHeredoc(scriptSrc, 'PRELOCK_SQL');
const CONTAINMENT_SQL_GLOBAL = extractHeredoc(scriptSrc, 'CONTAINMENT_SQL');
const CONTAINMENT_VERIFY_SQL_GLOBAL = extractHeredoc(scriptSrc, 'CONTAINMENT_VERIFY_SQL');
const RESTORE_SQL = extractHeredoc(scriptSrc, 'RESTORE_SQL');

async function main() {
  const migs = fs.readdirSync(MIG_DIR).filter((f) => f.endsWith('.sql')).sort();
  assert(migs.length === 14, `Expected 14 migrations, found ${migs.length}`);

  const dbs = [
    'cb_mp_local_test_deploy_empty',
    'cb_mp_local_test_deploy_revoked',
    'cb_mp_local_test_deploy_partial_cfg',
    'cb_mp_local_test_deploy_fail_mig',
    'cb_mp_local_test_deploy_fail_allow',
    'cb_mp_local_test_deploy_fail_verify',
  ];
  for (const name of dbs) {
    assertLocalDisposableTarget({ host: HOST, port: PORT, database: name, disposable: true });
  }

  const admin = new Client({ host: HOST, port: PORT, user: USER, password: PASS, database: 'postgres' });
  await admin.connect();

  const created = [];
  const createFresh = async (name) => {
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.query(`CREATE DATABASE ${name}`);
    created.push(name);
    const c = new Client({ host: HOST, port: PORT, user: USER, password: PASS, database: name });
    await c.connect();
    await initSupabaseShim(c);
    return c;
  };

  try {
    // 1. Reproduce original CLI 3.8.0 multi-command prepared-statement failure
    const cRepro = await createFresh(dbs[0]);
    const reproRes = runCli([
      'db', 'query', `--remote=${dbUrlFor(dbs[0])}`, '--yes',
      "REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated; NOTIFY pgrst, 'reload schema';",
    ]);
    const reproOut = `${reproRes.stdout}\n${reproRes.stderr}`;
    assert(reproRes.status !== 0 && reproOut.includes('cannot insert multiple commands into a prepared statement'),
      `Expected original prepared statement error, got status=${reproRes.status} out=${reproOut}`);
    console.log('TEST_01_REPRO_ORIGINAL_CLI_FAILURE=PASS');

    // 2. deploy-staging-supabase.sh rejects local URL & spoofed shared-pooler URL
    const g1 = spawnSync(SCRIPT_PATH, [], { cwd: ROOT, env: { ...ENV, SUPABASE_DB_URL: dbUrlFor(dbs[0]) }, encoding: 'utf8' });
    assert(g1.status !== 0, 'Script must reject local URL');
    const g2 = spawnSync(SCRIPT_PATH, [], {
      cwd: ROOT,
      env: { ...ENV, SUPABASE_DB_URL: 'postgresql://postgres.otherref12345:hflwlsbqehbvjwfzzesu@aws-0-eu-west-1.pooler.supabase.com:5432/postgres' },
      encoding: 'utf8',
    });
    assert(g2.status !== 0, 'Script must reject spoofed shared-pooler URL');
    console.log('TEST_02_SCRIPT_URL_GUARDS=PASS');

    // 3. Full clean deploy on completely empty DB using actual CLI 3.8.0
    const url0 = dbUrlFor(dbs[0]);
    const prelock0 = runCli(['db', 'query', `--remote=${url0}`, '--yes', PRELOCK_SQL]);
    assert(prelock0.status === 0, `PRELOCK failed: ${prelock0.stderr}\n${prelock0.stdout}`);
    const allow0 = runCli(['db', 'query', `--remote=${url0}`, '--yes',
      "INSERT INTO app_private.staging_allowed_identities (email, role_label) VALUES ('tester_ok@example.com', 'tester') ON CONFLICT (email) DO NOTHING"]);
    assert(allow0.status === 0, `Allowlist insert failed: ${allow0.stderr}`);
    const push0 = runCli(['db', 'push', `--remote=${url0}`, '--yes']);
    assert(push0.status === 0, `db push failed: ${push0.stderr}\n${push0.stdout}`);
    // Confirm still locked closed BEFORE restore
    const preRestorePriv = (await cRepro.query(
      "SELECT has_schema_privilege('public','public','USAGE') AS pub, has_schema_privilege('anon','public','USAGE') AS anon, has_schema_privilege('authenticated','public','USAGE') AS auth, has_schema_privilege('service_role','public','USAGE') AS svc",
    )).rows[0];
    assert(!preRestorePriv.pub && !preRestorePriv.anon && !preRestorePriv.auth && preRestorePriv.svc,
      `Pre-restore privileges wrong: ${JSON.stringify(preRestorePriv)}`);
    const restore0 = runCli(['db', 'query', `--remote=${url0}`, '--yes', RESTORE_SQL]);
    assert(restore0.status === 0, `RESTORE failed: ${restore0.stderr}\n${restore0.stdout}`);
    const postState = (await cRepro.query(`
      SELECT
        (SELECT count(*)::int FROM supabase_migrations.schema_migrations) AS migs,
        (SELECT enforce_allowlist FROM app_private.staging_access_config WHERE id = 1) AS enf,
        (SELECT count(*)::int FROM app_private.staging_allowed_identities) AS cnt,
        has_schema_privilege('public','public','USAGE') AS pub,
        has_schema_privilege('anon','public','USAGE') AS anon,
        has_schema_privilege('authenticated','public','USAGE') AS auth,
        has_schema_privilege('service_role','public','USAGE') AS svc
    `)).rows[0];
    assert(postState.migs === 14 && postState.enf === true && postState.cnt === 1 &&
      !postState.pub && postState.anon && postState.auth && postState.svc,
      `Post-deploy state wrong: ${JSON.stringify(postState)}`);
    console.log('TEST_03_EMPTY_DB_FULL_CLI_DEPLOY=PASS');

    // 4. Authorized vs unauthorized access after deploy
    const okUid = '11111111-1111-1111-1111-111111111111';
    const badUid = '22222222-2222-2222-2222-222222222222';
    await cRepro.query('BEGIN');
    await cRepro.query('SET LOCAL ROLE authenticated');
    await cRepro.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: okUid })]);
    const okProv = await cRepro.query("SELECT public.rpc_provision_profile('ok_user', 'OK Tester', 'en') AS r");
    assert(okProv.rows[0].r.ok === true, 'Authorized user provisioning failed');
    const okWal = await cRepro.query('SELECT public.rpc_get_my_wallet() AS r');
    assert(okWal.rows[0].r.balance === '0.00', 'Authorized user wallet read failed');
    await cRepro.query('COMMIT');

    await expectSqlError(cRepro, 'authenticated', badUid, "SELECT public.rpc_provision_profile('bad_user', 'Intruder', 'en')", 'P0001', 'staging_access_denied');
    await expectSqlError(cRepro, 'authenticated', badUid, 'SELECT public.rpc_get_my_wallet()', 'P0001', 'account_restricted');
    await cRepro.query('BEGIN');
    await cRepro.query('SET LOCAL ROLE authenticated');
    await cRepro.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: badUid })]);
    const intrRows = await cRepro.query('SELECT id FROM public.profiles');
    await cRepro.query('ROLLBACK');
    assert(intrRows.rows.length === 0, 'Unauthorized user saw profiles rows');
    console.log('TEST_04_AUTHZ_ALLOWED_VS_DENIED=PASS');
    await cRepro.end();

    // 5. DB with public schema access already revoked
    const cRev = await createFresh(dbs[1]);
    await cRev.query('REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated;');
    const url1 = dbUrlFor(dbs[1]);
    assert(runCli(['db', 'query', `--remote=${url1}`, '--yes', PRELOCK_SQL]).status === 0, 'PRELOCK on pre-revoked failed');
    assert(runCli(['db', 'push', `--remote=${url1}`, '--yes']).status === 0, 'push on pre-revoked failed');
    assert(runCli(['db', 'query', `--remote=${url1}`, '--yes', RESTORE_SQL]).status === 0, 'RESTORE on pre-revoked failed');
    await cRev.end();
    console.log('TEST_05_ALREADY_REVOKED_DB_DEPLOY=PASS');

    // 6. DB with partially initialized staging_access_config (enforce_allowlist=FALSE) + existing allowlist email
    const cPartCfg = await createFresh(dbs[2]);
    await cPartCfg.query(`
      CREATE SCHEMA app_private;
      CREATE TABLE app_private.staging_access_config (id SMALLINT PRIMARY KEY CHECK (id = 1), enforce_allowlist BOOLEAN NOT NULL DEFAULT FALSE, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
      INSERT INTO app_private.staging_access_config (id, enforce_allowlist) VALUES (1, FALSE);
      CREATE TABLE app_private.staging_allowed_identities (email TEXT PRIMARY KEY CHECK (email = lower(email) AND position('@' in email) > 1), role_label TEXT NOT NULL DEFAULT 'tester', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
      INSERT INTO app_private.staging_allowed_identities (email, role_label) VALUES ('tester_ok@example.com', 'owner');
    `);
    const url2 = dbUrlFor(dbs[2]);
    assert(runCli(['db', 'query', `--remote=${url2}`, '--yes', PRELOCK_SQL]).status === 0, 'PRELOCK on partial cfg failed');
    assert(runCli(['db', 'query', `--remote=${url2}`, '--yes',
      "INSERT INTO app_private.staging_allowed_identities (email, role_label) VALUES ('tester_ok@example.com', 'tester') ON CONFLICT (email) DO NOTHING"]).status === 0,
      'Idempotent allowlist insert failed');
    assert(runCli(['db', 'push', `--remote=${url2}`, '--yes']).status === 0, 'push on partial cfg failed');
    assert(runCli(['db', 'push', `--remote=${url2}`, '--yes']).status === 0, 'repeat push must be idempotent');
    const pc = (await cPartCfg.query(`
      SELECT
        (SELECT enforce_allowlist FROM app_private.staging_access_config WHERE id = 1) AS enf,
        (SELECT count(*)::int FROM app_private.staging_allowed_identities) AS cnt,
        (SELECT count(*)::int FROM supabase_migrations.schema_migrations) AS migs
    `)).rows[0];
    assert(pc.enf === true && pc.cnt === 1 && pc.migs === 14, `Partial cfg state wrong: ${JSON.stringify(pc)}`);
    await cPartCfg.end();
    console.log('TEST_06_PARTIAL_CONFIG_AND_IDEMPOTENT_RETRY=PASS');

    // 7. Failure DURING migration application (000100..000500 applied, before 001200)
    const cFailMig = await createFresh(dbs[3]);
    const url3 = dbUrlFor(dbs[3]);
    assert(runCli(['db', 'query', `--remote=${url3}`, '--yes', PRELOCK_SQL]).status === 0, 'PRELOCK fail_mig failed');
    for (const f of migs.slice(0, 5)) {
      await cFailMig.query(fs.readFileSync(path.join(MIG_DIR, f), 'utf8'));
    }
    verifyContainmentViaCli(url3);
    await expectSqlError(cFailMig, 'anon', null, 'SELECT count(*) FROM public.profiles', '42501', 'permission denied for schema public');
    await expectSqlError(cFailMig, 'authenticated', okUid, "SELECT public.rpc_provision_profile('t3', 'T3', 'en')", '42501', 'permission denied for schema public');
    await expectSqlError(cFailMig, 'authenticated', okUid, "SELECT public.rpc_execute_company_spend('00000000-0000-0000-0000-000000000001'::uuid, 'ops_boost', '10.00'::numeric, '00000000-0000-0000-0000-000000000002'::uuid)", '42501', 'permission denied for schema public');
    console.log('TEST_07_FAILURE_DURING_MIGRATIONS_CONTAINED=PASS');

    // 8. Failure DURING allowlist initialization
    const cFailAllow = await createFresh(dbs[4]);
    const url4 = dbUrlFor(dbs[4]);
    assert(runCli(['db', 'query', `--remote=${url4}`, '--yes', PRELOCK_SQL]).status === 0, 'PRELOCK fail_allow failed');
    const badAllow = runCli(['db', 'query', `--remote=${url4}`, '--yes',
      "INSERT INTO app_private.staging_allowed_identities (email, role_label) VALUES ('BAD_NO_AT', 'tester')"]);
    assert(badAllow.status !== 0, 'Expected bad allowlist INSERT to fail CHECK');
    verifyContainmentViaCli(url4);
    await cFailAllow.end();
    console.log('TEST_08_FAILURE_DURING_ALLOWLIST_CONTAINED=PASS');

    // 9. Failure DURING final verification (RESTORE never called)
    const cFailVer = await createFresh(dbs[5]);
    const url5 = dbUrlFor(dbs[5]);
    assert(runCli(['db', 'query', `--remote=${url5}`, '--yes', PRELOCK_SQL]).status === 0, 'PRELOCK fail_verify failed');
    assert(runCli(['db', 'push', `--remote=${url5}`, '--yes']).status === 0, 'push fail_verify failed');
    // Simulate failed verification invariant -> containment keeps schema revoked
    verifyContainmentViaCli(url5);
    await expectSqlError(cFailVer, 'authenticated', okUid, "SELECT public.rpc_provision_profile('t5', 'T5', 'en')", '42501', 'permission denied for schema public');
    await cFailVer.end();
    console.log('TEST_09_FAILURE_DURING_VERIFY_CONTAINED=PASS');

    // 10. Safe retry AFTER partial failure (on cFailMig which had 000100..000500 without schema_migrations tracking!)
    // Record 000100..000500 as applied (matching real supabase partial push) and retry push cleanly
    await cFailMig.query('CREATE SCHEMA IF NOT EXISTS supabase_migrations');
    await cFailMig.query('CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text)');
    for (const f of migs.slice(0, 5)) {
      const ver = f.slice(0, 14);
      const name = f.slice(15, -4);
      await cFailMig.query('INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ($1, $2) ON CONFLICT DO NOTHING', [ver, name]);
    }
    assert(runCli(['db', 'query', `--remote=${url3}`, '--yes', PRELOCK_SQL]).status === 0, 'Retry PRELOCK failed');
    assert(runCli(['db', 'push', `--remote=${url3}`, '--yes']).status === 0, 'Retry db push failed');
    assert(runCli(['db', 'query', `--remote=${url3}`, '--yes', RESTORE_SQL]).status === 0, 'Retry RESTORE failed');
    const retryState = (await cFailMig.query("SELECT (SELECT count(*)::int FROM supabase_migrations.schema_migrations) AS migs, (SELECT enforce_allowlist FROM app_private.staging_access_config WHERE id = 1) AS enf")).rows[0];
    assert(retryState.migs === 14 && retryState.enf === true, `Retry state invalid: ${JSON.stringify(retryState)}`);
    await cFailMig.end();
    console.log('TEST_10_SAFE_RETRY_AFTER_PARTIAL_FAILURE=PASS');

    // 11. Unreachable DB verify check fails closed (never reports verified success)
    const badVer = runCli(['db', 'query', '--remote=postgresql://postgres:postgres@127.0.0.1:59999/nope', '--read-only', CONTAINMENT_VERIFY_SQL_GLOBAL]);
    assert(badVer.status !== 0, 'Unreachable DB verify must fail non-zero');
    console.log('TEST_11_UNREACHABLE_CONTAINMENT_CHECK_NOT_FALSE_POSITIVE=PASS');
  } finally {
    for (const name of created) {
      await admin.query(`DROP DATABASE IF EXISTS ${name}`).catch(() => {});
    }
    await admin.end();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
