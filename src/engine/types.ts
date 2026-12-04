import type { MoneyString } from './money';
import type { DomainRngStreams, SeededRngState } from './prng';

export const SAVE_SCHEMA_VERSION = 5 as const;

export type TimestampMs = number;

export type SectorId =
  | 'coffee_chain'
  | 'game_studio'
  | 'saas_startup'
  | 'ev_automaker'
  | 'esports_club'
  | 'entertainment_holding'
  | 'tech_holding'
  | 'mobility_holding';

export type GrowthStrategy = 'conservative' | 'balanced' | 'aggressive';
export type FacilityId = 'garage' | 'hangar' | 'harbor';
export type VehicleCategory = 'car' | 'aircraft' | 'yacht';
export type BankCardId = 'base' | 'silver' | 'gold' | 'platinum' | 'diamond';

export type CoffeeMenuItemId = 'pastries' | 'cold_brew' | 'specialty_roast';

export interface CoffeeChainState {
  readonly branches: number;
  readonly baristas: number;
  readonly unlockedMenuItems: readonly CoffeeMenuItemId[];
  readonly reputation: number; // 0..100
}

export type GameGenreId = 'rpg' | 'survival' | 'shooter' | 'city_builder' | 'racing';
export type GameScopeId = 'indie' | 'aa' | 'aaa';
export type GameFocusId = 'gameplay' | 'graphics' | 'story';

export interface ActiveGameDev {
  readonly title: string;
  readonly genre: GameGenreId;
  readonly scope: GameScopeId;
  readonly focus: GameFocusId;
  readonly startedAtMs: TimestampMs;
  readonly endsAtMs: TimestampMs;
}

export interface PublishedGame {
  readonly id: string;
  readonly title: string;
  readonly genre: GameGenreId;
  readonly scope: GameScopeId;
  readonly score: number;
  readonly copiesSold: number;
  readonly hourlyRoyalty: MoneyString;
  readonly releasedAtMs: TimestampMs;
}

export interface GameStudioState {
  readonly developers: number;
  readonly artists: number;
  readonly engineLevel: number;
  readonly activeProject: ActiveGameDev | null;
  readonly publishedGames: readonly PublishedGame[];
  readonly fanbase: number;
}

export type SaasPlanTier = 'starter' | 'pro' | 'enterprise';

export interface SaasStartupState {
  readonly productQuality: number; // 0..100
  readonly serverRacks: number;
  readonly engineers: number;
  readonly subscribers: number;
  readonly planTier: SaasPlanTier;
}

export type EvModelId = 'ev_compact' | 'ev_suv' | 'ev_gt' | 'ev_hyper';

export interface EvAutomakerState {
  readonly factoryLines: number;
  readonly batteryRdLevel: number;
  readonly unlockedModels: readonly EvModelId[];
  readonly activeModelId: EvModelId;
  readonly totalUnitsProduced: number;
}

export type EsportsPlayerTier = 'rookie' | 'star' | 'champion';
export type EsportsTournamentId =
  | 'city_open'
  | 'continental_split'
  | 'global_masters'
  | 'world_championship';

export interface EsportsRosterPlayer {
  readonly id: string;
  readonly handle: string;
  readonly tier: EsportsPlayerTier;
  readonly skill: number;
  readonly hourlySalary: MoneyString;
}

export interface ActiveEsportsTournament {
  readonly tournamentId: EsportsTournamentId;
  readonly startedAtMs: TimestampMs;
  readonly endsAtMs: TimestampMs;
}

export interface EsportsTournamentResult {
  readonly tournamentId: EsportsTournamentId;
  readonly placement: 1 | 2 | 3;
  readonly prizeMoney: MoneyString;
  readonly fansGained: number;
  readonly completedAtMs: TimestampMs;
}

export interface EsportsClubState {
  readonly arenaLevel: number;
  readonly roster: readonly EsportsRosterPlayer[];
  readonly fans: number;
  readonly trophies: number;
  readonly activeTournament: ActiveEsportsTournament | null;
  readonly lastResult: EsportsTournamentResult | null;
}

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
  readonly coffeeState?: CoffeeChainState;
  readonly gameStudioState?: GameStudioState;
  readonly saasState?: SaasStartupState;
  readonly evState?: EvAutomakerState;
  readonly esportsState?: EsportsClubState;
  readonly mergerId?: string;
  readonly mergerStage?: number;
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
  readonly commodities: Readonly<Record<VaultAssetId, MarketAssetPriceState>>;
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
  | 'business_sale'
  | 'business_merger'
  | 'coffee_action'
  | 'game_studio_dev'
  | 'game_studio_release'
  | 'saas_action'
  | 'ev_action'
  | 'esports_action'
  | 'esports_prize'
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
  | 'luxury_purchase'
  | 'crisis_decision'
  | 'residence_purchase'
  | 'residence_upgrade'
  | 'vault_buy'
  | 'vault_sell'
  | 'vault_expand';

export interface NewsFeedItem {
  readonly id: string;
  readonly category: 'cycle' | 'event' | 'crisis';
  readonly titleKey: string;
  readonly summaryKey: string;
  readonly createdAtMs: TimestampMs;
  readonly impactTone: 'positive' | 'negative' | 'neutral';
}

export type CrisisOptionId = 'option_a' | 'option_b';

export interface ExecutiveCrisisState {
  readonly id: string;
  readonly templateId: string;
  readonly titleKey: string;
  readonly summaryKey: string;
  readonly optionACost: MoneyString;
  readonly optionBCost: MoneyString;
  readonly createdAtMs: TimestampMs;
}

export type EstateId =
  | 'penthouse_suite'
  | 'cliffside_villa'
  | 'chateau_estate'
  | 'private_citadel';

export type VaultAssetId = 'gold' | 'silver' | 'diamond';

export type LegacyVaultAssetId = 'gold_bar' | 'platinum_ingot' | 'diamond_case';

export type VaultExpansionPackageId = 'small' | 'medium' | 'large';

export interface VaultChamberState {
  readonly ownedUnits: number;
  readonly capacityUnits: number;
  readonly expansionTier: number;
  readonly totalCostBasis: MoneyString;
}

export interface ResidenceState {
  readonly estateId: EstateId | null;
  readonly securityLevel: number;
  readonly chambers: Readonly<Record<VaultAssetId, VaultChamberState>>;
}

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
  /** Monotonic transaction sequence counter decoupled from simulation PRNGs. */
  readonly nextTxSeq: number;
}

export interface ClockMeta {
  readonly maxObservedWallClockMs: TimestampMs;
  readonly totalClockRollbacks: number;
  readonly lastRollbackAtMs: TimestampMs | null;
  readonly lastRollbackDeltaMs: number;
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
  readonly newsFeed: readonly NewsFeedItem[];
  readonly pendingCrisis: ExecutiveCrisisState | null;
  readonly lastEventSpawnAtMs: TimestampMs;
  readonly lastCrisisAtMs: TimestampMs;
  readonly residence: ResidenceState;
  /** Legacy/gameplay-mirrored PRNG state preserved for compatibility. */
  readonly rng: SeededRngState;
  /** Domain-isolated PRNG streams for market, macro economy, and gameplay actions. */
  readonly rngStreams: DomainRngStreams;
  /** Monotonic wall-clock telemetry preventing duplicate offline payouts on clock rollback. */
  readonly clockMeta: ClockMeta;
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
  | 'slots_full'
  | 'facility_required'
  | 'already_owned'
  | 'project_in_progress'
  | 'project_already_active'
  | 'project_not_ready'
  | 'requirements_not_met'
  | 'requirement_not_met'
  | 'invalid_action'
  | 'item_not_found'
  | 'insufficient_shares'
  | 'invalid_input';

export type EngineResult<T> =
  | ({ readonly ok: true; readonly state: GameState } & T)
  | { readonly ok: false; readonly reason: EngineFailureReason; readonly state: GameState };
