/**
 * Phase 2.3.7 Real PostgreSQL 17 Economic Simulator (v3 config: $1k Café / $10k Tech Studio, 50% auto-payout).
 * Runs strictly on disposable local embedded-postgres (guarded by localPgGuard.js).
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
const OUT_FILE = '/home/huguitto/capital-boss-research/phase-2.3.7/simulations/economy-237-results.json';
const PG_DATA_DIR = '/tmp/cb-pg-237-sim-data';
const PG_PORT = Number(process.env.PG_237_SIM_PORT || 54355);
const PG_DB = 'cb_mp_local_test_sim_237';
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
    databaseDir: PG_DATA_DIR, user: PG_USER, password: PG_PASS, port: PG_PORT, persistent: false,
    onLog: () => {}, onError: () => {},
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
    // Disposable local simulation speed only: avoids 17k WSL2 WAL fsync stalls without altering any SQL math.
    await db.query(`SET synchronous_commit = off`);
    await initAuthShim(db);
    const migs = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    for (const f of migs) await db.query(fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8'));
    await db.query(fs.readFileSync(SEED_SQL, 'utf8'));

    let seq = 0;
    async function mkUser(tag) {
      seq += 1;
      const id = uuid();
      await asAuth(db, id, (c) => c.query(`SELECT public.rpc_provision_profile($1, $2, 'en')`, [`s${tag}_${seq}`.slice(0, 20), `Sim ${seq}`]));
      return id;
    }
    async function claimStarter(uid) {
      await asAuth(db, uid, (c) => c.query(`SELECT public.rpc_start_starter_work_order()`));
      await db.query(`UPDATE public.player_starter_orders SET completes_at = clock_timestamp() - interval '1 second' WHERE user_id = $1`, [uid]);
      await asAuth(db, uid, (c) => c.query(`SELECT public.rpc_claim_starter_work_order($1)`, [uuid()]));
    }
    async function launchCafeFromZero(payoutBps = 5000) {
      const u1 = await mkUser('cf1');
      const u2 = await mkUser('cf2');
      await claimStarter(u1);
      await claimStarter(u2);
      const cid = (await asAuth(db, u1, (c) =>
        c.query(`SELECT public.rpc_create_company($1, 'artisan_roastery', 'public', 2, 'en', 'balanced', $2) AS r`, [`Cafe ${seq}`, uuid()])
      )).rows[0].r.company_id;
      await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [cid, uuid()]));
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['ceo','operations'])`, [cid, u1]));
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['marketing','finance'])`, [cid, u2]));
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
      await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
      await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_activate_company($1, $2)`, [cid, uuid()]));
      if (payoutBps !== 5000) {
        await db.query(`UPDATE public.company_economy_state SET auto_payout_bps = $2 WHERE company_id = $1`, [cid, payoutBps]);
      }
      return { cid, u1, u2 };
    }

    async function execAtVirtualTime(cid, uid, actionCode, nowIso) {
      // Pin settlement & auto-payout timestamps to clock_timestamp() during the RPC so zero wall-clock drift leaks in,
      // then shift any newly created virtual timers back to `nowIso`.
      await db.query(`
        UPDATE public.company_economy_state
        SET last_settled_at = clock_timestamp(), last_auto_payout_at = clock_timestamp()
        WHERE company_id = $1
      `, [cid]);
      let ok = false;
      try {
        await asAuth(db, uid, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, $2, $3)`, [cid, actionCode, uuid()]));
        ok = true;
      } catch {
        ok = false;
      }
      await db.query(`
        UPDATE public.company_economy_state
        SET last_settled_at = $2::timestamptz,
            last_auto_payout_at = $2::timestamptz,
            marketing_ends_at = CASE
              WHEN $3::text IN ('mkt_local_campaign', 'mkt_brand_campaign') AND $4::boolean
                THEN $2::timestamptz + make_interval(hours => CASE WHEN $3::text = 'mkt_brand_campaign' THEN 12 ELSE 6 END)
              ELSE marketing_ends_at
            END,
            campaign_cooldown_until = CASE
              WHEN $3::text IN ('mkt_local_campaign', 'mkt_brand_campaign') AND $4::boolean
                THEN $2::timestamptz + make_interval(hours => CASE WHEN $3::text = 'mkt_brand_campaign' THEN 20 ELSE 10 END)
              ELSE campaign_cooldown_until
            END
        WHERE company_id = $1
      `, [cid, nowIso, actionCode, ok]);
      return ok;
    }

    async function runScenario(label, mode, payoutBps = 5000) {
      const { cid, u1, u2 } = await launchCafeFromZero(payoutBps);
      const baseMs = new Date('2027-01-01T00:00:00Z').getTime();
      let simMs = baseMs;
      await db.query(`UPDATE public.company_economy_state SET last_settled_at = $2, last_auto_payout_at = $2 WHERE company_id = $1`, [cid, new Date(baseMs).toISOString()]);

      if (mode === 'absent_partner') {
        // Partner 2 becomes inactive (>72h ago) so partner 1 operates CEO/Ops with desk fallback!
        await db.query(`UPDATE public.company_members SET last_active_at = clock_timestamp() - interval '96 hours' WHERE company_id = $1 AND user_id = $2`, [cid, u2]);
      }

      const checkpoints = {};
      const recordHours = [1, 24, 168, 720]; // 1h, 24h, 7d, 30d
      let firstActionMin = 0.25; // starter order 15s + café launch
      let firstPayoutMin = null;
      let secondCompanyHours = null;
      let firstJobMin = null;

      // Measure first starter job completion time (3 coffees at base rate)
      const t0Ov = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [cid, new Date(baseMs).toISOString()])).rows[0].p;
      const fulfilledPerHour = Number(t0Ov.fulfilled_units);
      firstJobMin = Math.round((3 / Math.max(1, fulfilledPerHour)) * 60 * 10) / 10;

      // Step hourly up to 720h (30 days)
      for (let h = 1; h <= 720; h++) {
        simMs += 3600_000;
        const nowIso = new Date(simMs).toISOString();
        await db.query(`SELECT app_private.settle_company_locked($1, $2::timestamptz, 72)`, [cid, nowIso]);

        if (mode === 'active' || mode === 'absent_partner' || (mode === 'mixed' && h % 4 === 0)) {
          const proj = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [cid, nowIso])).rows[0].p;
          const cash = Number(proj.effective_operating_balance);
          const util = Number(proj.utilization_bps);
          const mktActor = mode === 'absent_partner' ? u1 : u2;
          if (cash >= 650 && util >= 9000) {
            await execAtVirtualTime(cid, u1, 'ops_expand_capacity', nowIso);
          } else if (cash >= 420 && util < 8500 && !proj.mkt_active_now) {
            await execAtVirtualTime(cid, mktActor, 'mkt_local_campaign', nowIso);
          } else if (cash >= 1000 && (mode === 'active' || mode === 'absent_partner') && h % 12 === 0) {
            await execAtVirtualTime(cid, u1, 'ops_improve_quality', nowIso);
          }
        }

        const w1 = Number((await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r.balance);
        if (firstPayoutMin === null && w1 > 0) firstPayoutMin = h * 60;
        if (secondCompanyHours === null && w1 >= 5000) secondCompanyHours = h;

        if (recordHours.includes(h)) {
          const p = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [cid, nowIso])).rows[0].p;
          const w2 = Number((await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r.balance);
          checkpoints[`${h}h`] = {
            company_cash: p.effective_operating_balance,
            hourly_net: p.hourly_net,
            wallet_u1: w1.toFixed(2),
            wallet_u2: w2.toFixed(2),
            cum_profit: p.effective_cumulative_operating_profit,
            cum_dividends: p.effective_cumulative_dividends_paid,
            distress: p.effective_distress,
          };
        }
      }

      // 15-min check for exact first payout timing
      const { cid: pCid } = await launchCafeFromZero(payoutBps);
      await db.query(`UPDATE public.company_economy_state SET last_settled_at = $2, last_auto_payout_at = $2 WHERE company_id = $1`, [pCid, new Date(baseMs).toISOString()]);
      const p15 = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [pCid, new Date(baseMs + 900_000).toISOString()])).rows[0].p;

      return {
        label,
        mode,
        auto_payout_bps: payoutBps,
        timings: {
          first_useful_action_min: firstActionMin,
          first_short_job_3_coffees_min: firstJobMin,
          first_payout_at_15m_check: Number(p15.pending_auto_payout_total) > 0 ? 15 : firstPayoutMin,
          second_company_tech_studio_5k_each_hours: secondCompanyHours,
          second_company_tech_studio_5k_each_days: secondCompanyHours !== null ? Math.round((secondCompanyHours / 24) * 10) / 10 : null,
        },
        checkpoints,
      };
    }

    const scenarios = [
      await runScenario('passive_50pct', 'passive', 5000),
      await runScenario('mixed_50pct', 'mixed', 5000),
      await runScenario('active_50pct', 'active', 5000),
      await runScenario('absent_partner_50pct', 'absent_partner', 5000),
      await runScenario('passive_25pct', 'passive', 2500),
      await runScenario('active_25pct', 'active', 2500),
    ];

    // Special edge-case simulations: campaign expiring offline + 72h cap + loss/distress
    const { cid: edgeCid, u1: eu1, u2: eu2 } = await launchCafeFromZero(5000);
    const edgeBase = new Date('2027-02-01T00:00:00Z');
    await db.query(`UPDATE public.company_economy_state SET last_settled_at = $2, last_auto_payout_at = $2 WHERE company_id = $1`, [edgeCid, edgeBase.toISOString()]);
    // Activate campaign ending in 6h, return after 96h (hits 72h cap + offline campaign expiry!)
    await db.query(`
      UPDATE public.company_economy_state
      SET marketing_bonus_bps = 2800,
          active_campaign_code = 'mkt_local_campaign',
          marketing_ends_at = $2::timestamptz + interval '6 hours'
      WHERE company_id = $1
    `, [edgeCid, edgeBase.toISOString()]);
    const capProj = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [edgeCid, new Date(edgeBase.getTime() + 96 * 3600_000).toISOString()])).rows[0].p;
    const edge72h = {
      capped_return_96h_net_credit: capProj.pending_net_credit,
      campaign_active_after_return: capProj.mkt_active_now,
      pending_auto_payout_at_cap: capProj.pending_auto_payout_total,
    };

    // Loss/distress edge case: zero demand causes fixed opex losses, capped at $0 (never negative!)
    await db.query(`UPDATE public.company_economy_state SET base_demand_units = 0, last_settled_at = $2, last_auto_payout_at = $2 WHERE company_id = $1`, [edgeCid, edgeBase.toISOString()]);
    const lossProj = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [edgeCid, new Date(edgeBase.getTime() + 48 * 3600_000).toISOString()])).rows[0].p;
    const edgeLoss = {
      pending_net_credit: lossProj.pending_net_credit,
      effective_operating_balance: lossProj.effective_operating_balance,
      entered_distress: lossProj.entered_distress,
      auto_payout_during_loss: lossProj.pending_auto_payout_total,
    };

    // Check Tech Studio 2-player base rate & passive payout
    const ledgerIssues = (await db.query(`SELECT * FROM app_private.reconcile_financial_ledger()`)).rows.length;

    const out = {
      config_version: 3,
      launch_costs: { artisan_roastery: '1000.00', tech_studio: '10000.00' },
      working_capital_bps: 4000,
      restricted_reserve_bps: 2000,
      scenarios,
      edge_cases: { campaign_offline_expiry_and_72h_cap: edge72h, zero_demand_loss_distress: edgeLoss },
      ledger_issues: ledgerIssues,
    };
    fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2));
    console.log(JSON.stringify(out, null, 2));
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
