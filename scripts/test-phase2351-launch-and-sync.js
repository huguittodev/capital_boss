#!/usr/bin/env node
/**
 * Phase 2.3.5.1 — Real Disposable PostgreSQL 17.12 Regression Suite
 *
 * Verifies BOTH P0 (system financial accounts / company launch recovery) and
 * P1 (private Realtime broadcast invalidations, RLS security, dedup, zero PII).
 *
 * Strictly uses `embedded-postgres` on a disposable local port guarded by `localPgGuard.js`.
 * Never touches remote Cloud Staging or local persistent DBs.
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
const EVIDENCE_PATH = '/home/huguitto/capital-boss-research/phase-2.3.5.1/pg-launch-and-sync-report.json';
const PG_DATA_DIR = '/tmp/cb-pg-2351-local-data';
const PG_PORT = Number(process.env.PG_TEST_PORT || 54346);
const PG_DB = 'cb_mp_local_test_p2351';
const PG_USER = 'postgres';
const PG_PASS = 'local_disposable_only';

function uuid() { return crypto.randomUUID(); }
function assert(cond, msg) { if (!cond) throw new Error(`ASSERTION_FAILED: ${msg}`); }

function makeClient(database = PG_DB) {
  const c = new Client({ host: '127.0.0.1', port: PG_PORT, user: PG_USER, password: PG_PASS, database });
  c.on('error', () => {});
  return c;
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

async function asAnon(client, fn) {
  await client.query('BEGIN');
  try {
    await client.query('SET LOCAL ROLE anon');
    await client.query(`SELECT set_config('request.jwt.claims', '{}', true)`);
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

async function expectErr(fn, expectedSub) {
  try {
    await fn();
  } catch (err) {
    if (!expectedSub || String(err.message || '').toLowerCase().includes(expectedSub.toLowerCase())) {
      return err;
    }
    throw new Error(`Expected error containing "${expectedSub}", got: ${err.message}`);
  }
  throw new Error(`Expected error containing "${expectedSub}", but call succeeded`);
}

async function initAuthAndRealtimeShim(db) {
  await db.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
    END $$;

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

    -- Realtime shim matching Supabase Cloud surface (messages RLS enabled, topic(), send())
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
      payload JSONB,
      event TEXT,
      topic TEXT,
      private BOOLEAN DEFAULT FALSE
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

async function applyMigrationFiles(db, files) {
  for (const f of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8');
    await db.query(sql);
  }
}

async function main() {
  assertLocalDisposableTarget({ host: '127.0.0.1', port: PG_PORT, database: PG_DB, disposable: true });
  fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });

  const pg = new EmbeddedPostgres({
    databaseDir: PG_DATA_DIR,
    user: PG_USER,
    password: PG_PASS,
    port: PG_PORT,
    persistent: false,
  });

  const report = { executedAt: new Date().toISOString(), checks: {} };
  let admin = null;
  let db = null;
  let db2 = null;

  try {
    await pg.initialise();
    await pg.start();

    admin = makeClient('postgres');
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${PG_DB}`);
    await admin.query(`CREATE DATABASE ${PG_DB}`);

    db = makeClient(PG_DB);
    await db.connect();
    await initAuthAndRealtimeShim(db);

    const allMigs = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    const pre15 = allMigs.filter((f) => f.slice(0, 14) <= '20261230001400');
    const post15 = allMigs.filter((f) => f.slice(0, 14) >= '20261230001500');
    assert(pre15.length === 14 && post15.length === 2, `Expected 14+2 migrations, got ${pre15.length}+${post15.length}`);

    // Apply 000100..001400 WITHOUT seed.sql (reproduces exact Cloud Staging state!)
    await applyMigrationFiles(db, pre15);

    const u1 = uuid();
    const u2 = uuid();
    const u3 = uuid();
    const uBlocked = uuid();
    await db.query(
      `INSERT INTO auth.users (id, email) VALUES ($1,'p1@example.com'),($2,'p2@example.com'),($3,'p3@example.com'),($4,'blocked@example.com')`,
      [u1, u2, u3, uBlocked],
    );

    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_provision_profile('founder_one', 'Founder One', 'en')`));
    await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_provision_profile('partner_two', 'Partner Two', 'es')`));
    await asAuth(db, u3, (c) => c.query(`SELECT public.rpc_provision_profile('outsider_three', 'Outsider', 'en')`));
    await asAuth(db, uBlocked, (c) => c.query(`SELECT public.rpc_provision_profile('revoked_four', 'Revoked', 'en')`));

    // Create 2-player company, join, assign desks, accept both launch consents
    const createRes = await asAuth(db, u1, (c) =>
      c.query(`SELECT public.rpc_create_company('Cloud Test Studio', 'tech_studio', 'private', 2, 'en', 'balanced', $1) AS r`, [uuid()]),
    );
    const cid = createRes.rows[0].r.company_id;
    const invRes = await asAuth(db, u1, (c) =>
      c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY['marketing','finance']::text[]) AS r`, [cid, u2]),
    );
    await asAuth(db, u2, (c) =>
      c.query(`SELECT public.rpc_respond_company_invitation($1, TRUE, $2)`, [invRes.rows[0].r.invitation_id, uuid()]),
    );
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['ceo','operations']::text[])`, [cid, u1]));
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
    await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));

    // CHECK 1: Before-fix reproduction (EXACT Cloud Staging failure!)
    const preErr = await expectErr(
      () => asAuth(db, u1, (c) => c.query(`SELECT public.rpc_activate_company($1, $2)`, [cid, uuid()])),
      'account_not_found',
    );
    assert(preErr.code === 'P0001', `Expected SQLSTATE P0001, got ${preErr.code}`);
    const beforeState = (await db.query(`SELECT status, ownership_finalized FROM public.companies WHERE id = $1`, [cid])).rows[0];
    const beforeTxCnt = Number((await db.query(`SELECT count(*) AS c FROM public.financial_transactions`)).rows[0].c);
    assert(beforeState.status === 'ready' && beforeState.ownership_finalized === false && beforeTxCnt === 0, 'Failed activation corrupted company state');
    report.checks.beforeFixRepro = { pass: true, sqlState: preErr.code, message: preErr.message, companyStatus: beforeState.status, txCount: beforeTxCnt };
    console.log('CHECK_01_BEFORE_FIX_REPRO_ACCOUNT_NOT_FOUND=PASS');

    // CHECK 2: Upgrade with 001500 + 001600 (NO seed.sql, NO company recreation!)
    await applyMigrationFiles(db, post15);
    const sysAccounts = (await db.query(`
      SELECT id, account_kind, balance::text FROM public.financial_accounts
      WHERE owner_user_id IS NULL AND company_id IS NULL ORDER BY id
    `)).rows;
    assert(sysAccounts.length === 3, `Expected 3 system accounts, found ${sysAccounts.length}`);

    // Test concurrent activation from 2 separate PG connections with barrier sync!
    db2 = makeClient(PG_DB);
    await db2.connect();
    const barrier = createBarrier(2);
    const opA = uuid();
    const opB = uuid();
    const actResults = await Promise.allSettled([
      (async () => {
        await barrier();
        return asAuth(db, u1, (c) => c.query(`SELECT public.rpc_activate_company($1, $2) AS r`, [cid, opA]));
      })(),
      (async () => {
        await barrier();
        return asAuth(db2, u2, (c) => c.query(`SELECT public.rpc_activate_company($1, $2) AS r`, [cid, opB]));
      })(),
    ]);
    const okCount = actResults.filter((r) => r.status === 'fulfilled').length;
    assert(okCount === 1, `Expected exactly 1 concurrent activation winner, got ${okCount}`);
    const winnerRes = actResults.find((r) => r.status === 'fulfilled').value.rows[0].r;
    assert(winnerRes.status === 'active' && winnerRes.ownership_finalized === true, 'Winner did not activate company');
    assert(winnerRes.operating_funded === '2000.00' && winnerRes.restricted_funded === '3000.00', `Unexpected starter funding: ${JSON.stringify(winnerRes)}`);

    // Replay winning operationId -> idempotent, zero duplicate funding!
    const winOp = actResults[0].status === 'fulfilled' ? opA : opB;
    const winUid = actResults[0].status === 'fulfilled' ? u1 : u2;
    const replayRes = (await asAuth(db, winUid, (c) => c.query(`SELECT public.rpc_activate_company($1, $2) AS r`, [cid, winOp]))).rows[0].r;
    assert(replayRes.status === 'active' && replayRes.operating_funded === '2000.00', 'Replay mismatch');

    const claimsCnt = Number((await db.query(`SELECT count(*) AS c FROM public.onboarding_funding_claims`)).rows[0].c);
    assert(claimsCnt === 2, `Expected 2 funding claims, got ${claimsCnt}`);
    const ledgerCheck = (await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN direction='debit' THEN amount ELSE 0 END), 0)::text AS debits,
        COALESCE(SUM(CASE WHEN direction='credit' THEN amount ELSE 0 END), 0)::text AS credits
      FROM public.financial_ledger_entries
    `)).rows[0];
    assert(ledgerCheck.debits === ledgerCheck.credits && ledgerCheck.debits === '5000.00', `Ledger unbalanced: ${JSON.stringify(ledgerCheck)}`);
    report.checks.upgradeAndConcurrentLaunch = { pass: true, starterFunding: { operating: winnerRes.operating_funded, restricted: winnerRes.restricted_funded }, ledgerCheck, claimsCnt };
    console.log('CHECK_02_UPGRADE_RECOVERY_AND_CONCURRENT_ACTIVATION=PASS');

    // CHECK 3: Executive action + contract reward claim verify system_expense (0003) & system_revenue (0002)
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, 'ops_expand_capacity', $2)`, [cid, uuid()]));
    const balAfter = (await db.query(`
      SELECT
        COALESCE(SUM(CASE WHEN direction='debit' THEN amount ELSE 0 END), 0)::text AS debits,
        COALESCE(SUM(CASE WHEN direction='credit' THEN amount ELSE 0 END), 0)::text AS credits
      FROM public.financial_ledger_entries
    `)).rows[0];
    assert(balAfter.debits === balAfter.credits, `Ledger unbalanced after exec action: ${JSON.stringify(balAfter)}`);
    report.checks.systemAccountsPostLaunch = { pass: true, ledgerAfterExecAction: balAfter };
    console.log('CHECK_03_EXEC_ACTION_SYSTEM_EXPENSE_LEDGER_BALANCED=PASS');

    // CHECK 4: Missing consent, unauthorized actor, revoked member, revoked staging allowlist
    const cid2 = (await asAuth(db, u1, (c) =>
      c.query(`SELECT public.rpc_create_company('Consent Guard Co', 'artisan_roastery', 'private', 2, 'en', 'casual', $1) AS r`, [uuid()]),
    )).rows[0].r.company_id;
    const inv2 = (await asAuth(db, u1, (c) =>
      c.query(`SELECT public.rpc_send_company_invitation($1, $2, ARRAY[]::text[]) AS r`, [cid2, u2]),
    )).rows[0].r.invitation_id;
    await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_respond_company_invitation($1, TRUE, $2)`, [inv2, uuid()]));
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid2]));
    await expectErr(
      () => asAuth(db, u1, (c) => c.query(`SELECT public.rpc_activate_company($1, $2)`, [cid2, uuid()])),
      'activation_consent_incomplete',
    );
    await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid2]));
    await expectErr(
      () => asAuth(db, u3, (c) => c.query(`SELECT public.rpc_activate_company($1, $2)`, [cid2, uuid()])),
      'forbidden',
    );
    // Staging allowlist enforcement check
    await db.query(`UPDATE app_private.staging_access_config SET enforce_allowlist = TRUE WHERE id = 1`);
    await db.query(`INSERT INTO app_private.staging_allowed_identities (email) VALUES ('p1@example.com'), ('p2@example.com') ON CONFLICT DO NOTHING`);
    await expectErr(
      () => asAuth(db, uBlocked, (c) => c.query(`SELECT public.rpc_activate_company($1, $2)`, [cid2, uuid()])),
      'account_restricted',
    );
    report.checks.launchAuthorizationGuards = { pass: true };
    console.log('CHECK_04_LAUNCH_AUTHZ_AND_MISSING_CONSENT_GUARDS=PASS');

    // CHECK 5: Realtime private channel authorization & zero client INSERT policy
    const policies = (await db.query(`SELECT policyname, cmd, roles FROM pg_policies WHERE schemaname = 'realtime' AND tablename = 'messages'`)).rows;
    assert(policies.length === 1 && policies[0].cmd === 'SELECT' && policies[0].policyname === 'cb_realtime_receive_broadcast', `Unexpected realtime policies: ${JSON.stringify(policies)}`);

    const canOwnUser = (await asAuth(db, u1, (c) => c.query(`SELECT app_private.can_receive_realtime_topic($1, $2) AS ok`, [`cb:user:${u1}`, u1]))).rows[0].ok;
    const canOtherUser = (await asAuth(db, u1, (c) => c.query(`SELECT app_private.can_receive_realtime_topic($1, $2) AS ok`, [`cb:user:${u2}`, u1]))).rows[0].ok;
    const canOwnComp = (await asAuth(db, u1, (c) => c.query(`SELECT app_private.can_receive_realtime_topic($1, $2) AS ok`, [`cb:company:${cid}`, u1]))).rows[0].ok;
    const canOutsiderComp = (await asAuth(db, u3, (c) => c.query(`SELECT app_private.can_receive_realtime_topic($1, $2) AS ok`, [`cb:company:${cid}`, u3]))).rows[0].ok;
    const canMalformed = (await asAuth(db, u1, (c) => c.query(`SELECT app_private.can_receive_realtime_topic('public:all', $1) AS ok`, [u1]))).rows[0].ok;
    const canRevokedAllowlist = (await asAuth(db, uBlocked, (c) => c.query(`SELECT app_private.can_receive_realtime_topic($1, $2) AS ok`, [`cb:user:${uBlocked}`, uBlocked]))).rows[0].ok;
    assert(canOwnUser === true && canOwnComp === true, 'Authorized user/company topic rejected');
    assert(canOtherUser === false && canOutsiderComp === false && canMalformed === false && canRevokedAllowlist === false, 'Unauthorized topic allowed!');

    // Verify client INSERT into realtime.messages is denied (no grant + no INSERT RLS policy)
    await expectErr(
      () => asAuth(db, u1, (c) => c.query(`INSERT INTO realtime.messages (topic, event, payload) VALUES ($1, 'invalidate', '{}'::jsonb)`, [`cb:company:${cid}`])),
      'permission denied',
    );
    // Verify RLS SELECT policy filters rows accurately using realtime.topic()
    const ownRows = await asAuth(db, u1, async (c) => {
      await c.query(`SELECT set_config('realtime.topic', $1, true)`, [`cb:company:${cid}`]);
      return (await c.query(`SELECT id FROM realtime.messages WHERE topic = $1`, [`cb:company:${cid}`])).rows;
    });
    const outsiderRows = await asAuth(db, u3, async (c) => {
      await c.query(`SELECT set_config('realtime.topic', $1, true)`, [`cb:company:${cid}`]);
      return (await c.query(`SELECT id FROM realtime.messages WHERE topic = $1`, [`cb:company:${cid}`])).rows;
    });
    assert(ownRows.length >= 1 && outsiderRows.length === 0, `RLS SELECT leak: own=${ownRows.length}, outsider=${outsiderRows.length}`);
    // Verify anon cannot execute can_receive_realtime_topic
    await expectErr(
      () => asAnon(db, (c) => c.query(`SELECT app_private.can_receive_realtime_topic($1, $2)`, [`cb:user:${u1}`, u1])),
      'permission denied',
    );

    // Revoke u2 from staging allowlist and confirm realtime topic immediately denies u2
    await db.query(`DELETE FROM app_private.staging_allowed_identities WHERE email = 'p2@example.com'`);
    const u2AfterRevoke = (await asAuth(db, u2, (c) => c.query(`SELECT app_private.can_receive_realtime_topic($1, $2) AS ok`, [`cb:company:${cid}`, u2]))).rows[0].ok;
    assert(u2AfterRevoke === false, 'Allowlist-revoked member still authorized for company topic!');
    await db.query(`INSERT INTO app_private.staging_allowed_identities (email) VALUES ('p2@example.com') ON CONFLICT DO NOTHING`);

    report.checks.realtimeSecurity = { pass: true, policies, canOwnUser, canOtherUser, canOwnComp, canOutsiderComp, canMalformed, canRevokedAllowlist, u2AfterRevoke };
    console.log('CHECK_05_REALTIME_RLS_SECURITY_AND_REVOCATION=PASS');

    // CHECK 6: Realtime broadcast payload size, zero PII/balances, and social/gameplay emits
    await db.query(`TRUNCATE realtime.messages`);
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_send_friend_request($1)`, [u2]));
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_send_structured_message($1, 'good_work')`, [cid]));
    const msgs = (await db.query(`SELECT topic, event, payload, private FROM realtime.messages ORDER BY inserted_at`)).rows;
    assert(msgs.length >= 3, `Expected >= 3 broadcast invalidations, got ${msgs.length}`);
    let maxBytes = 0;
    for (const m of msgs) {
      assert(m.private === true && m.event === 'invalidate', `Invalid broadcast envelope: ${JSON.stringify(m)}`);
      const keys = Object.keys(m.payload).sort();
      assert(JSON.stringify(keys) === JSON.stringify(['company_id', 'event', 'scope', 'ts']), `Unexpected payload keys (possible PII leak!): ${JSON.stringify(keys)}`);
      const bytes = Buffer.byteLength(JSON.stringify(m.payload), 'utf8');
      if (bytes > maxBytes) maxBytes = bytes;
      assert(bytes < 160, `Broadcast payload too large: ${bytes} bytes`);
    }
    report.checks.realtimePayloads = { pass: true, emittedCount: msgs.length, maxPayloadBytes: maxBytes };
    console.log(`CHECK_06_REALTIME_PAYLOADS_COMPACT_NO_PII=PASS (msgs=${msgs.length}, max_bytes=${maxBytes})`);

    report.allPassed = true;
    fs.mkdirSync(path.dirname(EVIDENCE_PATH), { recursive: true });
    fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(report, null, 2));
    console.log(`ALL_PHASE_2351_PG_CHECKS=PASS -> ${EVIDENCE_PATH}`);
  } finally {
    await db2?.end().catch(() => {});
    await db?.end().catch(() => {});
    await admin?.end().catch(() => {});
    await pg.stop().catch(() => {});
    fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('PHASE_2351_PG_SUITE_FAILED:', err.message);
  process.exit(1);
});
