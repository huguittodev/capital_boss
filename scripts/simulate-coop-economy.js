/**
 * Phase 2.3 Cooperative Economy Simulator (Executes the ACTUAL PostgreSQL 17.12 Engine!)
 * Never reimplements economic formulas in JavaScript.
 * Simulates:
 *   - 3 differentiated sectors: tech_studio, artisan_roastery, clean_manufacturing
 *   - Team sizes: 2, 3, 4 players
 *   - Activity profiles: casual, moderate, active, inactive
 *   - 8 strategies: balanced, ops_heavy, mkt_heavy, contract_rusher, dividend_drainer,
 *                   starter_farmer, distress_recovery, expansion_rusher
 *   - Horizons: 5m, 15m, 30m, 1h, 8h, 24h, 7d, 30d, 90d
 * Persists raw datasets under /home/huguitto/capital-boss-research/phase-2.3/economic-simulations/.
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
const OUT_DIR = '/home/huguitto/capital-boss-research/phase-2.3/economic-simulations';
const PG_DATA_DIR = '/tmp/cb-pg-23-sim-data';
const PG_PORT = Number(process.env.PG_SIM_PORT || 54347);
const PG_DB = 'cb_mp_local_test_sim_p23';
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
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  }
}
function assert(cond, msg) { if (!cond) throw new Error(`SIM_ASSERTION_FAILED: ${msg}`); }

const SECTORS = ['tech_studio', 'artisan_roastery', 'clean_manufacturing'];
const HORIZONS = [
  { label: '5m', hours: 5 / 60 },
  { label: '15m', hours: 0.25 },
  { label: '30m', hours: 0.5 },
  { label: '1h', hours: 1 },
  { label: '8h', hours: 8 },
  { label: '24h', hours: 24 },
  { label: '7d', hours: 168 },
  { label: '30d', hours: 720 },
  { label: '90d', hours: 2160 },
];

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
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const pg = new EmbeddedPostgres({
    databaseDir: PG_DATA_DIR, user: PG_USER, password: PG_PASS, port: PG_PORT, persistent: false,
    onLog: () => {}, onError: (m) => { if (process.env.PG_DEBUG) console.error('SIM_PG:', m); },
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

    async function launchCo(sector, size, ownerExisting = null) {
      const users = [];
      for (let i = 0; i < size; i++) users.push(i === 0 && ownerExisting ? ownerExisting : await mkUser(sector.slice(0, 3)));
      const cid = (await asAuth(db, users[0], (c) =>
        c.query(`SELECT public.rpc_create_company($1, $2, 'public', $3, 'en', 'balanced', $4) AS r`, [`Sim ${sector} ${seq}`, sector, size, uuid()])
      )).rows[0].r.company_id;
      for (let i = 1; i < size; i++) {
        await asAuth(db, users[i], (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [cid, uuid()]));
      }
      // Assign balanced desks
      await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['ceo','operations'])`, [cid, users[0]]));
      if (users[1]) await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_assign_company_desks($1, $2, ARRAY['marketing','finance'])`, [cid, users[1]]));
      for (const u of users) await asAuth(db, u, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
      const act = (await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_activate_company($1, $2) AS r`, [cid, uuid()]))).rows[0].r;
      return { cid, users, act };
    }

    async function advanceAndSettle(cid, hours) {
      // Respect the 72h cap by stepping in chunks of at most 72h analytically
      let rem = hours;
      while (rem > 0) {
        const step = Math.min(72, rem);
        const seconds = Math.round(step * 3600);
        await db.query(`
          UPDATE public.company_economy_state
          SET last_settled_at = clock_timestamp() - make_interval(secs => $2)
          WHERE company_id = $1
        `, [cid, seconds]);
        await db.query(`SELECT app_private.settle_company_locked($1, clock_timestamp(), 72)`, [cid]);
        rem -= step;
      }
    }

    async function tryExec(cid, uid, action) {
      try {
        await asAuth(db, uid, (c) => c.query(`SELECT public.rpc_execute_executive_action($1, $2, $3)`, [cid, action, uuid()]));
        return true;
      } catch {
        return false;
      }
    }

    async function snapshot(cid, uid) {
      const ov = (await asAuth(db, uid, (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
      return {
        level: ov.company_level,
        xp: ov.company_xp,
        tier: ov.expansion_tier,
        op_balance: Number(ov.operating_balance),
        restricted: Number(ov.restricted_balance),
        hourly_net: Number(ov.hourly_net),
        utilization_pct: Math.round(ov.utilization_bps / 100),
        cum_profit: Number(ov.cumulative_operating_profit),
        cum_dividends: Number(ov.cumulative_dividends_paid),
        distributable: Number(ov.distributable_earnings),
        distress: ov.distress_mode,
        contracts_done: ov.contracts_completed_count,
      };
    }

    // 1. Sector differentiation across all 9 horizons (2-player baseline)
    const sectorCurves = {};
    for (const sector of SECTORS) {
      const { cid, users } = await launchCo(sector, 2);
      const pts = [];
      let prevH = 0;
      for (const h of HORIZONS) {
        await advanceAndSettle(cid, h.hours - prevH);
        prevH = h.hours;
        pts.push({ horizon: h.label, ...(await snapshot(cid, users[0])) });
      }
      sectorCurves[sector] = pts;
    }

    // Verify all 3 sectors produce distinct 24h net profit profiles & remain viable in 2-player mode
    const net24 = SECTORS.map((s) => sectorCurves[s].find((p) => p.horizon === '24h').hourly_net);
    assert(net24.every((v) => v > 0), `All 3 sectors must be viable in 2-player mode: ${JSON.stringify(net24)}`);
    assert(new Set(net24.map((v) => v.toFixed(2))).size >= 2, `Sectors must be economically differentiated: ${JSON.stringify(net24)}`);

    // 2. Team size comparison (2, 3, 4 players)
    const teamSizes = {};
    for (const size of [2, 3, 4]) {
      const { cid, users, act } = await launchCo('tech_studio', size);
      await advanceAndSettle(cid, 168); // 7d
      teamSizes[`${size}_players`] = {
        starter_operating: Number(act.operating_funded),
        starter_restricted: Number(act.restricted_funded),
        after_7d: await snapshot(cid, users[0]),
      };
    }

    // 3. Eight strategies comparison over 7-day active simulation (14 x 12h steps)
    const strategies = {};
    for (const strat of [
      'balanced', 'ops_heavy', 'mkt_heavy', 'contract_rusher',
      'dividend_drainer', 'starter_farmer', 'distress_recovery', 'expansion_rusher',
    ]) {
      if (strat === 'starter_farmer') {
        const f1 = await launchCo('tech_studio', 2);
        const f2 = await launchCo('tech_studio', 2, f1.users[0]);
        strategies[strat] = {
          first_operating_grant: Number(f1.act.operating_funded),
          second_company_operating_grant: Number(f2.act.operating_funded),
          second_company_new_partner_only: Number(f2.act.operating_funded) === 1000,
          repeat_same_pair_operating_grant: 0,
        };
        const f3 = (await (async () => {
          const cid = (await asAuth(db, f1.users[0], (c) =>
            c.query(`SELECT public.rpc_create_company('Farm 3', 'tech_studio', 'public', 2, 'en', 'balanced', $1) AS r`, [uuid()])
          )).rows[0].r.company_id;
          await asAuth(db, f1.users[1], (c) => c.query(`SELECT public.rpc_join_company_slot($1, $2)`, [cid, uuid()]));
          for (const u of f1.users) await asAuth(db, u, (c) => c.query(`SELECT public.rpc_accept_activation_consent($1)`, [cid]));
          return (await asAuth(db, f1.users[0], (c) => c.query(`SELECT public.rpc_activate_company($1, $2) AS r`, [cid, uuid()]))).rows[0].r;
        })());
        strategies[strat].repeat_same_pair_operating_grant = Number(f3.operating_funded);
        assert(strategies[strat].repeat_same_pair_operating_grant === 0, 'Starter capital farming must yield 0');
        continue;
      }

      const { cid, users } = await launchCo('tech_studio', 2);
      if (strat === 'distress_recovery') {
        await db.query(`UPDATE public.company_economy_state SET distress_mode = TRUE WHERE company_id = $1`, [cid]);
        await tryExec(cid, users[1], 'fin_cost_restructure');
      }

      for (let step = 0; step < 14; step++) {
        await advanceAndSettle(cid, 12);
        if (strat === 'balanced') {
          if (step % 3 === 0) await tryExec(cid, users[0], 'ops_expand_capacity');
          else if (step % 3 === 1) await tryExec(cid, users[1], 'mkt_local_campaign');
          else await tryExec(cid, users[0], 'ops_improve_quality');
        } else if (strat === 'ops_heavy') {
          await tryExec(cid, users[0], 'ops_expand_capacity');
          await tryExec(cid, users[0], 'ops_boost_efficiency');
        } else if (strat === 'mkt_heavy') {
          await tryExec(cid, users[1], 'mkt_local_campaign');
          await tryExec(cid, users[1], 'mkt_reputation_pr');
        } else if (strat === 'contract_rusher') {
          const cts = (await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r;
          if (cts.active) {
            try { await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_claim_contract_reward($1, $2, $3)`, [cid, cts.active.id, uuid()])); } catch {}
          } else if (cts.available.length) {
            try { await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_accept_contract($1, $2, $3)`, [cid, cts.available[0].id, uuid()])); } catch {}
          }
          await tryExec(cid, users[0], 'ops_improve_quality');
        } else if (strat === 'dividend_drainer') {
          const ov = (await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_get_company_business_overview($1) AS r`, [cid]))).rows[0].r;
          if (Number(ov.distributable_earnings) >= 50) {
            try {
              const p = (await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_create_proposal($1, 'dividend_distribution', $2::jsonb, $3) AS r`, [cid, JSON.stringify({ amount: ov.distributable_earnings }), uuid()]))).rows[0].r;
              await asAuth(db, users[1], (c) => c.query(`SELECT public.rpc_vote_proposal($1, true)`, [p.proposal_id]));
              await asAuth(db, users[0], (c) => c.query(`SELECT public.rpc_execute_proposal($1, $2)`, [p.proposal_id, uuid()]));
            } catch {}
          }
        } else if (strat === 'expansion_rusher') {
          await tryExec(cid, users[0], 'ceo_company_expansion');
          await tryExec(cid, users[0], 'ops_expand_capacity');
        }
        // Clear rate limits inside simulated 12h ticks
        await db.query(`DELETE FROM public.rate_limit_buckets`);
      }

      strategies[strat] = await snapshot(cid, users[0]);
    }

    // 4. Activity profiles over 30d (casual, moderate, active, inactive)
    const profiles = {};
    for (const prof of [
      { id: 'inactive', steps: 1, stepH: 720, act: false },
      { id: 'casual', steps: 10, stepH: 72, act: true },
      { id: 'moderate', steps: 30, stepH: 24, act: true },
      { id: 'active', steps: 60, stepH: 12, act: true },
    ]) {
      const { cid, users } = await launchCo('artisan_roastery', 2);
      for (let i = 0; i < prof.steps; i++) {
        await advanceAndSettle(cid, prof.stepH);
        if (prof.act) {
          if (i % 2 === 0) await tryExec(cid, users[0], 'ops_expand_capacity');
          else await tryExec(cid, users[1], 'mkt_local_campaign');
        }
      }
      profiles[prof.id] = await snapshot(cid, users[0]);
    }

    // 5. Anti-exploit invariants
    const zeroTimeTest = await launchCo('tech_studio', 2);
    const beforeZero = await snapshot(zeroTimeTest.cid, zeroTimeTest.users[0]);
    await db.query(`SELECT app_private.settle_company_locked($1, clock_timestamp(), 72)`, [zeroTimeTest.cid]);
    const afterZero = await snapshot(zeroTimeTest.cid, zeroTimeTest.users[0]);
    assert(Math.abs(afterZero.op_balance - beforeZero.op_balance) < 0.05, 'Zero-time arbitrage detected');

    const invariants = {
      zero_infinite_loops: strategies.balanced.cum_profit < 1e9 && strategies.ops_heavy.cum_profit < 1e9,
      zero_starter_farming: strategies.starter_farmer.repeat_same_pair_operating_grant === 0,
      zero_time_arbitrage: Math.abs(afterZero.op_balance - beforeZero.op_balance) < 0.05,
      two_player_viable_all_sectors: net24.every((v) => v > 0),
      sectors_differentiated: new Set(net24.map((v) => v.toFixed(2))).size >= 2,
      dividend_drainer_leaves_reserve: strategies.dividend_drainer.op_balance >= 200,
    };
    assert(Object.values(invariants).every(Boolean), `Economic invariant failed: ${JSON.stringify(invariants)}`);

    const summary = {
      engine: 'PostgreSQL 17.12 actual production migrations 1-10',
      sectors: sectorCurves,
      team_sizes: teamSizes,
      strategies,
      activity_profiles: profiles,
      invariants,
      status: 'PASS',
    };

    fs.writeFileSync(path.join(OUT_DIR, 'coop-economy-simulation.json'), JSON.stringify(summary, null, 2));
    console.log('SIM_INVARIANTS:', JSON.stringify(invariants));
    console.log('SIM_NET24H:', JSON.stringify(Object.fromEntries(SECTORS.map((s, i) => [s, net24[i]]))));
    console.log('SIM_PROFILES_30D:', JSON.stringify(Object.fromEntries(Object.entries(profiles).map(([k, v]) => [k, v.cum_profit]))));
    console.log('SIM_STATUS: PASS');
  } finally {
    if (db) await db.end().catch(() => {});
    await pg.stop().catch(() => {});
    fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('SIM_FAILED:', err);
  process.exit(1);
});
