#!/usr/bin/env node
/**
 * Capital Boss — Phase 2.3.8 Real Cloud Staging HTTP/JWT Integration & Latency Suite
 *
 * Strictly targets Supabase Cloud Staging (`https://hflwlsbqehbvjwfzzesu.supabase.co`).
 * Fails closed on any other project reference or hostname.
 *
 * Reads credentials from environment or gitignored `.env.staging.deploy.tmp`:
 *   - SUPABASE_DB_URL (Session Pooler PostgreSQL URI for hflwlsbqehbvjwfzzesu)
 *   - STAGING_SUPABASE_SERVICE_ROLE_KEY (used strictly for isolated QA user setup/cleanup)
 *   - EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (optional; defaults to staging publishable key)
 *
 * Security invariants:
 *   - NEVER prints secrets, tokens, JWTs, passwords, or tester emails.
 *   - Uses verified TLS (`rejectUnauthorized: true` + `supabase/certs/prod-ca-2021.crt`).
 *   - Uses REAL GoTrue-issued JWTs for every player action (D.1–D.6).
 *   - Cleans up ALL synthetic QA users and their companies/rows in `finally` (preserving
 *     all real users and the existing legacy `Test` company).
 *   - Saves sanitized evidence to:
 *       /home/huguitto/capital-boss-research/phase-2.3.8/cloud-http-integration-results.json
 *       /home/huguitto/capital-boss-research/phase-2.3.8/performance-results.json
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { performance } = require('perf_hooks');
const { Client } = require('pg');
const { createClient } = require('@supabase/supabase-js');
const { validateTargetUrl, buildSslConfig, sanitizeError } = require('./deploy-staging-supabase');

const REPO_ROOT = path.resolve(__dirname, '..');
const TEMP_ENV_PATH = path.join(REPO_ROOT, '.env.staging.deploy.tmp');
const EXPECTED_REF = 'hflwlsbqehbvjwfzzesu';
const EXPECTED_API_URL = `https://${EXPECTED_REF}.supabase.co`;
const DEFAULT_PUB_KEY = 'sb_publishable_gQTCp77_0-uympsI5mKzMw_BSXx9TyE';

const RESEARCH_DIR = '/home/huguitto/capital-boss-research/phase-2.3.8';
const HTTP_OUT_FILE = path.join(RESEARCH_DIR, 'cloud-http-integration-results.json');
const PERF_OUT_FILE = path.join(RESEARCH_DIR, 'performance-results.json');

function uuid() { return crypto.randomUUID(); }
function assert(cond, msg) { if (!cond) throw new Error(`CLOUD_HTTP_238_FAIL: ${msg}`); }

function loadEnvFile(filePath) {
  const vars = {};
  if (!fs.existsSync(filePath)) return vars;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

function resolveCreds() {
  const fileVars = loadEnvFile(TEMP_ENV_PATH);
  const apiUrl = process.env.STAGING_SUPABASE_URL || fileVars.STAGING_SUPABASE_URL || EXPECTED_API_URL;
  const parsedApi = new URL(apiUrl);
  assert(
    parsedApi.protocol === 'https:' && parsedApi.hostname === `${EXPECTED_REF}.supabase.co`,
    `Refusing non-staging API URL host: ${parsedApi.hostname}`,
  );
  const pubKey =
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    fileVars.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    DEFAULT_PUB_KEY;
  const serviceKey =
    process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY ||
    fileVars.STAGING_SUPABASE_SERVICE_ROLE_KEY ||
    '';
  const dbUrl = process.env.SUPABASE_DB_URL || fileVars.SUPABASE_DB_URL || '';
  assert(serviceKey && serviceKey.length > 20, 'STAGING_SUPABASE_SERVICE_ROLE_KEY is required in env or .env.staging.deploy.tmp');
  assert(dbUrl && dbUrl.length > 20, 'SUPABASE_DB_URL is required in env or .env.staging.deploy.tmp');
  return { apiUrl, pubKey, serviceKey, dbUrl };
}

function mkClient(apiUrl, key) {
  return createClient(apiUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function createLatencyTracker() {
  const samples = {};
  return {
    record(label, ms) {
      if (!samples[label]) samples[label] = [];
      samples[label].push(Number(ms.toFixed(2)));
    },
    summarize() {
      const out = {};
      for (const [k, arr] of Object.entries(samples)) {
        const sorted = [...arr].sort((a, b) => a - b);
        const avg = sorted.reduce((s, x) => s + x, 0) / sorted.length;
        const p95Idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
        out[k] = {
          count: sorted.length,
          min_ms: sorted[0],
          avg_ms: Number(avg.toFixed(2)),
          p95_ms: sorted[p95Idx],
          max_ms: sorted[sorted.length - 1],
        };
      }
      return out;
    },
  };
}

async function rpcOk(client, fn, params, latency, label) {
  const t0 = performance.now();
  const r = await client.rpc(fn, params || {});
  const dt = performance.now() - t0;
  if (latency) latency.record(label || fn, dt);
  assert(!r.error, `${fn} failed: ${sanitizeError(r.error?.message || r.error)}`);
  return r.data;
}

async function rpcFail(client, fn, params, substr) {
  const r = await client.rpc(fn, params || {});
  assert(Boolean(r.error), `${fn} unexpectedly succeeded`);
  if (substr) {
    const msg = String(r.error?.message || '');
    assert(msg.toLowerCase().includes(substr.toLowerCase()), `${fn} threw "${sanitizeError(msg)}", expected "${substr}"`);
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
  const { apiUrl, pubKey, serviceKey, dbUrl } = resolveCreds();
  const target = validateTargetUrl(dbUrl, { expectedRef: EXPECTED_REF });
  const ssl = buildSslConfig(target);
  const db = new Client({
    host: target.host,
    port: target.port,
    user: target.user,
    password: target.password,
    database: target.database,
    ssl,
  });
  await db.connect();

  const admin = mkClient(apiUrl, serviceKey);
  const anon = mkClient(apiUrl, pubKey);
  const latency = createLatencyTracker();
  const createdUserIds = [];
  const createdCompanyIds = [];
  const results = {};

  fs.mkdirSync(RESEARCH_DIR, { recursive: true });

  async function mkStagingQaUser(tag) {
    const email = `qa238_${tag}_${Date.now()}_${Math.floor(Math.random() * 9999)}@staging-qa.invalid`;
    const password = `Qa238!${uuid().slice(0, 18)}`;
    const { data: created, error: ce } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { staging_authorized: true, qa_suite: 'phase_238' },
    });
    assert(!ce && created?.user?.id, `createUser(${tag}): ${sanitizeError(ce?.message)}`);
    createdUserIds.push(created.user.id);

    // Mint a REAL GoTrue-issued player JWT via magiclink + verifyOtp (keeps Email password logins DISABLED on staging!)
    const { data: linkData, error: le } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email,
    });
    assert(!le && linkData?.properties?.hashed_token, `generateLink(${tag}): ${sanitizeError(le?.message)}`);

    const client = mkClient(apiUrl, pubKey);
    const t0 = performance.now();
    const { data, error: se } = await client.auth.verifyOtp({
      token_hash: linkData.properties.hashed_token,
      type: 'magiclink',
    });
    latency.record('auth.verifyOtp', performance.now() - t0);
    assert(!se && data.session?.access_token && data.user?.id, `verifyOtp(${tag}): ${sanitizeError(se?.message)}`);
    return { client, userId: data.user.id, email, refreshToken: data.session.refresh_token };
  }

  try {
    const activeVer = (await db.query(`SELECT version_id FROM public.game_config_versions WHERE is_active = TRUE`)).rows[0]?.version_id;
    assert(activeVer === 4, `Expected active config version_id=4 on staging, got ${activeVer}`);

    const migCount = (await db.query(`SELECT count(*)::int AS c FROM supabase_migrations.schema_migrations`)).rows[0].c;
    assert(migCount >= 19, `Expected >=19 migrations on staging, got ${migCount}`);

    // Snapshot legacy company before tests
    const legacyBefore = (await db.query(`
      SELECT id, name, config_version, status FROM public.companies ORDER BY created_at ASC LIMIT 5
    `)).rows;

    const tag = `s${Date.now().toString().slice(-6)}`;
    const uA = await mkStagingQaUser(`${tag}a`);
    const uB = await mkStagingQaUser(`${tag}b`);
    const uC = await mkStagingQaUser(`${tag}c`);
    const uOut = await mkStagingQaUser(`${tag}o`);

    // ─── D.1 AUTHENTICATION ───
    const tRef = performance.now();
    const { data: refreshed, error: refErr } = await uA.client.auth.refreshSession({ refresh_token: uA.refreshToken });
    latency.record('auth.refreshSession', performance.now() - tRef);
    assert(!refErr && Boolean(refreshed?.session?.access_token), 'Session refresh must succeed');

    const badJwtRes = await fetch(`${apiUrl}/rest/v1/rpc/rpc_get_my_wallet`, {
      method: 'POST',
      headers: { apikey: pubKey, Authorization: 'Bearer invalid.jwt.token', 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert(badJwtRes.status === 401 || badJwtRes.status === 403, `Expected 401/403 for invalid JWT, got ${badJwtRes.status}`);

    const noAuthRes = await fetch(`${apiUrl}/rest/v1/rpc/rpc_get_my_wallet`, {
      method: 'POST',
      headers: { apikey: pubKey, 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert(noAuthRes.status === 401 || noAuthRes.status === 403, `Expected 401/403 for unauthenticated call, got ${noAuthRes.status}`);
    await rpcFail(anon, 'rpc_get_my_wallet', {});
    await rpcFail(anon, 'rpc_get_starter_work_order', {});

    // Verify email password login stays disabled on Cloud Staging
    const pwProbe = await anon.auth.signInWithPassword({ email: uA.email, password: `Wrong!${uuid().slice(0, 12)}` });
    const emailPasswordDisabled = Boolean(pwProbe.error && /disabled/i.test(pwProbe.error.message || ''));

    results.D1_authentication = {
      status: 'PASS',
      invalid_jwt_status: badJwtRes.status,
      unauthenticated_status: noAuthRes.status,
      session_refresh: 'PASS',
      email_password_login_disabled: emailPasswordDisabled,
    };

    // ─── D.2 COOPERATIVE ONBOARDING ───
    await rpcOk(uA.client, 'rpc_provision_profile', { p_handle: `${tag}_a`, p_display_name: 'QA Player A', p_preferred_lang: 'en' }, latency);
    await rpcOk(uB.client, 'rpc_provision_profile', { p_handle: `${tag}_b`, p_display_name: 'QA Player B', p_preferred_lang: 'es' }, latency);
    await rpcOk(uC.client, 'rpc_provision_profile', { p_handle: `${tag}_c`, p_display_name: 'QA Player C', p_preferred_lang: 'en' }, latency);
    await rpcOk(uOut.client, 'rpc_provision_profile', { p_handle: `${tag}_o`, p_display_name: 'QA Outsider', p_preferred_lang: 'en' }, latency);

    const stStart = await rpcOk(uA.client, 'rpc_start_starter_work_order', {}, latency);
    assert(stStart?.status === 'in_progress' && stStart?.reward_amount === '500.00', 'Starter order must enter in_progress with $500.00 reward');
    await rpcFail(uA.client, 'rpc_claim_starter_work_order', { p_operation_id: uuid() }, 'starter_order_not_ready');
    await db.query(`UPDATE public.player_starter_orders SET completes_at = clock_timestamp() - interval '1 second' WHERE user_id = $1`, [uA.userId]);
    const stClaimA = await rpcOk(uA.client, 'rpc_claim_starter_work_order', { p_operation_id: uuid() }, latency);
    assert(stClaimA.wallet_balance === '500.00', 'Starter order must credit exact $500.00');
    await rpcFail(uA.client, 'rpc_claim_starter_work_order', { p_operation_id: uuid() }, 'starter_order_already_claimed');

    await rpcOk(uB.client, 'rpc_start_starter_work_order', {}, latency);
    await db.query(`UPDATE public.player_starter_orders SET completes_at = clock_timestamp() - interval '1 second' WHERE user_id = $1`, [uB.userId]);
    const stClaimB = await rpcOk(uB.client, 'rpc_claim_starter_work_order', { p_operation_id: uuid() }, latency);
    assert(stClaimB.wallet_balance === '500.00', 'Partner B starter order must credit exact $500.00');

    // Create Café company (idempotency check included)
    const idemCreate = uuid();
    const [cr1, cr2] = await Promise.all([
      uA.client.rpc('rpc_create_company', { p_name: `QA Cafe ${tag}`, p_sector_id: 'artisan_roastery', p_visibility: 'public', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: idemCreate }),
      uA.client.rpc('rpc_create_company', { p_name: `QA Cafe ${tag}`, p_sector_id: 'artisan_roastery', p_visibility: 'public', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: idemCreate }),
    ]);
    assert(!cr1.error && !cr2.error && cr1.data.company_id === cr2.data.company_id, 'Concurrent idempotent create returns same company');
    const cafeId = cr1.data.company_id;
    createdCompanyIds.push(cafeId);

    await rpcFail(uA.client, 'rpc_create_company', {
      p_name: `Mismatch ${tag}`, p_sector_id: 'tech_studio', p_visibility: 'private', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: idemCreate,
    }, 'idempotency_payload_mismatch');
    await rpcFail(uA.client, 'rpc_create_company', {
      p_name: `Mfg ${tag}`, p_sector_id: 'clean_manufacturing', p_visibility: 'private', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid(),
    }, 'sector_not_available_for_new');

    await rpcOk(uB.client, 'rpc_join_company_slot', { p_company_id: cafeId, p_operation_id: uuid() }, latency);
    await rpcOk(uA.client, 'rpc_assign_company_desks', { p_company_id: cafeId, p_target_user_id: uA.userId, p_desks: ['ceo', 'operations'] }, latency);
    await rpcOk(uA.client, 'rpc_assign_company_desks', { p_company_id: cafeId, p_target_user_id: uB.userId, p_desks: ['marketing', 'finance'] }, latency);
    await rpcOk(uA.client, 'rpc_accept_activation_consent', { p_company_id: cafeId }, latency);
    await rpcOk(uB.client, 'rpc_accept_activation_consent', { p_company_id: cafeId }, latency);

    // Concurrent activation race -> strictly 1 succeeds!
    const actRace = await Promise.all([
      uA.client.rpc('rpc_activate_company', { p_company_id: cafeId, p_operation_id: uuid() }),
      uB.client.rpc('rpc_activate_company', { p_company_id: cafeId, p_operation_id: uuid() }),
    ]);
    const actOk = actRace.filter((r) => !r.error);
    assert(actOk.length === 1 && actRace.filter((r) => Boolean(r.error)).length === 1, 'Simultaneous activation allows strictly 1 winner');
    assert(actOk[0].data.operating_funded === '400.00' && actOk[0].data.restricted_funded === '200.00', 'Café 40/20/40 split verified on cloud');

    results.D2_onboarding = { status: 'PASS', starter_single_claim: 'PASS', cafe_40_20_40: 'PASS', activation_race: 'PASS' };

    // ─── D.3 ECONOMY & AUTO-PAYOUTS ───
    await db.query(`UPDATE public.company_economy_state SET last_settled_at = clock_timestamp() - interval '60 minutes', last_auto_payout_at = clock_timestamp() - interval '60 minutes' WHERE company_id = $1`, [cafeId]);
    const ovCafe = await rpcOk(uA.client, 'rpc_get_company_business_overview', { p_company_id: cafeId }, latency);
    assert(Number(ovCafe.operating_balance) > 400, 'Live projection updated');
    assert(Array.isArray(ovCafe.dividend_previews[0]?.allocations) && ovCafe.dividend_previews[0].allocations.length === 2, 'Per-partner allocations returned');

    const syncRes = await rpcOk(uA.client, 'rpc_sync_my_coop_earnings', {}, latency);
    assert(Number(syncRes.wallet.balance) > 20 && Number(syncRes.wallet.balance) < 35, `Expected ~50% auto payout in wallet, got ${syncRes.wallet.balance}`);

    const prop = await rpcOk(uA.client, 'rpc_create_proposal', { p_company_id: cafeId, p_proposal_type: 'set_payout_policy', p_payload: { auto_payout_bps: 7500 }, p_operation_id: uuid() }, latency);
    await rpcOk(uB.client, 'rpc_vote_proposal', { p_proposal_id: prop.proposal_id, p_approve: true }, latency);
    await rpcOk(uA.client, 'rpc_execute_proposal', { p_proposal_id: prop.proposal_id, p_operation_id: uuid() }, latency);
    const ovPolicy = await rpcOk(uB.client, 'rpc_get_company_business_overview', { p_company_id: cafeId }, latency);
    assert(ovPolicy.auto_payout_bps === 7500, 'Auto-payout policy switched to 75%');

    results.D3_economy = { status: 'PASS', live_sync: 'PASS', policy_vote_75pct: 'PASS', per_partner_allocations: 'PASS' };

    // ─── D.4 CONTRACTS & D.5 CONCURRENCY ───
    const cafeCts = await rpcOk(uA.client, 'rpc_get_company_contracts', { p_company_id: cafeId }, latency);
    const cStarter = cafeCts.available.find((x) => x.template_code === 'cafe_starter_office_3');
    const cRush = cafeCts.available.find((x) => x.template_code.startsWith('cafe_rush_'));
    assert(cStarter?.can_accept === true && cRush?.can_accept === false, 'Café starter open and rush locked');
    await rpcFail(uA.client, 'rpc_accept_contract', { p_company_id: cafeId, p_contract_id: cRush.id, p_operation_id: uuid() }, 'contract_requirements_not_met');
    await rpcOk(uA.client, 'rpc_accept_contract', { p_company_id: cafeId, p_contract_id: cStarter.id, p_operation_id: uuid() }, latency);
    await db.query(`UPDATE public.company_contracts SET progress_units = target_units WHERE id = $1`, [cStarter.id]);
    await rpcOk(uA.client, 'rpc_claim_contract_reward', { p_company_id: cafeId, p_contract_id: cStarter.id, p_operation_id: uuid() }, latency);

    // Double-spend race at exact $260.00 balance
    const opRow = (await db.query(`SELECT fa.id, fa.balance FROM public.company_economy_state e JOIN public.financial_accounts fa ON fa.id = e.operating_account_id WHERE e.company_id = $1`, [cafeId])).rows[0];
    const trim = Number(opRow.balance) - 260.00;
    if (trim > 0) {
      await db.query(`SELECT app_private.post_balanced_ledger_tx('qa238_trim', NULL, $1, NULL, 4, $2, '00000000-0000-4000-a000-000000000003', $3::numeric)`, [cafeId, opRow.id, trim.toFixed(2)]);
    }
    const dsRace = await Promise.all([
      uA.client.rpc('rpc_execute_executive_action', { p_company_id: cafeId, p_action_code: 'ops_expand_capacity', p_operation_id: uuid() }),
      uA.client.rpc('rpc_execute_executive_action', { p_company_id: cafeId, p_action_code: 'ops_expand_capacity', p_operation_id: uuid() }),
    ]);
    assert(dsRace.filter((r) => !r.error).length === 1 && dsRace.filter((r) => Boolean(r.error)).length === 1, 'Cloud double-spend race allows strictly 1 winner');

    // Tech Studio $10,000 + 3-company cap + retainer + double-claim race
    for (const u of [uA, uB]) {
      const wid = (await db.query(`SELECT id FROM public.financial_accounts WHERE owner_user_id=$1 AND account_kind='player_wallet'`, [u.userId])).rows[0].id;
      await db.query(`SELECT app_private.post_balanced_ledger_tx('qa238_tech_seed', NULL, NULL, NULL, 4, '00000000-0000-4000-a000-000000000001', $1, 5000.00)`, [wid]);
    }
    const cafe2 = await rpcOk(uA.client, 'rpc_create_company', { p_name: `QA Cafe2 ${tag}`, p_sector_id: 'artisan_roastery', p_visibility: 'public', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid() }, latency);
    createdCompanyIds.push(cafe2.company_id);
    await rpcOk(uC.client, 'rpc_join_company_slot', { p_company_id: cafe2.company_id, p_operation_id: uuid() }, latency);

    const tech = await rpcOk(uA.client, 'rpc_create_company', { p_name: `QA Tech ${tag}`, p_sector_id: 'tech_studio', p_visibility: 'public', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid() }, latency);
    createdCompanyIds.push(tech.company_id);
    await rpcFail(uA.client, 'rpc_create_company', { p_name: `QA Fourth ${tag}`, p_sector_id: 'tech_studio', p_visibility: 'private', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid() }, 'company_limit_reached');

    await rpcOk(uB.client, 'rpc_join_company_slot', { p_company_id: tech.company_id, p_operation_id: uuid() }, latency);
    await rpcOk(uA.client, 'rpc_assign_company_desks', { p_company_id: tech.company_id, p_target_user_id: uA.userId, p_desks: ['ceo', 'operations'] }, latency);
    await rpcOk(uA.client, 'rpc_accept_activation_consent', { p_company_id: tech.company_id }, latency);
    await rpcOk(uB.client, 'rpc_accept_activation_consent', { p_company_id: tech.company_id }, latency);
    await rpcOk(uA.client, 'rpc_activate_company', { p_company_id: tech.company_id, p_operation_id: uuid() }, latency);

    const techCts0 = await rpcOk(uA.client, 'rpc_get_company_contracts', { p_company_id: tech.company_id }, latency);
    const prem = techCts0.available.find((x) => x.template_code.startsWith('tech_premium_'));
    assert(prem && prem.can_accept === false, 'Tech Studio premium contract locked before upgrades');
    await rpcFail(uA.client, 'rpc_accept_contract', { p_company_id: tech.company_id, p_contract_id: prem.id, p_operation_id: uuid() }, 'contract_requirements_not_met');
    await rpcOk(uA.client, 'rpc_execute_executive_action', { p_company_id: tech.company_id, p_action_code: 'ops_expand_capacity', p_operation_id: uuid() }, latency);
    await rpcOk(uA.client, 'rpc_execute_executive_action', { p_company_id: tech.company_id, p_action_code: 'ops_improve_quality', p_operation_id: uuid() }, latency);
    const techCts1 = await rpcOk(uB.client, 'rpc_get_company_contracts', { p_company_id: tech.company_id }, latency);
    assert(techCts1.available.find((x) => x.id === prem.id)?.can_accept === true, 'Partner B sees unlocked premium project');
    await rpcOk(uA.client, 'rpc_accept_contract', { p_company_id: tech.company_id, p_contract_id: prem.id, p_operation_id: uuid() }, latency);
    await db.query(`UPDATE public.company_contracts SET progress_revenue = target_revenue WHERE id = $1`, [prem.id]);

    const claimRace = await Promise.all([
      uA.client.rpc('rpc_claim_contract_reward', { p_company_id: tech.company_id, p_contract_id: prem.id, p_operation_id: uuid() }),
      uB.client.rpc('rpc_claim_contract_reward', { p_company_id: tech.company_id, p_contract_id: prem.id, p_operation_id: uuid() }),
    ]);
    const cOk = claimRace.filter((r) => !r.error);
    assert(cOk.length === 1 && cOk[0].data.retainer_added === '30.00', 'Concurrent contract claim pays once & adds $30/h retainer');

    const techOv = await rpcOk(uB.client, 'rpc_get_company_business_overview', { p_company_id: tech.company_id }, latency);
    assert(techOv.maintenance_retainer_hourly === '30.00', 'Partner B sees $30/h retainer');

    results.D4_contracts = { status: 'PASS', locked_guard: 'PASS', tech_retainer_30h: 'PASS', three_company_cap: 'PASS' };
    results.D5_concurrency = { status: 'PASS', activation_race: 'PASS', double_spend_race: 'PASS', double_claim_race: 'PASS' };

    // ─── D.6 SECURITY ───
    await rpcFail(uOut.client, 'rpc_get_company_business_overview', { p_company_id: cafeId }, 'forbidden');
    await rpcFail(uA.client, 'rpc_execute_executive_action', { p_company_id: cafeId, p_action_code: 'mkt_local_campaign', p_operation_id: uuid() }, 'forbidden');
    const restHack = await uA.client.from('financial_accounts').update({ balance: 999999 }).eq('owner_user_id', uA.userId);
    assert(Boolean(restHack.error), 'Direct REST wallet mutation must fail');

    // Verify unauthorized user NOT in allowlist / staging_authorized is blocked by server
    const unauthEmail = `qa238_denied_${Date.now()}_${Math.floor(Math.random() * 9999)}@staging-qa.invalid`;
    const unauthPassword = `Qa238!${uuid().slice(0, 18)}`;
    const { data: unauthCreated, error: unauthCe } = await admin.auth.admin.createUser({
      email: unauthEmail,
      password: unauthPassword,
      email_confirm: true,
      app_metadata: {},
    });
    assert(!unauthCe && unauthCreated?.user?.id, `createUser(denied): ${sanitizeError(unauthCe?.message)}`);
    createdUserIds.push(unauthCreated.user.id);
    const { data: unauthLink, error: unauthLe } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: unauthEmail,
    });
    assert(!unauthLe && unauthLink?.properties?.hashed_token, `generateLink(denied): ${sanitizeError(unauthLe?.message)}`);
    const unauthClient = mkClient(apiUrl, pubKey);
    const { data: unauthSess, error: unauthSe } = await unauthClient.auth.verifyOtp({
      token_hash: unauthLink.properties.hashed_token,
      type: 'magiclink',
    });
    assert(!unauthSe && unauthSess?.session?.access_token, `verifyOtp(denied): ${sanitizeError(unauthSe?.message)}`);
    await rpcFail(unauthClient, 'rpc_provision_profile', { p_handle: `${tag}_denied`, p_display_name: 'Denied User', p_preferred_lang: 'en' }, 'staging_access_denied');

    const ledgerAudit = await reconcile(db);

    results.D6_security = {
      status: 'PASS',
      outsider_blocked: 'PASS',
      wrong_desk_blocked: 'PASS',
      direct_rest_mutation_blocked: 'PASS',
      unauthorized_allowlist_blocked: 'PASS',
      ledger_reconciliation: ledgerAudit,
    };

    // Confirm legacy company untouched
    const legacyAfter = (await db.query(`
      SELECT id, name, config_version, status FROM public.companies WHERE id = ANY($1::uuid[])
    `, [legacyBefore.map((r) => r.id)])).rows;
    assert(legacyAfter.length === legacyBefore.length, 'Existing staging companies preserved');

    const perfReport = {
      timestamp: new Date().toISOString(),
      target_ref: EXPECTED_REF,
      rpc_latencies: latency.summarize(),
    };
    const httpReport = {
      status: 'PASS',
      timestamp: new Date().toISOString(),
      target_url: apiUrl,
      config_version: activeVer,
      migration_count: migCount,
      results,
    };

    fs.writeFileSync(HTTP_OUT_FILE, JSON.stringify(httpReport, null, 2));
    fs.writeFileSync(PERF_OUT_FILE, JSON.stringify(perfReport, null, 2));
    console.log(JSON.stringify(httpReport, null, 2));
  } finally {
    // Cleanup ONLY synthetic QA rows & users created by this script
    try {
      if (createdCompanyIds.length > 0) {
        const txIds = (await db.query(`SELECT id FROM public.financial_transactions WHERE company_id = ANY($1::uuid[])`, [createdCompanyIds])).rows.map((r) => r.id);
        const walletIds = createdUserIds.length > 0
          ? (await db.query(`SELECT id FROM public.financial_accounts WHERE owner_user_id = ANY($1::uuid[])`, [createdUserIds])).rows.map((r) => r.id)
          : [];
        const userTxIds = walletIds.length > 0
          ? (await db.query(`SELECT DISTINCT tx_id FROM public.financial_ledger_entries WHERE account_id = ANY($1::uuid[])`, [walletIds])).rows.map((r) => r.tx_id)
          : [];
        const allTxIds = [...new Set([...txIds, ...userTxIds])];
        if (allTxIds.length > 0) {
          await db.query(`DELETE FROM public.financial_ledger_entries WHERE tx_id = ANY($1::uuid[])`, [allTxIds]);
          await db.query(`DELETE FROM public.durable_operation_receipts WHERE tx_id = ANY($1::uuid[])`, [allTxIds]);
          await db.query(`DELETE FROM public.idempotency_records WHERE tx_id = ANY($1::uuid[])`, [allTxIds]);
          await db.query(`DELETE FROM public.company_contracts WHERE reward_tx_id = ANY($1::uuid[])`, [allTxIds]);
          await db.query(`DELETE FROM public.company_proposals WHERE execution_tx_id = ANY($1::uuid[])`, [allTxIds]);
          await db.query(`DELETE FROM public.financial_transactions WHERE id = ANY($1::uuid[])`, [allTxIds]);
        }
        await db.query(`DELETE FROM public.companies WHERE id = ANY($1::uuid[])`, [createdCompanyIds]);
      }
      if (createdUserIds.length > 0) {
        await db.query(`DELETE FROM public.player_starter_orders WHERE user_id = ANY($1::uuid[])`, [createdUserIds]);
        await db.query(`DELETE FROM public.onboarding_funding_claims WHERE user_id = ANY($1::uuid[])`, [createdUserIds]);
        await db.query(`DELETE FROM public.financial_accounts WHERE owner_user_id = ANY($1::uuid[])`, [createdUserIds]);
        await db.query(`DELETE FROM public.profiles WHERE id = ANY($1::uuid[])`, [createdUserIds]);
        for (const uid of createdUserIds) {
          await admin.auth.admin.deleteUser(uid).catch(() => {});
        }
      }
      const postCleanup = await reconcile(db);
      console.log('CLEANUP_COMPLETE', JSON.stringify({ qa_users_deleted: createdUserIds.length, qa_companies_deleted: createdCompanyIds.length, post_cleanup_ledger: postCleanup }));
    } catch (cleanErr) {
      console.error('CLEANUP_WARNING:', sanitizeError(cleanErr));
    }
    await db.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error(sanitizeError(err));
  process.exit(1);
});
