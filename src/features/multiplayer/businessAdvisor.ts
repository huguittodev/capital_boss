import { toDecimal } from '@/engine/money';
import type {
  CompanyBusinessOverview,
  CompanyContractItem,
  CooperativeDesk,
  ExecutiveActionCode,
} from '@/services/multiplayer/contracts/types';

export type AdvisorInsightCode =
  | 'distress'
  | 'demand_bottleneck'
  | 'campaign_running'
  | 'capacity_bottleneck'
  | 'contract_near_completion'
  | 'expansion_ready'
  | 'healthy_growth';

export interface AdvisorInsight {
  readonly code: AdvisorInsightCode;
  readonly severity: 'danger' | 'warning' | 'info' | 'success';
  readonly recommendedDesk: CooperativeDesk;
  readonly recommendedActionCode: ExecutiveActionCode | null;
}

export interface ExecutiveActionMeta {
  readonly code: ExecutiveActionCode;
  readonly desk: CooperativeDesk;
  readonly budgetBucket: 'ops' | 'mkt' | 'ceo';
  readonly baseCost: string;
  readonly costMult?: number;
  readonly levelKey?: keyof CompanyBusinessOverview['levels'] | 'expansionTier';
  readonly minCompanyLevel: number;
  readonly maxLevel?: number;
  readonly isCampaign?: boolean;
  readonly isFocus?: boolean;
  readonly isRestructure?: boolean;
}

/**
 * UI metadata matching server `game_config_versions` v2/v3 for display fallback only.
 * The PostgreSQL backend remains the sole authority for costs, cooldowns, and execution.
 */
export const EXECUTIVE_ACTION_CATALOG: readonly ExecutiveActionMeta[] = [
  { code: 'ops_expand_capacity', desk: 'operations', budgetBucket: 'ops', baseCost: '450.00', costMult: 1.55, levelKey: 'opsCap', minCompanyLevel: 1, maxLevel: 10 },
  { code: 'ops_boost_efficiency', desk: 'operations', budgetBucket: 'ops', baseCost: '400.00', costMult: 1.5, levelKey: 'opsEff', minCompanyLevel: 1, maxLevel: 10 },
  { code: 'ops_improve_quality', desk: 'operations', budgetBucket: 'ops', baseCost: '420.00', costMult: 1.5, levelKey: 'opsQual', minCompanyLevel: 1, maxLevel: 10 },
  { code: 'mkt_local_campaign', desk: 'marketing', budgetBucket: 'mkt', baseCost: '220.00', minCompanyLevel: 1, isCampaign: true },
  { code: 'mkt_brand_campaign', desk: 'marketing', budgetBucket: 'mkt', baseCost: '520.00', minCompanyLevel: 2, isCampaign: true },
  { code: 'mkt_reputation_pr', desk: 'marketing', budgetBucket: 'mkt', baseCost: '380.00', costMult: 1.5, levelKey: 'mktPr', minCompanyLevel: 1, maxLevel: 10 },
  { code: 'fin_optimize_overhead', desk: 'finance', budgetBucket: 'ceo', baseCost: '360.00', costMult: 1.55, levelKey: 'finOpt', minCompanyLevel: 1, maxLevel: 8 },
  { code: 'fin_cost_restructure', desk: 'finance', budgetBucket: 'ceo', baseCost: '100.00', minCompanyLevel: 1, isRestructure: true },
  { code: 'ceo_focus_growth', desk: 'ceo', budgetBucket: 'ceo', baseCost: '120.00', minCompanyLevel: 1, isFocus: true },
  { code: 'ceo_focus_efficiency', desk: 'ceo', budgetBucket: 'ceo', baseCost: '120.00', minCompanyLevel: 1, isFocus: true },
  { code: 'ceo_focus_quality', desk: 'ceo', budgetBucket: 'ceo', baseCost: '120.00', minCompanyLevel: 1, isFocus: true },
  { code: 'ceo_company_expansion', desk: 'ceo', budgetBucket: 'ceo', baseCost: '1800.00', costMult: 1.9, levelKey: 'expansionTier', minCompanyLevel: 2, maxLevel: 5 },
];

export function getActionCurrentLevel(
  meta: ExecutiveActionMeta,
  overview: CompanyBusinessOverview,
): number {
  if (!meta.levelKey) return 0;
  if (meta.levelKey === 'expansionTier') {
    return Math.max(0, overview.expansionTier - 1);
  }
  return overview.levels[meta.levelKey];
}

export function estimateActionCost(
  meta: ExecutiveActionMeta,
  overview: CompanyBusinessOverview,
): string {
  const fromServer = overview.actionStates?.find((a) => a.code === meta.code);
  if (fromServer) return fromServer.cost;
  const base = toDecimal(meta.baseCost);
  if (!meta.costMult || !meta.levelKey) {
    return base.toFixed(2);
  }
  const lvl = getActionCurrentLevel(meta, overview);
  return base.mul(toDecimal(meta.costMult).pow(lvl)).toFixed(2);
}

function isCampaignActiveOrCooling(overview: CompanyBusinessOverview, nowMs: number): boolean {
  if (overview.activeCampaignCode && overview.marketingEndsAt) {
    const end = Date.parse(overview.marketingEndsAt);
    if (Number.isFinite(end) && end > nowMs) return true;
  }
  if (overview.campaignCooldownUntil) {
    const cd = Date.parse(overview.campaignCooldownUntil);
    if (Number.isFinite(cd) && cd > nowMs) return true;
  }
  return false;
}

/**
 * Pure deterministic advisor selecting the single most helpful next action.
 * NEVER recommends a second marketing campaign while one is active or on cooldown!
 */
export function getBusinessAdvisorInsight(
  overview: CompanyBusinessOverview,
  activeContract: CompanyContractItem | null,
  nowMs: number = overview.serverNow ? Date.parse(overview.serverNow) : Date.now(),
): AdvisorInsight {
  if (overview.distressMode) {
    return {
      code: 'distress',
      severity: 'danger',
      recommendedDesk: 'finance',
      recommendedActionCode: 'fin_cost_restructure',
    };
  }

  const campaignBusy = isCampaignActiveOrCooling(overview, nowMs);

  if (overview.capacityUnits > 0 && overview.effectiveDemand < overview.capacityUnits * 0.85) {
    if (campaignBusy) {
      return {
        code: 'campaign_running',
        severity: 'info',
        recommendedDesk: 'operations',
        recommendedActionCode: 'ops_improve_quality',
      };
    }
    return {
      code: 'demand_bottleneck',
      severity: 'warning',
      recommendedDesk: 'marketing',
      recommendedActionCode: 'mkt_local_campaign',
    };
  }

  if (overview.capacityUnits > 0 && overview.effectiveDemand > overview.capacityUnits * 1.15) {
    return {
      code: 'capacity_bottleneck',
      severity: 'warning',
      recommendedDesk: 'operations',
      recommendedActionCode: 'ops_expand_capacity',
    };
  }

  if (activeContract && activeContract.status === 'accepted') {
    if (activeContract.minQuality > overview.qualityScore) {
      return {
        code: 'contract_near_completion',
        severity: 'info',
        recommendedDesk: 'operations',
        recommendedActionCode: 'ops_improve_quality',
      };
    }
    const unitRatio =
      activeContract.targetUnits > 0 ? activeContract.progressUnits / activeContract.targetUnits : 1;
    const revTarget = toDecimal(activeContract.targetRevenue);
    const revRatio = revTarget.gt(0)
      ? toDecimal(activeContract.progressRevenue).div(revTarget).toNumber()
      : 1;
    const minRatio = Math.min(unitRatio, revRatio);
    if (minRatio >= 0.75) {
      return {
        code: 'contract_near_completion',
        severity: 'info',
        recommendedDesk: 'operations',
        recommendedActionCode: null,
      };
    }
  }

  if (overview.companyLevel >= 2 && overview.expansionTier < 5) {
    const expCost = toDecimal('1800.00').mul(toDecimal('1.9').pow(Math.max(0, overview.expansionTier - 1)));
    const reserve = toDecimal(overview.requiredReserve);
    if (toDecimal(overview.operatingBalance).gte(expCost.plus(reserve))) {
      return {
        code: 'expansion_ready',
        severity: 'success',
        recommendedDesk: 'ceo',
        recommendedActionCode: 'ceo_company_expansion',
      };
    }
  }

  return {
    code: 'healthy_growth',
    severity: 'success',
    recommendedDesk: 'operations',
    recommendedActionCode: 'ops_improve_quality',
  };
}

export function getContractProgressRatio(contract: CompanyContractItem): number {
  const parts: number[] = [];
  if (contract.targetUnits > 0) {
    parts.push(Math.min(1, contract.progressUnits / contract.targetUnits));
  }
  const revTarget = toDecimal(contract.targetRevenue);
  if (revTarget.gt(0)) {
    parts.push(Math.min(1, toDecimal(contract.progressRevenue).div(revTarget).toNumber()));
  }
  if (parts.length === 0) return 1;
  return parts.reduce((acc, v) => acc + v, 0) / parts.length;
}
