/**
 * Phase 2.3.7 Baseline Reproducer (runs strictly on migrations 000100..001600).
 * Reproduces the exact 2.3.6 stale-read behavior on a disposable local PostgreSQL 17 instance:
 *   - Active ~$206/h Tech Studio with 2 equal 50/50 owners, $2,000.00 operating cash, $0.00 wallets
 *   - Active Quality Standard contract with $400.00 revenue goal
 *   - Advances last_settled_at by 10 minutes (600s) with NO action
 *   - Captures: overview cash, contract billed revenue, second client read, next transaction jump,
 *     and six 10-minute intervals reconciling to the full hour.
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
const OUT_FILE = '/home/huguitto/capital-boss-research/phase-2.3.7/baseline-repro.json';
const PG_DATA_DIR = '/tmp/cb-pg-237-repro-data';
const PG_PORT = Number(process.env.PG_REPRO_PORT || 54351);
const PG_DB = 'cb_mp_local_test_repro_237';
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

async function main() {
  assertLocalDisposableTarget({ host: '127.0.0.1', port: PG_PORT, database: PG_DB, disposable: true });
  fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });

  const pg = new EmbeddedPostgres({
    databaseDir: PG_DATA_DIR,
    user: PG_USER,
    password: PG_PASS,
    port: PG_PORT,
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });

  let db;
  try {
    await pg.initialise();
    await pg.start();
    const admin = makeClient('postgres');
    await admin.connect();
    await admin.query(`CREATE DATABASE ${PG_DB}`);
    await admin.end();

    db = makeClient();
    await db.connect();
    await initAuthShim(db);

    // Strictly apply 000100..001600 ONLY (2.3.6 baseline)
    const migs = fs.readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql') && f <= '20261230001600_realtime_broadcast_sync.sql')
      .sort();
    for (const f of migs) {
      await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    }
    await db.query(fs.readFileSync(SEED_SQL, 'utf8'));

    const u1 = uuid();
    const u2 = uuid();
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_provision_profile('repro_u1', 'Owner One', 'en')`));
    await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_provision_profile('repro_u2', 'Owner Two', 'es')`));

    const cid = (await asAuth(db, u1, (c) =>
      c.query(`SELECT public.rpc_create_company('Repro Tech Studio', 'tech_studio', 'public', 2, 'en', 'balanced', $1) AS r`, [uuid()])
    )).rows[0].r.company_id;
    await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [cid, uuid()]));
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['ceo','operations'])`, [cid, u1]));
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['marketing','finance'])`, [cid, u2]));
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
    await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_activate_company($1, $2)`, [cid, uuid()]));

    // Accept quality_standard contract ($400 target revenue at lv1)
    const avail = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r.available;
    const qualCt = avail.find((x) => x.archetype === 'quality_standard');
    await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_contract($1, $2, $3)`, [cid, qualCt.id, uuid()]));

    const t0Overview = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
    const t0Wallet1 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;
    const t0Wallet2 = (await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;

    // Simulate 10 minutes (600s) elapsed with NO action
    await db.query(`
      UPDATE public.company_economy_state
      SET last_settled_at = clock_timestamp() - interval '600 seconds'
      WHERE company_id = $1
    `, [cid]);
    await db.query(`
      UPDATE public.company_contracts
      SET accepted_at = clock_timestamp() - interval '600 seconds',
          expires_at = clock_timestamp() + interval '47 hours 50 minutes'
      WHERE id = $1
    `, [qualCt.id]);

    // Stale reads from owner1 and owner2
    const staleOv1 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
    const staleOv2 = (await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
    const staleCt = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r.active;

    // Now perform settlement (what happens on next transaction/settle)
    const settle1 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_settle_company($1) AS r`, [cid]))).rows[0].r;
    const afterOv = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
    const afterCt = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r.active;
    const remAfter10m = (await db.query(`SELECT settlement_remainder::text AS r FROM public.company_economy_state WHERE company_id = $1`, [cid])).rows[0].r;

    // Continue 5 more exact 10-minute intervals using fixed server timestamps (no wall-clock drift)
    const tBase = new Date('2027-01-01T12:00:00Z');
    await db.query(`
      UPDATE public.company_economy_state
      SET last_settled_at = $2, settlement_remainder = 0
      WHERE company_id = $1
    `, [cid, tBase.toISOString()]);
    const hourlyCredits = [];
    for (let i = 1; i <= 6; i++) {
      const t = new Date(tBase.getTime() + i * 600_000).toISOString();
      const cr = (await db.query(`SELECT app_private.settle_company_locked($1, $2::timestamptz, 72) AS c`, [cid, t])).rows[0].c;
      hourlyCredits.push(Number(cr));
    }
    const hourlySum = Math.round(hourlyCredits.reduce((a, b) => a + b, 0) * 100) / 100;
    const remAfter60m = (await db.query(`SELECT settlement_remainder::text AS r FROM public.company_economy_state WHERE company_id = $1`, [cid])).rows[0].r;

    const afterWallet1 = (await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;
    const afterWallet2 = (await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r;

    const report = {
      baseline_migrations_count: migs.length,
      last_migration: migs[migs.length - 1],
      t0: {
        hourly_net: t0Overview.hourly_net,
        hourly_revenue: t0Overview.hourly_revenue,
        operating_balance: t0Overview.operating_balance,
        distributable_earnings: t0Overview.distributable_earnings,
        wallet_u1: t0Wallet1.balance,
        wallet_u2: t0Wallet2.balance,
        contract_target_revenue: qualCt.target_revenue,
        contract_min_quality: qualCt.min_quality,
      },
      after_10m_no_action_reads: {
        owner1_operating_balance_stale: staleOv1.operating_balance,
        owner2_operating_balance_stale: staleOv2.operating_balance,
        owner1_distributable_stale: staleOv1.distributable_earnings,
        contract_progress_revenue_stale: staleCt.progress_revenue,
        stale_presentation_confirmed: staleOv1.operating_balance === t0Overview.operating_balance && staleOv2.operating_balance === t0Overview.operating_balance,
      },
      after_settle_10m: {
        credited_jump: settle1.credited,
        operating_balance: afterOv.operating_balance,
        distributable_earnings: afterOv.distributable_earnings,
        contract_progress_revenue: afterCt.progress_revenue,
        settlement_remainder: remAfter10m,
        wallet_u1: afterWallet1.balance,
        wallet_u2: afterWallet2.balance,
      },
      six_x_10m_full_hour_reconciliation: {
        interval_credits: hourlyCredits,
        sum_credited: hourlySum.toFixed(2),
        expected_hourly_net: t0Overview.hourly_net,
        exact_match: Math.abs(hourlySum - Number(t0Overview.hourly_net)) < 0.001,
        remainder_after_60m: remAfter60m,
      },
      finding_summary: '2.3.6 overview/contracts read stored balances only (stale presentation, NOT missing credit). Credits appeared as a lump jump on the next write/settle. Manual-only wallets stay $0.00 until payout.',
    };

    fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (db) await db.end().catch(() => {});
    await pg.stop().catch(() => {});
    fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
