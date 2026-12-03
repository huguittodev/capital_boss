import type { MoneyString } from './money';
import type { SeededRngState } from './prng';

export const SAVE_SCHEMA_VERSION = 3 as const;

export type TimestampMs = number;

export type SectorId =
  | 'shop'
  | 'taxi'
  | 'it_company'
  | 'charter_airline'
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
export type FacilityId = 'garage' | 'hangar' | 'harbor';
export type VehicleCategory = 'car' | 'aircraft' | 'yacht';
export type BankCardId = 'base' | 'silver' | 'gold' | 'platinum' | 'diamond';

export interface TaxiCarInstance {
  readonly id: string;
  readonly modelId: string;
}

export interface TaxiBusinessState {
  readonly fleetSlots: number;
  readonly cars: readonly TaxiCarInstance[];
  readonly fareMode: 'economy' | 'standard' | 'premium';
}

export interface ItActiveProject {
  readonly projectId: string;
  readonly startedAtMs: TimestampMs;
  readonly endsAtMs: TimestampMs;
}

export interface ItBusinessState {
  readonly developers: number;
  readonly designers: number;
  readonly activeProject: ItActiveProject | null;
  readonly completedProjectsCount: number;
}

export interface BusinessEntity {
  readonly id: string;
  readonly name: string;
  readonly sectorId: SectorId;
  readonly subtypeId?: string;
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
  readonly shopPricingMode?: 'low' | 'balanced' | 'high';
  readonly taxiState?: TaxiBusinessState;
  readonly itState?: ItBusinessState;
  readonly createdAtMs: TimestampMs;
}

export interface OwnedItemRecord {
  readonly id: string;
  readonly itemId: string;
  readonly category: VehicleCategory;
  readonly purchasePrice: MoneyString;
  readonly purchasedAtMs: TimestampMs;
}

export interface MarketAssetPriceState {
  readonly currentPrice: MoneyString;
  readonly previousPrice: MoneyString;
  readonly history: readonly MoneyString[];
}

export interface MarketState {
  readonly stocks: Readonly<Record<string, MarketAssetPriceState>>;
  readonly crypto: Readonly<Record<string, MarketAssetPriceState>>;
  readonly lastUpdatedAtMs: TimestampMs;
}

export interface StockHolding {
  readonly stockId: string;
  readonly shares: number;
  readonly averageBuyPrice: MoneyString;
}

export interface OwnedProperty {
  readonly propertyId: string;
  readonly upgradeLevel: number;
  readonly investedTotal: MoneyString;
  readonly purchasedAtMs: TimestampMs;
}

export interface CryptoHolding {
  readonly cryptoId: string;
  /** Decimal quantity up to 8 decimal places. */
  readonly quantity: string;
  readonly totalCostBasis: MoneyString;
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
  | 'tap_upgrade'
  | 'business_purchase'
  | 'business_upgrade'
  | 'it_project_payout'
  | 'item_purchase'
  | 'item_sale'
  | 'facility_purchase'
  | 'collection_purchase'
  | 'stock_buy'
  | 'stock_sell'
  | 'property_buy'
  | 'property_upgrade'
  | 'property_sell'
  | 'crypto_buy'
  | 'crypto_sell'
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
  readonly tapLevel: number;
  readonly baseTapReward: MoneyString;
  /** High-precision sub-cent carry string preserved between analytical ticks. */
  readonly accruedFraction: string;
  readonly claimedRewardIds: readonly string[];
}

export interface GameState {
  readonly schemaVersion: number;
  readonly profile: PlayerProfile;
  readonly businesses: readonly BusinessEntity[];
  readonly ownedFacilities: readonly FacilityId[];
  readonly ownedItems: readonly OwnedItemRecord[];
  readonly ownedCollectionIds: readonly string[];
  readonly selectedCardId: BankCardId;
  readonly market: MarketState;
  readonly stockHoldings: readonly StockHolding[];
  readonly ownedProperties: readonly OwnedProperty[];
  readonly cryptoHoldings: readonly CryptoHolding[];
  readonly economy: EconomySnapshot;
  readonly rng: SeededRngState;
  readonly lastTickAtMs: TimestampMs;
  readonly lastSavedAtMs: TimestampMs;
}

export interface OfflineSettlementSummary {
  readonly elapsedMs: number;
  readonly cappedElapsedMs: number;
  readonly wasCapped: boolean;
  readonly earned: MoneyString;
  readonly settledAtMs: TimestampMs;
}

export type EngineFailureReason =
  | 'insufficient_funds'
  | 'unknown_sector'
  | 'business_not_found'
  | 'max_level_reached'
  | 'max_slots_reached'
  | 'facility_required'
  | 'already_owned'
  | 'project_in_progress'
  | 'project_not_ready'
  | 'requirements_not_met'
  | 'item_not_found'
  | 'insufficient_shares'
  | 'invalid_input';

export type EngineResult<T> =
  | ({ readonly ok: true; readonly state: GameState } & T)
  | { readonly ok: false; readonly reason: EngineFailureReason; readonly state: GameState };
