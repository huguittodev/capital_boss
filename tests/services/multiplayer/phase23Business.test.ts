import type { SupabaseClient } from '@supabase/supabase-js';

import {
  EXECUTIVE_ACTION_CATALOG,
  estimateActionCost,
  getBusinessAdvisorInsight,
  getContractProgressRatio,
} from '@/features/multiplayer/businessAdvisor';
import { createMultiplayerApi, mapRpcError } from '@/services/multiplayer/api/multiplayerApi';
import type {
  CompanyBusinessOverview,
  CompanyContractItem,
} from '@/services/multiplayer/contracts/types';
import {
  parseBusinessOverviewResponse,
  parseContractsResponse,
} from '@/services/multiplayer/contracts/validation';

function makeOverview(overrides: Partial<CompanyBusinessOverview> = {}): CompanyBusinessOverview {
  return {
    simVersion: 2,
    companyLevel: 1,
    companyXp: 0,
    expansionTier: 1,
    distressMode: false,
    strategicFocus: 'balanced',
    strategicFocusEndsAt: null,
    activeCampaignCode: null,
    marketingEndsAt: null,
    campaignCooldownUntil: null,
    capacityUnits: 24,
    effectiveDemand: 24,
    fulfilledUnits: 24,
    utilizationBps: 10000,
    qualityScore: 100,
    efficiencyScore: 100,
    reputationScore: 100,
    costOptBps: 0,
    hourlyRevenue: '120.00',
    hourlyVarCost: '40.00',
    hourlyFixedCost: '20.00',
    hourlyNet: '60.00',
    operatingBalance: '2000.00',
    restrictedBalance: '3000.00',
    requiredReserve: '200.00',
    distributableEarnings: '500.00',
    cumulativeOperatingProfit: '500.00',
    cumulativeDividendsPaid: '0.00',
    contractsCompletedCount: 0,
    levels: { opsCap: 0, opsEff: 0, opsQual: 0, mktPr: 0, finOpt: 0 },
    budgets: {
      ops: '0.00',
      mkt: '0.00',
      ceo: '0.00',
      spentOps: '0.00',
      spentMkt: '0.00',
      spentCeo: '0.00',
    },
    activation: {
      fingerprint: 'a'.repeat(64),
      acceptedUserIds: [],
      unanimousReady: false,
    },
    proposals: [],
    ...overrides,
  };
}

function makeContract(overrides: Partial<CompanyContractItem> = {}): CompanyContractItem {
  return {
    id: 'ct-1',
    templateCode: 'order_lv1',
    archetype: 'order_fulfillment',
    status: 'accepted',
    targetUnits: 100,
    targetRevenue: '0.00',
    minQuality: 0,
    minCapacity: 0,
    minEfficiency: 0,
    progressUnits: 80,
    progressRevenue: '0.00',
    rewardAmount: '350.00',
    xpReward: 60,
    durationHours: 24,
    acceptedAt: '2026-12-30T00:00:00Z',
    expiresAt: '2026-12-31T00:00:00Z',
    completedAt: null,
    ...overrides,
  };
}

describe('Phase 2.3 parsers, advisor, catalog, errors & API wrappers', () => {
  it('parses valid business overview responses and rejects malformed money', () => {
    const parsed = parseBusinessOverviewResponse({
      ok: true,
      sim_version: 2,
      company_level: 3,
      company_xp: 260,
      expansion_tier: 2,
      distress_mode: false,
      strategic_focus: 'growth',
      capacity_units: '30',
      effective_demand: '27',
      fulfilled_units: '27',
      utilization_bps: 9000,
      hourly_revenue: '150.00',
      hourly_var_cost: '50.00',
      hourly_fixed_cost: '25.00',
      hourly_net: '75.00',
      operating_balance: '3100.50',
      restricted_balance: '3000.00',
      required_reserve: '200.00',
      distributable_earnings: '800.00',
      cumulative_operating_profit: '1200.00',
      cumulative_dividends_paid: '400.00',
      contracts_completed_count: 2,
      levels: { ops_cap: 1, ops_eff: 2, ops_qual: 1, mkt_pr: 0, fin_opt: 1 },
      budgets: {
        ops: '1000.00',
        mkt: '500.00',
        ceo: '600.00',
        spent_ops: '450.00',
        spent_mkt: '0.00',
        spent_ceo: '120.00',
      },
      activation: {
        fingerprint: 'b'.repeat(64),
        accepted_user_ids: ['u1', 'u2'],
        unanimous_ready: true,
      },
      proposals: [
        {
          id: 'p1',
          proposal_type: 'dividend_distribution',
          payload: { amount: '200.00' },
          status: 'open',
          required_bps: 10000,
          required_voters: 2,
          expires_at: '2026-12-31T00:00:00Z',
          executed_at: null,
          yes_bps: 5000,
          yes_voters: 1,
          my_vote: true,
        },
        {
          id: 'bad-p',
          proposal_type: 'not_allowed',
          status: 'open',
        },
      ],
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.companyLevel).toBe(3);
    expect(parsed?.capacityUnits).toBe(30);
    expect(parsed?.levels.opsEff).toBe(2);
    expect(parsed?.activation.unanimousReady).toBe(true);
    expect(parsed?.proposals).toHaveLength(1);
    expect(parsed?.proposals[0]?.id).toBe('p1');

    // Rejects non-canonical number balance
    expect(parseBusinessOverviewResponse({
      ok: true,
      operating_balance: 2000,
      restricted_balance: '3000.00',
      hourly_net: '10.00',
    })).toBeNull();
  });

  it('parses contract overviews and filters unknown archetypes', () => {
    const parsed = parseContractsResponse({
      ok: true,
      available: [
        {
          id: 'c1',
          template_code: 'order_lv1',
          archetype: 'order_fulfillment',
          status: 'available',
          target_units: 60,
          target_revenue: '0.00',
          reward_amount: '350.00',
          xp_reward: 60,
          duration_hours: 24,
        },
        { id: 'c2', archetype: 'bogus_type', status: 'available' },
      ],
      active: null,
      completed: [],
    });
    expect(parsed?.available).toHaveLength(1);
    expect(parsed?.available[0]?.rewardAmount).toBe('350.00');
  });

  it('evaluates all 6 business advisor priority branches deterministically', () => {
    expect(getBusinessAdvisorInsight(makeOverview({ distressMode: true }), null).code).toBe('distress');
    expect(getBusinessAdvisorInsight(makeOverview({ capacityUnits: 30, effectiveDemand: 18 }), null).code).toBe('demand_bottleneck');
    expect(getBusinessAdvisorInsight(makeOverview({ capacityUnits: 20, effectiveDemand: 30 }), null).code).toBe('capacity_bottleneck');
    expect(getBusinessAdvisorInsight(makeOverview(), makeContract({ progressUnits: 80, targetUnits: 100 })).code).toBe('contract_near_completion');
    expect(getBusinessAdvisorInsight(makeOverview({ companyLevel: 2, expansionTier: 1, operatingBalance: '5000.00', requiredReserve: '200.00' }), null).code).toBe('expansion_ready');
    expect(getBusinessAdvisorInsight(makeOverview({ companyLevel: 1, operatingBalance: '500.00' }), null).code).toBe('healthy_growth');
  });

  it('estimates executive action costs and contract progress ratios accurately', () => {
    const expand = EXECUTIVE_ACTION_CATALOG.find((a) => a.code === 'ops_expand_capacity')!;
    const ov0 = makeOverview({ levels: { opsCap: 0, opsEff: 0, opsQual: 0, mktPr: 0, finOpt: 0 } });
    const ov2 = makeOverview({ levels: { opsCap: 2, opsEff: 0, opsQual: 0, mktPr: 0, finOpt: 0 } });
    expect(estimateActionCost(expand, ov0)).toBe('450.00');
    expect(estimateActionCost(expand, ov2)).toBe('1081.12');

    const corpExp = EXECUTIVE_ACTION_CATALOG.find((a) => a.code === 'ceo_company_expansion')!;
    expect(estimateActionCost(corpExp, makeOverview({ expansionTier: 1 }))).toBe('1800.00');
    expect(estimateActionCost(corpExp, makeOverview({ expansionTier: 2 }))).toBe('3420.00');

    expect(getContractProgressRatio(makeContract({ targetUnits: 100, progressUnits: 50 }))).toBe(0.5);
    expect(getContractProgressRatio(makeContract({ targetUnits: 100, progressUnits: 150 }))).toBe(1);
  });

  it('maps Phase 2.3 SQL exceptions cleanly to typed client error codes', () => {
    const codes = [
      'company_not_ready',
      'company_not_active',
      'activation_consent_incomplete',
      'unknown_action_code',
      'level_too_low',
      'max_level_reached',
      'campaign_already_active',
      'action_on_cooldown',
      'department_budget_exceeded',
      'insufficient_distributable_earnings',
      'insufficient_funds',
      'contract_cooldown_active',
      'contract_already_active',
      'contract_daily_cap_reached',
      'contract_requirements_not_met',
      'proposal_not_open',
      'proposal_not_executable',
      'proposal_expired',
      'already_voted',
    ] as const;
    for (const c of codes) {
      expect(mapRpcError({ message: `ERR: ${c}` }).code).toBe(c);
    }
  });

  it('invokes Phase 2.3 RPCs with exact parameter names and returns typed results', async () => {
    const calls: { fn: string; params: Record<string, unknown> }[] = [];
    const mockClient = {
      rpc: async (fn: string, params: Record<string, unknown>) => {
        calls.push({ fn, params });
        if (fn === 'rpc_accept_activation_consent') {
          return { data: { ok: true, fingerprint: 'f'.repeat(64), accepted_count: 1, required_count: 2, unanimous_ready: false }, error: null };
        }
        if (fn === 'rpc_activate_company') {
          return { data: { ok: true, company_id: 'co-1', status: 'active', ownership_finalized: true, operating_funded: '2000.00', restricted_funded: '3000.00', tx_id: 'tx-1' }, error: null };
        }
        if (fn === 'rpc_execute_executive_action') {
          return { data: { ok: true, tx_id: 'tx-2', action_code: 'ops_expand_capacity', cost_charged: '450.00', settled_before_action: '12.50', operating_balance: '1562.50', company_xp: 25, company_level: 1 }, error: null };
        }
        if (fn === 'rpc_create_proposal') {
          return { data: { ok: true, proposal_id: 'p-1', status: 'open', required_bps: 10000, required_voters: 2 }, error: null };
        }
        return { data: { ok: true }, error: null };
      },
    } as unknown as SupabaseClient;

    const api = createMultiplayerApi(mockClient);
    const consent = await api.acceptActivationConsent('co-1');
    expect(consent.ok && consent.data.acceptedCount).toBe(1);

    const act = await api.activateCompany('co-1', 'op-1');
    expect(act.ok && act.data.operatingFunded).toBe('2000.00');

    const exec = await api.executeExecutiveAction('co-1', 'ops_expand_capacity', 'op-2');
    expect(exec.ok && exec.data.costCharged).toBe('450.00');

    const prop = await api.createProposal('co-1', 'dividend_distribution', { amount: '100.00' }, 'op-3');
    expect(prop.ok && prop.data.proposalId).toBe('p-1');

    expect(calls.map((c) => c.fn)).toEqual([
      'rpc_accept_activation_consent',
      'rpc_activate_company',
      'rpc_execute_executive_action',
      'rpc_create_proposal',
    ]);
  });
});
