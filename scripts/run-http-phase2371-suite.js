/**
 * Phase 2.3.7.1 — Real Local Supabase Auth / GoTrue / PostgREST HTTP & JWT Integration Suite (Phase J)
 *
 * Strictly targets a REAL running local Supabase stack on loopback (127.0.0.1:54321 / 127.0.0.1:54322),
 * guarded by localPgGuard.js. Uses real GoTrue-issued JWTs via @supabase/supabase-js for all player RPC calls.
 * Admin DB connection is used strictly for clock simulation (fast-forwarding timers), seeding Tech Studio test funds,
 * and final independent double-entry ledger reconciliation.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { Client } = require('pg');
const { createClient } = require('@supabase/supabase-js');
const { assertLocalHttpEndpoint, assertLocalDisposableTarget } = require('./lib/localPgGuard');

const EVIDENCE_FILE = '/home/huguitto/capital-boss-research/phase-2.3.7.1/http-integration-results.json';
const STACK_NAME = process.env.LOCAL_SUPABASE_STACK || 'capital-boss-local';

function uuid() { return crypto.randomUUID(); }
function assert(cond, msg) { if (!cond) throw new Error(`HTTP_2371_ASSERT_FAILED: ${msg}`); }

function readLocalSupabaseStatus() {
  const env = { ...process.env, SUPABASE_EXPERIMENTAL_STACK_ENABLED: '1', PATH: `${process.env.HOME}/.local/bin:${process.env.PATH}` };
  const raw = execSync(`supabase --experimental status --stack ${STACK_NAME} --output-format json`, {
    env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  const j = JSON.parse(raw);
  const src = j.env && typeof j.env === 'object' ? j.env : j;
  return {
    apiUrl: src.API_URL || src.api_url || process.env.LOCAL_SUPABASE_URL,
    dbUrl: src.DB_URL || src.db_url || process.env.LOCAL_SUPABASE_DB_URL,
    publishableKey: src.PUBLISHABLE_KEY || src.ANON_KEY || src.anon_key || process.env.LOCAL_SUPABASE_ANON_KEY,
    serviceKey: src.SECRET_KEY || src.SERVICE_ROLE_KEY || src.service_role_key || process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY,
    rawKeys: Object.keys(src),
  };
}

function mkClient(apiUrl, key) {
  return createClient(apiUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function mkRealUser(apiUrl, pubKey, adminClient, label) {
  const email = `${label}_${Date.now()}_${Math.floor(Math.random() * 99999)}@local.test`;
  const password = `Loc!${uuid().slice(0, 18)}`;
  const { error: ce } = await adminClient.auth.admin.createUser({ email, password, email_confirm: true });
  assert(!ce, `createUser ${label}: ${ce?.message}`);
  const client = mkClient(apiUrl, pubKey);
  const { data, error: se } = await client.auth.signInWithPassword({ email, password });
  assert(!se && data.session?.access_token && data.user?.id, `signIn ${label}: ${se?.message}`);
  return { client, userId: data.user.id, email, token: data.session.access_token, refresh: data.session.refresh_token };
}

async function rpcOk(client, fn, params = {}) {
  const r = await client.rpc(fn, params);
  assert(!r.error, `${fn} failed: ${r.error?.message || JSON.stringify(r.error)}`);
  return r.data;
}

async function rpcFail(client, fn, params, substr) {
  const r = await client.rpc(fn, params);
  assert(Boolean(r.error), `${fn} unexpectedly succeeded`);
  if (substr) {
    const msg = String(r.error?.message || '');
    assert(msg.toLowerCase().includes(substr.toLowerCase()), `${fn} threw "${msg}", expected "${substr}"`);
  }
  return r.error.message;
}

async function reconcile(db) {
  const unbalanced = (await db.query(`
    SELECT COUNT(*)::int AS c FROM (
      SELECT tx_id FROM public.financial_ledger_entries
      GROUP BY tx_id
      HAVING SUM(CASE WHEN direction='debit' THEN amount ELSE 0 END) <> SUM(CASE WHEN direction='credit' THEN amount ELSE 0 END)
    ) t
  `)).rows[0].c;
  const negatives = (await db.query(`
    SELECT COUNT(*)::int AS c FROM public.financial_accounts
    WHERE account_kind IN ('player_wallet','company_operating','company_restricted_capital') AND balance < 0
  `)).rows[0].c;
  const mismatches = (await db.query(`
    SELECT COUNT(*)::int AS c FROM public.financial_accounts fa
    LEFT JOIN (
      SELECT account_id, SUM(CASE WHEN direction='credit' THEN amount ELSE -amount END) AS net
      FROM public.financial_ledger_entries GROUP BY account_id
    ) l ON l.account_id = fa.id
    WHERE fa.account_kind IN ('player_wallet','company_operating','company_restricted_capital')
      AND fa.balance <> COALESCE(l.net, 0)
  `)).rows[0].c;
  assert(unbalanced === 0 && negatives === 0 && mismatches === 0, `LEDGER_MISMATCH: u=${unbalanced} n=${negatives} m=${mismatches}`);
  return { unbalanced_txs: unbalanced, negative_balances: negatives, ledger_balance_mismatches: mismatches };
}

async function main() {
  const status = readLocalSupabaseStatus();
  assert(status.apiUrl && status.dbUrl && status.publishableKey && status.serviceKey, `Missing status fields: ${JSON.stringify(status.rawKeys)}`);
  assertLocalHttpEndpoint(status.apiUrl, 'local_supabase_api_2371');
  const dbUrl = new URL(status.dbUrl);
  assertLocalDisposableTarget({ host: dbUrl.hostname, port: Number(dbUrl.port || 5432), database: 'cb_mp_local_test_http_2371', disposable: true });
  assert(['127.0.0.1', 'localhost', '::1'].includes(dbUrl.hostname), `Non-loopback DB host refused: ${dbUrl.hostname}`);

  const db = new Client({ connectionString: status.dbUrl });
  await db.connect();
  fs.mkdirSync(path.dirname(EVIDENCE_FILE), { recursive: true });
  const results = {};

  try {
    const activeVer = (await db.query(`SELECT version_id FROM public.game_config_versions WHERE is_active = TRUE`)).rows[0].version_id;
    assert(activeVer === 4, `Expected active config version_id=4 on local Supabase, got ${activeVer}`);

    const admin = mkClient(status.apiUrl, status.serviceKey);
    const anon = mkClient(status.apiUrl, status.publishableKey);

    const tag = `h${Date.now().toString().slice(-6)}`;
    const uA = await mkRealUser(status.apiUrl, status.publishableKey, admin, `${tag}a`);
    const uB = await mkRealUser(status.apiUrl, status.publishableKey, admin, `${tag}b`);
    const uC = await mkRealUser(status.apiUrl, status.publishableKey, admin, `${tag}c`);
    const uOut = await mkRealUser(status.apiUrl, status.publishableKey, admin, `${tag}o`);

    // ─── 1. AUTH, JWT, ANON & DIRECT TABLE BLOCKS ───
    await rpcOk(uA.client, 'rpc_provision_profile', { p_handle: `${tag}_a`, p_display_name: 'Alice HTTP', p_preferred_lang: 'en' });
    await rpcOk(uB.client, 'rpc_provision_profile', { p_handle: `${tag}_b`, p_display_name: 'Bob HTTP', p_preferred_lang: 'es' });
    await rpcOk(uC.client, 'rpc_provision_profile', { p_handle: `${tag}_c`, p_display_name: 'Carol HTTP', p_preferred_lang: 'en' });
    await rpcOk(uOut.client, 'rpc_provision_profile', { p_handle: `${tag}_o`, p_display_name: 'Out HTTP', p_preferred_lang: 'en' });

    const badJwtRes = await fetch(`${status.apiUrl}/rest/v1/rpc/rpc_get_my_wallet`, {
      method: 'POST',
      headers: { apikey: status.publishableKey, Authorization: 'Bearer invalid.jwt.token', 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert(badJwtRes.status === 401 || badJwtRes.status === 403, `Expected 401/403 for malformed JWT, got ${badJwtRes.status}`);
    await rpcFail(anon, 'rpc_get_my_wallet', {});
    await rpcFail(anon, 'rpc_get_starter_work_order', {});
    const fakeHack = await uA.client.from('financial_accounts').update({ balance: 999999 }).eq('owner_user_id', uA.userId);
    assert(Boolean(fakeHack.error), 'Direct wallet update must be blocked over REST');
    results.auth_and_isolation = { status: 'PASS', malformed_jwt_status: badJwtRes.status };

    // ─── 2. STARTER ORDER, COMPANY CREATION, LAUNCH COST & RACES ───
    const idemCreateOp = uuid();
    const [cr1, cr2] = await Promise.all([
      uA.client.rpc('rpc_create_company', { p_name: `Cafe ${tag}`, p_sector_id: 'artisan_roastery', p_visibility: 'public', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: idemCreateOp }),
      uA.client.rpc('rpc_create_company', { p_name: `Cafe ${tag}`, p_sector_id: 'artisan_roastery', p_visibility: 'public', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: idemCreateOp }),
    ]);
    assert(!cr1.error && !cr2.error && cr1.data.company_id === cr2.data.company_id, 'Concurrent idempotent create returns same company_id');
    const cafeId = cr1.data.company_id;

    // Payload mismatch rejected on reused operation_id
    await rpcFail(uA.client, 'rpc_create_company', {
      p_name: `Other ${tag}`, p_sector_id: 'tech_studio', p_visibility: 'private', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: idemCreateOp,
    }, 'idempotency_payload_mismatch');

    // Legacy clean_manufacturing blocked for new creation
    await rpcFail(uA.client, 'rpc_create_company', {
      p_name: `Mfg ${tag}`, p_sector_id: 'clean_manufacturing', p_visibility: 'private', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid(),
    }, 'sector_not_available_for_new');

    await rpcOk(uB.client, 'rpc_join_company_slot', { p_company_id: cafeId, p_operation_id: uuid() });
    await rpcOk(uA.client, 'rpc_assign_company_desks', { p_company_id: cafeId, p_target_user_id: uA.userId, p_desks: ['ceo', 'operations'] });
    await rpcOk(uA.client, 'rpc_assign_company_desks', { p_company_id: cafeId, p_target_user_id: uB.userId, p_desks: ['marketing', 'finance'] });
    await rpcOk(uA.client, 'rpc_accept_activation_consent', { p_company_id: cafeId });
    await rpcOk(uB.client, 'rpc_accept_activation_consent', { p_company_id: cafeId });

    // Unfunded activation MUST fail without charging anyone
    await rpcFail(uA.client, 'rpc_activate_company', { p_company_id: cafeId, p_operation_id: uuid() }, 'partner_insufficient_funds');

    // Claim $500 starter order via real HTTP (before-ready blocked, then claimed once!)
    for (const u of [uA, uB]) {
      await rpcOk(u.client, 'rpc_start_starter_work_order', {});
      await rpcFail(u.client, 'rpc_claim_starter_work_order', { p_operation_id: uuid() }, 'starter_order_not_ready');
      await db.query(`UPDATE public.player_starter_orders SET completes_at = clock_timestamp() - interval '1 second' WHERE user_id = $1`, [u.userId]);
      const stClaim = await rpcOk(u.client, 'rpc_claim_starter_work_order', { p_operation_id: uuid() });
      assert(stClaim.wallet_balance === '500.00', 'Starter order credited $500.00');
      await rpcFail(u.client, 'rpc_claim_starter_work_order', { p_operation_id: uuid() }, 'starter_order_already_claimed');
    }

    // Simultaneous activation race over real HTTP -> strictly 1 succeeds!
    const actRace = await Promise.all([
      uA.client.rpc('rpc_activate_company', { p_company_id: cafeId, p_operation_id: uuid() }),
      uB.client.rpc('rpc_activate_company', { p_company_id: cafeId, p_operation_id: uuid() }),
    ]);
    const actOk = actRace.filter((r) => !r.error);
    const actFail = actRace.filter((r) => Boolean(r.error));
    assert(actOk.length === 1 && actFail.length === 1, `Expected 1 ok / 1 fail on activation race, got ${actOk.length}/${actFail.length}`);
    assert(actOk[0].data.operating_funded === '400.00' && actOk[0].data.restricted_funded === '200.00', 'Café 40/20/40 split verified over HTTP');

    // Outsider & wrong-desk checks over HTTP
    await rpcFail(uOut.client, 'rpc_get_company_business_overview', { p_company_id: cafeId }, 'forbidden');
    await rpcFail(uA.client, 'rpc_execute_executive_action', { p_company_id: cafeId, p_action_code: 'mkt_local_campaign', p_operation_id: uuid() }, 'forbidden');
    results.company_creation_and_activation = 'PASS';

    // ─── 3. CAFÉ GAMEPLAY, AUTO-PAYOUT SYNC, POLICY SWITCH & DOUBLE-SPEND RACE ───
    await db.query(`UPDATE public.company_economy_state SET last_settled_at = clock_timestamp() - interval '60 minutes', last_auto_payout_at = clock_timestamp() - interval '60 minutes' WHERE company_id = $1`, [cafeId]);
    const ovLive = await rpcOk(uA.client, 'rpc_get_company_business_overview', { p_company_id: cafeId });
    assert(Number(ovLive.operating_balance) > 400 && ovLive.staff_count === 1, 'Live projection updated before settle');
    assert(Array.isArray(ovLive.dividend_previews[0].allocations) && ovLive.dividend_previews[0].allocations.length === 2, 'Per-partner previews returned over HTTP');

    const syncRes = await rpcOk(uA.client, 'rpc_sync_my_coop_earnings', {});
    assert(Number(syncRes.wallet.balance) > 20 && Number(syncRes.wallet.balance) < 30, `50% auto-payout (~$22.50) synced over HTTP, got ${syncRes.wallet.balance}`);

    // Policy switch 50% -> 75% via vote (non-retroactive!)
    const pPol = await rpcOk(uA.client, 'rpc_create_proposal', { p_company_id: cafeId, p_proposal_type: 'set_payout_policy', p_payload: { auto_payout_bps: 7500 }, p_operation_id: uuid() });
    await rpcOk(uB.client, 'rpc_vote_proposal', { p_proposal_id: pPol.proposal_id, p_approve: true });
    await rpcOk(uA.client, 'rpc_execute_proposal', { p_proposal_id: pPol.proposal_id, p_operation_id: uuid() });
    const ovAfterPol = await rpcOk(uB.client, 'rpc_get_company_business_overview', { p_company_id: cafeId });
    assert(ovAfterPol.auto_payout_bps === 7500, 'Policy updated to 75% visible to partner B session');

    // Café order loop & double-spend HTTP race
    const cafeCts = await rpcOk(uA.client, 'rpc_get_company_contracts', { p_company_id: cafeId });
    const cStarter = cafeCts.available.find((x) => x.template_code === 'cafe_starter_office_3');
    const cRush = cafeCts.available.find((x) => x.template_code.startsWith('cafe_rush_'));
    assert(cStarter.can_accept === true && cRush.can_accept === false, 'Café starter open & rush locked over HTTP');
    await rpcFail(uA.client, 'rpc_accept_contract', { p_company_id: cafeId, p_contract_id: cRush.id, p_operation_id: uuid() }, 'contract_requirements_not_met');
    await rpcOk(uA.client, 'rpc_accept_contract', { p_company_id: cafeId, p_contract_id: cStarter.id, p_operation_id: uuid() });
    await db.query(`UPDATE public.company_contracts SET progress_units = target_units WHERE id = $1`, [cStarter.id]);
    await rpcOk(uA.client, 'rpc_claim_contract_reward', { p_company_id: cafeId, p_contract_id: cStarter.id, p_operation_id: uuid() });

    // Double-spend race over HTTP with exact $260.00 balance via balanced ledger tx
    const opRow = (await db.query(`SELECT fa.id, fa.balance FROM public.company_economy_state e JOIN public.financial_accounts fa ON fa.id = e.operating_account_id WHERE e.company_id = $1`, [cafeId])).rows[0];
    const diff = Number(opRow.balance) - 260.00;
    if (diff > 0) {
      await db.query(`SELECT app_private.post_balanced_ledger_tx('http_trim_260', NULL, $1, NULL, 4, $2, '00000000-0000-4000-a000-000000000003', $3::numeric)`, [cafeId, opRow.id, diff.toFixed(2)]);
    }
    const dsRace = await Promise.all([
      uA.client.rpc('rpc_execute_executive_action', { p_company_id: cafeId, p_action_code: 'ops_expand_capacity', p_operation_id: uuid() }),
      uA.client.rpc('rpc_execute_executive_action', { p_company_id: cafeId, p_action_code: 'ops_expand_capacity', p_operation_id: uuid() }),
    ]);
    assert(dsRace.filter((r) => !r.error).length === 1 && dsRace.filter((r) => Boolean(r.error)).length === 1, 'HTTP double-spend race allows strictly 1 purchase');
    results.cafe_economy_and_concurrency = 'PASS';

    // ─── 4. TECH STUDIO LOCKED CONTRACT -> UNLOCK -> RETAINER + CLAIM RACE + 3-COMPANY CAP ───
    // Seed $5,000 each for Tech Studio launch + create 2nd Café (same sector, partner C!) -> 3rd Tech Studio -> 4th blocked!
    for (const u of [uA, uB]) {
      const wid = (await db.query(`SELECT id FROM public.financial_accounts WHERE owner_user_id=$1 AND account_kind='player_wallet'`, [u.userId])).rows[0].id;
      await db.query(`SELECT app_private.post_balanced_ledger_tx('http_tech_seed', NULL, NULL, NULL, 4, '00000000-0000-4000-a000-000000000001', $1, 5000.00)`, [wid]);
    }
    const cafe2Id = (await rpcOk(uA.client, 'rpc_create_company', { p_name: `Cafe2 ${tag}`, p_sector_id: 'artisan_roastery', p_visibility: 'public', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid() })).company_id;
    await rpcOk(uC.client, 'rpc_join_company_slot', { p_company_id: cafe2Id, p_operation_id: uuid() });

    const techId = (await rpcOk(uA.client, 'rpc_create_company', { p_name: `Tech ${tag}`, p_sector_id: 'tech_studio', p_visibility: 'public', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid() })).company_id;
    await rpcFail(uA.client, 'rpc_create_company', { p_name: `Fourth ${tag}`, p_sector_id: 'tech_studio', p_visibility: 'private', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid() }, 'company_limit_reached');

    await rpcOk(uB.client, 'rpc_join_company_slot', { p_company_id: techId, p_operation_id: uuid() });
    await rpcOk(uA.client, 'rpc_assign_company_desks', { p_company_id: techId, p_target_user_id: uA.userId, p_desks: ['ceo', 'operations'] });
    await rpcOk(uA.client, 'rpc_accept_activation_consent', { p_company_id: techId });
    await rpcOk(uB.client, 'rpc_accept_activation_consent', { p_company_id: techId });
    await rpcOk(uA.client, 'rpc_activate_company', { p_company_id: techId, p_operation_id: uuid() });

    const techCts0 = await rpcOk(uA.client, 'rpc_get_company_contracts', { p_company_id: techId });
    const prem = techCts0.available.find((x) => x.template_code.startsWith('tech_premium_'));
    assert(prem && prem.can_accept === false && prem.requirements.required_staff === 2, 'Tech Studio premium locked over HTTP');
    await rpcFail(uA.client, 'rpc_accept_contract', { p_company_id: techId, p_contract_id: prem.id, p_operation_id: uuid() }, 'contract_requirements_not_met');

    // Hire dev + boost QA over real HTTP -> unlocks premium!
    await rpcOk(uA.client, 'rpc_execute_executive_action', { p_company_id: techId, p_action_code: 'ops_expand_capacity', p_operation_id: uuid() });
    await rpcOk(uA.client, 'rpc_execute_executive_action', { p_company_id: techId, p_action_code: 'ops_improve_quality', p_operation_id: uuid() });
    const techCts1 = await rpcOk(uB.client, 'rpc_get_company_contracts', { p_company_id: techId });
    assert(techCts1.available.find((x) => x.id === prem.id).can_accept === true, 'Partner B sees unlocked premium project over HTTP');
    await rpcOk(uA.client, 'rpc_accept_contract', { p_company_id: techId, p_contract_id: prem.id, p_operation_id: uuid() });
    await db.query(`UPDATE public.company_contracts SET progress_revenue = target_revenue WHERE id = $1`, [prem.id]);

    // Concurrent claim race over HTTP -> strictly 1 payout & +$30/h retainer!
    const claimRace = await Promise.all([
      uA.client.rpc('rpc_claim_contract_reward', { p_company_id: techId, p_contract_id: prem.id, p_operation_id: uuid() }),
      uB.client.rpc('rpc_claim_contract_reward', { p_company_id: techId, p_contract_id: prem.id, p_operation_id: uuid() }),
    ]);
    const cOks = claimRace.filter((r) => !r.error);
    assert(cOks.length === 1 && cOks[0].data.retainer_added === '30.00', 'HTTP double-claim race pays once and adds $30/h retainer');

    const techOvAfter = await rpcOk(uB.client, 'rpc_get_company_business_overview', { p_company_id: techId });
    assert(techOvAfter.maintenance_retainer_hourly === '30.00' && techOvAfter.staff_count === 2, 'Partner B sees $30/h retainer and 2 devs over HTTP');
    results.tech_studio_http_and_3_company_cap = 'PASS';

    // ─── 5. FINAL INDEPENDENT LEDGER RECONCILIATION ───
    const rec = await reconcile(db);
    results.reconciliation = rec;

    const report = { status: 'PASS', api_url: status.apiUrl, config_version: activeVer, results };
    fs.writeFileSync(EVIDENCE_FILE, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await db.end().catch(() => {});
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
