import type { MoneyString } from './money';
import type { SeededRngState } from './prng';

export const SAVE_SCHEMA_VERSION = 1 as const;

export type TimestampMs = number;

export type SectorId =
  | 'restaurant'
  | 'supermarket'
  | 'ecommerce'
  | 'transport'
  | 'construction'
  | 'real_estate'
  | 'banking'
  | 'investment_fund'
  | 'insurance'
  | 'hospitality'
  | 'airline'
  | 'game_studio'
  | 'saas'
  | 'ai_lab'
  | 'social_network'
  | 'marketing_agency'
  | 'automotive'
  | 'energy'
  | 'sports_club'
  | 'logistics'
  | 'tech_hardware';

export type GrowthStrategy = 'conservative' | 'balanced' | 'aggressive';

export interface BusinessEntity {
  readonly id: string;
  readonly name: string;
  readonly sectorId: SectorId;
  readonly level: number;
  readonly employees: number;
  readonly initialCapital: MoneyString;
  readonly baseHourlyRevenue: MoneyString;
  readonly baseHourlyExpense: MoneyString;
  readonly reputation: number; // 0..100
  readonly marketShare: number; // 0..1
  readonly debt: MoneyString;
  readonly valuation: MoneyString;
  readonly strategy: GrowthStrategy;
  readonly createdAtMs: TimestampMs;
}

export type EconomicCyclePhase = 'expansion' | 'peak' | 'contraction' | 'recovery';

export interface MarketEvent {
  readonly id: string;
  readonly titleKey: string;
  readonly summaryKey: string;
  readonly affectedSectors: readonly SectorId[];
  readonly revenueMultiplier: number;
  readonly expenseMultiplier: number;
  readonly startsAtMs: TimestampMs;
  readonly endsAtMs: TimestampMs;
}

export interface EconomySnapshot {
  readonly cyclePhase: EconomicCyclePhase;
  readonly inflationRateAnnual: number;
  readonly interestRateAnnual: number;
  readonly laborCostIndex: number;
  readonly sectorMultipliers: Partial<Record<SectorId, number>>;
  readonly activeEvents: readonly MarketEvent[];
  readonly lastUpdatedAtMs: TimestampMs;
}

export type TransactionType =
  | 'tap_income'
  | 'business_purchase'
  | 'business_upgrade'
  | 'offline_income'
  | 'passive_settlement'
  | 'ad_reward'
  | 'investment_trade'
  | 'luxury_purchase';

export interface TransactionRecord {
  readonly id: string;
  readonly type: TransactionType;
  readonly amount: MoneyString;
  readonly balanceAfter: MoneyString;
  readonly referenceId?: string;
  readonly createdAtMs: TimestampMs;
}

export interface PlayerProfile {
  readonly id: string;
  readonly bossName: string;
  readonly balance: MoneyString;
  readonly totalEarnedLifetime: MoneyString;
  readonly totalTaps: number;
  readonly baseTapReward: MoneyString;
  readonly claimedRewardIds: readonly string[];
}

export interface GameState {
  readonly schemaVersion: number;
  readonly profile: PlayerProfile;
  readonly businesses: readonly BusinessEntity[];
  readonly economy: EconomySnapshot;
  readonly rng: SeededRngState;
  readonly lastTickAtMs: TimestampMs;
  readonly lastSavedAtMs: TimestampMs;
}
