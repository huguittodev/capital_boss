/**
 * Phase 2.3.7.1 — Real PostgreSQL 17 Economic Rebalancing & Phase K Stress Simulator
 * Compares BEFORE (v3 config) vs AFTER (v4 config) using the real migrations & RPCs
 * strictly on a disposable local embedded-postgres instance (guarded by localPgGuard.js).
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
const OUT_FILE = '/home/huguitto/capital-boss-research/phase-2.3.7.1/simulations/economy-2371-results.json';
const PG_DATA_DIR = '/tmp/cb-pg-2371-sim-data';
const PG_PORT = Number(process.env.PG_2371_SIM_PORT || 54357);
const PG_DB = 'cb_mp_local_test_sim_2371';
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

async function checkReconciliation(db) {
  const unbalanced = (await db.query(`
    SELECT COUNT(*)::int AS c FROM (
      SELECT tx_id FROM public.financial_ledger_entries
      GROUP BY tx_id
      HAVING SUM(CASE WHEN direction = 'debit' THEN amount ELSE 0 END)
          <> SUM(CASE WHEN direction = 'credit' THEN amount ELSE 0 END)
    ) t
  `)).rows[0].c;
  const negatives = (await db.query(`
    SELECT COUNT(*)::int AS c FROM public.financial_accounts
    WHERE account_kind IN ('player_wallet', 'company_operating', 'company_restricted_capital') AND balance < 0
  `)).rows[0].c;
  const mismatches = (await db.query(`
    SELECT COUNT(*)::int AS c
    FROM public.financial_accounts fa
    LEFT JOIN (
      SELECT account_id, SUM(CASE WHEN direction = 'credit' THEN amount ELSE -amount END) AS net
      FROM public.financial_ledger_entries GROUP BY account_id
    ) l ON l.account_id = fa.id
    WHERE fa.account_kind IN ('player_wallet', 'company_operating', 'company_restricted_capital')
      AND fa.balance <> COALESCE(l.net, 0)
  `)).rows[0].c;
  return { unbalanced_txs: unbalanced, negative_balances: negatives, ledger_balance_mismatches: mismatches };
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
    async function setActiveVersion(ver) {
      await db.query(`UPDATE public.game_config_versions SET is_active = FALSE WHERE is_active = TRUE;`);
      await db.query(`UPDATE public.game_config_versions SET is_active = TRUE WHERE version_id = $1;`, [ver]);
    }
    async function launchCompany(ver, sector, payoutBps = 5000, extraFundingEach = 0) {
      await setActiveVersion(ver);
      const u1 = await mkUser(`${ver}${sector.slice(0, 2)}a`);
      const u2 = await mkUser(`${ver}${sector.slice(0, 2)}b`);
      await claimStarter(u1);
      await claimStarter(u2);
      if (extraFundingEach > 0) {
        for (const u of [u1, u2]) {
          const wid = (await db.query(`SELECT id FROM public.financial_accounts WHERE owner_user_id = $1 AND account_kind = 'player_wallet'`, [u])).rows[0].id;
          await db.query(`SELECT app_private.post_balanced_ledger_tx('sim_tech_seed', NULL, NULL, NULL, $1, '00000000-0000-4000-a000-000000000001', $2, $3::numeric)`, [ver, wid, extraFundingEach]);
        }
      }
      const cid = (await asAuth(db, u1, (c) =>
        c.query(`SELECT public.rpc_create_company($1, $2, 'public', 2, 'en', 'balanced', $3) AS r`, [`Co${seq}`, sector, uuid()])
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

    async function pinVirtualTime(cid, nowIso) {
      await db.query(`
        UPDATE public.company_economy_state
        SET last_settled_at = $2::timestamptz,
            last_auto_payout_at = $2::timestamptz
        WHERE company_id = $1
      `, [cid, nowIso]);
    }

    async function execActionVirtual(cid, uid, actionCode, nowIso, mktHours = 6, mktCdHours = 2) {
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
              WHEN $3::text = 'mkt_local_campaign' AND $4::boolean THEN $2::timestamptz + make_interval(hours => $5::int)
              WHEN $3::text = 'mkt_brand_campaign' AND $4::boolean THEN $2::timestamptz + interval '10 hours'
              ELSE marketing_ends_at
            END,
            campaign_cooldown_until = CASE
              WHEN $3::text = 'mkt_local_campaign' AND $4::boolean THEN $2::timestamptz + make_interval(hours => ($5::int + $6::int))
              WHEN $3::text = 'mkt_brand_campaign' AND $4::boolean THEN $2::timestamptz + interval '14 hours'
              ELSE campaign_cooldown_until
            END,
            strategic_focus_ends_at = CASE
              WHEN $3::text LIKE 'ceo_focus_%' AND $4::boolean THEN $2::timestamptz + interval '12 hours'
              ELSE strategic_focus_ends_at
            END
        WHERE company_id = $1
      `, [cid, nowIso, actionCode, ok, mktHours, mktCdHours]);
      return ok;
    }

    async function manageContractsVirtual(cid, uid, nowIso, maxDaily, contractsAttemptedTodayRef) {
      await db.query(`UPDATE public.company_economy_state SET last_settled_at = clock_timestamp(), last_auto_payout_at = clock_timestamp() WHERE company_id = $1`, [cid]);
      let completedReward = 0;
      let retainerAdded = 0;
      try {
        const cts = (await asAuth(db, uid, (c) => c.query(`SELECT public.rpc_get_company_contracts($1) AS r`, [cid]))).rows[0].r;
        // Shift active contract timestamps into clock domain for RPC check, or claim if met in virtual domain
        if (cts.active) {
          const activeRow = (await db.query(`SELECT * FROM public.company_contracts WHERE id = $1`, [cts.active.id])).rows[0];
          const metUnits = Number(activeRow.progress_units) >= Number(activeRow.target_units);
          const metRev = Number(activeRow.progress_revenue) >= Number(activeRow.target_revenue);
          const econ = (await db.query(`SELECT quality_score, efficiency_score, capacity_units, expansion_tier FROM public.company_economy_state WHERE company_id = $1`, [cid])).rows[0];
          const step = 0.30;
          const permCap = Number(econ.capacity_units) * (1 + (Number(econ.expansion_tier) - 1) * step);
          if (metUnits && metRev && Number(econ.quality_score) >= Number(activeRow.min_quality) && Number(econ.efficiency_score) >= Number(activeRow.min_efficiency) && permCap >= Number(activeRow.min_capacity)) {
            await db.query(`UPDATE public.company_contracts SET met_deadline_at = $2::timestamptz, expires_at = clock_timestamp() + interval '1 hour' WHERE id = $1`, [activeRow.id, nowIso]);
            const claimRes = (await asAuth(db, uid, (c) => c.query(`SELECT public.rpc_claim_contract_reward($1, $2, $3) AS r`, [cid, activeRow.id, uuid()]))).rows[0].r;
            completedReward = Number(claimRes.reward_amount || 0);
            retainerAdded = Number(claimRes.retainer_added || 0);
            contractsAttemptedTodayRef.count += 1;
            await db.query(`UPDATE public.company_contracts SET completed_at = clock_timestamp() WHERE id = $1`, [activeRow.id]);
          }
        } else if (contractsAttemptedTodayRef.count < maxDaily) {
          // Pick highest-reward acceptable offer!
          const avail = (cts.available || []).filter((o) => o.can_accept !== false);
          avail.sort((a, b) => Number(b.reward_amount) - Number(a.reward_amount));
          if (avail.length > 0) {
            const pick = avail[0];
            await asAuth(db, uid, (c) => c.query(`SELECT public.rpc_accept_contract($1, $2, $3)`, [cid, pick.id, uuid()]));
            await db.query(`UPDATE public.company_contracts SET accepted_at = $2::timestamptz, expires_at = $2::timestamptz + make_interval(hours => duration_hours) WHERE id = $1`, [pick.id, nowIso]);
          }
        }
      } catch {
        // Ignore daily cap / cooldown / locked errors inside simulator loop
      }
      await pinVirtualTime(cid, nowIso);
      return { completedReward, retainerAdded };
    }

    async function runCafeProfile(ver, label, mode, payoutBps = 5000) {
      const { cid, u1, u2 } = await launchCompany(ver, 'artisan_roastery', payoutBps);
      const baseMs = new Date('2027-01-01T00:00:00Z').getTime();
      await pinVirtualTime(cid, new Date(baseMs).toISOString());

      // Early checkpoints: 5m, 15m, 30m
      const checkpoints = {};
      for (const mins of [5, 15, 30]) {
        const tsIso = new Date(baseMs + mins * 60_000).toISOString();
        const p = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [cid, tsIso])).rows[0].p;
        const w1Est = (Number(p.pending_auto_payout_total || 0) / 2).toFixed(2);
        checkpoints[`${mins}m`] = { company_cash: p.effective_operating_balance, hourly_net: p.hourly_net, wallet_u1: w1Est };
      }

      const recordHours = { 1: '1h', 24: '24h', 72: '3d', 168: '7d', 336: '14d', 720: '30d' };
      let techUnlockHours = null;
      let totalContractRev = 0;
      let totalContractsDone = 0;
      let totalUpgradesSpent = 0;
      let simMs = baseMs;
      const mktCd = ver >= 4 ? 2 : 4;
      const mktDur = 6;
      const dailyRef = { day: 0, count: 0 };

      for (let h = 1; h <= 720; h++) {
        simMs += 3600_000;
        const nowIso = new Date(simMs).toISOString();
        const curDay = Math.floor((h - 1) / 24);
        if (curDay !== dailyRef.day) {
          dailyRef.day = curDay;
          dailyRef.count = 0;
          // Roll previous virtual day's completions outside the real wall-clock 24h daily cap window
          await db.query(`UPDATE public.company_contracts SET completed_at = clock_timestamp() - interval '25 hours' WHERE company_id = $1 AND status = 'completed'`, [cid]);
        }
        await db.query(`SELECT app_private.settle_company_locked($1, $2::timestamptz, 72)`, [cid, nowIso]);

        // Determine absent-partner fallback after 72h
        const mktActor = mode === 'absent_partner' ? (h > 72 ? u1 : null) : (mode === 'coordinated' ? u2 : (mode === 'occasional' ? u2 : null));
        if (mode === 'absent_partner' && h === 1) {
          await db.query(`UPDATE public.company_members SET last_active_at = clock_timestamp() - interval '96 hours' WHERE company_id = $1 AND user_id = $2`, [cid, u2]);
        }

        // Virtual sessions & realistic player decisions
        const isSession =
          mode === 'coordinated' ? (h % 3 === 0 || h <= 6) :
          mode === 'absent_partner' ? (h % 4 === 0 || h <= 6) :
          mode === 'occasional' ? (h % 12 === 0 || h === 2) :
          false;

        if (isSession) {
          const maxDailyContracts = mode === 'coordinated' ? 5 : mode === 'absent_partner' ? 4 : mode === 'occasional' ? 2 : 0;
          if (maxDailyContracts > 0) {
            // Re-sync contract completed_at relative to clock_timestamp() for daily cap realism
            const cr = await manageContractsVirtual(cid, u1, nowIso, maxDailyContracts, dailyRef);
            if (cr.completedReward > 0) {
              totalContractRev += cr.completedReward;
              totalContractsDone += 1;
            }
          }

          // Check spending decisions using real authoritative action_states
          const proj = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [cid, nowIso])).rows[0].p;
          const actions = (await db.query(`SELECT app_private.compute_company_action_states($1, $2, $3::timestamptz, $4::jsonb) AS a`, [cid, u1, nowIso, proj])).rows[0].a;
          const cash = Number(proj.effective_operating_balance);
          const util = Number(proj.utilization_bps);

          const buyIfProfitable = async (actor, code) => {
            if (!actor) return false;
            const act = actions.find((x) => x.code === code);
            if (!act) return false;
            const cost = Number(act.cost);
            // Keep at least $220 reserve buffer unless distress
            if (cash - cost < 220) return false;
            const ok = await execActionVirtual(cid, actor, code, nowIso, mktDur, mktCd);
            if (ok) totalUpgradesSpent += cost;
            return ok;
          };

          // Priority order: realistic ROI-driven player decisions
          const expAct = actions.find((x) => x.code === 'ceo_company_expansion');
          if (expAct && expAct.enabled && (mode === 'coordinated' || mode === 'absent_partner' || (mode === 'occasional' && cash >= Number(expAct.cost) + 500))) {
            await buyIfProfitable(u1, 'ceo_company_expansion');
          } else if (util >= 8800) {
            await buyIfProfitable(u1, 'ops_expand_capacity');
          }

          // Coordinated/occasional marketing runs alongside Ops when cash buffer allows (never blocks Ops expansion!)
          if (mktActor && !proj.mkt_active_now && util < 8500 && (!proj.campaign_cooldown_until || Date.parse(proj.campaign_cooldown_until) <= simMs)) {
            if (mode === 'coordinated' && proj.company_level >= 2 && cash >= 700) {
              await buyIfProfitable(mktActor, 'mkt_brand_campaign');
            } else if (cash >= 420) {
              await buyIfProfitable(mktActor, 'mkt_local_campaign');
            }
          }

          // Pick highest hourly net / cost permanent upgrade among unlocked Ops/Mkt/Fin actions
          const candidates = [];
          for (const c of ['ops_improve_quality', 'ops_boost_efficiency', 'ops_expand_capacity']) {
            const a = actions.find((x) => x.code === c);
            if (a && a.enabled && Number(a.cost) > 0 && Number(a.estimated_delta_hourly_net) > 0 && cash - Number(a.cost) >= 220) {
              candidates.push({ actor: u1, code: c, roi: Number(a.estimated_delta_hourly_net) / Number(a.cost) });
            }
          }
          if (mktActor) {
            for (const c of ['mkt_reputation_pr', 'fin_optimize_overhead']) {
              const a = actions.find((x) => x.code === c);
              if (a && Number(a.cost) > 0 && Number(a.estimated_delta_hourly_net) > 0 && cash - Number(a.cost) >= 220) {
                candidates.push({ actor: mktActor, code: c, roi: Number(a.estimated_delta_hourly_net) / Number(a.cost) });
              }
            }
          }
          candidates.sort((a, b) => b.roi - a.roi);
          const minRoi = mode === 'occasional' ? 0.01 : 0.008;
          if (candidates.length > 0 && candidates[0].roi >= minRoi) {
            await buyIfProfitable(candidates[0].actor, candidates[0].code);
          }

          // Strategic growth focus for coordinated teams when affordable above buffer
          if (mode === 'coordinated' && !proj.focus_active_now && cash >= 900) {
            await buyIfProfitable(u1, 'ceo_focus_growth');
          }
        }

        const w1 = Number((await asAuth(db, u1, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r.balance);
        const w2 = Number((await asAuth(db, u2, (c) => c.query(`SELECT public.rpc_get_my_wallet() AS r`))).rows[0].r.balance);
        if (techUnlockHours === null && w1 >= 5000 && w2 >= 5000) {
          techUnlockHours = h;
        }

        if (recordHours[h]) {
          const p = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [cid, nowIso])).rows[0].p;
          checkpoints[recordHours[h]] = {
            company_cash: p.effective_operating_balance,
            hourly_net: p.hourly_net,
            wallet_u1: w1.toFixed(2),
            wallet_u2: w2.toFixed(2),
            cum_profit: p.effective_cumulative_operating_profit,
            cum_dividends: p.effective_cumulative_dividends_paid,
            contracts_done: totalContractsDone,
            contract_revenue: totalContractRev.toFixed(2),
            upgrades_spent: totalUpgradesSpent.toFixed(2),
            distress: p.effective_distress,
          };
        }
      }

      return {
        config_version: ver,
        label,
        mode,
        auto_payout_bps: payoutBps,
        tech_studio_unlock_hours: techUnlockHours,
        tech_studio_unlock_days: techUnlockHours !== null ? Math.round((techUnlockHours / 24) * 100) / 100 : null,
        total_contracts_completed: totalContractsDone,
        total_contract_revenue: totalContractRev.toFixed(2),
        total_upgrades_spent: totalUpgradesSpent.toFixed(2),
        checkpoints,
      };
    }

    // Tech Studio 30-day simulation verifying recurring retainer cap ($250/h) & no exponential runaway!
    async function runTechStudioStress() {
      const { cid, u1, u2 } = await launchCompany(4, 'tech_studio', 5000, 5000);
      const baseMs = new Date('2027-02-01T00:00:00Z').getTime();
      await pinVirtualTime(cid, new Date(baseMs).toISOString());
      const dailyRef = { day: 0, count: 0 };
      let totalRetainerCheckpoints = {};
      let simMs = baseMs;
      for (let h = 1; h <= 720; h++) {
        simMs += 3600_000;
        const nowIso = new Date(simMs).toISOString();
        const curDay = Math.floor((h - 1) / 24);
        if (curDay !== dailyRef.day) {
          dailyRef.day = curDay;
          dailyRef.count = 0;
          await db.query(`UPDATE public.company_contracts SET completed_at = clock_timestamp() - interval '25 hours' WHERE company_id = $1 AND status = 'completed'`, [cid]);
        }
        await db.query(`SELECT app_private.settle_company_locked($1, $2::timestamptz, 72)`, [cid, nowIso]);
        if (h % 6 === 0) {
          await manageContractsVirtual(cid, u1, nowIso, 5, dailyRef);
          const proj = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [cid, nowIso])).rows[0].p;
          if (Number(proj.effective_operating_balance) > 1500) {
            await execActionVirtual(cid, u1, 'ops_expand_capacity', nowIso, 6, 2);
            await execActionVirtual(cid, u1, 'ops_improve_quality', nowIso, 6, 2);
            await execActionVirtual(cid, u2, 'mkt_local_campaign', nowIso, 6, 2);
          }
        }
        if ([24, 168, 336, 720].includes(h)) {
          const p = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [cid, nowIso])).rows[0].p;
          totalRetainerCheckpoints[`${h}h`] = {
            company_cash: p.effective_operating_balance,
            hourly_net: p.hourly_net,
            maintenance_retainer_hourly: p.maintenance_retainer_hourly,
            cum_profit: p.effective_cumulative_operating_profit,
          };
        }
      }
      const finalRet = Number(totalRetainerCheckpoints['720h'].maintenance_retainer_hourly);
      return { retainer_capped_at_250: finalRet <= 250.0, final_retainer_hourly: finalRet.toFixed(2), checkpoints: totalRetainerCheckpoints };
    }

    // Settlement equivalence test (1x24h vs 24x1h vs 1440x1m) on v4
    async function testSettlementEquivalenceV4() {
      const a = await launchCompany(4, 'artisan_roastery', 0);
      const b = await launchCompany(4, 'artisan_roastery', 0);
      const c = await launchCompany(4, 'artisan_roastery', 0);
      const base = new Date('2027-03-01T00:00:00Z').getTime();
      for (const x of [a, b, c]) await pinVirtualTime(x.cid, new Date(base).toISOString());
      await db.query(`SELECT app_private.settle_company_locked($1, $2::timestamptz, 72)`, [a.cid, new Date(base + 86400_000).toISOString()]);
      for (let i = 1; i <= 24; i++) await db.query(`SELECT app_private.settle_company_locked($1, $2::timestamptz, 72)`, [b.cid, new Date(base + i * 3600_000).toISOString()]);
      for (let i = 1; i <= 1440; i++) await db.query(`SELECT app_private.settle_company_locked($1, $2::timestamptz, 72)`, [c.cid, new Date(base + i * 60_000).toISOString()]);
      const getBal = async (cid) => (await db.query(`SELECT fa.balance::text AS b FROM public.company_economy_state e JOIN public.financial_accounts fa ON fa.id = e.operating_account_id WHERE e.company_id = $1`, [cid])).rows[0].b;
      const ba = await getBal(a.cid);
      const bb = await getBal(b.cid);
      const bc = await getBal(c.cid);
      return { bal_1x24h: ba, bal_24x1h: bb, bal_1440x1m: bc, exact_cent_match: ba === bb && bb === bc };
    }

    // 96h offline return (72h cap) & zero-demand distress floor on v4
    async function testEdgeCasesV4() {
      const e1 = await launchCompany(4, 'artisan_roastery', 5000);
      const base = new Date('2027-04-01T00:00:00Z');
      await pinVirtualTime(e1.cid, base.toISOString());
      const cap96 = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [e1.cid, new Date(base.getTime() + 96 * 3600_000).toISOString()])).rows[0].p;

      const e2 = await launchCompany(4, 'artisan_roastery', 5000);
      await pinVirtualTime(e2.cid, base.toISOString());
      await db.query(`UPDATE public.company_economy_state SET base_demand_units = 0 WHERE company_id = $1`, [e2.cid]);
      const loss = (await db.query(`SELECT app_private.project_company_state_at($1, $2::timestamptz) AS p`, [e2.cid, new Date(base.getTime() + 72 * 3600_000).toISOString()])).rows[0].p;

      return {
        offline_96h_capped_72h: { net_credit: cap96.pending_net_credit, expected_72h_base: '6480.00', pending_auto_payout: cap96.pending_auto_payout_total },
        zero_demand_distress: { pending_net_credit: loss.pending_net_credit, effective_operating_balance: loss.effective_operating_balance, entered_distress: loss.entered_distress, auto_payout: loss.pending_auto_payout_total },
      };
    }

    const beforeV3 = [
      await runCafeProfile(3, 'v3_passive_50pct', 'passive', 5000),
      await runCafeProfile(3, 'v3_occasional_50pct', 'occasional', 5000),
      await runCafeProfile(3, 'v3_absent_partner_50pct', 'absent_partner', 5000),
      await runCafeProfile(3, 'v3_coordinated_50pct', 'coordinated', 5000),
    ];

    const afterV4 = [
      await runCafeProfile(4, 'v4_passive_50pct', 'passive', 5000),
      await runCafeProfile(4, 'v4_occasional_50pct', 'occasional', 5000),
      await runCafeProfile(4, 'v4_absent_partner_50pct', 'absent_partner', 5000),
      await runCafeProfile(4, 'v4_coordinated_50pct', 'coordinated', 5000),
    ];

    const policyStress = [
      await runCafeProfile(4, 'v4_passive_25pct', 'passive', 2500),
      await runCafeProfile(4, 'v4_coordinated_25pct', 'coordinated', 2500),
      await runCafeProfile(4, 'v4_passive_75pct', 'passive', 7500),
      await runCafeProfile(4, 'v4_coordinated_75pct', 'coordinated', 7500),
    ];

    const techStudioStress = await runTechStudioStress();
    const settlementEquivalence = await testSettlementEquivalenceV4();
    const edgeCases = await testEdgeCasesV4();
    const reconciliation = await checkReconciliation(db);

    const output = {
      methodology: {
        initial_wallet_per_player: '0.00 -> 500.00 (single lifetime starter work order)',
        cafe_opening_cost: '1000.00 (500.00 per founder; 40% working capital $400 / 20% restricted reserve $200 / 40% setup expense $400)',
        ownership_split: '50% / 50%',
        default_auto_payout_policy: '50% every 15 minutes (on-demand batching)',
        tech_studio_unlock_criterion: 'Both founders personal cooperative wallets >= $5,000.00 each (zero company cash counted, zero Solo money)',
        profiles: {
          passive: '0 sessions/day, 0 contracts, 0 upgrades',
          occasional: '2 sessions/day (every 12h), max 2 contracts/day, ROI-filtered upgrades',
          absent_partner: '1 active player (sessions every 4h), partner inactive (>72h fallback unlocked after hour 72), max 4 contracts/day',
          coordinated: '2 active players from hour 0 (sessions every 3h), both desks active, max 5 contracts/day, growth focus + expansion',
        },
      },
      targets_days: {
        passive_50pct: [7, 10],
        occasional_50pct: [4, 6],
        absent_partner_50pct: [2, 3],
        coordinated_50pct: [1.5, 2.5],
      },
      before_v3: beforeV3,
      after_v4: afterV4,
      policy_stress_v4: policyStress,
      tech_studio_stress_30d: techStudioStress,
      settlement_equivalence_v4: settlementEquivalence,
      edge_cases_v4: edgeCases,
      reconciliation,
    };

    fs.writeFileSync(OUT_FILE, JSON.stringify(output, null, 2));
    console.log(JSON.stringify({
      before_v3_days: beforeV3.map((s) => ({ label: s.label, days: s.tech_studio_unlock_days, hours: s.tech_studio_unlock_hours, contracts: s.total_contracts_completed })),
      after_v4_days: afterV4.map((s) => ({ label: s.label, days: s.tech_studio_unlock_days, hours: s.tech_studio_unlock_hours, contracts: s.total_contracts_completed, contract_rev: s.total_contract_revenue })),
      policy_stress_days: policyStress.map((s) => ({ label: s.label, days: s.tech_studio_unlock_days, hours: s.tech_studio_unlock_hours })),
      tech_studio_stress: techStudioStress,
      settlement_equivalence: settlementEquivalence,
      edge_cases: edgeCases,
      reconciliation,
    }, null, 2));
  } finally {
    if (db) await db.end().catch(() => {});
    await pg.stop().catch(() => {});
    fs.rmSync(PG_DATA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
