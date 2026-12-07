import type { MoneyString } from '@/engine/money';
import type {
  EconomicCyclePhase,
  EstateId,
  SectorId,
  VaultAssetId,
  VaultExpansionPackageId,
} from '@/engine/types';

export const CYCLE_ORDER: readonly EconomicCyclePhase[] = [
  'recovery',
  'expansion',
  'peak',
  'contraction',
];

export interface CycleMacroProfile {
  readonly phase: EconomicCyclePhase;
  readonly inflationRateAnnual: number;
  readonly interestRateAnnual: number;
  readonly laborCostIndex: number;
  readonly titleKey: string;
  readonly summaryKey: string;
  readonly impactTone: 'positive' | 'negative' | 'neutral';
}

export const CYCLE_MACRO_PROFILES: Readonly<Record<EconomicCyclePhase, CycleMacroProfile>> = {
  recovery: {
    phase: 'recovery',
    inflationRateAnnual: 0.02,
    interestRateAnnual: 0.04,
    laborCostIndex: 1.0,
    titleKey: 'economy.cycles.recovery.title',
    summaryKey: 'economy.cycles.recovery.summary',
    impactTone: 'neutral',
  },
  expansion: {
    phase: 'expansion',
    inflationRateAnnual: 0.025,
    interestRateAnnual: 0.045,
    laborCostIndex: 1.02,
    titleKey: 'economy.cycles.expansion.title',
    summaryKey: 'economy.cycles.expansion.summary',
    impactTone: 'positive',
  },
  peak: {
    phase: 'peak',
    inflationRateAnnual: 0.04,
    interestRateAnnual: 0.06,
    laborCostIndex: 1.06,
    titleKey: 'economy.cycles.peak.title',
    summaryKey: 'economy.cycles.peak.summary',
    impactTone: 'positive',
  },
  contraction: {
    phase: 'contraction',
    inflationRateAnnual: 0.015,
    interestRateAnnual: 0.035,
    laborCostIndex: 0.96,
    titleKey: 'economy.cycles.contraction.title',
    summaryKey: 'economy.cycles.contraction.summary',
    impactTone: 'negative',
  },
};

export interface MarketEventTemplate {
  readonly id: string;
  readonly titleKey: string;
  readonly summaryKey: string;
  readonly affectedSectors: readonly SectorId[];
  readonly revenueMultiplier: number;
  readonly expenseMultiplier: number;
  readonly durationMs: number;
  readonly impactTone: 'positive' | 'negative';
}

export const MARKET_EVENT_TEMPLATES: readonly MarketEventTemplate[] = [
  {
    id: 'espresso_craze',
    titleKey: 'economy.events.espresso_craze.title',
    summaryKey: 'economy.events.espresso_craze.summary',
    affectedSectors: ['coffee_chain'],
    revenueMultiplier: 1.35,
    expenseMultiplier: 1.0,
    durationMs: 360_000,
    impactTone: 'positive',
  },
  {
    id: 'bean_tariff',
    titleKey: 'economy.events.bean_tariff.title',
    summaryKey: 'economy.events.bean_tariff.summary',
    affectedSectors: ['coffee_chain'],
    revenueMultiplier: 0.95,
    expenseMultiplier: 1.25,
    durationMs: 360_000,
    impactTone: 'negative',
  },
  {
    id: 'indie_showcase',
    titleKey: 'economy.events.indie_showcase.title',
    summaryKey: 'economy.events.indie_showcase.summary',
    affectedSectors: ['game_studio'],
    revenueMultiplier: 1.4,
    expenseMultiplier: 1.0,
    durationMs: 420_000,
    impactTone: 'positive',
  },
  {
    id: 'enterprise_cloud_boom',
    titleKey: 'economy.events.enterprise_cloud_boom.title',
    summaryKey: 'economy.events.enterprise_cloud_boom.summary',
    affectedSectors: ['saas_startup'],
    revenueMultiplier: 1.3,
    expenseMultiplier: 1.0,
    durationMs: 420_000,
    impactTone: 'positive',
  },
  {
    id: 'datacenter_surge',
    titleKey: 'economy.events.datacenter_surge.title',
    summaryKey: 'economy.events.datacenter_surge.summary',
    affectedSectors: ['saas_startup'],
    revenueMultiplier: 1.0,
    expenseMultiplier: 1.3,
    durationMs: 360_000,
    impactTone: 'negative',
  },
  {
    id: 'ev_tax_credit',
    titleKey: 'economy.events.ev_tax_credit.title',
    summaryKey: 'economy.events.ev_tax_credit.summary',
    affectedSectors: ['ev_automaker'],
    revenueMultiplier: 1.35,
    expenseMultiplier: 0.92,
    durationMs: 480_000,
    impactTone: 'positive',
  },
  {
    id: 'battery_shortage',
    titleKey: 'economy.events.battery_shortage.title',
    summaryKey: 'economy.events.battery_shortage.summary',
    affectedSectors: ['ev_automaker'],
    revenueMultiplier: 0.9,
    expenseMultiplier: 1.25,
    durationMs: 360_000,
    impactTone: 'negative',
  },
  {
    id: 'global_broadcast_deal',
    titleKey: 'economy.events.global_broadcast_deal.title',
    summaryKey: 'economy.events.global_broadcast_deal.summary',
    affectedSectors: ['esports_club', 'game_studio'],
    revenueMultiplier: 1.35,
    expenseMultiplier: 1.0,
    durationMs: 420_000,
    impactTone: 'positive',
  },
];

export interface CrisisOptionSpec {
  readonly labelKey: string;
  readonly effectKey: string;
  readonly costBalancePct: number;
  readonly minCost: MoneyString;
  readonly maxCost: MoneyString;
  readonly reputationDelta: number;
  readonly eventBuff?: {
    readonly affectedSectors: readonly SectorId[];
    readonly revenueMultiplier: number;
    readonly expenseMultiplier: number;
    readonly durationMs: number;
    readonly impactTone: 'positive' | 'negative';
  };
  readonly angelReturnMinMult?: number;
  readonly angelReturnMaxMult?: number;
}

export interface ExecutiveCrisisTemplate {
  readonly id: string;
  readonly titleKey: string;
  readonly summaryKey: string;
  readonly newsTitleKey: string;
  readonly newsSummaryKey: string;
  readonly optionA: CrisisOptionSpec;
  readonly optionB: CrisisOptionSpec;
}

const ALL_ACTIVE_SECTORS: readonly SectorId[] = [
  'coffee_chain',
  'game_studio',
  'saas_startup',
  'ev_automaker',
  'esports_club',
  'auction_house',
  'global_airline',
  'neobank',
  'property_developer',
  'fashion_house',
  'ai_lab',
];

export const EXECUTIVE_CRISIS_TEMPLATES: readonly ExecutiveCrisisTemplate[] = [
  {
    id: 'price_war',
    titleKey: 'crisis.templates.price_war.title',
    summaryKey: 'crisis.templates.price_war.summary',
    newsTitleKey: 'crisis.templates.price_war.newsTitle',
    newsSummaryKey: 'crisis.templates.price_war.newsSummary',
    optionA: {
      labelKey: 'crisis.templates.price_war.optionALabel',
      effectKey: 'crisis.templates.price_war.optionAEffect',
      costBalancePct: 0.12,
      minCost: '1500.00',
      maxCost: '150000.00',
      reputationDelta: 6,
      eventBuff: {
        affectedSectors: ALL_ACTIVE_SECTORS,
        revenueMultiplier: 1.2,
        expenseMultiplier: 1.0,
        durationMs: 240_000,
        impactTone: 'positive',
      },
    },
    optionB: {
      labelKey: 'crisis.templates.price_war.optionBLabel',
      effectKey: 'crisis.templates.price_war.optionBEffect',
      costBalancePct: 0,
      minCost: '0.00',
      maxCost: '0.00',
      reputationDelta: -4,
      eventBuff: {
        affectedSectors: ALL_ACTIVE_SECTORS,
        revenueMultiplier: 0.9,
        expenseMultiplier: 1.0,
        durationMs: 180_000,
        impactTone: 'negative',
      },
    },
  },
  {
    id: 'cloud_outage',
    titleKey: 'crisis.templates.cloud_outage.title',
    summaryKey: 'crisis.templates.cloud_outage.summary',
    newsTitleKey: 'crisis.templates.cloud_outage.newsTitle',
    newsSummaryKey: 'crisis.templates.cloud_outage.newsSummary',
    optionA: {
      labelKey: 'crisis.templates.cloud_outage.optionALabel',
      effectKey: 'crisis.templates.cloud_outage.optionAEffect',
      costBalancePct: 0.1,
      minCost: '2000.00',
      maxCost: '120000.00',
      reputationDelta: 4,
      eventBuff: {
        affectedSectors: ['saas_startup', 'game_studio'],
        revenueMultiplier: 1.15,
        expenseMultiplier: 1.0,
        durationMs: 240_000,
        impactTone: 'positive',
      },
    },
    optionB: {
      labelKey: 'crisis.templates.cloud_outage.optionBLabel',
      effectKey: 'crisis.templates.cloud_outage.optionBEffect',
      costBalancePct: 0,
      minCost: '0.00',
      maxCost: '0.00',
      reputationDelta: -5,
      eventBuff: {
        affectedSectors: ['saas_startup', 'game_studio'],
        revenueMultiplier: 0.85,
        expenseMultiplier: 1.0,
        durationMs: 180_000,
        impactTone: 'negative',
      },
    },
  },
  {
    id: 'celebrity_endorsement',
    titleKey: 'crisis.templates.celebrity_endorsement.title',
    summaryKey: 'crisis.templates.celebrity_endorsement.summary',
    newsTitleKey: 'crisis.templates.celebrity_endorsement.newsTitle',
    newsSummaryKey: 'crisis.templates.celebrity_endorsement.newsSummary',
    optionA: {
      labelKey: 'crisis.templates.celebrity_endorsement.optionALabel',
      effectKey: 'crisis.templates.celebrity_endorsement.optionAEffect',
      costBalancePct: 0.15,
      minCost: '2500.00',
      maxCost: '200000.00',
      reputationDelta: 8,
      eventBuff: {
        affectedSectors: ['coffee_chain', 'esports_club', 'ev_automaker'],
        revenueMultiplier: 1.28,
        expenseMultiplier: 1.0,
        durationMs: 300_000,
        impactTone: 'positive',
      },
    },
    optionB: {
      labelKey: 'crisis.templates.celebrity_endorsement.optionBLabel',
      effectKey: 'crisis.templates.celebrity_endorsement.optionBEffect',
      costBalancePct: 0,
      minCost: '0.00',
      maxCost: '0.00',
      reputationDelta: 0,
    },
  },
  {
    id: 'supply_bottleneck',
    titleKey: 'crisis.templates.supply_bottleneck.title',
    summaryKey: 'crisis.templates.supply_bottleneck.summary',
    newsTitleKey: 'crisis.templates.supply_bottleneck.newsTitle',
    newsSummaryKey: 'crisis.templates.supply_bottleneck.newsSummary',
    optionA: {
      labelKey: 'crisis.templates.supply_bottleneck.optionALabel',
      effectKey: 'crisis.templates.supply_bottleneck.optionAEffect',
      costBalancePct: 0.1,
      minCost: '2000.00',
      maxCost: '150000.00',
      reputationDelta: 3,
      eventBuff: {
        affectedSectors: ['coffee_chain', 'ev_automaker'],
        revenueMultiplier: 1.12,
        expenseMultiplier: 0.92,
        durationMs: 240_000,
        impactTone: 'positive',
      },
    },
    optionB: {
      labelKey: 'crisis.templates.supply_bottleneck.optionBLabel',
      effectKey: 'crisis.templates.supply_bottleneck.optionBEffect',
      costBalancePct: 0,
      minCost: '0.00',
      maxCost: '0.00',
      reputationDelta: -3,
      eventBuff: {
        affectedSectors: ['coffee_chain', 'ev_automaker'],
        revenueMultiplier: 0.92,
        expenseMultiplier: 1.2,
        durationMs: 180_000,
        impactTone: 'negative',
      },
    },
  },
  {
    id: 'compliance_audit',
    titleKey: 'crisis.templates.compliance_audit.title',
    summaryKey: 'crisis.templates.compliance_audit.summary',
    newsTitleKey: 'crisis.templates.compliance_audit.newsTitle',
    newsSummaryKey: 'crisis.templates.compliance_audit.newsSummary',
    optionA: {
      labelKey: 'crisis.templates.compliance_audit.optionALabel',
      effectKey: 'crisis.templates.compliance_audit.optionAEffect',
      costBalancePct: 0.08,
      minCost: '1200.00',
      maxCost: '100000.00',
      reputationDelta: 6,
    },
    optionB: {
      labelKey: 'crisis.templates.compliance_audit.optionBLabel',
      effectKey: 'crisis.templates.compliance_audit.optionBEffect',
      costBalancePct: 0,
      minCost: '0.00',
      maxCost: '0.00',
      reputationDelta: -6,
    },
  },
  {
    id: 'angel_pitch',
    titleKey: 'crisis.templates.angel_pitch.title',
    summaryKey: 'crisis.templates.angel_pitch.summary',
    newsTitleKey: 'crisis.templates.angel_pitch.newsTitle',
    newsSummaryKey: 'crisis.templates.angel_pitch.newsSummary',
    optionA: {
      labelKey: 'crisis.templates.angel_pitch.optionALabel',
      effectKey: 'crisis.templates.angel_pitch.optionAEffect',
      costBalancePct: 0.14,
      minCost: '2000.00',
      maxCost: '250000.00',
      reputationDelta: 4,
      angelReturnMinMult: 0.85,
      angelReturnMaxMult: 2.25,
    },
    optionB: {
      labelKey: 'crisis.templates.angel_pitch.optionBLabel',
      effectKey: 'crisis.templates.angel_pitch.optionBEffect',
      costBalancePct: 0,
      minCost: '0.00',
      maxCost: '0.00',
      reputationDelta: 0,
    },
  },
];

export interface EstateSpec {
  readonly id: EstateId;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly price: MoneyString;
  readonly vaultCapacity: number;
  readonly tierOrder: number;
  readonly baseChamberCapacity: Readonly<Record<VaultAssetId, number>>;
  readonly maxChamberCapacity: Readonly<Record<VaultAssetId, number>>;
}

export const ESTATE_CATALOG: readonly EstateSpec[] = [
  {
    id: 'penthouse_suite',
    nameKey: 'residence.estates.penthouse_suite.name',
    descriptionKey: 'residence.estates.penthouse_suite.description',
    price: '250000.00',
    vaultCapacity: 10,
    tierOrder: 1,
    baseChamberCapacity: { gold: 10, silver: 40, diamond: 5 },
    maxChamberCapacity: { gold: 40, silver: 160, diamond: 15 },
  },
  {
    id: 'cliffside_villa',
    nameKey: 'residence.estates.cliffside_villa.name',
    descriptionKey: 'residence.estates.cliffside_villa.description',
    price: '2500000.00',
    vaultCapacity: 25,
    tierOrder: 2,
    baseChamberCapacity: { gold: 25, silver: 100, diamond: 12 },
    maxChamberCapacity: { gold: 120, silver: 480, diamond: 40 },
  },
  {
    id: 'chateau_estate',
    nameKey: 'residence.estates.chateau_estate.name',
    descriptionKey: 'residence.estates.chateau_estate.description',
    price: '25000000.00',
    vaultCapacity: 60,
    tierOrder: 3,
    baseChamberCapacity: { gold: 60, silver: 240, diamond: 25 },
    maxChamberCapacity: { gold: 400, silver: 1600, diamond: 120 },
  },
  {
    id: 'private_citadel',
    nameKey: 'residence.estates.private_citadel.name',
    descriptionKey: 'residence.estates.private_citadel.description',
    price: '250000000.00',
    vaultCapacity: 150,
    tierOrder: 4,
    baseChamberCapacity: { gold: 150, silver: 600, diamond: 60 },
    maxChamberCapacity: { gold: 1200, silver: 4800, diamond: 360 },
  },
];

export const RESIDENCE_SECURITY_CONFIG = {
  MAX_SECURITY_LEVEL: 5,
  UPGRADE_BASE_COST: '75000.00',
  UPGRADE_COST_RATE: '2.40',
  BASE_LIQUIDATION_FACTOR: '0.95',
  LIQUIDATION_STEP_PER_LEVEL: '0.0075',
  MAX_LIQUIDATION_FACTOR: '0.98',
} as const;

export interface VaultCommoditySpec {
  readonly id: VaultAssetId;
  readonly nameKey: string;
  readonly unitKey: string;
  readonly descriptionKey: string;
  readonly fairPrice: MoneyString;
  readonly volatility: number;
  readonly minFactor: number;
  readonly maxFactor: number;
  readonly cycleDrift: Readonly<Record<EconomicCyclePhase, number>>;
  readonly accentColor: string;
  readonly gradientColors: readonly [string, string];
  readonly cardBgTint: string;
}

export const VAULT_COMMODITY_CATALOG: readonly VaultCommoditySpec[] = [
  {
    id: 'gold',
    nameKey: 'residence.chambers.gold.name',
    unitKey: 'residence.chambers.gold.unit',
    descriptionKey: 'residence.chambers.gold.description',
    fairPrice: '50000.00',
    volatility: 0.032,
    minFactor: 0.65,
    maxFactor: 1.75,
    cycleDrift: {
      recovery: 0.0,
      expansion: -0.001,
      peak: -0.0015,
      contraction: 0.006,
    },
    accentColor: '#D4AF37',
    gradientColors: ['#29200A', '#6B4E12'],
    cardBgTint: 'rgba(212, 175, 55, 0.14)',
  },
  {
    id: 'silver',
    nameKey: 'residence.chambers.silver.name',
    unitKey: 'residence.chambers.silver.unit',
    descriptionKey: 'residence.chambers.silver.description',
    fairPrice: '12500.00',
    volatility: 0.044,
    minFactor: 0.55,
    maxFactor: 1.9,
    cycleDrift: {
      recovery: 0.001,
      expansion: -0.0005,
      peak: -0.001,
      contraction: 0.0055,
    },
    accentColor: '#CBD5E1',
    gradientColors: ['#1C1C21', '#334155'],
    cardBgTint: 'rgba(148, 163, 184, 0.14)',
  },
  {
    id: 'diamond',
    nameKey: 'residence.chambers.diamond.name',
    unitKey: 'residence.chambers.diamond.unit',
    descriptionKey: 'residence.chambers.diamond.description',
    fairPrice: '2500000.00',
    volatility: 0.058,
    minFactor: 0.5,
    maxFactor: 2.25,
    cycleDrift: {
      recovery: 0.001,
      expansion: 0.0045,
      peak: 0.007,
      contraction: -0.0035,
    },
    accentColor: '#38BDF8',
    gradientColors: ['#0C1D2E', '#075985'],
    cardBgTint: 'rgba(56, 189, 248, 0.14)',
  },
];

export const VAULT_ASSET_CATALOG = VAULT_COMMODITY_CATALOG;

export function findVaultCommoditySpec(assetId: VaultAssetId): VaultCommoditySpec {
  return (
    VAULT_COMMODITY_CATALOG.find((item) => item.id === assetId) ?? VAULT_COMMODITY_CATALOG[0]!
  );
}

export interface VaultExpansionPackageSpec {
  readonly id: VaultExpansionPackageId;
  readonly addedUnits: number;
  readonly cost: MoneyString;
}

export const VAULT_EXPANSION_PACKAGES: Readonly<
  Record<VaultAssetId, readonly VaultExpansionPackageSpec[]>
> = {
  gold: [
    { id: 'small', addedUnits: 15, cost: '220000.00' },
    { id: 'medium', addedUnits: 60, cost: '780000.00' },
    { id: 'large', addedUnits: 250, cost: '2950000.00' },
  ],
  silver: [
    { id: 'small', addedUnits: 60, cost: '160000.00' },
    { id: 'medium', addedUnits: 240, cost: '560000.00' },
    { id: 'large', addedUnits: 1000, cost: '2150000.00' },
  ],
  diamond: [
    { id: 'small', addedUnits: 5, cost: '650000.00' },
    { id: 'medium', addedUnits: 25, cost: '2850000.00' },
    { id: 'large', addedUnits: 100, cost: '9800000.00' },
  ],
};
