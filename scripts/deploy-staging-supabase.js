#!/usr/bin/env node
/**
 * Capital Boss — Direct PostgreSQL Cloud Staging Deployment Orchestrator (Phase 2.3.4.2)
 *
 * Replaces fragile Supabase CLI stdout/JSON parsing with direct `pg` connections using
 * verified TLS (`rejectUnauthorized: true` + official `Supabase Root 2021 CA`).
 * Supabase CLI is used STRICTLY for `db push` (migration history) and `db advisors`.
 *
 * Security invariants:
 *   - NEVER disables TLS verification (`rejectUnauthorized: false` is forbidden).
 *   - NEVER accepts substring ref matching; parses URL host + decoded username structurally.
 *   - NEVER prints passwords, connection URIs, tokens, or tester emails.
 *   - Strips `sslmode` overrides by passing explicit host/port/user/password/database/ssl fields.
 *   - Pre-locks `public` schema (`REVOKE USAGE ... FROM PUBLIC, anon, authenticated`) and seeds
 *     `app_private.staging_access_config (1, TRUE)` atomically BEFORE `db push`.
 *   - Re-grants `USAGE` to `anon, authenticated` (NEVER `PUBLIC`) ONLY after all post-push
 *     invariants pass (all local migrations present, allowlist enabled, 0 RLS gaps, 0 public
 *     SECURITY DEFINER leaks).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { Client } = require('pg');
const { assertLocalDisposableTarget } = require('./lib/localPgGuard');

const REPO_ROOT = path.resolve(__dirname, '..');
const EXPECTED_REF = 'hflwlsbqehbvjwfzzesu';
const DEFAULT_CA_PATH = path.join(REPO_ROOT, 'supabase', 'certs', 'prod-ca-2021.crt');
const DEFAULT_MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');
const DEFAULT_CLI_PATH = path.join(process.env.HOME || '', '.local', 'bin', 'supabase');
const TEMP_ENV_PATH = path.join(REPO_ROOT, '.env.staging.deploy.tmp');

function sanitizeError(errOrMsg) {
  const raw = errOrMsg instanceof Error ? errOrMsg.message : String(errOrMsg || 'unknown_error');
  return raw
    .replace(/postgres(?:ql)?:\/\/[^\s'"`]+/gi, 'postgresql://[REDACTED]')
    .replace(/password=[^\s&'"`]+/gi, 'password=[REDACTED]')
    .replace(/sbp_[A-Za-z0-9_-]+/g, 'sbp_[REDACTED]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL_REDACTED]');
}

function isLocalHostname(hostname) {
  const h = hostname.toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
}

function validateTargetUrl(rawUrl, options = {}) {
  const expectedRef = options.expectedRef || EXPECTED_REF;
  const allowLocalTestTarget = options.allowLocalTestTarget === true;

  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('CRITICAL: SUPABASE_DB_URL is required.');
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('CRITICAL: SUPABASE_DB_URL is not a valid URL.');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('CRITICAL: SUPABASE_DB_URL must use postgres:// or postgresql://.');
  }

  const host = parsed.hostname.toLowerCase();
  const user = decodeURIComponent(parsed.username || '');
  const userLower = user.toLowerCase();
  const password = decodeURIComponent(parsed.password || '');
  const database = decodeURIComponent((parsed.pathname || '/postgres').replace(/^\//, '')) || 'postgres';
  const port = Number(parsed.port || 5432);

  if (allowLocalTestTarget && isLocalHostname(host)) {
    assertLocalDisposableTarget({ host, port, database, disposable: true });
    return {
      mode: 'local_test',
      isLocal: true,
      rawUrl: rawUrl.trim(),
      host,
      port,
      user,
      password,
      database,
    };
  }

  const isDirect = host === `db.${expectedRef}.supabase.co` && userLower === 'postgres';
  const isPooler = host.endsWith('.pooler.supabase.com') && userLower === `postgres.${expectedRef}`;
  if (!isDirect && !isPooler) {
    throw new Error(
      `CRITICAL: SUPABASE_DB_URL does not belong to project ${expectedRef} (checked direct host and pooler username). Aborting.`,
    );
  }

  return {
    mode: isDirect ? 'direct' : 'pooler',
    isLocal: false,
    rawUrl: rawUrl.trim(),
    host,
    port,
    user,
    password,
    database,
  };
}

function buildSslConfig(target, options = {}) {
  if (target.isLocal) {
    return options.localSsl !== undefined ? options.localSsl : false;
  }
  const caPath = options.caPath || process.env.SUPABASE_SSL_ROOT_CERT || DEFAULT_CA_PATH;
  if (!fs.existsSync(caPath)) {
    throw new Error(`CRITICAL: Supabase Root CA file not found at ${caPath}. Refusing unverified TLS.`);
  }
  const ca = fs.readFileSync(caPath, 'utf8');
  if (!ca.includes('BEGIN CERTIFICATE')) {
    throw new Error('CRITICAL: Supabase Root CA file is empty or invalid PEM. Refusing unverified TLS.');
  }
  return {
    rejectUnauthorized: true,
    ca,
    servername: target.host,
  };
}

function createPgClient(target, options = {}) {
  const ssl = buildSslConfig(target, options);
  return new Client({
    host: target.host,
    port: target.port,
    user: target.user,
    password: target.password,
    database: target.database,
    ssl,
    connectionTimeoutMillis: options.connectionTimeoutMillis || 15000,
    query_timeout: options.queryTimeoutMillis || 30000,
    statement_timeout: options.statementTimeoutMillis || 30000,
  });
}

function parseAllowedEmails(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const emailRe = /^[^@\s'";]+@[^@\s'";]+\.[^@\s'";]+$/;
  const seen = new Set();
  const valid = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim().toLowerCase();
    if (!trimmed) continue;
    if (!emailRe.test(trimmed)) {
      console.warn('WARNING: Skipping malformed email entry (value suppressed).');
      continue;
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      valid.push(trimmed);
    }
  }
  return valid;
}

function listLocalMigrations(migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  return files.map((file) => ({
    file,
    version: file.slice(0, 14),
  }));
}

function loadTempEnvFile(tempPath = TEMP_ENV_PATH) {
  if (!fs.existsSync(tempPath)) return { loaded: false, values: {} };
  try {
    const mode = fs.statSync(tempPath).mode & 0o777;
    if (mode !== 0o600 && mode !== 0o400) {
      console.warn(`WARNING: Temporary env file permissions are ${mode.toString(8)}; recommended 600.`);
    }
  } catch {
    // Ignore stat errors
  }
  const values = {};
  const lines = fs.readFileSync(tempPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    if (k !== 'SUPABASE_DB_URL' && k !== 'STAGING_ALLOWED_EMAILS') continue;
    let v = trimmed.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    values[k] = v;
  }
  return { loaded: true, values };
}

function runSupabaseCli(args, options = {}) {
  const cliPath = options.cliPath || DEFAULT_CLI_PATH;
  const env = {
    ...process.env,
    PATH: `${path.join(process.env.HOME || '', '.local', 'bin')}:${process.env.PATH || ''}`,
  };
  const res = spawnSync(cliPath, args, {
    cwd: options.cwd || REPO_ROOT,
    env,
    encoding: 'utf8',
    timeout: options.timeoutMs || 120000,
  });
  return {
    status: res.status === null ? 1 : res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    error: res.error || null,
  };
}

async function querySchemaPrivileges(client) {
  const { rows } = await client.query(`
    SELECT
      has_schema_privilege('public', 'public', 'USAGE') AS pub,
      has_schema_privilege('anon', 'public', 'USAGE') AS anon,
      has_schema_privilege('authenticated', 'public', 'USAGE') AS auth,
      has_schema_privilege('service_role', 'public', 'USAGE') AS svc
  `);
  return rows[0];
}

async function attemptAndVerifyContainment(target, existingClient, options = {}) {
  let client = existingClient;
  let ownedClient = false;
  let revokeOk = false;
  let verified = false;
  let privileges = null;

  try {
    if (!client) {
      client = createPgClient(target, options);
      ownedClient = true;
      await client.connect();
    }
    try {
      await client.query('ROLLBACK').catch(() => {});
      await client.query('REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated');
      await client.query("SELECT pg_notify('pgrst', 'reload schema')");
      revokeOk = true;
    } catch {
      // Retry on a fresh connection if original connection dropped
      if (ownedClient) {
        await client.end().catch(() => {});
      }
      client = createPgClient(target, options);
      ownedClient = true;
      await client.connect();
      await client.query('REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated');
      await client.query("SELECT pg_notify('pgrst', 'reload schema')");
      revokeOk = true;
    }

    privileges = await querySchemaPrivileges(client);
    verified = privileges.pub === false && privileges.anon === false && privileges.auth === false;
  } catch (err) {
    console.error('CONTAINMENT_ERROR:', sanitizeError(err));
  } finally {
    if (ownedClient && client) {
      await client.end().catch(() => {});
    }
  }

  return { revokeOk, verified, privileges };
}

async function runDeployment(config = {}) {
  const log = config.logger || console.log;
  const warn = config.warnLogger || console.warn;
  const errLog = config.errorLogger || console.error;
  const confirmDeploy = config.confirmDeploy === true;
  const migrationsDir = config.migrationsDir || DEFAULT_MIGRATIONS_DIR;
  const allowedEmails = parseAllowedEmails(config.allowedEmailsRaw || '');
  const runCli = config.runCliFn || runSupabaseCli;

  const target = validateTargetUrl(config.dbUrl, {
    expectedRef: config.expectedRef || EXPECTED_REF,
    allowLocalTestTarget: config.allowLocalTestTarget === true,
  });

  const localMigrations = listLocalMigrations(migrationsDir);
  if (localMigrations.length < 14) {
    throw new Error(`CRITICAL: Expected at least 14 local migrations, found ${localMigrations.length}.`);
  }

  log(`=== 1. Verified Target Identity (${target.mode}) ===`);
  log(`  Host valid: true | User valid: true | TLS verify: ${target.isLocal ? 'local_test' : 'strict_ca'}`);
  log(`  Local migrations: ${localMigrations.length}`);

  const client = createPgClient(target, config);
  let prelockStarted = false;
  let restored = false;

  try {
    await client.connect();
    const tlsEncrypted = Boolean(client.connection && client.connection.stream && client.connection.stream.encrypted);

    // Stage 1: Direct pg Read-Only Preflight
    log('=== 2. Direct PostgreSQL Read-Only Preflight ===');
    const pre = await client.query(`
      SELECT
        current_database() AS db,
        current_user AS usr,
        to_regclass('auth.users') IS NOT NULL AS has_auth_users,
        (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public') AS public_tables,
        to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS has_migrations_table,
        to_regnamespace('app_private') IS NOT NULL AS has_app_private,
        to_regclass('app_private.staging_access_config') IS NOT NULL AS has_staging_config,
        to_regclass('app_private.staging_allowed_identities') IS NOT NULL AS has_allowed_identities,
        (SELECT count(*)::int FROM auth.users) AS auth_users,
        has_schema_privilege('public', 'public', 'USAGE') AS pub_usage,
        has_schema_privilege('anon', 'public', 'USAGE') AS anon_usage,
        has_schema_privilege('authenticated', 'public', 'USAGE') AS auth_usage,
        has_schema_privilege('service_role', 'public', 'USAGE') AS svc_usage
    `);
    const pf = pre.rows[0];
    if (!pf || pf.has_auth_users !== true) {
      throw new Error('CRITICAL: Target database does not look like a Supabase Postgres project (auth.users missing).');
    }
    if (!target.isLocal && pf.db !== 'postgres') {
      throw new Error(`CRITICAL: Unexpected target database name "${pf.db}". Expected "postgres".`);
    }
    if (pf.public_tables > 0 && pf.has_staging_config !== true) {
      throw new Error(
        `CRITICAL: Target DB already has ${pf.public_tables} public tables WITHOUT app_private.staging_access_config. Aborting to protect unrelated data.`,
      );
    }
    log(
      `PREFLIGHT_GUARD=PASS (tls_encrypted=${tlsEncrypted}, db=${pf.db}, public_tables=${pf.public_tables}, has_migrations=${pf.has_migrations_table}, has_staging_config=${pf.has_staging_config}, auth_users=${pf.auth_users}, privs=pub:${pf.pub_usage}/anon:${pf.anon_usage}/auth:${pf.auth_usage}/svc:${pf.svc_usage})`,
    );

    if (config.readOnlyOnly === true) {
      return { ok: true, mode: 'read_only', preflight: { ...pf, tlsEncrypted }, migrationsCount: localMigrations.length };
    }

    // Stage 2: Dry-run migration preview via Supabase CLI
    log('=== 3. Migration Dry-Run Preview ===');
    const dryRes = runCli(['db', 'push', `--remote=${target.rawUrl}`, '--dry-run']);
    if (dryRes.status !== 0) {
      throw new Error(`Dry-run failed (exit ${dryRes.status}): ${sanitizeError(dryRes.stderr || dryRes.stdout || dryRes.error)}`);
    }
    if (dryRes.stdout.trim()) log(sanitizeError(dryRes.stdout.trim()));

    if (!confirmDeploy) {
      log('');
      log('DRY RUN COMPLETE. Nothing was modified on the target database.');
      log(`To deploy fail-closed (${localMigrations.length} migrations), run with CONFIRM_DEPLOY=1.`);
      return { ok: true, mode: 'dry_run', preflight: { ...pf, tlsEncrypted }, migrationsCount: localMigrations.length };
    }

    // Stage 3: Atomic Fail-Closed Pre-Lock + Staging Allowlist Initialization
    log('=== 4. Atomic Fail-Closed Pre-Lock (direct pg transaction) ===');
    prelockStarted = true;
    await client.query('BEGIN');
    await client.query('REVOKE USAGE ON SCHEMA public FROM PUBLIC, anon, authenticated');
    const lockCheck = await querySchemaPrivileges(client);
    if (lockCheck.pub || lockCheck.anon || lockCheck.auth) {
      throw new Error(`PRELOCK_FAILED: public schema USAGE remained granted (${JSON.stringify(lockCheck)})`);
    }
    await client.query('CREATE SCHEMA IF NOT EXISTS app_private');
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_private.staging_access_config (
        id SMALLINT PRIMARY KEY CHECK (id = 1),
        enforce_allowlist BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await client.query(`
      INSERT INTO app_private.staging_access_config (id, enforce_allowlist)
      VALUES (1, TRUE)
      ON CONFLICT (id) DO UPDATE SET enforce_allowlist = TRUE, updated_at = now()
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_private.staging_allowed_identities (
        email TEXT PRIMARY KEY CHECK (email = lower(email) AND position('@' in email) > 1),
        role_label TEXT NOT NULL DEFAULT 'tester',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await client.query('REVOKE ALL ON TABLE app_private.staging_access_config FROM PUBLIC, anon, authenticated');
    await client.query('REVOKE ALL ON TABLE app_private.staging_allowed_identities FROM PUBLIC, anon, authenticated');

    for (const email of allowedEmails) {
      await client.query(
        `INSERT INTO app_private.staging_allowed_identities (email, role_label)
         VALUES ($1, 'tester')
         ON CONFLICT (email) DO NOTHING`,
        [email],
      );
    }
    await client.query("SELECT pg_notify('pgrst', 'reload schema')");
    await client.query('COMMIT');
    log(`PRELOCK_COMPLETE=PASS (enforce_allowlist=true, seeded_emails=${allowedEmails.length}, pub=false, anon=false, auth=false)`);

    // Stage 4: Apply migrations via Supabase CLI (maintains supabase_migrations.schema_migrations)
    log(`=== 5. Applying ${localMigrations.length} Migrations (public schema remains revoked) ===`);
    const pushRes = runCli(['db', 'push', `--remote=${target.rawUrl}`, '--yes']);
    if (pushRes.status !== 0) {
      throw new Error(`supabase db push failed (exit ${pushRes.status}): ${sanitizeError(pushRes.stderr || pushRes.stdout || pushRes.error)}`);
    }

    // Stage 5: Direct pg Post-Push Invariants Verification
    log('=== 6. Verifying Post-Push Security Invariants (direct pg) ===');
    const cfgRes = await client.query(`
      SELECT
        (SELECT c.enforce_allowlist FROM app_private.staging_access_config c WHERE c.id = 1) AS enforce_allowlist,
        (SELECT count(*)::int FROM app_private.staging_allowed_identities) AS allowlisted_count,
        to_regprocedure('app_private.is_staging_access_allowed(uuid)') IS NOT NULL AS has_allowlist_fn
    `);
    const cfg = cfgRes.rows[0];
    if (!cfg || cfg.enforce_allowlist !== true || cfg.has_allowlist_fn !== true) {
      throw new Error(`POST_PUSH_INVARIANT_FAILED: allowlist config invalid (${JSON.stringify(cfg)})`);
    }

    const migRows = await client.query('SELECT version FROM supabase_migrations.schema_migrations ORDER BY version');
    const appliedSet = new Set(migRows.rows.map((r) => String(r.version)));
    const missing = localMigrations.filter((m) => !appliedSet.has(m.version)).map((m) => m.version);
    if (missing.length > 0) {
      throw new Error(`POST_PUSH_INVARIANT_FAILED: missing migrations: ${missing.join(', ')}`);
    }

    const noRlsRes = await client.query(`
      SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
    `);
    if (noRlsRes.rows.length > 0) {
      throw new Error(`POST_PUSH_INVARIANT_FAILED: public tables without RLS: ${noRlsRes.rows.map((r) => r.relname).join(', ')}`);
    }

    const secDefLeakRes = await client.query(`
      SELECT p.proname
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.prosecdef = true
        AND (has_function_privilege('anon', p.oid, 'EXECUTE')
             OR has_function_privilege('public', p.oid, 'EXECUTE'))
    `);
    if (secDefLeakRes.rows.length > 0) {
      throw new Error(`POST_PUSH_INVARIANT_FAILED: SECURITY DEFINER executable by PUBLIC/anon: ${secDefLeakRes.rows.map((r) => r.proname).join(', ')}`);
    }

    const sysAccRes = await client.query(`
      SELECT count(*)::int AS valid_count
      FROM public.financial_accounts fa
      WHERE fa.owner_user_id IS NULL
        AND fa.company_id IS NULL
        AND (
          (fa.id = '00000000-0000-4000-a000-000000000001' AND fa.account_kind = 'system_funding')
          OR (fa.id = '00000000-0000-4000-a000-000000000002' AND fa.account_kind = 'system_revenue')
          OR (fa.id = '00000000-0000-4000-a000-000000000003' AND fa.account_kind = 'system_expense')
        )
    `);
    const validSystemAccounts = sysAccRes.rows[0] ? sysAccRes.rows[0].valid_count : 0;
    if (validSystemAccounts !== 3) {
      throw new Error(`POST_PUSH_INVARIANT_FAILED: expected 3 system financial accounts, found ${validSystemAccounts}`);
    }

    const stillLocked = await querySchemaPrivileges(client);
    if (stillLocked.pub || stillLocked.anon || stillLocked.auth) {
      throw new Error(`POST_PUSH_INVARIANT_FAILED: public schema unlocked prematurely (${JSON.stringify(stillLocked)})`);
    }

    if (typeof config.beforeRestoreHook === 'function') {
      await config.beforeRestoreHook(client);
    }

    log(
      `POST_PUSH_INVARIANTS=PASS (migrations=${appliedSet.size}, enforce_allowlist=true, allowlisted_count=${cfg.allowlisted_count}, system_accounts=3, tables_without_rls=0, secdef_public_leaks=0)`,
    );

    // Stage 6: Atomic Restore of explicit anon/authenticated USAGE (NEVER PUBLIC!)
    log('=== 7. Restoring Explicit anon/authenticated Schema USAGE (PUBLIC stays revoked) ===');
    await client.query('BEGIN');
    await client.query('GRANT USAGE ON SCHEMA public TO anon, authenticated');
    const postPrivs = await querySchemaPrivileges(client);
    if (postPrivs.pub !== false || postPrivs.anon !== true || postPrivs.auth !== true || postPrivs.svc !== true) {
      throw new Error(`RESTORE_INVARIANT_FAILED: unexpected schema privileges (${JSON.stringify(postPrivs)})`);
    }
    await client.query("SELECT pg_notify('pgrst', 'reload schema')");
    await client.query('COMMIT');
    restored = true;
    log(`SCHEMA_USAGE_RESTORED=PASS (pub=${postPrivs.pub}, anon=${postPrivs.anon}, auth=${postPrivs.auth}, svc=${postPrivs.svc})`);

    // Stage 7: Remote Security Advisors (non-fatal)
    log('=== 8. Running Security Advisors ===');
    const advRes = runCli(['db', 'advisors', `--remote=${target.rawUrl}`, '--type', 'security']);
    if (advRes.status === 0) {
      log(sanitizeError((advRes.stdout || 'Advisors completed with no output.').trim()));
    } else {
      warn(`WARNING: db advisors exited ${advRes.status}: ${sanitizeError(advRes.stderr || advRes.stdout)}`);
    }

    log('=== 9. Deployment Complete — Remaining Manual Dashboard Steps ===');
    log('  1) Enable Authentication -> Providers -> Google with Web OAuth Client ID + Secret.');
    log("  2) Keep 'Skip nonce checks' DISABLED (OFF).");
    log('  3) Recommended: disable Email signup (external.email = false) on Staging.');

    return {
      ok: true,
      mode: 'deployed',
      tlsEncrypted,
      migrationsApplied: appliedSet.size,
      enforceAllowlist: true,
      allowlistedCount: cfg.allowlisted_count,
      privileges: postPrivs,
    };
  } catch (err) {
    errLog('DEPLOY_ERROR:', sanitizeError(err));
    if (prelockStarted && !restored) {
      errLog('Verifying fail-closed containment...');
      const containment = await attemptAndVerifyContainment(target, client, config);
      if (containment.verified) {
        errLog(
          `FAIL-CLOSED CONTAINMENT VERIFIED: pub=false, anon=false, auth=false (revoke_ok=${containment.revokeOk}).`,
        );
      } else {
        errLog(
          `CRITICAL WARNING: FAIL-CLOSED CONTAINMENT COULD NOT BE VERIFIED (revoke_ok=${containment.revokeOk}) — CHECK PUBLIC SCHEMA PRIVILEGES MANUALLY!`,
        );
      }
      err.containment = containment;
    }
    throw err;
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  let usedTempEnv = false;
  let dbUrl = process.env.SUPABASE_DB_URL || '';
  let allowedEmailsRaw = process.env.STAGING_ALLOWED_EMAILS || '';

  if (!dbUrl) {
    const tmp = loadTempEnvFile(TEMP_ENV_PATH);
    if (tmp.loaded) {
      usedTempEnv = true;
      dbUrl = tmp.values.SUPABASE_DB_URL || '';
      if (!allowedEmailsRaw && tmp.values.STAGING_ALLOWED_EMAILS) {
        allowedEmailsRaw = tmp.values.STAGING_ALLOWED_EMAILS;
      }
    }
  }

  try {
    await runDeployment({
      dbUrl,
      allowedEmailsRaw,
      confirmDeploy: process.env.CONFIRM_DEPLOY === '1',
      readOnlyOnly: process.env.READ_ONLY_CHECK === '1',
    });
  } finally {
    if (usedTempEnv && process.env.CLEANUP_TEMP_ENV === '1' && fs.existsSync(TEMP_ENV_PATH)) {
      fs.unlinkSync(TEMP_ENV_PATH);
      console.log('Temporary deploy credential file removed.');
    }
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(sanitizeError(err));
    process.exit(1);
  });
}

module.exports = {
  EXPECTED_REF,
  DEFAULT_CA_PATH,
  validateTargetUrl,
  buildSslConfig,
  parseAllowedEmails,
  sanitizeError,
  attemptAndVerifyContainment,
  runDeployment,
};
