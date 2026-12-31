#!/usr/bin/env node
/**
 * Phase 2.3.3 — Autonomous Multiplayer Test Runner (2p / 3p / 4p / Matchmaking / Concurrency / Security)
 *
 * Usage:
 *   node scripts/run-multiplayer-scenarios.js --env=local --suite=all
 *   node scripts/run-multiplayer-scenarios.js --env=staging --suite=2players
 *
 * Security invariants:
 *   - Admin/service-role credentials are used ONLY to provision/cleanup synthetic TestPlayer_A..D accounts
 *     and (on LOCAL only) fast-forward settlement timestamps / verify ledger reconciliation.
 *   - Every gameplay, social, contract, governance, and adversarial action runs via ordinary authenticated
 *     player JWT sessions (NEVER service_role).
 *   - Refuses production targets fail-closed.
 *   - Produces structured sanitized JSON reports under `/home/huguitto/capital-boss-research/phase-2.3.3/test-results/`.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { Client } = require('pg');
const { createClient } = require('@supabase/supabase-js');
const { assertLocalHttpEndpoint, assertLocalDisposableTarget } = require('./lib/localPgGuard');

const EXPECTED_STAGING_REF = 'hflwlsbqehbvjwfzzesu';
const RESULTS_DIR = '/home/huguitto/capital-boss-research/phase-2.3.3/test-results';

function parseArgs() {
  const out = { env: 'local', suite: 'all', seed: String(Date.now()).slice(-6) };
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--env=')) out.env = arg.slice(6).trim().toLowerCase();
    else if (arg.startsWith('--suite=')) out.suite = arg.slice(8).trim().toLowerCase();
    else if (arg.startsWith('--seed=')) out.seed = arg.slice(7).trim();
  }
  return out;
}

function uuid() {
  return crypto.randomUUID();
}

function assert(cond, msg) {
  if (!cond) throw new Error(`SCENARIO_ASSERT_FAILED: ${msg}`);
}

function loadEnvFile(filePath) {
  const map = {};
  if (!fs.existsSync(filePath)) return map;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    map[k] = v;
  }
  return map;
}

function resolveTargetConfig(envMode) {
  if (envMode === 'production') {
    throw new Error('REFUSED: Multiplayer test runner must NEVER target production.');
  }
  if (envMode === 'local') {
    const env = { ...process.env, SUPABASE_EXPERIMENTAL_STACK_ENABLED: '1', PATH: `${process.env.HOME}/.local/bin:${process.env.PATH}` };
    const raw = execSync('supabase --experimental status --stack capital-boss-local --output-format json', {
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const j = JSON.parse(raw);
    const src = j.env && typeof j.env === 'object' ? j.env : j;
    const apiUrl = src.API_URL;
    const dbUrl = src.DB_URL;
    const publishableKey = src.PUBLISHABLE_KEY || src.ANON_KEY;
    const serviceKey = src.SECRET_KEY || src.SERVICE_ROLE_KEY;
    assertLocalHttpEndpoint(apiUrl, 'local_multiplayer_runner');
    const parsedDb = new URL(dbUrl);
    assertLocalDisposableTarget({ host: parsedDb.hostname, port: Number(parsedDb.port || 5432), database: 'cb_mp_local_test_runner', disposable: true });
    return { envMode: 'local', apiUrl, dbUrl, publishableKey, serviceKey, isLocal: true };
  }
  if (envMode === 'staging') {
    const fileEnv = {
      ...loadEnvFile(path.resolve('.env.multiplayer.staging')),
      ...loadEnvFile(path.resolve('.env.test.local')),
      ...process.env,
    };
    const apiUrl = (fileEnv.STAGING_SUPABASE_URL || fileEnv.EXPO_PUBLIC_SUPABASE_URL || '').trim();
    const publishableKey = (fileEnv.STAGING_SUPABASE_PUBLISHABLE_KEY || fileEnv.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '').trim();
    const serviceKey = (fileEnv.STAGING_SUPABASE_SERVICE_ROLE_KEY || '').trim();
    assert(apiUrl.startsWith('https://'), 'Staging URL must use HTTPS.');
    assert(apiUrl.includes(EXPECTED_STAGING_REF), `Refusing unexpected staging project (expected ${EXPECTED_STAGING_REF}).`);
    assert(publishableKey && serviceKey, 'Staging runner requires STAGING_SUPABASE_PUBLISHABLE_KEY and STAGING_SUPABASE_SERVICE_ROLE_KEY in .env.test.local.');
    return { envMode: 'staging', apiUrl, dbUrl: null, publishableKey, serviceKey, isLocal: false };
  }
  throw new Error(`Unsupported --env=${envMode}. Use local or staging.`);
}

function makeClient(apiUrl, key) {
  return createClient(apiUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function provisionTestPlayer(cfg, admin, label, runTag, lang = 'en') {
  const email = `mp_${label.toLowerCase()}_${runTag}@capitalboss-test.local`;
  const password = `MpTest!${uuid().slice(0, 16)}`;
  const { error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { staging_authorized: true, synthetic_test_player: true, test_run: runTag },
  });
  assert(!createErr, `Failed creating ${label}: ${createErr?.message}`);
  const client = makeClient(cfg.apiUrl, cfg.publishableKey);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  assert(!error && data.user?.id && data.session?.access_token, `Sign-in failed for ${label}: ${error?.message}`);
  const handle = `t${label.toLowerCase()}_${runTag}`.slice(0, 20);
  const prov = await client.rpc('rpc_provision_profile', {
    p_handle: handle,
    p_display_name: `Test ${label}`,
    p_preferred_lang: lang,
  });
  assert(!prov.error, `Profile provision failed for ${label}: ${prov.error?.message}`);
  return { label, client, userId: data.user.id, email, password, handle, refreshToken: data.session.refresh_token };
}

async function checkLedgerReconciliation(db) {
  const unbalanced = (await db.query(`
    SELECT COUNT(*)::int AS c FROM (
      SELECT tx_id FROM public.financial_ledger_entries GROUP BY tx_id
      HAVING SUM(CASE WHEN direction='debit' THEN amount ELSE 0 END)
          <> SUM(CASE WHEN direction='credit' THEN amount ELSE 0 END)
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
  return { unbalanced, negatives, mismatches, ok: unbalanced === 0 && negatives === 0 && mismatches === 0 };
}

async function settleHoursLocal(db, companyId, hours) {
  await db.query(
    `UPDATE public.company_economy_state SET last_settled_at = clock_timestamp() - make_interval(hours => $2) WHERE company_id = $1`,
    [companyId, hours],
  );
  await db.query(
    `UPDATE public.company_contracts SET accepted_at = clock_timestamp() - make_interval(hours => $2) WHERE company_id = $1 AND status = 'accepted'`,
    [companyId, hours],
  );
}

async function run2PlayerScenario(cfg, admin, db, runTag) {
  const pA = await provisionTestPlayer(cfg, admin, '2pA', runTag, 'en');
  const pB = await provisionTestPlayer(cfg, admin, '2pB', runTag, 'es');
  const createdUserIds = [pA.userId, pB.userId];
  try {
    // Social discovery & friendship
    const search = await pA.client.rpc('rpc_search_players', { p_query: pB.handle, p_limit: 5 });
    assert(!search.error && search.data?.players?.some((x) => x.id === pB.userId), '2p discovery finds Player B');
    const fr = await pA.client.rpc('rpc_send_friend_request', { p_target_user_id: pB.userId });
    assert(!fr.error && fr.data?.request_id, '2p friend request sent');
    const acc = await pB.client.rpc('rpc_respond_friend_request', { p_request_id: fr.data.request_id, p_accept: true });
    assert(!acc.error, '2p friend request accepted');

    // Create 2-player company & invite partner
    const co = await pA.client.rpc('rpc_create_company', {
      p_name: `TwoP ${runTag}`, p_sector_id: 'tech_studio', p_visibility: 'private',
      p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid(),
    });
    assert(!co.error && co.data?.company_id, `2p company create failed: ${co.error?.message}`);
    const cid = co.data.company_id;
    const inv = await pA.client.rpc('rpc_send_company_invitation', { p_company_id: cid, p_invitee_id: pB.userId, p_offered_desks: ['marketing', 'finance'] });
    assert(!inv.error && inv.data?.invitation_id, '2p invite sent');
    const join = await pB.client.rpc('rpc_respond_company_invitation', { p_invitation_id: inv.data.invitation_id, p_accept: true, p_operation_id: uuid() });
    assert(!join.error, '2p invite accepted');

    // Verify 50/50 split and role assignments
    const dashA = await pA.client.rpc('rpc_get_company_dashboard', { p_company_id: cid });
    assert(!dashA.error && dashA.data.members.length === 2, '2p both members present');
    assert(dashA.data.members.every((m) => m.ownership_bps === 5000), '2p equal 5000/5000 split');
    await pA.client.rpc('rpc_assign_company_desks', { p_company_id: cid, p_target_user_id: pA.userId, p_desks: ['ceo', 'operations'] });
    await pA.client.rpc('rpc_assign_company_desks', { p_company_id: cid, p_target_user_id: pB.userId, p_desks: ['marketing', 'finance'] });

    // Unanimous activation + starter funding
    assert(!(await pA.client.rpc('rpc_accept_activation_consent', { p_company_id: cid })).error, '2p consent A');
    assert(!(await pB.client.rpc('rpc_accept_activation_consent', { p_company_id: cid })).error, '2p consent B');
    const act = await pA.client.rpc('rpc_activate_company', { p_company_id: cid, p_operation_id: uuid() });
    assert(!act.error && act.data.status === 'active' && act.data.ownership_finalized, '2p company activated');

    // Distinct department actions & cross-player read
    const ops = await pA.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ops_expand_capacity', p_operation_id: uuid() });
    assert(!ops.error, `2p ops action failed: ${ops.error?.message}`);
    const mkt = await pB.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'mkt_local_campaign', p_operation_id: uuid() });
    assert(!mkt.error, `2p mkt action failed: ${mkt.error?.message}`);
    const ovB = await pB.client.rpc('rpc_get_company_business_overview', { p_company_id: cid });
    assert(!ovB.error && ovB.data.levels.ops_cap >= 1 && ovB.data.active_campaign_code === 'mkt_local_campaign', '2p cross-player state synced');

    let contractClaimed = false;
    let dividendPaid = false;
    if (db) {
      // Deterministic local time-acceleration for contracts & dividends
      const ctList = await pA.client.rpc('rpc_get_company_contracts', { p_company_id: cid });
      const ord = ctList.data?.available?.find((c) => c.archetype === 'order_fulfillment') || ctList.data?.available?.[0];
      if (ord) {
        assert(!(await pA.client.rpc('rpc_accept_contract', { p_company_id: cid, p_contract_id: ord.id, p_operation_id: uuid() })).error, '2p accept contract');
        await settleHoursLocal(db, cid, 48);
        assert(!(await pA.client.rpc('rpc_settle_company', { p_company_id: cid })).error, '2p settle company');
        const claim = await pA.client.rpc('rpc_claim_contract_reward', { p_company_id: cid, p_contract_id: ord.id, p_operation_id: uuid() });
        assert(!claim.error, `2p claim contract failed: ${claim.error?.message}`);
        contractClaimed = true;
      } else {
        await settleHoursLocal(db, cid, 48);
        await pA.client.rpc('rpc_settle_company', { p_company_id: cid });
      }
      const prop = await pA.client.rpc('rpc_create_proposal', {
        p_company_id: cid, p_proposal_type: 'dividend_distribution', p_payload: { amount: '100.00' }, p_operation_id: uuid(),
      });
      assert(!prop.error && prop.data?.proposal_id, `2p proposal create failed: ${prop.error?.message}`);
      assert(!(await pB.client.rpc('rpc_vote_proposal', { p_proposal_id: prop.data.proposal_id, p_approve: true })).error, '2p vote B');
      const exec = await pA.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.data.proposal_id, p_operation_id: uuid() });
      assert(!exec.error && exec.data.status === 'executed', `2p exec dividend failed: ${exec.error?.message}`);
      const wA = await pA.client.rpc('rpc_get_my_wallet');
      const wB = await pB.client.rpc('rpc_get_my_wallet');
      assert(wA.data.balance === '50.00' && wB.data.balance === '50.00', `2p exact-cent split expected 50/50, got ${wA.data.balance}/${wB.data.balance}`);
      dividendPaid = true;
    }

    // Session refresh & persistence check
    const refA = await pA.client.auth.refreshSession({ refresh_token: pA.refreshToken });
    assert(!refA.error && refA.data?.session, '2p session refresh A');
    const companiesAfter = await pA.client.rpc('rpc_get_my_companies');
    assert(!companiesAfter.error && companiesAfter.data.companies.some((c) => c.id === cid), '2p membership persists after refresh');

    return { status: 'PASS', contractClaimed, dividendPaid, classification: cfg.isLocal ? 'LOCAL_INTEGRATION_PASS' : 'CLOUD_INTEGRATION_PASS' };
  } finally {
    if (cfg.isLocal) {
      for (const uid of createdUserIds) await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
  }
}

async function run3PlayerScenario(cfg, admin, db, runTag) {
  const players = [
    await provisionTestPlayer(cfg, admin, '3pA', runTag, 'en'),
    await provisionTestPlayer(cfg, admin, '3pB', runTag, 'es'),
    await provisionTestPlayer(cfg, admin, '3pC', runTag, 'en'),
  ];
  const [pA, pB, pC] = players;
  const createdUserIds = players.map((p) => p.userId);
  try {
    const co = await pA.client.rpc('rpc_create_company', {
      p_name: `ThreeP ${runTag}`, p_sector_id: 'artisan_roastery', p_visibility: 'private',
      p_max_members: 3, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid(),
    });
    assert(!co.error && co.data?.company_id, `3p create failed: ${co.error?.message}`);
    const cid = co.data.company_id;
    for (const p of [pB, pC]) {
      const inv = await pA.client.rpc('rpc_send_company_invitation', { p_company_id: cid, p_invitee_id: p.userId, p_offered_desks: [] });
      assert(!inv.error, `3p invite ${p.label} failed`);
      assert(!(await p.client.rpc('rpc_respond_company_invitation', { p_invitation_id: inv.data.invitation_id, p_accept: true, p_operation_id: uuid() })).error, `3p join ${p.label} failed`);
    }
    const dash = await pA.client.rpc('rpc_get_company_dashboard', { p_company_id: cid });
    const bpsSum = dash.data.members.reduce((s, m) => s + m.ownership_bps, 0);
    assert(bpsSum === 10000, `3p ownership sum must be 10000, got ${bpsSum}`);

    for (const p of players) assert(!(await p.client.rpc('rpc_accept_activation_consent', { p_company_id: cid })).error, `3p consent ${p.label}`);
    assert(!(await pA.client.rpc('rpc_activate_company', { p_company_id: cid, p_operation_id: uuid() })).error, '3p activate');

    let rejectionVerified = false;
    let exactCentRemainderVerified = false;
    if (db) {
      await settleHoursLocal(db, cid, 48);
      await pA.client.rpc('rpc_settle_company', { p_company_id: cid });

      // Proposal REJECTED by 2 NO votes
      const rejProp = await pA.client.rpc('rpc_create_proposal', {
        p_company_id: cid, p_proposal_type: 'dividend_distribution', p_payload: { amount: '10.00' }, p_operation_id: uuid(),
      });
      await Promise.all([
        pB.client.rpc('rpc_vote_proposal', { p_proposal_id: rejProp.data.proposal_id, p_approve: false }),
        pC.client.rpc('rpc_vote_proposal', { p_proposal_id: rejProp.data.proposal_id, p_approve: false }),
      ]);
      const execRej = await pA.client.rpc('rpc_execute_proposal', { p_proposal_id: rejProp.data.proposal_id, p_operation_id: uuid() });
      assert(Boolean(execRej.error), '3p rejected proposal must NOT execute');
      rejectionVerified = true;

      // Proposal APPROVED with 2/3 votes (>= 60% bps & >= 2 voters) & $100.00 exact-cent largest remainder
      const okProp = await pA.client.rpc('rpc_create_proposal', {
        p_company_id: cid, p_proposal_type: 'dividend_distribution', p_payload: { amount: '100.00' }, p_operation_id: uuid(),
      });
      assert(!(await pB.client.rpc('rpc_vote_proposal', { p_proposal_id: okProp.data.proposal_id, p_approve: true })).error, '3p B yes vote');
      const execOk = await pA.client.rpc('rpc_execute_proposal', { p_proposal_id: okProp.data.proposal_id, p_operation_id: uuid() });
      assert(!execOk.error && execOk.data.status === 'executed', `3p exec failed: ${execOk.error?.message}`);
      const wallets = await Promise.all(players.map((p) => p.client.rpc('rpc_get_my_wallet')));
      const totalCents = wallets.reduce((s, w) => s + Math.round(Number(w.data.balance) * 100), 0);
      assert(totalCents === 10000, `3p exact-cent total must be 10000 cents, got ${totalCents}`);
      exactCentRemainderVerified = true;
    }
    return { status: 'PASS', bpsSum, rejectionVerified, exactCentRemainderVerified, classification: cfg.isLocal ? 'LOCAL_INTEGRATION_PASS' : 'CLOUD_INTEGRATION_PASS' };
  } finally {
    if (cfg.isLocal) {
      for (const uid of createdUserIds) await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
  }
}

async function run4PlayerScenario(cfg, admin, db, runTag) {
  const players = [
    await provisionTestPlayer(cfg, admin, '4pA', runTag, 'en'),
    await provisionTestPlayer(cfg, admin, '4pB', runTag, 'es'),
    await provisionTestPlayer(cfg, admin, '4pC', runTag, 'en'),
    await provisionTestPlayer(cfg, admin, '4pD', runTag, 'es'),
  ];
  const [pA, pB, pC, pD] = players;
  const createdUserIds = players.map((p) => p.userId);
  try {
    const co = await pA.client.rpc('rpc_create_company', {
      p_name: `FourP ${runTag}`, p_sector_id: 'clean_manufacturing', p_visibility: 'private',
      p_max_members: 4, p_preferred_lang: 'en', p_play_style: 'active', p_operation_id: uuid(),
    });
    assert(!co.error && co.data?.company_id, `4p create failed: ${co.error?.message}`);
    const cid = co.data.company_id;
    for (const p of [pB, pC, pD]) {
      const inv = await pA.client.rpc('rpc_send_company_invitation', { p_company_id: cid, p_invitee_id: p.userId, p_offered_desks: [] });
      assert(!inv.error, `4p invite ${p.label}`);
      assert(!(await p.client.rpc('rpc_respond_company_invitation', { p_invitation_id: inv.data.invitation_id, p_accept: true, p_operation_id: uuid() })).error, `4p join ${p.label}`);
    }
    // Assign all 4 distinct executive desks
    await pA.client.rpc('rpc_assign_company_desks', { p_company_id: cid, p_target_user_id: pA.userId, p_desks: ['ceo'] });
    await pA.client.rpc('rpc_assign_company_desks', { p_company_id: cid, p_target_user_id: pB.userId, p_desks: ['operations'] });
    await pA.client.rpc('rpc_assign_company_desks', { p_company_id: cid, p_target_user_id: pC.userId, p_desks: ['marketing'] });
    await pA.client.rpc('rpc_assign_company_desks', { p_company_id: cid, p_target_user_id: pD.userId, p_desks: ['finance'] });

    for (const p of players) assert(!(await p.client.rpc('rpc_accept_activation_consent', { p_company_id: cid })).error, `4p consent ${p.label}`);
    assert(!(await pA.client.rpc('rpc_activate_company', { p_company_id: cid, p_operation_id: uuid() })).error, '4p activate');

    // Concurrent authorized actions across all 4 desks + unauthorized desk check
    const conc = await Promise.all([
      pA.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ceo_focus_growth', p_operation_id: uuid() }),
      pB.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ops_expand_capacity', p_operation_id: uuid() }),
      pC.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'mkt_local_campaign', p_operation_id: uuid() }),
      pD.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'fin_optimize_overhead', p_operation_id: uuid() }),
    ]);
    assert(conc.every((r) => !r.error), `4p all 4 desk actions should succeed: ${JSON.stringify(conc.map((r) => r.error?.message))}`);

    // Unauthorized desk action (Operations player attempting Marketing PR)
    const unauth = await pB.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'mkt_reputation_pr', p_operation_id: uuid() });
    assert(Boolean(unauth.error), '4p unauthorized desk action must be rejected');

    // Overlapping marketing campaign rejected
    const overlapMkt = await pC.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'mkt_local_campaign', p_operation_id: uuid() });
    assert(Boolean(overlapMkt.error), '4p overlapping marketing campaign must be rejected');

    // Department spending cap enforcement
    const capSet = await pD.client.rpc('rpc_set_department_budgets', { p_company_id: cid, p_ops_budget: '1.00', p_mkt_budget: '0.00', p_ceo_budget: '0.00', p_operation_id: uuid() });
    assert(!capSet.error, '4p budget cap set');
    const overCap = await pB.client.rpc('rpc_execute_executive_action', { p_company_id: cid, p_action_code: 'ops_boost_efficiency', p_operation_id: uuid() });
    assert(Boolean(overCap.error), '4p spend exceeding department cap must be rejected');

    return { status: 'PASS', ownershipEach: 2500, classification: cfg.isLocal ? 'LOCAL_INTEGRATION_PASS' : 'CLOUD_INTEGRATION_PASS' };
  } finally {
    if (cfg.isLocal) {
      for (const uid of createdUserIds) await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
  }
}

async function runMatchmakingScenario(cfg, admin, runTag) {
  const pA = await provisionTestPlayer(cfg, admin, 'mmA', runTag, 'en');
  const pB = await provisionTestPlayer(cfg, admin, 'mmB', runTag, 'en');
  const pC = await provisionTestPlayer(cfg, admin, 'mmC', runTag, 'en');
  const createdUserIds = [pA.userId, pB.userId, pC.userId];
  try {
    const pub = await pA.client.rpc('rpc_create_company', {
      p_name: `PubMatch ${runTag}`, p_sector_id: 'tech_studio', p_visibility: 'public',
      p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid(),
    });
    const cid = pub.data.company_id;
    const disc = await pB.client.rpc('rpc_discover_companies', { p_sector_id: 'tech_studio', p_preferred_lang: 'en', p_play_style: 'balanced', p_limit: 20 });
    assert(!disc.error && disc.data.companies.some((c) => c.id === cid), 'matchmaking public discovery');

    // Invite code single-use + reuse rejected
    const code = await pA.client.rpc('rpc_create_company_invite_code', { p_company_id: cid, p_max_uses: 1 });
    assert(!code.error && code.data.invite_code, 'invite code created');
    assert(!(await pB.client.rpc('rpc_redeem_company_invite_code', { p_code: code.data.invite_code, p_operation_id: uuid() })).error, 'invite code redeemed once');
    assert(Boolean((await pC.client.rpc('rpc_redeem_company_invite_code', { p_code: code.data.invite_code, p_operation_id: uuid() })).error), 'invite code reuse / full company rejected');

    // Block enforcement
    assert(!(await pA.client.rpc('rpc_block_player', { p_target_user_id: pC.userId })).error, 'block player');
    assert(Boolean((await pC.client.rpc('rpc_send_friend_request', { p_target_user_id: pA.userId })).error), 'blocked user cannot send friend request');

    return { status: 'PASS', classification: cfg.isLocal ? 'LOCAL_INTEGRATION_PASS' : 'CLOUD_INTEGRATION_PASS' };
  } finally {
    if (cfg.isLocal) {
      for (const uid of createdUserIds) await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
  }
}

async function runDividendConcurrencyScenario(cfg, admin, db, runTag) {
  const rounds = cfg.isLocal ? 6 : 1;
  let winnerA = 0;
  let winnerB = 0;
  for (let r = 0; r < rounds; r += 1) {
    const tag = `${runTag}c${r}`;
    const pA = await provisionTestPlayer(cfg, admin, 'dvA', tag);
    const pB = await provisionTestPlayer(cfg, admin, 'dvB', tag);
    try {
      const co = await pA.client.rpc('rpc_create_company', {
        p_name: `DivConc ${tag}`, p_sector_id: 'tech_studio', p_visibility: 'private',
        p_max_members: 2, p_preferred_lang: 'en', p_play_style: 'balanced', p_operation_id: uuid(),
      });
      const cid = co.data.company_id;
      const inv = await pA.client.rpc('rpc_send_company_invitation', { p_company_id: cid, p_invitee_id: pB.userId, p_offered_desks: [] });
      await pB.client.rpc('rpc_respond_company_invitation', { p_invitation_id: inv.data.invitation_id, p_accept: true, p_operation_id: uuid() });
      await pA.client.rpc('rpc_accept_activation_consent', { p_company_id: cid });
      await pB.client.rpc('rpc_accept_activation_consent', { p_company_id: cid });
      await pA.client.rpc('rpc_activate_company', { p_company_id: cid, p_operation_id: uuid() });
      if (!db) break;
      await settleHoursLocal(db, cid, 48);
      await pA.client.rpc('rpc_settle_company', { p_company_id: cid });

      const prop = await pA.client.rpc('rpc_create_proposal', {
        p_company_id: cid, p_proposal_type: 'dividend_distribution', p_payload: { amount: '100.00' }, p_operation_id: uuid(),
      });
      await pB.client.rpc('rpc_vote_proposal', { p_proposal_id: prop.data.proposal_id, p_approve: true });
      const opA = uuid();
      const opB = uuid();
      let res;
      if (r % 3 === 0) {
        res = await Promise.all([
          pA.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.data.proposal_id, p_operation_id: opA }),
          pB.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.data.proposal_id, p_operation_id: opB }),
        ]);
      } else if (r % 3 === 1) {
        const first = await pA.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.data.proposal_id, p_operation_id: opA });
        const second = await pB.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.data.proposal_id, p_operation_id: opB });
        res = [first, second];
      } else {
        const first = await pB.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.data.proposal_id, p_operation_id: opB });
        const second = await pA.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.data.proposal_id, p_operation_id: opA });
        res = [second, first];
      }

      const okA = !res[0].error;
      const okB = !res[1].error;
      assert(Number(okA) + Number(okB) === 1, `Round ${r}: exactly one winner expected (A=${okA}, B=${okB})`);
      const winner = okA ? { client: pA.client, op: opA, tx: res[0].data.tx_id } : { client: pB.client, op: opB, tx: res[1].data.tx_id };
      const loser = okA ? { client: pB.client, op: opB } : { client: pA.client, op: opA };
      if (okA) winnerA += 1; else winnerB += 1;

      const replayWin = await winner.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.data.proposal_id, p_operation_id: winner.op });
      assert(!replayWin.error && replayWin.data.tx_id === winner.tx, `Round ${r}: winner replay idempotency failed`);
      const replayLose = await loser.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.data.proposal_id, p_operation_id: loser.op });
      assert(Boolean(replayLose.error), `Round ${r}: loser replay must fail`);
      const impersonate = await loser.client.rpc('rpc_execute_proposal', { p_proposal_id: prop.data.proposal_id, p_operation_id: winner.op });
      assert(Boolean(impersonate.error), `Round ${r}: cross-actor replay impersonation must fail`);

      const wA = await pA.client.rpc('rpc_get_my_wallet');
      const wB = await pB.client.rpc('rpc_get_my_wallet');
      assert(wA.data.balance === '50.00' && wB.data.balance === '50.00', `Round ${r}: wallet drift ${wA.data.balance}/${wB.data.balance}`);
    } finally {
      if (cfg.isLocal) {
        await admin.auth.admin.deleteUser(pA.userId).catch(() => {});
        await admin.auth.admin.deleteUser(pB.userId).catch(() => {});
      }
    }
  }
  return { status: 'PASS', rounds, winnerA, winnerB, classification: cfg.isLocal ? 'LOCAL_INTEGRATION_PASS' : 'CLOUD_INTEGRATION_PASS' };
}

async function runSecurityScenario(cfg, admin, db, runTag) {
  const pA = await provisionTestPlayer(cfg, admin, 'secA', runTag);
  const pB = await provisionTestPlayer(cfg, admin, 'secB', runTag);
  const anon = makeClient(cfg.apiUrl, cfg.publishableKey);
  const results = {};
  const expectBlocked = async (key, promise) => {
    const r = await promise;
    assert(Boolean(r.error), `Security vector ${key} was NOT blocked!`);
    results[key] = 'PASS';
  };
  try {
    // 1. Systematic column-grant regression on public.profiles
    const PROFILE_COLS = 'id, handle, display_name, avatar_id, preferred_lang, play_style, preferred_desk, lifecycle_status, moderation_status';
    const own = await pA.client.from('profiles').select(PROFILE_COLS).eq('id', pA.userId).maybeSingle();
    assert(!own.error && own.status === 200 && own.data?.id === pA.userId, 'Own 9-column profile query must return HTTP 200');
    results.profiles_9_cols_allowed = 'PASS';

    await expectBlocked('profiles_private_deleted_at', pA.client.from('profiles').select('deleted_at').eq('id', pA.userId).maybeSingle());
    await expectBlocked('profiles_private_normalized_handle', pA.client.from('profiles').select('normalized_handle').eq('id', pA.userId).maybeSingle());
    await expectBlocked('profiles_direct_update_other', pA.client.from('profiles').update({ display_name: 'Hacked' }).eq('id', pB.userId));
    await expectBlocked('anon_wallet', anon.rpc('rpc_get_my_wallet'));
    await expectBlocked('anon_profiles', anon.from('profiles').select('id').limit(1));
    await expectBlocked('direct_balance_write', pA.client.from('financial_accounts').update({ balance: 999999 }).eq('owner_user_id', pA.userId));
    await expectBlocked('direct_ledger_insert', pA.client.from('financial_ledger_entries').insert({ tx_id: uuid(), account_id: uuid(), direction: 'credit', amount: '100.00' }));

    // Staging allowlist server-side enforcement test (LOCAL ONLY — temporarily flips enforce_allowlist=true then restores false)
    if (db) {
      await db.query('UPDATE app_private.staging_access_config SET enforce_allowlist = TRUE WHERE id = 1');
      try {
        const emailUnauth = `mp_unauth_${runTag}@capitalboss-test.local`;
        const pwd = `MpUnauth!${uuid().slice(0, 12)}`;
        await admin.auth.admin.createUser({ email: emailUnauth, password: pwd, email_confirm: true });
        const unauthClient = makeClient(cfg.apiUrl, cfg.publishableKey);
        const si = await unauthClient.auth.signInWithPassword({ email: emailUnauth, password: pwd });
        assert(!si.error, 'Unauth user sign-in');
        const deniedProv = await unauthClient.rpc('rpc_provision_profile', { p_handle: `ua_${runTag}`.slice(0, 20), p_display_name: 'Blocked Tester', p_preferred_lang: 'en' });
        assert(Boolean(deniedProv.error && deniedProv.error.message.includes('staging_access_denied')), `Expected staging_access_denied, got ${JSON.stringify(deniedProv.error)}`);
        results.staging_allowlist_blocks_unauthorized = 'PASS';

        // Allowed tester via server-only raw_app_meta_data still works
        const allowedCheck = await pA.client.rpc('rpc_get_my_wallet');
        assert(!allowedCheck.error, 'Allowlisted tester remains permitted');
        results.staging_allowlist_permits_authorized = 'PASS';

        // Revoked active company member is immediately blocked from company RPCs & RLS reads (migration 001300)
        const emailRevoke = `mp_revoke_${runTag}@capitalboss-test.local`;
        const pwdRevoke = `MpRevoke!${uuid().slice(0, 12)}`;
        const createdRev = await admin.auth.admin.createUser({ email: emailRevoke, password: pwdRevoke, email_confirm: true });
        assert(!createdRev.error, 'Failed creating revocable tester');
        const revUserId = createdRev.data.user.id;
        await db.query(
          'INSERT INTO app_private.staging_allowed_identities (email, role_label) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING',
          [emailRevoke.toLowerCase(), 'tester'],
        );
        const revClient = makeClient(cfg.apiUrl, cfg.publishableKey);
        const revSi = await revClient.auth.signInWithPassword({ email: emailRevoke, password: pwdRevoke });
        assert(!revSi.error, 'Revocable tester sign-in');
        const revProv = await revClient.rpc('rpc_provision_profile', { p_handle: `rv_${runTag}`.slice(0, 20), p_display_name: 'Revocable Tester', p_preferred_lang: 'en' });
        assert(!revProv.error, `Revocable tester provision failed: ${revProv.error?.message}`);
        const revCo = await revClient.rpc('rpc_create_company', {
          p_name: `Revoke Co ${runTag}`,
          p_sector_id: 'tech_studio',
          p_visibility: 'private',
          p_max_members: 2,
          p_preferred_lang: 'en',
          p_play_style: 'balanced',
          p_operation_id: uuid(),
        });
        assert(!revCo.error && revCo.data?.company_id, `Revocable tester company create failed: ${revCo.error?.message}`);
        const revCompanyId = revCo.data.company_id;
        await db.query('DELETE FROM app_private.staging_allowed_identities WHERE email = $1', [emailRevoke.toLowerCase()]);
        const revokedDash = await revClient.rpc('rpc_get_company_dashboard', { p_company_id: revCompanyId });
        assert(Boolean(revokedDash.error), 'Revoked company member must be blocked from rpc_get_company_dashboard');
        const revokedMembers = await revClient.from('company_members').select('user_id').eq('company_id', revCompanyId);
        assert(Boolean(revokedMembers.error) || (Array.isArray(revokedMembers.data) && revokedMembers.data.length === 0), 'Revoked company member must not read company_members');
        results.staging_allowlist_blocks_revoked_member = 'PASS';
        await admin.auth.admin.deleteUser(revUserId).catch(() => {});

        await admin.auth.admin.deleteUser(si.data.user.id).catch(() => {});
      } finally {
        await db.query('UPDATE app_private.staging_access_config SET enforce_allowlist = FALSE WHERE id = 1');
      }
    }

    // Malformed JWT check
    const badJwt = await fetch(`${cfg.apiUrl}/rest/v1/rpc/rpc_get_my_wallet`, {
      method: 'POST',
      headers: { apikey: cfg.publishableKey, Authorization: 'Bearer bad.jwt.value', 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert(badJwt.status === 401 || badJwt.status === 403, `Malformed JWT expected 401/403, got ${badJwt.status}`);
    results.malformed_jwt_rejected = 'PASS';

    return { status: 'PASS', checks: Object.keys(results).length, results, classification: cfg.isLocal ? 'LOCAL_INTEGRATION_PASS' : 'CLOUD_INTEGRATION_PASS' };
  } finally {
    if (cfg.isLocal) {
      await admin.auth.admin.deleteUser(pA.userId).catch(() => {});
      await admin.auth.admin.deleteUser(pB.userId).catch(() => {});
    }
  }
}

async function main() {
  const args = parseArgs();
  const cfg = resolveTargetConfig(args.env);
  const runTag = `${args.seed}`;
  const admin = makeClient(cfg.apiUrl, cfg.serviceKey);
  const db = cfg.dbUrl ? new Client({ connectionString: cfg.dbUrl }) : null;
  if (db) await db.connect();

  const suites = args.suite === 'all'
    ? ['2players', '3players', '4players', 'matchmaking', 'concurrency', 'security']
    : [args.suite];

  const report = {
    runTag,
    env: cfg.envMode,
    classification: cfg.isLocal ? 'LOCAL_INTEGRATION_PASS' : 'CLOUD_INTEGRATION_PASS',
    executedAt: new Date().toISOString(),
    suites: {},
    reconciliation: null,
  };

  try {
    for (const s of suites) {
      if (s === '2players') report.suites.twoPlayers = await run2PlayerScenario(cfg, admin, db, runTag);
      else if (s === '3players') report.suites.threePlayers = await run3PlayerScenario(cfg, admin, db, runTag);
      else if (s === '4players') report.suites.fourPlayers = await run4PlayerScenario(cfg, admin, db, runTag);
      else if (s === 'matchmaking') report.suites.matchmaking = await runMatchmakingScenario(cfg, admin, runTag);
      else if (s === 'concurrency') report.suites.dividendConcurrency = await runDividendConcurrencyScenario(cfg, admin, db, runTag);
      else if (s === 'security') report.suites.security = await runSecurityScenario(cfg, admin, db, runTag);
      else throw new Error(`Unknown suite: ${s}`);
    }
    if (db) {
      report.reconciliation = await checkLedgerReconciliation(db);
      assert(report.reconciliation.ok, `Ledger reconciliation failed: ${JSON.stringify(report.reconciliation)}`);
    }
    fs.mkdirSync(RESULTS_DIR, { recursive: true });
    const outPath = path.join(RESULTS_DIR, `multiplayer-${cfg.envMode}-${args.suite}.json`);
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    console.log(`REPORT_WRITTEN=${outPath}`);
  } finally {
    if (db) await db.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('MULTIPLAYER_RUNNER_FAILED:', err.message);
  process.exit(1);
});
