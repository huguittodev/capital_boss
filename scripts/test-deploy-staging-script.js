#!/usr/bin/env node
/**
 * Phase 2.3.4.2 — Comprehensive Deployment Orchestrator Verification Suite.
 *
 * Tests `scripts/deploy-staging-supabase.js` directly against disposable local PostgreSQL DBs
 * on 127.0.0.1:54322 (guarded by localPgGuard.js — NEVER touches remote Cloud Staging).
 *
 * Covers:
 *   TEST_01: Reproduces exact CLI 3.8.0 --agent=no JSON array vs --agent=yes wrapper divergence.
 *   TEST_02: Strict URL validation (direct, pooler, spoofed shared pooler, spoofed password, local) & credential redaction.
 *   TEST_03: Strict TLS config (rejectUnauthorized: true + prod-ca-2021.crt) & untrusted-CA TLS handshake failure.
 *   TEST_04: Invalid credentials rejection with sanitized error (zero password leak).
 *   TEST_05: Dry-run (0 writes) + full clean deploy (all 14 migrations, allowlist enforced, PUBLIC=false, anon/auth/svc=true).
 *   TEST_06: Post-deploy authorized user succeeds; unauthorized user blocked (staging_access_denied / 0 rows).
 *   TEST_07: DB with public schema USAGE already revoked succeeds cleanly.
 *   TEST_08: Partial staging_access_config (enforce_allowlist=FALSE) + existing email stays idempotent & forced TRUE.
 *   TEST_09: Transaction rollback on allowlist failure keeps DB clean & contained.
 *   TEST_10: Partial migration failure (000100..000500) keeps PUBLIC/anon/authenticated blocked (42501).
 *   TEST_11: Failed final verification never restores schema USAGE (42501).
 *   TEST_12: Safe retry after partial failure recovers cleanly to all 14 migrations & enforced allowlist.
 *   TEST_13: Unreachable DB containment check reports verified=false (never false positive).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const tls = require('tls');
const net = require('net');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { Client } = require('pg');
const EmbeddedPostgres = require('embedded-postgres').default;
const { assertLocalDisposableTarget } = require('./lib/localPgGuard');
const {
  EXPECTED_REF,
  DEFAULT_CA_PATH,
  validateTargetUrl,
  buildSslConfig,
  sanitizeError,
  attemptAndVerifyContainment,
  runDeployment,
} = require('./deploy-staging-supabase');

const ROOT = path.resolve(__dirname, '..');
const MIG_DIR = path.join(ROOT, 'supabase', 'migrations');
const CLI_PATH = path.join(process.env.HOME || '', '.local', 'bin', 'supabase');
const HOST = '127.0.0.1';
const DEFAULT_PORT = 54322;
const FALLBACK_EMBEDDED_PORT = 54347;
const EMBEDDED_DATA_DIR = '/tmp/cb-pg-deploy-test-data';
const USER = 'postgres';
const PASS = 'postgres';
let activePort = DEFAULT_PORT;
const ENV = { ...process.env, PATH: `${path.join(process.env.HOME || '', '.local', 'bin')}:${process.env.PATH || ''}` };

function assert(cond, msg) {
  if (!cond) throw new Error(`DEPLOY_TEST_FAILED: ${msg}`);
}

function dbUrlFor(dbName, pass = PASS) {
  return `postgresql://${USER}:${pass}@${HOST}:${activePort}/${dbName}`;
}

function isPortListening(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host, port });
    const done = (ok) => {
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => done(true));
    sock.once('error', () => done(false));
    sock.once('timeout', () => done(false));
  });
}

function realCliRunner(args) {
  const res = spawnSync(CLI_PATH, args, { cwd: ROOT, env: ENV, encoding: 'utf8', timeout: 120000 });
  return { status: res.status === null ? 1 : res.status, stdout: res.stdout || '', stderr: res.stderr || '', error: res.error || null };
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

    -- Realtime shim matching Supabase Cloud surface (RLS enabled, NO ALTER TABLE in migrations)
    CREATE SCHEMA IF NOT EXISTS realtime;
    CREATE TABLE IF NOT EXISTS realtime.messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      topic TEXT NOT NULL,
      event TEXT NOT NULL,
      extension TEXT NOT NULL DEFAULT 'broadcast',
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      private BOOLEAN NOT NULL DEFAULT TRUE,
      inserted_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
    CREATE OR REPLACE FUNCTION realtime.topic() RETURNS TEXT LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('realtime.topic', true), '');
    $$;
    CREATE OR REPLACE FUNCTION realtime.send(
      payload JSONB, event TEXT, topic TEXT, private BOOLEAN DEFAULT FALSE
    ) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
    BEGIN
      INSERT INTO realtime.messages (topic, event, extension, payload, private)
      VALUES (topic, event, 'broadcast', payload, private);
    END;
    $$;
    GRANT USAGE ON SCHEMA realtime TO authenticated;
    GRANT SELECT ON realtime.messages TO authenticated;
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
    throw new Error(`Expected SQL error ${expectedCode}/${expectedSub} for role=${role}`);
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    const okCode = !expectedCode || err.code === expectedCode;
    const okMsg = !expectedSub || String(err.message || '').toLowerCase().includes(expectedSub.toLowerCase());
    if (!okCode || !okMsg) {
      throw new Error(`Unexpected SQL error: code=${err.code} msg=${err.message} (expected ${expectedCode}/${expectedSub})`);
    }
  }
}

async function main() {
  const silent = () => {};
  const migs = fs.readdirSync(MIG_DIR).filter((f) => f.endsWith('.sql')).sort();
  assert(migs.length >= 16, `Expected at least 16 migrations, found ${migs.length}`);
  const expectedCount = migs.length;

  const dbs = [
    'cb_mp_local_test_pg_empty',
    'cb_mp_local_test_pg_revoked',
    'cb_mp_local_test_pg_partial_cfg',
    'cb_mp_local_test_pg_tx_rb',
    'cb_mp_local_test_pg_fail_mig',
    'cb_mp_local_test_pg_fail_verify',
    'cb_mp_local_test_pg_upgrade14_16',
  ];

  let embeddedPg = null;
  if (!(await isPortListening(HOST, DEFAULT_PORT))) {
    activePort = FALLBACK_EMBEDDED_PORT;
    fs.rmSync(EMBEDDED_DATA_DIR, { recursive: true, force: true });
    embeddedPg = new EmbeddedPostgres({
      databaseDir: EMBEDDED_DATA_DIR,
      user: USER,
      password: PASS,
      port: activePort,
      persistent: false,
    });
    await embeddedPg.initialise();
    await embeddedPg.start();
    console.log(`USING_DISPOSABLE_EMBEDDED_PG=true (port=${activePort})`);
  }

  for (const name of dbs) {
    assertLocalDisposableTarget({ host: HOST, port: activePort, database: name, disposable: true });
  }

  const admin = new Client({ host: HOST, port: activePort, user: USER, password: PASS, database: 'postgres' });
  await admin.connect();
  const created = [];
  const createFresh = async (name) => {
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.query(`CREATE DATABASE ${name}`);
    created.push(name);
    const c = new Client({ host: HOST, port: activePort, user: USER, password: PASS, database: name });
    await c.connect();
    await initSupabaseShim(c);
    return c;
  };

  try {
    // TEST_01: Reproduce exact CLI 3.8.0 --agent=no JSON array vs --agent=yes wrapper divergence
    const noAgent = realCliRunner(['db', 'query', `--remote=${dbUrlFor('postgres')}`, '--read-only', '--output-format', 'json', '--agent=no', 'SELECT 1 AS ok']);
    const yesAgent = realCliRunner(['db', 'query', `--remote=${dbUrlFor('postgres')}`, '--read-only', '--output-format', 'json', '--agent=yes', 'SELECT 1 AS ok']);
    assert(noAgent.status === 0 && yesAgent.status === 0, 'CLI agent format probes failed');
    const noArr = noAgent.stdout.trim();
    const yesObj = yesAgent.stdout.trim();
    assert(noArr.startsWith('[') && noArr.endsWith(']'), 'Expected --agent=no to emit raw JSON array');
    assert(yesObj.startsWith('{') && yesObj.includes('"rows"'), 'Expected --agent=yes to emit wrapper object');
    let reproducedOldBug = false;
    try { JSON.parse(noArr.slice(noArr.indexOf('{'))); } catch { reproducedOldBug = true; }
    assert(reproducedOldBug, 'Expected slicing --agent=no array at "{" to reproduce SyntaxError');
    console.log('TEST_01_REPRO_AGENT_JSON_ARRAY_BUG=PASS');

    // TEST_02: Strict URL validation & secret redaction
    assert(validateTargetUrl(`postgresql://postgres.${EXPECTED_REF}:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`).mode === 'pooler', 'Valid pooler rejected');
    assert(validateTargetUrl(`postgresql://postgres:pw@db.${EXPECTED_REF}.supabase.co:5432/postgres`).mode === 'direct', 'Valid direct rejected');
    for (const bad of [
      dbUrlFor(dbs[0]),
      'postgresql://postgres.otherref12345:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres',
      `postgresql://postgres.otherref12345:${EXPECTED_REF}@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`,
    ]) {
      let failed = false;
      try { validateTargetUrl(bad); } catch { failed = true; }
      assert(failed, `Should have rejected URL: ${bad.slice(0, 30)}`);
    }
    const redacted = sanitizeError('failed connecting postgresql://postgres.abc:SuperSecret123@host:5432/db sbp_1234567890 user@example.com');
    assert(!redacted.includes('SuperSecret123') && !redacted.includes('sbp_1234567890') && !redacted.includes('user@example.com'), 'sanitizeError leaked sensitive value');
    console.log('TEST_02_STRICT_URL_AND_REDACTION=PASS');

    // TEST_03: Strict TLS config & untrusted-CA rejection
    const sslRemote = buildSslConfig({ isLocal: false, host: 'aws-0-eu-west-1.pooler.supabase.com' });
    assert(sslRemote.rejectUnauthorized === true && sslRemote.ca.includes('BEGIN CERTIFICATE'), 'TLS must require verified CA');
    assert(fs.existsSync(DEFAULT_CA_PATH), 'prod-ca-2021.crt must exist');
    // Confirm live TLS failure against missing/wrong CA (never silently downgrades)
    const badCaErr = await new Promise((resolve) => {
      const sock = tls.connect({ host: 'aws-0-eu-west-1.pooler.supabase.com', port: 443, rejectUnauthorized: true, ca: 'INVALID_CA', timeout: 3000 });
      sock.on('error', (e) => resolve(e));
      sock.on('timeout', () => { sock.destroy(); resolve(new Error('timeout')); });
    });
    assert(Boolean(badCaErr), 'Invalid CA must fail TLS');
    console.log('TEST_03_VERIFIED_TLS_STRICT=PASS');

    // TEST_04: Invalid credentials rejection (sanitized)
    const secretPw = 'WrongSecretPassword987!';
    let authErr = null;
    try {
      await runDeployment({
        dbUrl: dbUrlFor('postgres', secretPw),
        allowLocalTestTarget: true,
        readOnlyOnly: true,
        logger: silent,
        errorLogger: silent,
      });
    } catch (e) {
      authErr = e;
    }
    assert(Boolean(authErr), 'Invalid password should fail');
    const safeMsg = sanitizeError(authErr);
    assert(!safeMsg.includes(secretPw), 'Error leaked password');
    console.log('TEST_04_INVALID_CREDENTIALS_SANITIZED=PASS');

    // TEST_05: Dry-run (0 writes) + full clean deploy on empty DB
    const c0 = await createFresh(dbs[0]);
    const dryRes = await runDeployment({
      dbUrl: dbUrlFor(dbs[0]),
      allowLocalTestTarget: true,
      confirmDeploy: false,
      logger: silent,
      warnLogger: silent,
      errorLogger: silent,
      runCliFn: realCliRunner,
    });
    assert(dryRes.ok && dryRes.mode === 'dry_run', 'Dry-run failed');
    const afterDry = (await c0.query("SELECT to_regnamespace('app_private') IS NOT NULL AS has_priv")).rows[0];
    assert(afterDry.has_priv === false, 'Dry-run must not write to DB');

    const depRes = await runDeployment({
      dbUrl: dbUrlFor(dbs[0]),
      allowLocalTestTarget: true,
      allowedEmailsRaw: 'Tester_OK@Example.com, bad_email',
      confirmDeploy: true,
      logger: silent,
      warnLogger: silent,
      errorLogger: silent,
      runCliFn: realCliRunner,
    });
    assert(depRes.ok && depRes.mode === 'deployed' && depRes.migrationsApplied === expectedCount && depRes.allowlistedCount === 1,
      `Deploy result invalid: ${JSON.stringify(depRes)}`);
    assert(depRes.privileges.pub === false && depRes.privileges.anon === true && depRes.privileges.auth === true && depRes.privileges.svc === true,
      `Deploy privileges invalid: ${JSON.stringify(depRes.privileges)}`);
    console.log('TEST_05_DRYRUN_AND_EMPTY_DB_FULL_DEPLOY=PASS');

    // TEST_06: Authorized allowlisted user succeeds; unauthorized blocked
    const okUid = '11111111-1111-1111-1111-111111111111';
    const badUid = '22222222-2222-2222-2222-222222222222';
    await c0.query('BEGIN');
    await c0.query('SET LOCAL ROLE authenticated');
    await c0.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: okUid })]);
    assert((await c0.query("SELECT public.rpc_provision_profile('ok_user', 'OK Tester', 'en') AS r")).rows[0].r.ok === true, 'Authz user provision failed');
    assert((await c0.query('SELECT public.rpc_get_my_wallet() AS r')).rows[0].r.balance === '0.00', 'Authz user wallet failed');
    await c0.query('COMMIT');
    await expectSqlError(c0, 'authenticated', badUid, "SELECT public.rpc_provision_profile('bad_user', 'Intruder', 'en')", 'P0001', 'staging_access_denied');
    await expectSqlError(c0, 'authenticated', badUid, 'SELECT public.rpc_get_my_wallet()', 'P0001', 'account_restricted');
    await c0.query('BEGIN');
    await c0.query('SET LOCAL ROLE authenticated');
    await c0.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: badUid })]);
    assert((await c0.query('SELECT id FROM public.profiles')).rows.length === 0, 'Unauthorized saw profiles');
    await c0.query('ROLLBACK');
    await c0.end();
    console.log('TEST_06_AUTHZ_ALLOWED_VS_DENIED=PASS');

    // TEST_07: DB with public schema USAGE already revoked
    const c1 = await createFresh(dbs[1]);
    await c1.query('REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated;');
    const r1 = await runDeployment({
      dbUrl: dbUrlFor(dbs[1]),
      allowLocalTestTarget: true,
      confirmDeploy: true,
      logger: silent,
      warnLogger: silent,
      errorLogger: silent,
      runCliFn: realCliRunner,
    });
    assert(r1.ok && r1.migrationsApplied === expectedCount, 'Pre-revoked DB deploy failed');
    await c1.end();
    console.log('TEST_07_ALREADY_REVOKED_DB_DEPLOY=PASS');

    // TEST_08: Partial staging_access_config (enforce_allowlist=FALSE) + idempotent repeat deploy
    const c2 = await createFresh(dbs[2]);
    await c2.query(`
      CREATE SCHEMA app_private;
      CREATE TABLE app_private.staging_access_config (id SMALLINT PRIMARY KEY CHECK (id = 1), enforce_allowlist BOOLEAN NOT NULL DEFAULT FALSE, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
      INSERT INTO app_private.staging_access_config (id, enforce_allowlist) VALUES (1, FALSE);
      CREATE TABLE app_private.staging_allowed_identities (email TEXT PRIMARY KEY CHECK (email = lower(email) AND position('@' in email) > 1), role_label TEXT NOT NULL DEFAULT 'tester', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
      INSERT INTO app_private.staging_allowed_identities (email, role_label) VALUES ('tester_ok@example.com', 'owner');
    `);
    await runDeployment({ dbUrl: dbUrlFor(dbs[2]), allowLocalTestTarget: true, allowedEmailsRaw: 'tester_ok@example.com', confirmDeploy: true, logger: silent, warnLogger: silent, errorLogger: silent, runCliFn: realCliRunner });
    const r2b = await runDeployment({ dbUrl: dbUrlFor(dbs[2]), allowLocalTestTarget: true, allowedEmailsRaw: 'tester_ok@example.com', confirmDeploy: true, logger: silent, warnLogger: silent, errorLogger: silent, runCliFn: realCliRunner });
    assert(r2b.enforceAllowlist === true && r2b.allowlistedCount === 1 && r2b.migrationsApplied === expectedCount, 'Repeat deploy not idempotent');
    await c2.end();
    console.log('TEST_08_PARTIAL_CONFIG_AND_IDEMPOTENT_RETRY=PASS');

    // TEST_09: Transaction rollback during pre-lock keeps containment verified
    const c3 = await createFresh(dbs[3]);
    await c3.query("CREATE SCHEMA app_private; CREATE TABLE app_private.staging_access_config (id SMALLINT PRIMARY KEY CHECK (id = 1), enforce_allowlist BOOLEAN NOT NULL DEFAULT FALSE, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());");
    let rbErr = null;
    try {
      await runDeployment({
        dbUrl: dbUrlFor(dbs[3]),
        allowLocalTestTarget: true,
        confirmDeploy: true,
        logger: silent,
        warnLogger: silent,
        errorLogger: silent,
        runCliFn: (args) => (args.includes('push') && args.includes('--yes') ? { status: 1, stdout: '', stderr: 'injected_rollback_check' } : { status: 0, stdout: 'dry-run ok', stderr: '' }),
      });
    } catch (e) { rbErr = e; }
    assert(Boolean(rbErr && rbErr.containment && rbErr.containment.verified === true), 'Rollback check did not verify containment');
    await c3.end();
    console.log('TEST_09_TX_ROLLBACK_CONTAINED=PASS');

    // TEST_10: Partial migration failure (000100..000500) keeps PUBLIC/anon/authenticated blocked (42501)
    const c4 = await createFresh(dbs[4]);
    let migFailErr = null;
    try {
      await runDeployment({
        dbUrl: dbUrlFor(dbs[4]),
        allowLocalTestTarget: true,
        confirmDeploy: true,
        logger: silent,
        warnLogger: silent,
        errorLogger: silent,
        runCliFn: (args) => {
          if (args.includes('push') && args.includes('--yes')) {
            return { status: 1, stdout: '', stderr: 'simulated partial migration failure at 000600' };
          }
          return { status: 0, stdout: 'dry-run ok', stderr: '' };
        },
      });
    } catch (e) { migFailErr = e; }
    assert(Boolean(migFailErr && migFailErr.containment && migFailErr.containment.verified === true), 'Partial migration failure not contained');
    // Apply 000100..000500 and confirm 42501 blocks access
    await c4.query('CREATE SCHEMA IF NOT EXISTS supabase_migrations');
    await c4.query('CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text)');
    for (const f of migs.slice(0, 5)) {
      await c4.query(fs.readFileSync(path.join(MIG_DIR, f), 'utf8'));
      await c4.query('INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ($1, $2) ON CONFLICT DO NOTHING', [f.slice(0, 14), f.slice(15, -4)]);
    }
    await expectSqlError(c4, 'anon', null, 'SELECT count(*) FROM public.profiles', '42501', 'permission denied for schema public');
    await expectSqlError(c4, 'authenticated', okUid, "SELECT public.rpc_provision_profile('t4', 'T4', 'en')", '42501', 'permission denied for schema public');
    console.log('TEST_10_PARTIAL_MIGRATION_FAILURE_CONTAINED=PASS');

    // TEST_11: Failed final verification never restores schema USAGE
    const c5 = await createFresh(dbs[5]);
    let verFailErr = null;
    try {
      await runDeployment({
        dbUrl: dbUrlFor(dbs[5]),
        allowLocalTestTarget: true,
        confirmDeploy: true,
        logger: silent,
        warnLogger: silent,
        errorLogger: silent,
        runCliFn: realCliRunner,
        beforeRestoreHook: async () => { throw new Error('simulated_final_verify_failure'); },
      });
    } catch (e) { verFailErr = e; }
    assert(Boolean(verFailErr && verFailErr.containment && verFailErr.containment.verified === true), 'Verify failure not contained');
    await expectSqlError(c5, 'authenticated', okUid, "SELECT public.rpc_provision_profile('t5', 'T5', 'en')", '42501', 'permission denied for schema public');
    await c5.end();
    console.log('TEST_11_FAILED_FINAL_VERIFY_CONTAINED=PASS');

    // TEST_12: Safe retry after partial failure recovers cleanly to 14 migrations & enforced allowlist
    const retryRes = await runDeployment({
      dbUrl: dbUrlFor(dbs[4]),
      allowLocalTestTarget: true,
      confirmDeploy: true,
      logger: silent,
      warnLogger: silent,
      errorLogger: silent,
      runCliFn: realCliRunner,
    });
    assert(retryRes.ok && retryRes.migrationsApplied === expectedCount && retryRes.enforceAllowlist === true, 'Retry after partial failure failed');
    await c4.end();
    console.log('TEST_12_SAFE_RETRY_AFTER_PARTIAL_FAILURE=PASS');

    // TEST_12B: Missing system financial account fails closed BEFORE restoring public schema USAGE
    const cSys = await createFresh(dbs[5]);
    await runDeployment({
      dbUrl: dbUrlFor(dbs[5]),
      allowLocalTestTarget: true,
      confirmDeploy: true,
      logger: silent,
      warnLogger: silent,
      errorLogger: silent,
      runCliFn: realCliRunner,
    });
    await cSys.query("DELETE FROM public.financial_accounts WHERE id = '00000000-0000-4000-a000-000000000001'");
    let sysFailErr = null;
    try {
      await runDeployment({
        dbUrl: dbUrlFor(dbs[5]),
        allowLocalTestTarget: true,
        confirmDeploy: true,
        logger: silent,
        warnLogger: silent,
        errorLogger: silent,
        runCliFn: () => ({ status: 0, stdout: 'noop', stderr: '' }),
      });
    } catch (e) { sysFailErr = e; }
    assert(Boolean(sysFailErr && String(sysFailErr.message).includes('system financial accounts')), `Expected missing system account invariant error, got: ${sysFailErr && sysFailErr.message}`);
    assert(Boolean(sysFailErr.containment && sysFailErr.containment.verified === true), 'Missing system account failure not contained');
    await cSys.end();
    console.log('TEST_12B_MISSING_SYSTEM_ACCOUNT_FAILS_CLOSED=PASS');

    // TEST_13: Unreachable DB containment check reports verified=false (never false positive)
    const badTarget = validateTargetUrl('postgresql://postgres:postgres@127.0.0.1:59999/cb_mp_local_test_unreach', { allowLocalTestTarget: true });
    const unreach = await attemptAndVerifyContainment(badTarget, null, { connectionTimeoutMillis: 1500 });
    assert(unreach.verified === false && unreach.revokeOk === false, 'Unreachable containment must NOT claim verified=true');
    console.log('TEST_13_UNREACHABLE_CONTAINMENT_NOT_FALSE_POSITIVE=PASS');

    // TEST_14: Populated 14 -> 16 migration upgrade preserves company, consents, memberships & enables launch
    const cUpg = await createFresh(dbs[6]);
    const u1 = '11111111-1111-1111-1111-111111111111';
    const u2 = '33333333-3333-3333-3333-333333333333';
    await cUpg.query(`INSERT INTO auth.users (id, email) VALUES ($1, 'partner_ok@example.com') ON CONFLICT (id) DO NOTHING`, [u2]);
    await cUpg.query('CREATE SCHEMA IF NOT EXISTS supabase_migrations');
    await cUpg.query('CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (version text PRIMARY KEY, statements text[], name text)');
    const first14 = migs.filter((f) => f.slice(0, 14) <= '20261230001400');
    assert(first14.length === 14, `Expected 14 baseline migrations, found ${first14.length}`);
    for (const f of first14) {
      await cUpg.query(fs.readFileSync(path.join(MIG_DIR, f), 'utf8'));
      await cUpg.query('INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ($1, $2)', [f.slice(0, 14), f.slice(15, -4)]);
    }
    await cUpg.query(`UPDATE app_private.staging_access_config SET enforce_allowlist = TRUE WHERE id = 1`);
    await cUpg.query(`INSERT INTO app_private.staging_allowed_identities (email) VALUES ('tester_ok@example.com'), ('partner_ok@example.com') ON CONFLICT DO NOTHING`);

    const runAs = async (uid, sql, params = []) => {
      await cUpg.query('BEGIN');
      try {
        await cUpg.query('SET LOCAL ROLE authenticated');
        await cUpg.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid })]);
        const r = await cUpg.query(sql, params);
        await cUpg.query('COMMIT');
        return r;
      } catch (e) {
        await cUpg.query('ROLLBACK').catch(() => {});
        throw e;
      }
    };
    await runAs(u1, "SELECT public.rpc_provision_profile('upg_p1', 'Founder One', 'en')");
    await runAs(u2, "SELECT public.rpc_provision_profile('upg_p2', 'Partner Two', 'es')");
    const cidUpg = (await runAs(u1, "SELECT public.rpc_create_company('Populated Upgrade Co', 'tech_studio', 'private', 2, 'en', 'balanced', $1) AS r", [crypto.randomUUID()])).rows[0].r.company_id;
    const invUpg = (await runAs(u1, "SELECT public.rpc_send_company_invitation($1, $2, ARRAY['marketing','finance']::text[]) AS r", [cidUpg, u2])).rows[0].r.invitation_id;
    await runAs(u2, 'SELECT public.rpc_respond_company_invitation($1, TRUE, $2)', [invUpg, crypto.randomUUID()]);
    await runAs(u1, "SELECT public.rpc_assign_company_desks($1, $2, ARRAY['ceo','operations']::text[])", [cidUpg, u1]);
    await runAs(u1, 'SELECT public.rpc_accept_activation_consent($1)', [cidUpg]);
    await runAs(u2, 'SELECT public.rpc_accept_activation_consent($1)', [cidUpg]);

    // Confirm pre-upgrade state matches Cloud Staging (ready, 2 consents, 0 system accounts)
    const preSys = Number((await cUpg.query('SELECT count(*) AS c FROM public.financial_accounts WHERE owner_user_id IS NULL AND company_id IS NULL')).rows[0].c);
    assert(preSys === 0, `Expected 0 system accounts before upgrade, got ${preSys}`);

    const upgRes = await runDeployment({
      dbUrl: dbUrlFor(dbs[6]),
      allowLocalTestTarget: true,
      allowedEmailsRaw: 'tester_ok@example.com, partner_ok@example.com',
      confirmDeploy: true,
      logger: silent,
      warnLogger: silent,
      errorLogger: silent,
      runCliFn: realCliRunner,
    });
    assert(upgRes.ok && upgRes.migrationsApplied === expectedCount && upgRes.enforceAllowlist === true && upgRes.allowlistedCount === 2,
      `Populated upgrade result invalid: ${JSON.stringify(upgRes)}`);
    assert(upgRes.privileges.pub === false && upgRes.privileges.anon === true && upgRes.privileges.auth === true && upgRes.privileges.svc === true,
      `Populated upgrade privileges invalid: ${JSON.stringify(upgRes.privileges)}`);

    const postCheck = (await cUpg.query(`
      SELECT
        (SELECT count(*)::int FROM public.profiles) AS profiles,
        (SELECT count(*)::int FROM public.financial_accounts WHERE owner_user_id IS NULL AND company_id IS NULL) AS sys_accounts,
        (SELECT status FROM public.companies WHERE id = $1) AS status,
        (SELECT ownership_finalized FROM public.companies WHERE id = $1) AS finalized,
        (SELECT member_count FROM public.companies WHERE id = $1) AS members,
        (SELECT count(*)::int FROM public.company_activation_consents WHERE company_id = $1) AS consents,
        (SELECT COALESCE(sum(ownership_bps), 0)::int FROM public.company_members WHERE company_id = $1 AND status = 'active') AS total_bps,
        (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'realtime' AND tablename = 'messages' AND cmd = 'SELECT') AS rt_select_pols,
        (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'realtime' AND tablename = 'messages' AND cmd = 'INSERT') AS rt_insert_pols
    `, [cidUpg])).rows[0];
    assert(
      postCheck.profiles === 2 &&
      postCheck.sys_accounts === 3 &&
      postCheck.status === 'ready' &&
      postCheck.finalized === false &&
      postCheck.members === 2 &&
      postCheck.consents === 2 &&
      postCheck.total_bps === 10000 &&
      postCheck.rt_select_pols === 1 &&
      postCheck.rt_insert_pols === 0,
      `Populated upgrade state mismatch: ${JSON.stringify(postCheck)}`,
    );

    // Activate existing company through normal authenticated RPC
    const actRes = (await runAs(u1, 'SELECT public.rpc_activate_company($1, $2) AS r', [cidUpg, crypto.randomUUID()])).rows[0].r;
    assert(actRes.status === 'active' && actRes.ownership_finalized === true, 'Post-upgrade activation failed');
    const balCheck = (await cUpg.query(`
      SELECT
        COALESCE(SUM(CASE WHEN direction='debit' THEN amount ELSE 0 END), 0)::text AS debits,
        COALESCE(SUM(CASE WHEN direction='credit' THEN amount ELSE 0 END), 0)::text AS credits
      FROM public.financial_ledger_entries
    `)).rows[0];
    assert(balCheck.debits === '5000.00' && balCheck.credits === '5000.00', `Ledger unbalanced: ${JSON.stringify(balCheck)}`);
    await cUpg.end();
    console.log('TEST_14_POPULATED_14_TO_16_UPGRADE=PASS');
  } finally {
    for (const name of created) {
      await admin.query(`DROP DATABASE IF EXISTS ${name}`).catch(() => {});
    }
    await admin.end().catch(() => {});
    if (embeddedPg) {
      await embeddedPg.stop().catch(() => {});
      fs.rmSync(EMBEDDED_DATA_DIR, { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error(sanitizeError(err));
  process.exit(1);
});
