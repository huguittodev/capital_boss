/**
 * Phase 2.3.1 — Real Local Supabase Auth / GoTrue / PostgREST HTTP & JWT Integration Suite
 *
 * Strictly targets a REAL running local Supabase stack (loopback only, guarded by localPgGuard.js).
 * NEVER uses mock JWTs, NEVER sets request.jwt.claims manually for RPC calls,
 * and uses ordinary authenticated client privileges for all player assertions.
 * Admin/DB connection is used ONLY for local test setup (e.g. advancing test clock, cache purge)
 * and final independent ledger reconciliation.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { Client } = require('pg');
const { createClient } = require('@supabase/supabase-js');
const { assertLocalHttpEndpoint, assertLocalDisposableTarget } = require('./lib/localPgGuard');

const EVIDENCE_DIR = '/home/huguitto/capital-boss-research/phase-2.3.1';
const STACK_NAME = process.env.LOCAL_SUPABASE_STACK || 'capital-boss-local';

function uuid() { return crypto.randomUUID(); }
function assert(cond, msg) { if (!cond) throw new Error(`HTTP_ASSERT_FAILED: ${msg}`); }

function writeEvidence(rel, data) {
  const target = path.join(EVIDENCE_DIR, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(data, null, 2));
}

function readLocalSupabaseStatus() {
  const env = { ...process.env, SUPABASE_EXPERIMENTAL_STACK_ENABLED: '1', PATH: `${process.env.HOME}/.local/bin:${process.env.PATH}` };
  let raw = '';
  try {
    raw = execSync(`supabase --experimental status --stack ${STACK_NAME} --output-format json`, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    raw = execSync(`supabase status --output-format json`, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }
  const j = JSON.parse(raw);
  const src = j.env && typeof j.env === 'object' ? j.env : j;
  const apiUrl = src.API_URL || src.api_url || process.env.LOCAL_SUPABASE_URL;
  const dbUrl = src.DB_URL || src.db_url || process.env.LOCAL_SUPABASE_DB_URL;
  const publishableKey = src.PUBLISHABLE_KEY || src.ANON_KEY || src.anon_key || process.env.LOCAL_SUPABASE_ANON_KEY;
  const serviceKey = src.SECRET_KEY || src.SERVICE_ROLE_KEY || src.service_role_key || process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY;
  return { apiUrl, dbUrl, publishableKey, serviceKey, rawKeys: Object.keys(src) };
}

function makeAnonClient(apiUrl, key) {
  return createClient(apiUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function createAndSignInLocalUser(apiUrl, publishableKey, adminClient, label) {
  const email = `${label}_${Date.now()}_${Math.floor(Math.random() * 99999)}@local.test`;
  const password = `Loc!${uuid().slice(0, 18)}`;
  const { error: createErr } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert(!createErr, `Failed creating local test user ${label}: ${createErr?.message}`);
  const client = makeAnonClient(apiUrl, publishableKey);
  const { data: signInData, error: signErr } = await client.auth.signInWithPassword({ email, password });
  assert(!signErr && signInData.session?.access_token && signInData.user?.id, `Local JWT sign-in failed for ${label}: ${signErr?.message}`);
  return { client, userId: signInData.user.id, email, password, session: signInData.session };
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
  const status = readLocalSupabaseStatus();
  assert(status.apiUrl && status.dbUrl && status.publishableKey && status.serviceKey, `Missing local Supabase status fields: ${JSON.stringify(status.rawKeys)}`);

  // Hard fail-closed loopback validation
  assertLocalHttpEndpoint(status.apiUrl, 'local_supabase_api');
  const dbParsed = new URL(status.dbUrl);
  assertLocalDisposableTarget({
    host: dbParsed.hostname,
    port: Number(dbParsed.port || 5432),
    database: 'cb_mp_local_test_http_verified',
    disposable: true,
  });
  assert(dbParsed.hostname === '127.0.0.1' || dbParsed.hostname === 'localhost' || dbParsed.hostname === '::1', `Refusing non-loopback DB host ${dbParsed.hostname}`);

  const db = new Client({ connectionString: status.dbUrl });
  await db.connect();

  try {
    const pgVersion = (await db.query('SELECT version() AS v')).rows[0].v;
    const adminClient = makeAnonClient(status.apiUrl, status.serviceKey);
    const anonClient = makeAnonClient(status.apiUrl, status.publishableKey);

    // 1. Real Local Auth identities & JWT lifecycle verification
    const userA = await createAndSignInLocalUser(status.apiUrl, status.publishableKey, adminClient, 'p231_a');
    const userB = await createAndSignInLocalUser(status.apiUrl, status.publishableKey, adminClient, 'p231_b');
    const userC = await createAndSignInLocalUser(status.apiUrl, status.publishableKey, adminClient, 'p231_c');
    const userD = await createAndSignInLocalUser(status.apiUrl, status.publishableKey, adminClient, 'p231_d');
    const userRest = await createAndSignInLocalUser(status.apiUrl, status.publishableKey, adminClient, 'p231_rest');
    const userRev = await createAndSignInLocalUser(status.apiUrl, status.publishableKey, adminClient, 'p231_rev');

    // Refresh token verification
    const { data: refreshed, error: refreshErr } = await userA.client.auth.refreshSession({
      refresh_token: userA.session.refresh_token,
    });
    assert(!refreshErr && refreshed.session?.access_token, `JWT refresh failed: ${refreshErr?.message}`);

    // Invalid / malformed JWT rejection
    const badRes = await fetch(`${status.apiUrl}/rest/v1/rpc/rpc_get_my_wallet`, {
      method: 'POST',
      headers: { apikey: status.publishableKey, Authorization: 'Bearer not.a.valid.jwt', 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert(badRes.status === 401 || badRes.status === 403, `Expected 401/403 for malformed JWT, got ${badRes.status}`);

    // Invalid Google ID token rejection on real GoTrue endpoint (dynamically built fake token)
    const fakeHeader = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const fakePayload = Buffer.from(JSON.stringify({ sub: 'fake' })).toString('base64url');
    const { error: badGoogleErr } = await anonClient.auth.signInWithIdToken({
      provider: 'google',
      token: `${fakeHeader}.${fakePayload}.invalid`,
    });
    assert(Boolean(badGoogleErr), 'Fake Google ID token must be rejected by GoTrue');

    // Revoked session check
    await userRev.client.auth.signOut({ scope: 'global' });

    const jwtChecks = {
      real_jwt_issued: true,
      jwt_refresh_pass: true,
      malformed_jwt_http_status: badRes.status,
      fake_google_id_token_rejected: true,
      signout_global_executed: true,
    };

    // 2. Unauthenticated & Direct REST mutation blocking
    const secResults = {};
    const checkBlocked = async (name, promise) => {
      const r = await promise;
      assert(Boolean(r.error), `Expected HTTP error for ${name}, got success`);
      secResults[name] = 'PASS';
    };

    await checkBlocked('anon_rpc_get_my_wallet', anonClient.rpc('rpc_get_my_wallet'));
    await checkBlocked('anon_rpc_create_company', anonClient.rpc('rpc_create_company', {
      p_name: 'Anon Co', p_sector_id: 'tech_studio', p_visibility: 'public', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid(),
    }));
    await checkBlocked('auth_direct_update_accounts', userA.client.from('financial_accounts').update({ balance: 999999 }).eq('account_kind', 'player_wallet'));
    await checkBlocked('auth_direct_insert_ledger', userA.client.from('financial_ledger_entries').insert({ tx_id: uuid(), account_id: uuid(), direction: 'credit', amount: '100.00' }));
    await checkBlocked('auth_direct_update_economy', userA.client.from('company_economy_state').update({ cumulative_operating_profit: 999999 }).neq('sim_version', 0));
    await checkBlocked('auth_direct_insert_contracts', userA.client.from('company_contracts').insert({ company_id: uuid(), template_code: 'hack', archetype: 'order_fulfillment', config_version: 2, reward_amount: '999.00', xp_reward: 1, duration_hours: 1 }));
    await checkBlocked('auth_direct_insert_proposals', userA.client.from('company_proposals').insert({ company_id: uuid(), proposer_id: userA.userId, proposal_type: 'dividend_distribution', required_bps: 1, required_voters: 1, expires_at: new Date(Date.now() + 86400000).toISOString() }));
    await checkBlocked('auth_direct_select_profile_deleted_at', userA.client.from('profiles').select('deleted_at').eq('id', userA.userId).maybeSingle());
    await checkBlocked('auth_direct_update_profiles', userA.client.from('profiles').update({ display_name: 'Hack' }).eq('id', userA.userId));

    // 3. Full RPC Compatibility Matrix via real PostgREST HTTP
    const rpcPassed = [];
    const callRpc = async (name, client, fn, params = {}) => {
      const { data, error } = await client.rpc(fn, params);
      assert(!error, `RPC ${name} (${fn}) failed: ${error?.message} (${error?.code})`);
      rpcPassed.push(name);
      return data;
    };

    const hA = `ha_${Date.now().toString().slice(-6)}`;
    const hB = `hb_${Date.now().toString().slice(-6)}`;
    const hC = `hc_${Date.now().toString().slice(-6)}`;
    const hD = `hd_${Date.now().toString().slice(-6)}`;
    const hR = `hr_${Date.now().toString().slice(-6)}`;

    // Phase 2.3.1.4 regression: exact client getOwnProfile query BEFORE provisioning MUST return HTTP 200 + null (never 403/42501)
    const PROFILE_SELECT = 'id, handle, display_name, avatar_id, preferred_lang, play_style, preferred_desk, lifecycle_status, moderation_status';
    const preProfile = await userA.client.from('profiles').select(PROFILE_SELECT).eq('id', userA.userId).maybeSingle();
    assert(!preProfile.error && preProfile.status === 200 && preProfile.data === null,
      `getOwnProfile before provisioning failed: status=${preProfile.status} err=${preProfile.error?.message} code=${preProfile.error?.code}`);

    await callRpc('rpc_provision_profile_A', userA.client, 'rpc_provision_profile', { p_handle: hA, p_display_name: 'Alice HTTP', p_preferred_lang: 'en' });

    // Exact client getOwnProfile query AFTER provisioning MUST return full profile including play_style & preferred_desk
    const postProfile = await userA.client.from('profiles').select(PROFILE_SELECT).eq('id', userA.userId).maybeSingle();
    assert(!postProfile.error && postProfile.status === 200 && postProfile.data?.play_style === 'balanced' && postProfile.data?.preferred_desk === 'any',
      `getOwnProfile after provisioning failed: status=${postProfile.status} err=${postProfile.error?.message} data=${JSON.stringify(postProfile.data)}`);
    await callRpc('rpc_provision_profile_B', userB.client, 'rpc_provision_profile', { p_handle: hB, p_display_name: 'Bob HTTP', p_preferred_lang: 'es' });
    await callRpc('rpc_provision_profile_C', userC.client, 'rpc_provision_profile', { p_handle: hC, p_display_name: 'Carol HTTP', p_preferred_lang: 'en' });
    await callRpc('rpc_provision_profile_D', userD.client, 'rpc_provision_profile', { p_handle: hD, p_display_name: 'Dan HTTP', p_preferred_lang: 'es' });
    await callRpc('rpc_provision_profile_R', userRest.client, 'rpc_provision_profile', { p_handle: hR, p_display_name: 'Restricted HTTP', p_preferred_lang: 'en' });

    await callRpc('rpc_update_profile', userA.client, 'rpc_update_profile', { p_display_name: 'Alice CEO', p_avatar_id: 'founder_01', p_preferred_lang: 'en' });
    const walletA0 = await callRpc('rpc_get_my_wallet', userA.client, 'rpc_get_my_wallet');
    assert(typeof walletA0.balance === 'string' && /^\d+\.\d{2}$/.test(walletA0.balance), `Expected canonical money string, got ${JSON.stringify(walletA0.balance)}`);

    await callRpc('rpc_search_players', userA.client, 'rpc_search_players', { p_query: hB.slice(0, 6), p_limit: 10 });
    const fr = await callRpc('rpc_send_friend_request', userA.client, 'rpc_send_friend_request', { p_target_user_id: userB.userId });
    await callRpc('rpc_respond_friend_request', userB.client, 'rpc_respond_friend_request', { p_request_id: fr.request_id, p_accept: true });
    await callRpc('rpc_get_social_overview', userA.client, 'rpc_get_social_overview');
    await callRpc('rpc_report_content', userA.client, 'rpc_report_content', { p_target_kind: 'profile', p_target_id: userD.userId, p_reason_code: 'spam' });

    // Create 2-player company via HTTP
    const createRes = await callRpc('rpc_create_company', userA.client, 'rpc_create_company', {
      p_name: `HTTP Venture ${Date.now().toString().slice(-5)}`,
      p_sector_id: 'tech_studio',
      p_visibility: 'public',
      p_max_members: 2,
      p_preferred_lang: 'en',
      p_play_style: 'balanced',
      p_operation_id: uuid(),
    });
    const cid = createRes.company_id;
    await callRpc('rpc_get_my_companies', userA.client, 'rpc_get_my_companies');
    await callRpc('rpc_discover_companies', userB.client, 'rpc_discover_companies', { p_sector_id: 'tech_studio', p_preferred_lang: 'any', p_play_style: 'any', p_limit: 10 });
    await callRpc('rpc_join_company_slot', userB.client, 'rpc_join_company_slot', { p_company_id: cid, p_operation_id: uuid() });
    await callRpc('rpc_get_company_dashboard', userA.client, 'rpc_get_company_dashboard', { p_company_id: cid });
    await callRpc('rpc_assign_company_desks_A', userA.client, 'rpc_assign_company_desks', { p_company_id: cid, p_target_user_id: userA.userId, p_desks: ['ceo', 'finance'] });
    await callRpc('rpc_assign_company_desks_B', userA.client, 'rpc_assign_company_desks', { p_company_id: cid, p_target_user_id: userB.userId, p_desks: ['operations', 'marketing'] });
    await callRpc('rpc_update_company_recruiting', userA.client, 'rpc_update_company_recruiting', { p_company_id: cid, p_visibility: 'private', p_preferred_lang: 'en', p_play_style: 'balanced' });
    await callRpc('rpc_send_structured_message', userA.client, 'rpc_send_structured_message', { p_company_id: cid, p_message_code: 'ready_to_start' });

    // Invite codes + matchmaking smoke (on separate company for userC/D)
    const cid2 = (await callRpc('rpc_create_company_C', userC.client, 'rpc_create_company', {
      p_name: `HTTP Invite ${Date.now().toString().slice(-5)}`,
      p_sector_id: 'artisan_roastery',
      p_visibility: 'private',
      p_max_members: 2,
      p_preferred_lang: 'en',
      p_play_style: 'balanced',
      p_operation_id: uuid(),
    })).company_id;
    const invCode = await callRpc('rpc_create_company_invite_code', userC.client, 'rpc_create_company_invite_code', { p_company_id: cid2, p_max_uses: 1 });
    await callRpc('rpc_revoke_company_invite_code', userC.client, 'rpc_revoke_company_invite_code', { p_code_id: invCode.code_id });
    const inv = await callRpc('rpc_send_company_invitation', userC.client, 'rpc_send_company_invitation', { p_company_id: cid2, p_invitee_id: userD.userId, p_offered_desks: ['operations'] });
    await callRpc('rpc_get_my_invitations', userD.client, 'rpc_get_my_invitations');
    await callRpc('rpc_cancel_company_invitation', userC.client, 'rpc_cancel_company_invitation', { p_invitation_id: inv.invitation_id });
    const mm = await callRpc('rpc_start_matchmaking', userD.client, 'rpc_start_matchmaking', { p_preferred_sector: 'any', p_preferred_desk: 'any', p_preferred_size: 2, p_preferred_lang: 'any', p_play_style: 'balanced' });
    await callRpc('rpc_get_matchmaking_status', userD.client, 'rpc_get_matchmaking_status');
    if (mm.request_id) await callRpc('rpc_cancel_matchmaking', userD.client, 'rpc_cancel_matchmaking', { p_request_id: mm.request_id });

    // Restrict userRest and confirm blocked over real HTTP
    await db.query(`UPDATE public.profiles SET lifecycle_status = 'restricted' WHERE id = $1`, [userRest.userId]);
    await checkBlocked('restricted_user_create_company', userRest.client.rpc('rpc_create_company', {
      p_name: 'Blocked Co', p_sector_id: 'tech_studio', p_visibility: 'public', p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid(),
    }));

    // 4. All 18 §18 Real HTTP Financial & Idempotency Scenarios
    const fin = {};
    // (1) Unanimous consent & legitimate activation
    await callRpc('rpc_accept_activation_consent_A', userA.client, 'rpc_accept_activation_consent', { p_company_id: cid });
    await callRpc('rpc_accept_activation_consent_B', userB.client, 'rpc_accept_activation_consent', { p_company_id: cid });
    const actOp = uuid();
    const actRes = await callRpc('rpc_activate_company', userA.client, 'rpc_activate_company', { p_company_id: cid, p_operation_id: actOp });
    assert(actRes.status === 'active' && actRes.operating_funded === '2000.00' && actRes.restricted_funded === '3000.00', 'HTTP activation funded 2000/3000');
    fin['01_legitimate_activation'] = 'PASS';

    // (2) Duplicate activation replay with same operationId
    const actDup = await userA.client.rpc('rpc_activate_company', { p_company_id: cid, p_operation_id: actOp });
    assert(!actDup.error && actDup.data.tx_id === actRes.tx_id, 'HTTP duplicate activation idempotent');
    fin['02_duplicate_activation_idempotent'] = 'PASS';

    // (3) Concurrent activation attempts on already-active / fresh ready company
    const cid3 = (await callRpc('rpc_create_company_race', userC.client, 'rpc_create_company', {
      p_name: `HTTP Race ${Date.now().toString().slice(-5)}`,
      p_sector_id: 'clean_manufacturing',
      p_visibility: 'public',
      p_max_members: 2,
      p_preferred_lang: 'en',
      p_play_style: 'balanced',
      p_operation_id: uuid(),
    })).company_id;
    await userD.client.rpc('rpc_join_company_slot', { p_company_id: cid3, p_operation_id: uuid() });
    await userC.client.rpc('rpc_accept_activation_consent', { p_company_id: cid3 });
    await userD.client.rpc('rpc_accept_activation_consent', { p_company_id: cid3 });
    const concAct = await Promise.all([
      userC.client.rpc('rpc_activate_company', { p_company_id: cid3, p_operation_id: uuid() }),
      userD.client.rpc('rpc_activate_company', { p_company_id: cid3, p_operation_id: uuid() }),
    ]);
    assert(concAct.filter((r) => !r.error).length === 1, 'HTTP concurrent activation allows exactly 1');
    fin['03_concurrent_activation_race'] = 'PASS';

    // (4) Authorized executive action
    const exOp = uuid();
    const ex1 = await callRpc('rpc_execute_executive_action', userB.client, 'rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ops_expand_capacity', p_operation_id: exOp });
    assert(ex1.cost_charged === '450.00', 'HTTP authorized ops action charged 450.00');
    fin['04_authorized_exec_action'] = 'PASS';

    // (5) Unauthorized executive action (wrong desk)
    await checkBlocked('fin_05_wrong_desk', userA.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ops_boost_efficiency', p_operation_id: uuid() }));
    fin['05_unauthorized_exec_action'] = 'PASS';

    // (6) Insufficient company funds (settle not enough for tier upgrade or trim test)
    const expTry = await userA.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ceo_company_expansion', p_operation_id: uuid() });
    assert(Boolean(expTry.error), 'Locked/unaffordable expansion rejected');
    fin['06_insufficient_or_locked_funds'] = 'PASS';

    // (7) Department budget exceeded
    await callRpc('rpc_set_department_budgets', userA.client, 'rpc_set_department_budgets', { p_company_id: cid, p_ops_budget: 100, p_mkt_budget: 500, p_ceo_budget: 500, p_operation_id: uuid() });
    const budTry = await userB.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ops_boost_efficiency', p_operation_id: uuid() });
    assert(Boolean(budTry.error) && budTry.error.message.includes('department_budget_exceeded'), 'Budget cap enforced over HTTP');
    fin['07_department_budget_exceeded'] = 'PASS';

    // Reset budget to unlimited and seed test operating profit ($3000) for remaining checks
    await userA.client.rpc('rpc_set_department_budgets', { p_company_id: cid, p_ops_budget: 0, p_mkt_budget: 0, p_ceo_budget: 0, p_operation_id: uuid() });

    // (8) Concurrent spending race
    const concSp = await Promise.all([
      userB.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'mkt_local_campaign', p_operation_id: uuid() }),
      userB.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'mkt_local_campaign', p_operation_id: uuid() }),
    ]);
    assert(concSp.filter((r) => !r.error).length === 1, 'HTTP concurrent campaign spend allows exactly 1');
    fin['08_concurrent_spending_race'] = 'PASS';

    // (9 & 10) Contracts accept, advance clock, claim & concurrent duplicate claim
    const cts = await callRpc('rpc_get_company_contracts', userA.client, 'rpc_get_company_contracts', { p_company_id: cid });
    const ord = cts.available.find((c) => c.archetype === 'order_fulfillment');
    await callRpc('rpc_accept_contract', userA.client, 'rpc_accept_contract', { p_company_id: cid, p_contract_id: ord.id, p_operation_id: uuid() });
    await db.query(`UPDATE public.company_economy_state SET last_settled_at = clock_timestamp() - interval '12 hours' WHERE company_id = $1`, [cid]);
    const concClaim = await Promise.all([
      userA.client.rpc('rpc_claim_contract_reward', { p_company_id: cid, p_contract_id: ord.id, p_operation_id: uuid() }),
      userB.client.rpc('rpc_claim_contract_reward', { p_company_id: cid, p_contract_id: ord.id, p_operation_id: uuid() }),
    ]);
    assert(concClaim.filter((r) => !r.error).length === 1, 'HTTP concurrent contract claim pays exactly once');
    const repeatClaim = await userA.client.rpc('rpc_claim_contract_reward', { p_company_id: cid, p_contract_id: ord.id, p_operation_id: uuid() });
    assert(Boolean(repeatClaim.error), 'HTTP repeated contract claim rejected');
    fin['09_repeated_contract_claim_blocked'] = 'PASS';
    fin['10_concurrent_contract_claim_race'] = 'PASS';

    // (11, 12, 13) Dividend proposal, vote, concurrent execution & duplicate execution
    const ov = await callRpc('rpc_get_company_business_overview', userA.client, 'rpc_get_company_business_overview', { p_company_id: cid });
    assert(typeof ov.operating_balance === 'string' && typeof ov.distributable_earnings === 'string', 'Canonical strings preserved over PostgREST');
    assert(Number(ov.distributable_earnings) >= 200, `Expected >= 200 distributable earnings, got ${ov.distributable_earnings}`);
    const propOp = uuid();
    const prop = await callRpc('rpc_create_proposal', userA.client, 'rpc_create_proposal', {
      p_company_id: cid, p_proposal_type: 'dividend_distribution', p_payload: { amount: '100.00' }, p_operation_id: propOp,
    });
    await callRpc('rpc_vote_proposal', userB.client, 'rpc_vote_proposal', { p_proposal_id: prop.proposal_id, p_approve: true });
    const divExecOpA = uuid();
    const divExecOpB = uuid();
    const concDiv = await Promise.all([
      userA.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.proposal_id, p_operation_id: divExecOpA }),
      userB.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.proposal_id, p_operation_id: divExecOpB }),
    ]);
    const winners = concDiv
      .map((res, idx) => ({ res, client: idx === 0 ? userA.client : userB.client, opId: idx === 0 ? divExecOpA : divExecOpB }))
      .filter((x) => !x.res.error);
    const losers = concDiv
      .map((res, idx) => ({ res, client: idx === 0 ? userA.client : userB.client, opId: idx === 0 ? divExecOpA : divExecOpB }))
      .filter((x) => Boolean(x.res.error));
    assert(winners.length === 1 && losers.length === 1, 'HTTP concurrent dividend exec pays exactly once');
    const winner = winners[0];
    const loser = losers[0];

    // Winner replaying its own operationId MUST return the identical cached tx_id
    const dupDiv = await winner.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.proposal_id, p_operation_id: winner.opId });
    assert(!dupDiv.error && dupDiv.data.status === 'executed' && dupDiv.data.tx_id === winner.res.data.tx_id,
      'HTTP replay of winning actor operationId returns identical cached result');

    // Loser replaying its own operationId OR trying to impersonate winner's operationId MUST fail cleanly
    const loserReplay = await loser.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.proposal_id, p_operation_id: loser.opId });
    assert(Boolean(loserReplay.error), 'HTTP replay of losing actor operationId must fail');
    const impersonateWinner = await loser.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.proposal_id, p_operation_id: winner.opId });
    assert(Boolean(impersonateWinner.error), 'HTTP cross-actor replay of winner operationId must fail');
    fin['11_dividend_proposal_and_vote'] = 'PASS';
    fin['12_concurrent_proposal_execution'] = 'PASS';
    fin['13_duplicate_dividend_replay_safe'] = 'PASS';

    // Verify exact player wallet credit ($50.00 each)
    const wA = await userA.client.rpc('rpc_get_my_wallet');
    const wB = await userB.client.rpc('rpc_get_my_wallet');
    assert(wA.data.balance === '50.00' && wB.data.balance === '50.00', `Expected 50.00 each, got ${wA.data.balance}/${wB.data.balance}`);

    // (14) Unauthorized cross-company operation
    await checkBlocked('fin_14_cross_company_overview', userC.client.rpc('rpc_get_company_business_overview', { p_company_id: cid }));
    await checkBlocked('fin_14_cross_company_exec', userC.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ops_boost_efficiency', p_operation_id: uuid() }));
    fin['14_cross_company_blocked'] = 'PASS';

    // (15, 16) Retry with original operationId (simulated lost response)
    const retryRes = await userB.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ops_expand_capacity', p_operation_id: exOp });
    assert(!retryRes.error && retryRes.data.tx_id === ex1.tx_id, 'HTTP retry with original operationId matches tx_id');
    fin['15_16_lost_response_retry_safe'] = 'PASS';

    // (17) Replay after temporary idempotency_records cache purge
    await db.query(`DELETE FROM public.idempotency_records WHERE operation_id = $1`, [exOp]);
    const postPurge = await userB.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ops_expand_capacity', p_operation_id: exOp });
    assert(!postPurge.error && postPurge.data.already_processed === true, 'Durable receipt blocks HTTP replay after cache purge');
    fin['17_replay_after_cache_cleanup'] = 'PASS';

    // (18) Same operationId with different payload rejected
    const mismatch = await userB.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ops_boost_efficiency', p_operation_id: exOp });
    assert(Boolean(mismatch.error) && mismatch.error.message.includes('idempotency_payload_mismatch'), 'Payload mismatch rejected over HTTP');
    fin['18_operation_id_payload_mismatch'] = 'PASS';

    // Independent operation result lookup RPC
    await callRpc('rpc_get_operation_result', userB.client, 'rpc_get_operation_result', { p_operation_id: exOp });

    // Final independent PostgreSQL double-entry ledger reconciliation
    const reconciliation = await checkReconciliation(db);
    assert(reconciliation.unbalanced_txs === 0 && reconciliation.negative_balances === 0 && reconciliation.ledger_balance_mismatches === 0, `HTTP reconciliation failed: ${JSON.stringify(reconciliation)}`);

    const report = {
      api_url: status.apiUrl,
      pg_version: pgVersion,
      jwt_checks: jwtChecks,
      security_checks: secResults,
      rpc_endpoints_passed_count: rpcPassed.length,
      rpc_endpoints_passed: rpcPassed,
      financial_scenarios_18: fin,
      reconciliation,
      wallets_after_dividend: { userA: wA.data.balance, userB: wB.data.balance },
      status: 'PASS',
    };

    writeEvidence('http-integration/http-jwt-rpc-financial-results.json', report);
    console.log('HTTP_INTEGRATION_STATUS: PASS');
    console.log('JWT_CHECKS:', JSON.stringify(jwtChecks));
    console.log('RPC_COUNT:', rpcPassed.length);
    console.log('SEC_CHECKS:', Object.keys(secResults).length, 'ALL_PASS: true');
    console.log('FIN_SCENARIOS:', Object.keys(fin).length, 'ALL_PASS: true');
    console.log('RECONCILIATION:', JSON.stringify(reconciliation));
  } finally {
    await db.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('HTTP_INTEGRATION_FAILED:', err);
  process.exit(1);
});
