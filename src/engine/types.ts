import type { MoneyString } from './money';
import type { DomainRngStreams, SeededRngState } from './prng';

export const SAVE_SCHEMA_VERSION = 17 as const;

export type EmpireRankId =
  | 'entrepreneur'
  | 'businessman'
  | 'investor'
  | 'tycoon'
  | 'capital_boss';

export type HoldingFocusId =
  | 'entertainment_group'
  | 'tech_conglomerate'
  | 'mobility_alliance'
  | 'diversified_holding';

export interface EmpireProgressionState {
  readonly unlockedRankId: EmpireRankId;
  readonly unlockedAtMs: TimestampMs;
  /** Ensures pre-v7 saves never lose existing slots or active companies. */
  readonly preservedSlotCapacity: number;
}

export interface HoldingEntity {
  readonly id: string;
  readonly name: string;
  readonly blueprintId: HoldingFocusId;
  readonly memberBusinessIds: readonly string[];
  readonly tier: number;
  readonly headquartersInvestment: MoneyString;
  readonly createdAtMs: TimestampMs;
}

export interface EcosystemLinkInstance {
  readonly id: string;
  readonly blueprintId: string;
  readonly sourceBusinessId: string;
  readonly targetBusinessId: string;
  readonly createdAtMs: TimestampMs;
}

export type TimestampMs = number;

export type SectorId =
  | 'street_stand'
  | 'coffee_chain'
  | 'game_studio'
  | 'saas_startup'
  | 'ev_automaker'
  | 'esports_club'
  | 'auction_house'
  | 'global_airline'
  | 'neobank'
  | 'property_developer'
  | 'fashion_house'
  | 'ai_lab'
  | 'entertainment_holding'
  | 'tech_holding'
  | 'mobility_holding';

export type GrowthStrategy = 'conservative' | 'balanced' | 'aggressive';
export type FacilityId = 'garage' | 'hangar' | 'harbor';
export type VehicleCategory = 'car' | 'aircraft' | 'yacht';
export type BankCardId =
  | 'base'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'obsidian_apex'
  | 'gilded_gavel'
  | 'bullion_noir'
  | 'crimson_executive'
  | 'royal_amethyst'
  | 'aurora_obsidian';

export type StreetStandUpgradeId = 'beverages' | 'artisan_menu' | 'prime_corner';

export interface StreetStandState {
  readonly stands: number;
  readonly clerks: number;
  readonly unlockedUpgrades: readonly StreetStandUpgradeId[];
  readonly reputation: number; // 0..100
}

export type CoffeeMenuItemId = 'pastries' | 'cold_brew' | 'specialty_roast';

export interface CoffeeChainState {
  readonly branches: number;
  readonly baristas: number;
  readonly unlockedMenuItems: readonly CoffeeMenuItemId[];
  readonly reputation: number; // 0..100
  readonly franchiseLevel?: number; // 0..5
}

export type GameGenreId = 'rpg' | 'survival' | 'shooter' | 'city_builder' | 'racing';
export type GameThemeId =
  | 'classic'
  | 'three_kingdoms'
  | 'han_dynasty'
  | 'tang_dynasty'
  | 'song_dynasty'
  | 'ming_dynasty'
  | 'qing_dynasty';
export type GameScopeId = 'indie' | 'aa' | 'aaa' | 'mega';
export type GameFocusId = 'gameplay' | 'graphics' | 'story';
export type GameLifecyclePhase = 'peak' | 'maturity' | 'catalog' | 'legacy_archived';
export type GameStudioModelVersion = 'legacy' | 'g4';
export type GameCreativeFitTier = 'strong' | 'promising' | 'experimental';
export type GameAudienceInterestLevel = 'fresh' | 'strong' | 'saturated';
export type GamePlaytestChoiceId = 'polish_craft' | 'launch_teaser' | 'stay_on_schedule';
export type GameCommercialTier =
  | 'disappointment'
  | 'modest'
  | 'successful'
  | 'major_hit'
  | 'blockbuster';
export type GameReviewReasonCode =
  | 'strong_fit'
  | 'promising_fit'
  | 'experimental_bet'
  | 'trend_momentum'
  | 'trend_protected'
  | 'playtest_polish'
  | 'playtest_teaser'
  | 'genre_mastery'
  | 'market_saturation'
  | 'sequel_hype'
  | 'sequel_expectations'
  | 'sequel_rushed'
  | 'engine_craft';
export type GamePostLaunchAdviceTier =
  | 'good_opportunity'
  | 'limited_potential'
  | 'low_benefit'
  | 'unavailable';

export interface GameRecentReleaseEntry {
  readonly genre: GameGenreId;
  readonly focus: GameFocusId;
  readonly scope: GameScopeId;
  readonly releasedAtMs: TimestampMs;
}

export interface GameStudioLifetimeStats {
  readonly totalGamesPublished: number;
  readonly lifetimeRevenueGross: MoneyString;
  readonly bestScore: number;
  readonly bestGameTitle: string | null;
  readonly topGrossTitle: string | null;
  readonly topGrossRevenue: MoneyString;
}

export interface GameCriticReview {
  readonly id: string;
  readonly outletKey: string;
  readonly score: number;
  readonly quoteKey: string;
  readonly revealsAtMs: TimestampMs;
  readonly facetKey?: string;
}

export interface ActiveGameDev {
  readonly id?: string;
  readonly title: string;
  readonly genre: GameGenreId;
  readonly themeId?: GameThemeId;
  readonly scope: GameScopeId;
  readonly focus: GameFocusId;
  readonly franchiseId?: string | null;
  readonly installmentNumber?: number;
  readonly startedAtMs: TimestampMs;
  readonly endsAtMs: TimestampMs;
  readonly modelVersion?: GameStudioModelVersion;
  readonly projectSeed?: number;
  readonly budgetPaid?: MoneyString;
  readonly committedTrendingGenre?: GameGenreId;
  readonly playtestWindowStartMs?: TimestampMs;
  readonly playtestChoice?: GamePlaytestChoiceId | null;
  readonly playtestResolvedAtMs?: TimestampMs | null;
}

export interface PublishedGame {
  readonly id: string;
  readonly title: string;
  readonly genre: GameGenreId;
  readonly themeId?: GameThemeId;
  readonly scope: GameScopeId;
  readonly focus: GameFocusId;
  readonly score: number;
  readonly copiesSold: number;
  readonly hourlyRoyalty: MoneyString;
  readonly peakHourlyRoyalty: MoneyString;
  readonly lifecyclePhase: GameLifecyclePhase;
  readonly reviews: readonly GameCriticReview[];
  readonly patchedAtMs: TimestampMs | null;
  readonly boostStartedAtMs: TimestampMs | null;
  readonly boostEndsAtMs: TimestampMs | null;
  readonly dlcReleasedAtMs: TimestampMs | null;
  readonly franchiseId: string | null;
  readonly franchiseName: string | null;
  readonly installmentNumber: number;
  readonly totalRevenueEarned: MoneyString;
  readonly launchPayout?: MoneyString;
  readonly revenueCarry: string;
  readonly salesCurveHistory: readonly MoneyString[];
  readonly releasedAtMs: TimestampMs;
  readonly archivedAtMs: TimestampMs | null;
  readonly wasTrendingLaunch?: boolean;
  readonly modelVersion?: GameStudioModelVersion;
  readonly originalScore?: number;
  readonly postPatchScoreDelta?: number;
  readonly patchRoyaltyMultApplied?: string;
  readonly marketingCampaignsUsed?: number;
  readonly marketingCooldownEndsAtMs?: TimestampMs | null;
  readonly dlcLaunchPayout?: MoneyString;
  readonly dlcDemandMultApplied?: string;
  readonly budgetPaid?: MoneyString;
  readonly commercialTier?: GameCommercialTier;
  readonly reviewReasons?: readonly GameReviewReasonCode[];
  readonly playtestChoice?: GamePlaytestChoiceId | null;
}

export interface GameHistorySummaryRecord {
  readonly id: string;
  readonly title: string;
  readonly genre: GameGenreId;
  readonly themeId?: GameThemeId;
  readonly scope: GameScopeId;
  readonly releasedAtMs: TimestampMs;
  readonly score: number;
  readonly copiesSold: number;
  readonly totalRevenueEarned: MoneyString;
  readonly franchiseName: string | null;
  readonly launchPayout?: MoneyString;
  readonly dlcLaunchPayout?: MoneyString;
  readonly commercialTier?: GameCommercialTier;
  readonly modelVersion?: GameStudioModelVersion;
}

export interface FranchiseRecord {
  readonly id: string;
  readonly name: string;
  readonly genre: GameGenreId;
  readonly themeId?: GameThemeId;
  readonly installments: number;
  readonly reputationLevel: number; // 1..5
  readonly totalCopiesSold: number;
  readonly totalRevenueEarned: MoneyString;
  readonly lastReleasedAtMs: TimestampMs;
}

export interface GameStudioOfflineDigest {
  readonly settledAtMs: TimestampMs;
  readonly reviewsRevealedCount: number;
  readonly copiesSoldDelta: number;
  readonly fansGainedDelta?: number;
  readonly catalogRevenueEarned: MoneyString;
  readonly retiredGameTitles: readonly string[];
}

export interface GameStudioState {
  readonly developers: number;
  readonly artists: number;
  readonly engineLevel: number;
  readonly activeProject: ActiveGameDev | null;
  readonly publishedGames: readonly PublishedGame[];
  readonly archivedGames: readonly PublishedGame[];
  readonly compactHistory: readonly GameHistorySummaryRecord[];
  readonly franchises: readonly FranchiseRecord[];
  readonly lastOfflineDigest: GameStudioOfflineDigest | null;
  readonly fanbase: number;
  readonly genreMastery?: Readonly<Partial<Record<GameGenreId, number>>>;
  readonly recentReleases?: readonly GameRecentReleaseEntry[];
  readonly totalProjectsStarted?: number;
  readonly lifetimeStats?: GameStudioLifetimeStats;
}

export type SaasPlanTier = 'starter' | 'pro' | 'enterprise';

export type SaasModuleId =
  | 'enterprise_sso'
  | 'public_api'
  | 'ai_copilot'
  | 'mobile_sdk'
  | 'iso_cloud_shield'
  | 'multi_region';

export type SaasSprintKind =
  | 'ram_cache_tuning'
  | 'latency_spike'
  | 'onboarding_ab_test'
  | 'b2b_enterprise_demo';

export type SaasSprintCategory = 'incident' | 'growth' | 'sales';

export interface SaasSprintTicket {
  readonly id: string;
  readonly kind: SaasSprintKind;
  readonly category: SaasSprintCategory;
  readonly createdAtMs: TimestampMs;
  readonly expiresAtMs: TimestampMs;
}

export type SaasB2bContractId = 'mid_market_sla' | 'fintech_api_sla' | 'global_enterprise_sla';

export interface SaasActiveContract {
  readonly id: string;
  readonly contractId: SaasB2bContractId;
  readonly hourlyPayout: MoneyString;
  readonly startedAtMs: TimestampMs;
  readonly endsAtMs: TimestampMs;
}

export type SaasCeoStrategyId =
  | 'aggressive_growth'
  | 'profit_maximization'
  | 'cost_reduction'
  | 'stability'
  | 'innovation';

export type SaasExecutiveRole = 'cto' | 'salesDirector' | 'ceo';

export interface SaasExecutivesState {
  readonly ctoHired: boolean;
  readonly salesDirectorHired: boolean;
  readonly ceoHired: boolean;
  readonly ceoStrategy: SaasCeoStrategyId;
  readonly ceoHourlyBudgetCap: MoneyString;
  readonly ceoSpentThisHour: MoneyString;
  readonly ceoBudgetWindowStartMs: TimestampMs;
}

export interface SaasStartupState {
  readonly productQuality: number; // 0..100
  readonly serverRacks: number;
  readonly engineers: number;
  readonly subscribers: number;
  readonly planTier: SaasPlanTier;
  readonly uptimePct: number; // 75..100
  readonly churnPct: number; // 0.5..6.0
  readonly unlockedModules: readonly SaasModuleId[];
  readonly activeSprints: readonly SaasSprintTicket[];
  readonly b2bContracts: readonly SaasActiveContract[];
  readonly executives: SaasExecutivesState;
  readonly lastLiveOpsTickAtMs: TimestampMs;
  readonly lastSprintSpawnAtMs: TimestampMs;
}

export type EvModelId = 'ev_compact' | 'ev_suv' | 'ev_gt' | 'ev_hyper';
export type EvPricingModeId = 'volume' | 'balanced' | 'luxury';

export interface EvAutomakerState {
  readonly factoryLines: number;
  readonly batteryRdLevel: number;
  readonly unlockedModels: readonly EvModelId[];
  readonly activeModelId: EvModelId;
  readonly totalUnitsProduced: number;
  readonly pricingMode?: EvPricingModeId;
  readonly chargerNetworkLevel?: number; // 0..5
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

export type AuctionCategoryId =
  | 'electronics'
  | 'mobility'
  | 'vehicles'
  | 'watches_jewelry'
  | 'fine_art'
  | 'classic_luxury';

export type AuctionRarityId = 'common' | 'uncommon' | 'rare' | 'legendary';
export type AuctionDemandLevel = 'low' | 'normal' | 'hot';
export type AuctionPartKey = 'structure' | 'cosmetics' | 'provenance';
export type AuctionClueId =
  | 'estate_rush'
  | 'barn_find'
  | 'missing_papers'
  | 'collector_gem'
  | 'cosmetic_wear'
  | 'structural_fault';

export interface AuctionPartState {
  readonly key: AuctionPartKey;
  readonly condition: number; // 0..100
  readonly impactWeight: number;
  readonly restored: boolean;
}

export type AuctionAppraisalVerdict = 'overpriced' | 'fair' | 'good_value' | 'hidden_gem';

export interface AuctionLotOffer {
  readonly id: string;
  readonly templateId: string;
  readonly nameKey: string;
  readonly category: AuctionCategoryId;
  readonly rarity: AuctionRarityId;
  readonly estimatedMin: MoneyString;
  readonly estimatedMax: MoneyString;
  readonly trueBaseValue: MoneyString;
  readonly askingPrice: MoneyString;
  readonly minAcceptablePrice: MoneyString;
  readonly walkawayPrice?: MoneyString;
  readonly inspectionCost: MoneyString;
  readonly inspected: boolean;
  readonly clueId: AuctionClueId;
  readonly demandLevel: AuctionDemandLevel;
  readonly parts: readonly AuctionPartState[];
  readonly negotiationStatus: 'open' | 'countered' | 'walked_away';
  readonly attemptsUsed: number;
  readonly maxAttempts: number;
  readonly lastBidPrice?: MoneyString;
  readonly counterPrice?: MoneyString;
  readonly canCollect: boolean;
}

export interface AuctionOwnedLot {
  readonly id: string;
  readonly templateId: string;
  readonly nameKey: string;
  readonly category: AuctionCategoryId;
  readonly rarity: AuctionRarityId;
  readonly purchasePrice: MoneyString;
  readonly restorationSpent: MoneyString;
  readonly inspectionSpent?: MoneyString;
  readonly trueBaseValue: MoneyString;
  readonly demandLevel: AuctionDemandLevel;
  readonly clueId: AuctionClueId;
  readonly inspected: boolean;
  readonly parts: readonly AuctionPartState[];
  readonly canCollect: boolean;
  readonly status: 'workshop' | 'listed';
  readonly listingStartedAtMs?: TimestampMs;
  readonly listingEndsAtMs?: TimestampMs;
  readonly listedEstimatePrice?: MoneyString;
  readonly listedGrossPrice?: MoneyString;
  readonly listedCommissionFee?: MoneyString;
  readonly acquiredAtMs: TimestampMs;
}

export interface AuctionHistoryEntry {
  readonly id: string;
  readonly nameKey: string;
  readonly category: AuctionCategoryId;
  readonly rarity: AuctionRarityId;
  readonly outcome: 'sold' | 'collected';
  readonly totalCost: MoneyString;
  readonly inspectionCost?: MoneyString;
  readonly grossSalePrice?: MoneyString;
  readonly commissionFee?: MoneyString;
  readonly salePrice: MoneyString;
  readonly netProfit: MoneyString;
  readonly resolvedAtMs: TimestampMs;
}

export interface AuctionHouseState {
  readonly showroomLevel: number;
  readonly reputation: number; // 0..100
  readonly marketLots: readonly AuctionLotOffer[];
  readonly lastMarketRefreshAtMs: TimestampMs;
  readonly inventory: readonly AuctionOwnedLot[];
  readonly collectedCount: number;
  readonly curatedGalleryValue: MoneyString;
  readonly autoSellerEnabled: boolean;
  readonly autoSellerMinMarginPct: number;
  readonly lotsSold: number;
  readonly profitableRestoredLotsSold?: number;
  readonly totalRealizedProfit: MoneyString;
  readonly recentHistory: readonly AuctionHistoryEntry[];
}

export type MergerOperationQuality = 'B' | 'A' | 'S';

export interface ActiveMergerOperation {
  readonly id: string;
  readonly operationId: string;
  readonly titleKey: string;
  readonly cost: MoneyString;
  readonly startedAtMs: TimestampMs;
  readonly endsAtMs: TimestampMs;
  readonly baseReward: MoneyString;
  readonly permanentBonusPct: number;
}

export interface MergerOperationOutcome {
  readonly operationId: string;
  readonly titleKey: string;
  readonly payout: MoneyString;
  readonly bonusPctGained: number;
  readonly qualityGrade: MergerOperationQuality;
  readonly completedAtMs: TimestampMs;
}

export interface MergerOperationsState {
  readonly completedOpsCount: number;
  readonly prestigePoints: number;
  readonly permanentOutputBonusPct: number; // capped at 150 (+150% max)
  readonly activeOperation: ActiveMergerOperation | null;
  readonly lastOutcome: MergerOperationOutcome | null;
}

export type AirlineRegionId =
  | 'europe'
  | 'north_america'
  | 'asia_pacific'
  | 'latin_america'
  | 'middle_east'
  | 'oceania_africa';

export type AirlineAirportId =
  | 'MAD'
  | 'LHR'
  | 'FRA'
  | 'JFK'
  | 'LAX'
  | 'YYZ'
  | 'HND'
  | 'SIN'
  | 'ICN'
  | 'GRU'
  | 'MEX'
  | 'EZE'
  | 'DXB'
  | 'DOH'
  | 'IST'
  | 'JNB'
  | 'SYD'
  | 'CAI';

export type AirlineAircraftClassId = 'regional' | 'narrowbody' | 'widebody' | 'freighter';
export type AirlineServiceModelId = 'low_cost' | 'executive' | 'cargo';
export type AirlineDistanceTier = 'short' | 'medium' | 'long';

export type AirlineFleetCounts = Readonly<Record<AirlineAircraftClassId, number>>;

export interface AirlineActiveRoute {
  readonly routeId: string;
  readonly serviceModel: AirlineServiceModelId;
  readonly assignedFleet: AirlineFleetCounts;
  readonly openedAtMs: TimestampMs;
}

export interface GlobalAirlineState {
  readonly hubLevel: number; // 1..10
  readonly reputation: number; // 0..100
  readonly fleetHealthPct: number; // 65..100 (safe offline floor >= 65)
  readonly unlockedRegions: readonly AirlineRegionId[];
  readonly ownedFleet: AirlineFleetCounts;
  readonly activeRoutes: readonly AirlineActiveRoute[];
  readonly opsDirectorHired: boolean;
  readonly opsDirectorAutoMaintain: boolean;
  readonly lastOpsTickAtMs: TimestampMs;
}

export type NeobankCreditTierId = 'prime' | 'balanced' | 'subprime';

export type NeobankProductId =
  | 'debit_cards'
  | 'business_accounts'
  | 'wealth_cards'
  | 'institutional_desk';

export interface NeobankState {
  readonly charterLevel: number; // 1..10
  readonly reputation: number; // 0..100
  /** Bank paid-in equity (never customer deposits!). */
  readonly bankEquity: MoneyString;
  /** Customer deposits liability (never counted as player personal wealth). */
  readonly customerDeposits: MoneyString;
  readonly activeLoans: MoneyString;
  readonly depositRatePct: number;
  readonly loanRatePct: number;
  readonly creditRiskTier: NeobankCreditTierId;
  readonly unlockedProducts: readonly NeobankProductId[];
  readonly riskOfficerHired: boolean;
  readonly riskOfficerAutoShield: boolean;
  readonly lastBankTickAtMs: TimestampMs;
}

export type PropertyBlueprintId =
  | 'townhouses'
  | 'midrise_apartments'
  | 'commercial_plaza'
  | 'iconic_skyscraper';

export interface ActivePropertyProject {
  readonly blueprintId: PropertyBlueprintId;
  readonly startedAtMs: TimestampMs;
  readonly completesAtMs: TimestampMs;
}

export interface PropertyDeveloperState {
  readonly developerLevel: number; // 1..10
  readonly heldUnitsCount: number;
  readonly heldHourlyRent: MoneyString;
  readonly completedProjects: number;
  readonly activeProject: ActivePropertyProject | null;
  readonly reputation: number; // 0..100
}

export type FashionPositioningId = 'streetwear' | 'pret_a_porter' | 'haute_couture';
export type FashionDropId = 'capsule_drop' | 'seasonal_runway' | 'met_gala_couture';

export interface FashionHouseState {
  readonly boutiquesLevel: number; // 1..10
  readonly positioning: FashionPositioningId;
  readonly prestige: number; // 0..100
  readonly collectionsLaunched: number;
  readonly activeDropId: FashionDropId | null;
  readonly activeDropEndsAtMs: TimestampMs;
  readonly dropCooldownEndsAtMs?: TimestampMs;
}

export type AiComputeModeId = 'api_focus' | 'balanced' | 'research_focus';
export type AiModelTierId = 'v1_assistant' | 'v2_multimodal' | 'v3_reasoning' | 'v4_frontier';

export interface ActiveAiTraining {
  readonly modelId: AiModelTierId;
  readonly startedAtMs: TimestampMs;
  readonly completesAtMs: TimestampMs;
  readonly researchBonusApplied: boolean;
}

export interface AiLabState {
  readonly clusterLevel: number; // 1..10
  readonly computeMode: AiComputeModeId;
  readonly activeModelId: AiModelTierId;
  readonly unlockedModels: readonly AiModelTierId[];
  readonly researchBonusPct: number; // 0..40
  readonly activeTraining: ActiveAiTraining | null;
  readonly reputation: number; // 0..100
}

export interface PendingBusinessUpgrade {
  readonly targetLevel: number;
  readonly costPaid: MoneyString;
  readonly startedAtMs: TimestampMs;
  readonly completesAtMs: TimestampMs;
}

export interface ActiveAdBoostsState {
  readonly tapBoostEndsAtMs: TimestampMs;
  readonly tapBoostCooldownEndsAtMs?: TimestampMs;
  readonly tapBoostMultiplier: number;
  readonly incomeBoostEndsAtMs: TimestampMs;
  readonly incomeBoostBonusRatio: number;
}

export interface DailyFreeBoostState {
  readonly lastClaimedUtcDayKey: string | null;
  readonly lastClaimedAtMs: TimestampMs | null;
  readonly totalFreeClaims: number;
}

export interface AdMonetizationState {
  readonly activePlayMs: number;
  readonly adsUnlocked: boolean;
  readonly adsUnlockedAtMs: TimestampMs | null;
  readonly dailyFreeBoost: DailyFreeBoostState;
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
  readonly streetStandState?: StreetStandState;
  readonly coffeeState?: CoffeeChainState;
  readonly gameStudioState?: GameStudioState;
  readonly saasState?: SaasStartupState;
  readonly evState?: EvAutomakerState;
  readonly esportsState?: EsportsClubState;
  readonly auctionState?: AuctionHouseState;
  readonly airlineState?: GlobalAirlineState;
  readonly neobankState?: NeobankState;
  readonly propertyDeveloperState?: PropertyDeveloperState;
  readonly fashionState?: FashionHouseState;
  readonly aiLabState?: AiLabState;
  readonly mergerId?: string;
  readonly mergerStage?: number;
  readonly mergerOps?: MergerOperationsState;
  readonly pendingUpgrade?: PendingBusinessUpgrade | null;
  readonly createdAtMs: TimestampMs;
}

export interface OwnedItemRecord {
  readonly id: string;
  readonly itemId: string;
  readonly category: VehicleCategory;
  readonly purchasePrice: MoneyString;
  readonly purchasedAtMs: TimestampMs;
}

export type MarketRegimeId =
  | 'calm'
  | 'bull'
  | 'euphoria'
  | 'crash'
  | 'consolidation'
  | 'recovery'
  | 'stagnation';

export type StockProfileId = 'defensive' | 'bluechip' | 'cyclical' | 'growth' | 'speculative';

export type CryptoProfileId = 'major_crypto' | 'growth_crypto' | 'speculative_crypto';

export type MarketAssetProfileId = StockProfileId | CryptoProfileId;

export type MarketSectorId =
  | 'telecom'
  | 'consumer'
  | 'healthcare'
  | 'finance'
  | 'energy'
  | 'automotive'
  | 'tech'
  | 'crypto_major'
  | 'crypto_alt';

export type MarketTimeframeId = '15m' | '1h' | '4h' | '8h' | '24h';

export interface MarketOhlcCandle {
  readonly t: TimestampMs;
  readonly o: MoneyString;
  readonly h: MoneyString;
  readonly l: MoneyString;
  readonly c: MoneyString;
}

export interface MarketAssetRuntimeState {
  readonly regime: MarketRegimeId;
  readonly regimeStartedAtMs: TimestampMs;
  readonly regimeDurationMinutes: number;
  readonly regimeElapsedMinutes: number;
  readonly referencePrice: MoneyString;
  readonly regimeAnchorPrice: MoneyString;
  readonly momentum: number;
  readonly rng: SeededRngState;
}

export type FinancialMarketEventCategory =
  | 'strong_growth'
  | 'increased_volatility'
  | 'market_correction'
  | 'severe_decline'
  | 'sector_slowdown'
  | 'stabilization_signal'
  | 'speculative_enthusiasm'
  | 'economic_expansion';

export interface FinancialMarketEvent {
  readonly id: string;
  readonly assetId: string | null;
  readonly assetKind: 'stock' | 'crypto' | 'sector' | 'macro';
  readonly sectorId?: MarketSectorId;
  readonly category: FinancialMarketEventCategory;
  readonly createdAtMs: TimestampMs;
  readonly titleKey: string;
  readonly summaryKey: string;
  readonly params: Readonly<Record<string, string | number>>;
  readonly impactTone: 'positive' | 'negative' | 'neutral';
}

export interface FinancialPortfolioStats {
  readonly totalDividendsEarned: MoneyString;
  readonly totalFeesPaid: MoneyString;
  readonly totalRealizedProfit: MoneyString;
  readonly dividendAccruedFraction: string;
}

export interface MarketAssetPriceState {
  readonly currentPrice: MoneyString;
  readonly previousPrice: MoneyString;
  readonly history: readonly MoneyString[];
  readonly runtime?: MarketAssetRuntimeState;
  readonly history1m?: readonly MoneyString[];
  readonly candles15m?: readonly MarketOhlcCandle[];
}

export interface MarketState {
  readonly stocks: Readonly<Record<string, MarketAssetPriceState>>;
  readonly crypto: Readonly<Record<string, MarketAssetPriceState>>;
  readonly commodities: Readonly<Record<VaultAssetId, MarketAssetPriceState>>;
  readonly lastUpdatedAtMs: TimestampMs;
  readonly tickCounter?: number;
  readonly lastMacroShock?: number;
  readonly lastSectorShocks?: Readonly<Partial<Record<MarketSectorId, number>>>;
  readonly events?: readonly FinancialMarketEvent[];
  readonly lastEventAtByAsset?: Readonly<Record<string, TimestampMs>>;
  readonly watchlist?: readonly string[];
}

export interface StockHolding {
  readonly stockId: string;
  readonly shares: number;
  readonly averageBuyPrice: MoneyString;
  readonly totalCostBasis?: MoneyString;
}

export type PropertyArchetypeId = 'residential' | 'commercial' | 'luxury';

export type PropertyDemandLevel = 'low' | 'medium' | 'high';

export type PropertyRenovationTrack = 'rental' | 'value';

export type PropertyEconomicModel = 'legacy_v1' | 'r2_v1';

export interface OwnedProperty {
  readonly propertyId: string;
  readonly upgradeLevel: number;
  readonly investedTotal: MoneyString;
  readonly purchasedAtMs: TimestampMs;
  readonly economicModel?: PropertyEconomicModel;
  readonly rentalMultiplier?: string;
  readonly demandAtPurchase?: PropertyDemandLevel;
  readonly contractedBaseRent?: MoneyString;
  readonly legacyUpgradeCount?: number;
  readonly renovations?: readonly PropertyRenovationTrack[];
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
  readonly trendingGameGenre?: GameGenreId;
  readonly lastUpdatedAtMs: TimestampMs;
}

export type TransactionType =
  | 'tap_income'
  | 'tap_upgrade'
  | 'business_purchase'
  | 'business_upgrade'
  | 'business_sale'
  | 'business_merger'
  | 'merger_operation'
  | 'holding_create'
  | 'holding_upgrade'
  | 'ecosystem_link'
  | 'street_stand_action'
  | 'coffee_action'
  | 'game_studio_dev'
  | 'game_studio_release'
  | 'saas_action'
  | 'ev_action'
  | 'esports_action'
  | 'esports_prize'
  | 'auction_buy'
  | 'auction_inspect'
  | 'auction_restore'
  | 'auction_sale'
  | 'airline_action'
  | 'neobank_action'
  | 'developer_action'
  | 'fashion_action'
  | 'ai_lab_action'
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
  | 'vault_expand'
  | 'daily_contract_reward'
  | 'daily_streak_reward'
  | 'daily_reward'
  | 'coop_dividend_bridge'
  | 'coop_solo_contribution';

export interface NewsFeedItem {
  readonly id: string;
  readonly category: 'cycle' | 'event' | 'crisis' | 'trend';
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

export type CoopDividendBridgeCategory =
  | 'auto_dividend_payout'
  | 'dividend_distribution'
  | 'coop_to_solo_withdrawal';

export interface CoopDividendBridgeReceipt {
  readonly entryId: number;
  readonly txId: string;
  readonly amount: MoneyString;
  readonly category: CoopDividendBridgeCategory;
  readonly companyId?: string | null;
  readonly createdAt?: string;
}

export interface CoopDividendBridgeState {
  readonly watermarksByUserId: Readonly<Record<string, number>>;
  readonly totalBridgedToSolo: MoneyString;
  readonly totalContributedToCoop?: MoneyString;
  readonly recentTxIds: readonly string[];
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
  /** Optional one-way Co-op -> Solo dividend bridge watermark & idempotency ledger. */
  readonly coopDividendBridge?: CoopDividendBridgeState;
}

export type DailyContractDifficulty = 'easy' | 'medium' | 'hard';

export type DailyContractMetricId =
  | 'taps_performed'
  | 'cash_earned'
  | 'business_opened_or_upgraded'
  | 'investments_bought'
  | 'sector_projects_launched'
  | 'auctions_sold'
  | 'crisis_resolved';

export interface DailyContractItem {
  readonly id: string;
  readonly templateId: string;
  readonly difficulty?: DailyContractDifficulty;
  readonly metric: DailyContractMetricId;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly targetValue: number;
  readonly progressValue: number;
  readonly targetMoney?: MoneyString;
  readonly progressMoney?: MoneyString;
  readonly referenceNetWorth?: MoneyString;
  readonly rewardCash: MoneyString;
  readonly claimed: boolean;
}

export interface DailyContractsState {
  readonly utcDayKey: string;
  readonly contracts: readonly DailyContractItem[];
  readonly allCompletedClaimed: boolean;
  readonly streakBonusCash: MoneyString;
  readonly streakBonusRatio?: string;
  readonly referenceNetWorth?: MoneyString;
  readonly referenceHourlyNet?: MoneyString;
  readonly streakDays: number;
  readonly bestStreakDays: number;
  readonly lastCompletedDayKey: string | null;
  readonly totalContractsClaimed: number;
}

export type AchievementCategoryId =
  | 'empire'
  | 'businesses'
  | 'markets'
  | 'mastery'
  | 'luxury'
  | 'earnings'
  | 'contracts'
  | 'secrets';

export type AchievementRarityId =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'mythic';

export type AchievementProgressMode =
  | 'current_state'
  | 'peak_milestone'
  | 'cumulative_counter'
  | 'one_time'
  | 'composite'
  | 'meta_catalog';

export type AchievementDomain = AchievementCategoryId;

export interface UnlockedAchievementRecord {
  readonly id: string;
  readonly unlockedAtMs: TimestampMs;
  readonly syncedToPlayGames: boolean;
}

export interface AchievementsCounters {
  readonly crisesResolved: number;
  readonly positiveCrisesResolved: number;
  readonly auctionsWonAndSold: number;
  readonly profitableRestoredAuctions: number;
  readonly projectsCompletedOrLaunched: number;
  readonly esportsTournamentsWon: number;
  readonly excellentGamesReleased: number;
  readonly propertyProjectsCompleted: number;
  readonly fashionCollectionsLaunched: number;
  readonly fullContractDaysCompleted: number;
  readonly profitableInvestmentSales: number;
  readonly realizedInvestmentProfit: MoneyString;
  readonly peakRealizedInvestmentProfit: MoneyString;
  readonly peakNetWorth: MoneyString;
}

export interface AchievementsState {
  readonly unlocked: readonly UnlockedAchievementRecord[];
  readonly counters: AchievementsCounters;
}

export type PlayGamesSyncItemStatus =
  | 'pending'
  | 'sdk_accepted'
  | 'remotely_confirmed'
  | 'failed_transient'
  | 'failed_permanent';

export interface PlayGamesAchievementSyncRecord {
  readonly status: PlayGamesSyncItemStatus;
  readonly syncedSteps: number;
  readonly lastAttemptAtMs: TimestampMs | null;
  readonly lastSyncedAtMs: TimestampMs | null;
  readonly lastErrorCode: string | null;
  readonly retryCount: number;
}

export interface PlayGamesSyncMetadata {
  readonly ownerPlayerId: string | null;
  readonly ownerBoundAtMs: TimestampMs | null;
  readonly ownershipCorrupted?: boolean;
  readonly records: Readonly<Record<string, PlayGamesAchievementSyncRecord>>;
  readonly lastSuccessfulSyncAtMs: TimestampMs | null;
  readonly lastReconciledAtMs: TimestampMs | null;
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
  readonly holdings: readonly HoldingEntity[];
  readonly ecosystemLinks: readonly EcosystemLinkInstance[];
  readonly empireProgression: EmpireProgressionState;
  readonly ownedFacilities: readonly FacilityId[];
  readonly ownedItems: readonly OwnedItemRecord[];
  readonly ownedCollectionIds: readonly string[];
  readonly selectedCardId: BankCardId;
  readonly market: MarketState;
  readonly stockHoldings: readonly StockHolding[];
  readonly ownedProperties: readonly OwnedProperty[];
  readonly ownedSectorHistory?: readonly SectorId[];
  readonly ownedPropertyHistory?: readonly string[];
  /** Immutable base seed used to derive deterministic real estate lease outcomes without touching RNG streams. */
  readonly realEstateSeed?: number;
  readonly cryptoHoldings: readonly CryptoHolding[];
  readonly financialStats?: FinancialPortfolioStats;
  readonly economy: EconomySnapshot;
  readonly newsFeed: readonly NewsFeedItem[];
  readonly pendingCrisis: ExecutiveCrisisState | null;
  readonly lastEventSpawnAtMs: TimestampMs;
  readonly lastCrisisAtMs: TimestampMs;
  readonly residence: ResidenceState;
  readonly adBoosts?: ActiveAdBoostsState;
  readonly adMonetization?: AdMonetizationState;
  readonly dailyContracts?: DailyContractsState;
  readonly achievements?: AchievementsState;
  readonly playGamesSync?: PlayGamesSyncMetadata;
  /** Legacy/gameplay-mirrored PRNG state preserved for compatibility. */
  readonly rng: SeededRngState;
  /** Domain-isolated PRNG streams for market, macro economy, and gameplay actions. */
  readonly rngStreams: DomainRngStreams;
  /** Monotonic wall-clock telemetry preventing duplicate offline payouts on clock rollback. */
  readonly clockMeta: ClockMeta;
  readonly lastTickAtMs: TimestampMs;
  readonly lastSavedAtMs: TimestampMs;
}

export interface StudioOfflineDigestEntry extends GameStudioOfflineDigest {
  readonly businessId: string;
}

export interface OfflineSettlementSummary {
  readonly elapsedMs: number;
  readonly cappedElapsedMs: number;
  readonly wasCapped: boolean;
  readonly earned: MoneyString;
  readonly settledAtMs: TimestampMs;
  readonly studioDigests?: readonly StudioOfflineDigestEntry[];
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
  | 'already_in_holding'
  | 'holding_not_found'
  | 'project_in_progress'
  | 'project_already_active'
  | 'project_not_ready'
  | 'requirements_not_met'
  | 'requirement_not_met'
  | 'invalid_action'
  | 'item_not_found'
  | 'insufficient_shares'
  | 'invalid_input'
  | 'value_renovation_cap_reached';

export type EngineResult<T> =
  | ({ readonly ok: true; readonly state: GameState } & T)
  | { readonly ok: false; readonly reason: EngineFailureReason; readonly state: GameState };
