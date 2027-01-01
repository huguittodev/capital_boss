import type { MoneyString } from '@/engine/money';
import type { HoldingFocusId, SectorId } from '@/engine/types';

export interface HoldingTierBenefitSpec {
  readonly tier: number;
  readonly upgradeCost: MoneyString;
  readonly expenseReductionRatio: number; // e.g. 0.04 => -4% hourly expense
  readonly revenueBonusRatio: number; // e.g. 0.03 => +3% hourly revenue
  readonly maxMembers: number;
}

export interface HoldingBlueprintSpec {
  readonly id: HoldingFocusId;
  readonly nameKey: string;
  readonly defaultNameKey: string;
  readonly descriptionKey: string;
  readonly accentColor: string;
  readonly creationCost: MoneyString;
  readonly minMembers: number;
  readonly minMemberLevel: number;
  /** Sectors allowed to join this Holding. Empty array means any active non-legacy sector. */
  readonly compatibleSectors: readonly SectorId[];
  readonly tiers: readonly HoldingTierBenefitSpec[];
}

/**
 * Centralized catalog of Non-Destructive Corporate Holdings.
 * Holdings organize member companies under a shared parent umbrella without destroying
 * subsidiaries, employees, active products, or history, and consume 0 extra business slots.
 */
export const NON_DESTRUCTIVE_HOLDING_BLUEPRINTS: readonly HoldingBlueprintSpec[] = [
  {
    id: 'entertainment_group',
    nameKey: 'businesses.holdings.blueprints.entertainment_group.name',
    defaultNameKey: 'businesses.holdings.blueprints.entertainment_group.defaultName',
    descriptionKey: 'businesses.holdings.blueprints.entertainment_group.description',
    accentColor: '#7C3AED',
    creationCost: '250000.00',
    minMembers: 2,
    minMemberLevel: 2,
    compatibleSectors: ['coffee_chain', 'game_studio', 'esports_club', 'auction_house', 'fashion_house'],
    tiers: [
      { tier: 1, upgradeCost: '0.00', expenseReductionRatio: 0.04, revenueBonusRatio: 0.03, maxMembers: 4 },
      { tier: 2, upgradeCost: '1500000.00', expenseReductionRatio: 0.07, revenueBonusRatio: 0.05, maxMembers: 5 },
      { tier: 3, upgradeCost: '8000000.00', expenseReductionRatio: 0.10, revenueBonusRatio: 0.07, maxMembers: 6 },
      { tier: 4, upgradeCost: '40000000.00', expenseReductionRatio: 0.12, revenueBonusRatio: 0.09, maxMembers: 8 },
    ],
  },
  {
    id: 'tech_conglomerate',
    nameKey: 'businesses.holdings.blueprints.tech_conglomerate.name',
    defaultNameKey: 'businesses.holdings.blueprints.tech_conglomerate.defaultName',
    descriptionKey: 'businesses.holdings.blueprints.tech_conglomerate.description',
    accentColor: '#2563EB',
    creationCost: '2500000.00',
    minMembers: 2,
    minMemberLevel: 2,
    compatibleSectors: ['saas_startup', 'game_studio', 'ev_automaker', 'neobank', 'ai_lab'],
    tiers: [
      { tier: 1, upgradeCost: '0.00', expenseReductionRatio: 0.04, revenueBonusRatio: 0.03, maxMembers: 4 },
      { tier: 2, upgradeCost: '12000000.00', expenseReductionRatio: 0.07, revenueBonusRatio: 0.05, maxMembers: 5 },
      { tier: 3, upgradeCost: '60000000.00', expenseReductionRatio: 0.10, revenueBonusRatio: 0.07, maxMembers: 6 },
      { tier: 4, upgradeCost: '300000000.00', expenseReductionRatio: 0.12, revenueBonusRatio: 0.09, maxMembers: 8 },
    ],
  },
  {
    id: 'mobility_alliance',
    nameKey: 'businesses.holdings.blueprints.mobility_alliance.name',
    defaultNameKey: 'businesses.holdings.blueprints.mobility_alliance.defaultName',
    descriptionKey: 'businesses.holdings.blueprints.mobility_alliance.description',
    accentColor: '#059669',
    creationCost: '18000000.00',
    minMembers: 2,
    minMemberLevel: 2,
    compatibleSectors: ['ev_automaker', 'coffee_chain', 'saas_startup', 'auction_house', 'global_airline', 'property_developer'],
    tiers: [
      { tier: 1, upgradeCost: '0.00', expenseReductionRatio: 0.04, revenueBonusRatio: 0.03, maxMembers: 4 },
      { tier: 2, upgradeCost: '75000000.00', expenseReductionRatio: 0.07, revenueBonusRatio: 0.05, maxMembers: 5 },
      { tier: 3, upgradeCost: '350000000.00', expenseReductionRatio: 0.10, revenueBonusRatio: 0.07, maxMembers: 6 },
      { tier: 4, upgradeCost: '1800000000.00', expenseReductionRatio: 0.12, revenueBonusRatio: 0.09, maxMembers: 8 },
    ],
  },
  {
    id: 'diversified_holding',
    nameKey: 'businesses.holdings.blueprints.diversified_holding.name',
    defaultNameKey: 'businesses.holdings.blueprints.diversified_holding.defaultName',
    descriptionKey: 'businesses.holdings.blueprints.diversified_holding.description',
    accentColor: '#D97706',
    creationCost: '120000000.00',
    minMembers: 3,
    minMemberLevel: 3,
    compatibleSectors: [],
    tiers: [
      { tier: 1, upgradeCost: '0.00', expenseReductionRatio: 0.04, revenueBonusRatio: 0.03, maxMembers: 6 },
      { tier: 2, upgradeCost: '500000000.00', expenseReductionRatio: 0.07, revenueBonusRatio: 0.05, maxMembers: 8 },
      { tier: 3, upgradeCost: '2500000000.00', expenseReductionRatio: 0.10, revenueBonusRatio: 0.07, maxMembers: 10 },
      { tier: 4, upgradeCost: '12000000000.00', expenseReductionRatio: 0.12, revenueBonusRatio: 0.09, maxMembers: 12 },
    ],
  },
] as const;

export interface EcosystemEffectLineSpec {
  readonly sectorId: SectorId;
  readonly summaryKey: string;
}

export interface EcosystemSectorModifierSpec {
  readonly revenueBonusRatio?: number;
  readonly expenseReductionRatio?: number;
  readonly gameCopiesMultBonus?: number;
  readonly gameFanMultBonus?: number;
  readonly gameScoreBonus?: number;
  readonly saasGrowthMultBonus?: number;
  readonly esportsTournamentFanBonus?: number;
  readonly auctionHouseSaleBonus?: number;
}

export interface EcosystemLinkBlueprintSpec {
  readonly id: string;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly accentColor: string;
  readonly sourceSector: SectorId;
  readonly targetSector: SectorId;
  readonly sourceMinLevel: number;
  readonly targetMinLevel: number;
  readonly activationCost: MoneyString;
  readonly effectsSummary: readonly EcosystemEffectLineSpec[];
  readonly sectorModifiers: Readonly<Partial<Record<SectorId, EcosystemSectorModifierSpec>>>;
}

/**
 * Global safety caps preventing multiplicative stacking exploits or zero-cost businesses
 * as additional sectors and ecosystem links are introduced across future blocks.
 */
export const ECOSYSTEM_ECONOMIC_CAPS = {
  MAX_TOTAL_EXPENSE_REDUCTION: 0.35,
  MAX_TOTAL_REVENUE_BONUS: 0.45,
  MAX_GAME_COPIES_BONUS: 0.50,
  MAX_GAME_FAN_BONUS: 0.60,
  MAX_GAME_SCORE_BONUS: 0.5,
  MAX_SAAS_GROWTH_BONUS: 0.45,
  MAX_ESPORTS_TOURNAMENT_FAN_BONUS: 0.50,
  MAX_AUCTION_SALE_BONUS: 0.25,
} as const;

/**
 * Extensible data-driven Ecosystem Links connecting real sector mechanics
 * (never trivial generic +15% everywhere and never infinite intra-group transfers).
 */
export const ECOSYSTEM_LINK_BLUEPRINTS: readonly EcosystemLinkBlueprintSpec[] = [
  {
    id: 'studio_esports_circuit',
    nameKey: 'businesses.ecosystem.links.studio_esports_circuit.name',
    descriptionKey: 'businesses.ecosystem.links.studio_esports_circuit.description',
    accentColor: '#E11D48',
    sourceSector: 'game_studio',
    targetSector: 'esports_club',
    sourceMinLevel: 2,
    targetMinLevel: 1,
    activationCost: '35000.00',
    effectsSummary: [
      {
        sectorId: 'game_studio',
        summaryKey: 'businesses.ecosystem.links.studio_esports_circuit.effectSource',
      },
      {
        sectorId: 'esports_club',
        summaryKey: 'businesses.ecosystem.links.studio_esports_circuit.effectTarget',
      },
    ],
    sectorModifiers: {
      game_studio: {
        gameCopiesMultBonus: 0.25,
        gameFanMultBonus: 0.25,
      },
      esports_club: {
        esportsTournamentFanBonus: 0.20,
        revenueBonusRatio: 0.10,
      },
    },
  },
  {
    id: 'saas_game_backend',
    nameKey: 'businesses.ecosystem.links.saas_game_backend.name',
    descriptionKey: 'businesses.ecosystem.links.saas_game_backend.description',
    accentColor: '#2563EB',
    sourceSector: 'saas_startup',
    targetSector: 'game_studio',
    sourceMinLevel: 2,
    targetMinLevel: 1,
    activationCost: '40000.00',
    effectsSummary: [
      {
        sectorId: 'saas_startup',
        summaryKey: 'businesses.ecosystem.links.saas_game_backend.effectSource',
      },
      {
        sectorId: 'game_studio',
        summaryKey: 'businesses.ecosystem.links.saas_game_backend.effectTarget',
      },
    ],
    sectorModifiers: {
      saas_startup: {
        expenseReductionRatio: 0.18,
      },
      game_studio: {
        revenueBonusRatio: 0.15,
        gameScoreBonus: 0.3,
      },
    },
  },
  {
    id: 'coffee_esports_arenas',
    nameKey: 'businesses.ecosystem.links.coffee_esports_arenas.name',
    descriptionKey: 'businesses.ecosystem.links.coffee_esports_arenas.description',
    accentColor: '#B45309',
    sourceSector: 'coffee_chain',
    targetSector: 'esports_club',
    sourceMinLevel: 3,
    targetMinLevel: 1,
    activationCost: '18000.00',
    effectsSummary: [
      {
        sectorId: 'coffee_chain',
        summaryKey: 'businesses.ecosystem.links.coffee_esports_arenas.effectSource',
      },
      {
        sectorId: 'esports_club',
        summaryKey: 'businesses.ecosystem.links.coffee_esports_arenas.effectTarget',
      },
    ],
    sectorModifiers: {
      coffee_chain: {
        revenueBonusRatio: 0.18,
      },
      esports_club: {
        expenseReductionRatio: 0.15,
        revenueBonusRatio: 0.12,
      },
    },
  },
  {
    id: 'ev_saas_telemetry',
    nameKey: 'businesses.ecosystem.links.ev_saas_telemetry.name',
    descriptionKey: 'businesses.ecosystem.links.ev_saas_telemetry.description',
    accentColor: '#059669',
    sourceSector: 'ev_automaker',
    targetSector: 'saas_startup',
    sourceMinLevel: 2,
    targetMinLevel: 2,
    activationCost: '120000.00',
    effectsSummary: [
      {
        sectorId: 'ev_automaker',
        summaryKey: 'businesses.ecosystem.links.ev_saas_telemetry.effectSource',
      },
      {
        sectorId: 'saas_startup',
        summaryKey: 'businesses.ecosystem.links.ev_saas_telemetry.effectTarget',
      },
    ],
    sectorModifiers: {
      ev_automaker: {
        expenseReductionRatio: 0.10,
        revenueBonusRatio: 0.08,
      },
      saas_startup: {
        saasGrowthMultBonus: 0.25,
        revenueBonusRatio: 0.10,
      },
    },
  },
  {
    id: 'coffee_ev_commuter_hub',
    nameKey: 'businesses.ecosystem.links.coffee_ev_commuter_hub.name',
    descriptionKey: 'businesses.ecosystem.links.coffee_ev_commuter_hub.description',
    accentColor: '#0D9488',
    sourceSector: 'coffee_chain',
    targetSector: 'ev_automaker',
    sourceMinLevel: 4,
    targetMinLevel: 2,
    activationCost: '65000.00',
    effectsSummary: [
      {
        sectorId: 'coffee_chain',
        summaryKey: 'businesses.ecosystem.links.coffee_ev_commuter_hub.effectSource',
      },
      {
        sectorId: 'ev_automaker',
        summaryKey: 'businesses.ecosystem.links.coffee_ev_commuter_hub.effectTarget',
      },
    ],
    sectorModifiers: {
      coffee_chain: {
        expenseReductionRatio: 0.20,
        revenueBonusRatio: 0.20,
      },
      ev_automaker: {
        revenueBonusRatio: 0.10,
      },
    },
  },
  {
    id: 'auction_ev_heritage',
    nameKey: 'businesses.ecosystem.links.auction_ev_heritage.name',
    descriptionKey: 'businesses.ecosystem.links.auction_ev_heritage.description',
    accentColor: '#B45309',
    sourceSector: 'auction_house',
    targetSector: 'ev_automaker',
    sourceMinLevel: 2,
    targetMinLevel: 2,
    activationCost: '75000.00',
    effectsSummary: [
      {
        sectorId: 'auction_house',
        summaryKey: 'businesses.ecosystem.links.auction_ev_heritage.effectSource',
      },
      {
        sectorId: 'ev_automaker',
        summaryKey: 'businesses.ecosystem.links.auction_ev_heritage.effectTarget',
      },
    ],
    sectorModifiers: {
      auction_house: {
        auctionHouseSaleBonus: 0.14,
        expenseReductionRatio: 0.12,
      },
      ev_automaker: {
        revenueBonusRatio: 0.08,
      },
    },
  },
  {
    id: 'auction_coffee_lounge',
    nameKey: 'businesses.ecosystem.links.auction_coffee_lounge.name',
    descriptionKey: 'businesses.ecosystem.links.auction_coffee_lounge.description',
    accentColor: '#92400E',
    sourceSector: 'auction_house',
    targetSector: 'coffee_chain',
    sourceMinLevel: 1,
    targetMinLevel: 2,
    activationCost: '15000.00',
    effectsSummary: [
      {
        sectorId: 'auction_house',
        summaryKey: 'businesses.ecosystem.links.auction_coffee_lounge.effectSource',
      },
      {
        sectorId: 'coffee_chain',
        summaryKey: 'businesses.ecosystem.links.auction_coffee_lounge.effectTarget',
      },
    ],
    sectorModifiers: {
      auction_house: {
        auctionHouseSaleBonus: 0.08,
        revenueBonusRatio: 0.10,
      },
      coffee_chain: {
        revenueBonusRatio: 0.14,
      },
    },
  },
  {
    id: 'ai_neobank_risk',
    nameKey: 'businesses.ecosystem.links.ai_neobank_risk.name',
    descriptionKey: 'businesses.ecosystem.links.ai_neobank_risk.description',
    accentColor: '#4F46E5',
    sourceSector: 'ai_lab',
    targetSector: 'neobank',
    sourceMinLevel: 1,
    targetMinLevel: 2,
    activationCost: '500000.00',
    effectsSummary: [
      {
        sectorId: 'ai_lab',
        summaryKey: 'businesses.ecosystem.links.ai_neobank_risk.effectSource',
      },
      {
        sectorId: 'neobank',
        summaryKey: 'businesses.ecosystem.links.ai_neobank_risk.effectTarget',
      },
    ],
    sectorModifiers: {
      ai_lab: {
        revenueBonusRatio: 0.10,
      },
      neobank: {
        expenseReductionRatio: 0.10,
        revenueBonusRatio: 0.08,
      },
    },
  },
  {
    id: 'fashion_airline_dutyfree',
    nameKey: 'businesses.ecosystem.links.fashion_airline_dutyfree.name',
    descriptionKey: 'businesses.ecosystem.links.fashion_airline_dutyfree.description',
    accentColor: '#DB2777',
    sourceSector: 'fashion_house',
    targetSector: 'global_airline',
    sourceMinLevel: 1,
    targetMinLevel: 2,
    activationCost: '400000.00',
    effectsSummary: [
      {
        sectorId: 'fashion_house',
        summaryKey: 'businesses.ecosystem.links.fashion_airline_dutyfree.effectSource',
      },
      {
        sectorId: 'global_airline',
        summaryKey: 'businesses.ecosystem.links.fashion_airline_dutyfree.effectTarget',
      },
    ],
    sectorModifiers: {
      fashion_house: {
        revenueBonusRatio: 0.10,
      },
      global_airline: {
        expenseReductionRatio: 0.08,
        revenueBonusRatio: 0.08,
      },
    },
  },
] as const;

export function findNonDestructiveHoldingBlueprint(
  blueprintId: HoldingFocusId | string,
): HoldingBlueprintSpec | undefined {
  return NON_DESTRUCTIVE_HOLDING_BLUEPRINTS.find((b) => b.id === blueprintId);
}

export function findEcosystemLinkBlueprint(
  blueprintId: string,
): EcosystemLinkBlueprintSpec | undefined {
  return ECOSYSTEM_LINK_BLUEPRINTS.find((l) => l.id === blueprintId);
}
