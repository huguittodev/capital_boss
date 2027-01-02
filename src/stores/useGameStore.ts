import { create } from 'zustand';

import { GAME_STUDIO_EXCELLENT_SCORE, findAchievementSpec } from '@/config/achievements';
import type { ActiveBusinessSectorId, GameStudioStaffRole } from '@/config/businesses';
import { DAILY_CONTRACTS_CONFIG } from '@/config/dailyContracts';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  clearAllSaveData,
  exportSaveData,
  importSaveData,
  loadGameStateDetailed,
  loadPreferences,
  loadRecentTransactions,
  restorePreImportBackup,
  saveGameSnapshot,
  savePreferences,
  type ExportSaveResult,
  type ImportSaveResult,
  type LoadGameStatus,
  type UserPreferences,
} from '@/database/saveRepository';
import { AD_MONETIZATION_CONFIG, resolveAdGracePeriodMs } from '@/config/ads';
import { getBusinessUpgradeDurationSeconds } from '@/config/upgradeTimers';
import {
  ZERO_MONEY,
  accumulateActivePlaytime,
  addMoney,
  gteMoney,
  isAdsUnlockedForPlayer,
  subMoney,
  activateBusinessIncomeAdBoost as engineActivateBusinessIncomeAdBoost,
  activateTapAdBoost as engineActivateTapAdBoost,
  claimDailyFreeTapBoost as engineClaimDailyFreeTapBoost,
  addBusinessToHolding as engineAddBusinessToHolding,
  applyStudioOfflineDigests,
  assignAircraftToRoute as engineAssignAircraftToRoute,
  boostPublishedGame as engineBoostPublishedGame,
  buyAirlineAircraftBatch as engineBuyAirlineAircraftBatch,
  buyAuctionOfferDirect as engineBuyAuctionOfferDirect,
  buyBusiness as engineBuyBusiness,
  buyCollectionItem as engineBuyCollectionItem,
  buyCryptoQuantity as engineBuyCryptoQuantity,
  buyCryptoUsd as engineBuyCryptoUsd,
  buyEstate as engineBuyEstate,
  buyFacility as engineBuyFacility,
  buyRealEstateProperty as engineBuyRealEstateProperty,
  buyStockShares as engineBuyStockShares,
  applySoloToCoopContribution as engineApplySoloToCoopContribution,
  buyVaultAsset as engineBuyVaultAsset,
  bindPlayGamesSaveOwner,
  buyVehicleItem as engineBuyVehicleItem,
  chooseGamePlaytest as engineChooseGamePlaytest,
  claimAuctionListedLot as engineClaimAuctionListedLot,
  claimCoopDividendBridge as engineClaimCoopDividendBridge,
  claimDailyContractReward as engineClaimDailyContractReward,
  claimDailyStreakBonus as engineClaimDailyStreakBonus,
  claimOfflineAdDouble as engineClaimOfflineAdDouble,
  claimAiModelTraining as engineClaimAiModelTraining,
  claimEsportsTournament as engineClaimEsportsTournament,
  claimMergerOperation as engineClaimMergerOperation,
  claimPropertyDevelopment as engineClaimPropertyDevelopment,
  collectAuctionLotToGallery as engineCollectAuctionLotToGallery,
  configureAuctionAutoSeller as engineConfigureAuctionAutoSeller,
  createHolding as engineCreateHolding,
  createInitialGameState,
  createTapRateLimiterState,
  dismissGameStudioDigest as engineDismissGameStudioDigest,
  dissolveHolding as engineDissolveHolding,
  ensureDailyContractsCurrent,
  establishEcosystemLink as engineEstablishEcosystemLink,
  evaluateAchievements,
  executeBusinessMerger as engineExecuteBusinessMerger,
  expandVaultChamber as engineExpandVaultChamber,
  fireCoffeeBarista as engineFireCoffeeBarista,
  fireGameStudioStaff as engineFireGameStudioStaff,
  fireStreetStandClerk as engineFireStreetStandClerk,
  getNextLockedEmpireThreshold,
  hireAirlineOpsDirector as engineHireAirlineOpsDirector,
  hireCoffeeBarista as engineHireCoffeeBarista,
  hireGameStudioStaff as engineHireGameStudioStaff,
  hireNeobankRiskOfficer as engineHireNeobankRiskOfficer,
  hireSaasEngineer as engineHireSaasEngineer,
  hireSaasExecutive as engineHireSaasExecutive,
  hireStreetStandClerk as engineHireStreetStandClerk,
  incrementAchievementCounter,
  isDailyContractComplete,
  injectNeobankCapital as engineInjectNeobankCapital,
  inspectAuctionOffer as engineInspectAuctionOffer,
  isTapAdBoostAvailable,
  launchFashionCollection as engineLaunchFashionCollection,
  listAuctionLotForSale as engineListAuctionLotForSale,
  maintainAirlineFleet as engineMaintainAirlineFleet,
  openAirlineRoute as engineOpenAirlineRoute,
  patchPublishedGame as enginePatchPublishedGame,
  performTap as enginePerformTap,
  recordDailyContractMoneyProgress,
  recordDailyContractProgress,
  recordRealizedInvestmentProfit,
  refreshAuctionMarket as engineRefreshAuctionMarket,
  releaseEsportsPlayer as engineReleaseEsportsPlayer,
  releaseGameDlc as engineReleaseGameDlc,
  releaseGameProject as engineReleaseGameProject,
  removeBusinessFromHolding as engineRemoveBusinessFromHolding,
  removeEcosystemLink as engineRemoveEcosystemLink,
  renameHolding as engineRenameHolding,
  resolveExecutiveCrisis as engineResolveExecutiveCrisis,
  resolveSaasSprint as engineResolveSaasSprint,
  restoreAuctionPart as engineRestoreAuctionPart,
  retirePublishedGame as engineRetirePublishedGame,
  runSaasGrowthCampaign as engineRunSaasGrowthCampaign,
  selectBankCard as engineSelectBankCard,
  selectEvModel as engineSelectEvModel,
  sellAuctionLotInstant as engineSellAuctionLotInstant,
  sellBusiness as engineSellBusiness,
  sellCryptoFraction as engineSellCryptoFraction,
  sellCryptoQuantity as engineSellCryptoQuantity,
  sellRealEstateProperty as engineSellRealEstateProperty,
  sellStockShares as engineSellStockShares,
  sellVaultAsset as engineSellVaultAsset,
  sellVehicleItem as engineSellVehicleItem,
  setAirlineRouteModel as engineSetAirlineRouteModel,
  setAiComputeMode as engineSetAiComputeMode,
  setEvPricingMode as engineSetEvPricingMode,
  setFashionPositioning as engineSetFashionPositioning,
  setNeobankCreditTier as engineSetNeobankCreditTier,
  setNeobankRates as engineSetNeobankRates,
  setSaasCeoBudgetCap as engineSetSaasCeoBudgetCap,
  setSaasCeoStrategy as engineSetSaasCeoStrategy,
  setSaasPlanTier as engineSetSaasPlanTier,
  settleTimeElapsed,
  shipSaasFeature as engineShipSaasFeature,
  signEsportsPlayer as engineSignEsportsPlayer,
  toDecimal,
  toggleMarketWatchlistAsset as engineToggleMarketWatchlistAsset,
  signSaasB2bContract as engineSignSaasB2bContract,
  speedUpBusinessUpgrade as engineSpeedUpBusinessUpgrade,
  startBusinessUpgrade as engineStartBusinessUpgrade,
  startEsportsTournament as engineStartEsportsTournament,
  startAiModelTraining as engineStartAiModelTraining,
  startGameProject as engineStartGameProject,
  startMergerOperation as engineStartMergerOperation,
  startPropertyDevelopment as engineStartPropertyDevelopment,
  submitAuctionOfferBid as engineSubmitAuctionOfferBid,
  syncEmpireProgression,
  toggleAirlineOpsDirectorAuto as engineToggleAirlineOpsDirectorAuto,
  toggleNeobankRiskShield as engineToggleNeobankRiskShield,
  unlockAirlineRegion as engineUnlockAirlineRegion,
  unlockCoffeeMenuItem as engineUnlockCoffeeMenuItem,
  unlockEvModel as engineUnlockEvModel,
  unlockNeobankProduct as engineUnlockNeobankProduct,
  unlockSaasModule as engineUnlockSaasModule,
  unlockStreetStandUpgrade as engineUnlockStreetStandUpgrade,
  upgradeBusiness as engineUpgradeBusiness,
  upgradeCoffeeFranchise as engineUpgradeCoffeeFranchise,
  upgradeEvBatteryRd as engineUpgradeEvBatteryRd,
  upgradeEvChargerNetwork as engineUpgradeEvChargerNetwork,
  upgradeHoldingTier as engineUpgradeHoldingTier,
  upgradeRealEstateProperty as engineUpgradeRealEstateProperty,
  upgradeResidenceSecurity as engineUpgradeResidenceSecurity,
  upgradeTapLevel as engineUpgradeTapLevel,
  gtMoney,
  type AchievementDomain,
  type AiComputeModeId,
  type AiModelTierId,
  type AirlineAircraftClassId,
  type AirlineRegionId,
  type AirlineServiceModelId,
  type AuctionPartKey,
  type AchievementsCounters,
  type BankCardId,
  type CoffeeMenuItemId,
  type CoopDividendBridgeReceipt,
  type CrisisOptionId,
  type DailyContractMetricId,
  type StreetStandUpgradeId,
  type EngineFailureReason,
  type EngineResult,
  type EsportsPlayerTier,
  type EsportsTournamentId,
  type EstateId,
  type EvModelId,
  type EvPricingModeId,
  type FacilityId,
  type FashionDropId,
  type FashionPositioningId,
  type GameFocusId,
  type GameGenreId,
  type GamePlaytestChoiceId,
  type GameScopeId,
  type GameState,
  type GameThemeId,
  type HoldingFocusId,
  type MoneyString,
  type NeobankCreditTierId,
  type NeobankProductId,
  type OfflineSettlementSummary,
  type OwnedProperty,
  type PropertyBlueprintId,
  type PropertyRenovationTrack,
  type PublishedGame,
  type SaasB2bContractId,
  type SaasCeoStrategyId,
  type SaasExecutiveRole,
  type SaasModuleId,
  type SaasPlanTier,
  type TapRateLimiterState,
  type TransactionRecord,
  type VaultAssetId,
  type VaultExpansionPackageId,
} from '@/engine';
import i18n, { type SupportedLanguage } from '@/locales/i18n';
import {
  adsService,
  type RewardedAdErrorCode,
  type RewardedAdPlacement,
} from '@/services/ads';
import { analyticsService } from '@/services/analytics';
import {
  feedbackService,
  type FeedbackSource,
  type FeedbackSubmitResult,
} from '@/services/feedback';
import { emitPlayGamesSyncTrigger } from '@/stores/usePlayGamesSyncStore';
import { sessionClock } from '@/services/sessionClock';
import { DEFAULT_AUDIO_PREFERENCES } from '@/config/audio';
import { FEEDBACK_CONFIG } from '@/config/feedback';
import { soundService, type SfxKey } from '@/services/sound';

const DEFAULT_PREFERENCES: Required<UserPreferences> = {
  audioEnabled: DEFAULT_AUDIO_PREFERENCES.audioEnabled,
  sfxEnabled: DEFAULT_AUDIO_PREFERENCES.sfxEnabled,
  musicEnabled: DEFAULT_AUDIO_PREFERENCES.musicEnabled,
  introSoundEnabled: DEFAULT_AUDIO_PREFERENCES.introSoundEnabled,
  hapticsEnabled: DEFAULT_AUDIO_PREFERENCES.hapticsEnabled,
  masterVolume: DEFAULT_AUDIO_PREFERENCES.masterVolume,
  musicVolume: DEFAULT_AUDIO_PREFERENCES.musicVolume,
  sfxVolume: DEFAULT_AUDIO_PREFERENCES.sfxVolume,
  tutorialCompleted: false,
  language: i18n.language === 'es' ? 'es' : 'en',
  feedbackSubmitted: false,
  feedbackDismissedForever: false,
  feedbackNextPromptAtMs: 0,
  feedbackActivePlayMs: 0,
};

export type GameReleaseActionResult =
  | {
      readonly ok: true;
      readonly game: PublishedGame;
      readonly payout: MoneyString;
      readonly fansGained: number;
      readonly franchiseCreated: boolean;
      readonly isNewBestScore: boolean;
    }
  | {
      readonly ok: false;
      readonly reason: EngineFailureReason;
    };

export type AuctionSaleFeedbackResult =
  | {
      readonly ok: true;
      readonly mode: 'instant' | 'listed';
      readonly nameKey: string;
      readonly purchasePrice: MoneyString;
      readonly inspectionCost: MoneyString;
      readonly restorationSpent: MoneyString;
      readonly grossSalePrice: MoneyString;
      readonly commissionFee: MoneyString;
      readonly salePrice: MoneyString;
      readonly netProfit: MoneyString;
    }
  | {
      readonly ok: false;
      readonly reason: EngineFailureReason;
    };

export type AchievementToastItem =
  | {
      readonly kind: 'single';
      readonly achievementId: string;
      readonly unlockedCardId?: BankCardId;
    }
  | {
      readonly kind: 'batch';
      readonly count: number;
      readonly primaryAchievementId: string;
      readonly unlockedCardId?: BankCardId;
    };

interface GameStoreState {
  readonly isHydrated: boolean;
  readonly gameState: GameState;
  readonly recentTransactions: readonly TransactionRecord[];
  readonly preferences: Required<UserPreferences>;
  readonly pendingOfflineModal: OfflineSettlementSummary | null;
  readonly pendingAchievementToast: AchievementToastItem | null;
  readonly achievementToastQueue: readonly AchievementToastItem[];
  readonly feedbackModalOpen: boolean;
  readonly feedbackModalSource: FeedbackSource;
  readonly adWatchingPlacement: RewardedAdPlacement | null;
  readonly adErrorCode: RewardedAdErrorCode | null;
  readonly lastErrorReason: EngineFailureReason | null;
  readonly isDirty: boolean;
  readonly persistenceStatus: LoadGameStatus | 'uninitialized';
  readonly autosaveBlocked: boolean;
  readonly lastPersistenceMessage: string | null;

  bootstrap: () => Promise<void>;
  clearAdError: () => void;
  tap: () => MoneyString | null;
  tapBatch: (count: number) => readonly MoneyString[];
  upgradeTap: () => boolean;
  buyBusiness: (sectorId: ActiveBusinessSectorId, customName?: string) => boolean;
  upgradeBusiness: (businessId: string) => boolean;
  startBusinessUpgrade: (businessId: string) => boolean;
  watchAdForTapBoost: () => Promise<boolean>;
  claimDailyFreeTapBoost: () => boolean;
  watchAdForBusinessIncomeBoost: () => Promise<boolean>;
  watchAdForUpgradeSpeedup: (businessId: string) => Promise<boolean>;
  watchAdForOfflineDouble: () => Promise<boolean>;
  completeTutorial: (skipped?: boolean) => Promise<void>;
  openFeedbackModal: (source: FeedbackSource) => void;
  closeFeedbackModal: () => void;
  snoozeFeedbackPrompt: () => Promise<void>;
  dismissFeedbackForever: () => Promise<void>;
  recordFeedbackActivePlay: (deltaMs: number) => Promise<void>;
  submitPlayerFeedback: (
    rating: number,
    message: string,
    source: FeedbackSource,
  ) => Promise<FeedbackSubmitResult>;
  hireStreetStandClerk: (businessId: string) => boolean;
  fireStreetStandClerk: (businessId: string) => boolean;
  unlockStreetStandUpgrade: (businessId: string, upgradeId: StreetStandUpgradeId) => boolean;
  hireCoffeeBarista: (businessId: string) => boolean;
  fireCoffeeBarista: (businessId: string) => boolean;
  unlockCoffeeMenuItem: (businessId: string, itemId: CoffeeMenuItemId) => boolean;
  upgradeCoffeeFranchise: (businessId: string) => boolean;
  hireGameStudioStaff: (businessId: string, role: GameStudioStaffRole) => boolean;
  fireGameStudioStaff: (businessId: string, role: GameStudioStaffRole) => boolean;
  startGameProject: (
    businessId: string,
    title: string,
    genre: GameGenreId,
    scope: GameScopeId,
    focus: GameFocusId,
    franchiseId?: string | null,
    themeId?: GameThemeId,
  ) => boolean;
  chooseGamePlaytest: (businessId: string, choice: GamePlaytestChoiceId) => boolean;
  releaseGameProject: (businessId: string) => boolean;
  releaseGameProjectDetailed: (businessId: string) => GameReleaseActionResult;
  patchPublishedGame: (businessId: string, gameId: string) => boolean;
  boostPublishedGame: (businessId: string, gameId: string) => boolean;
  releaseGameDlc: (businessId: string, gameId: string) => boolean;
  retirePublishedGame: (businessId: string, gameId: string) => boolean;
  dismissGameStudioDigest: (businessId: string) => boolean;
  shipSaasFeature: (businessId: string) => boolean;
  runSaasGrowthCampaign: (businessId: string) => boolean;
  hireSaasEngineer: (businessId: string) => boolean;
  setSaasPlanTier: (businessId: string, planTier: SaasPlanTier) => boolean;
  unlockSaasModule: (businessId: string, moduleId: SaasModuleId) => boolean;
  resolveSaasSprint: (businessId: string, sprintId: string) => boolean;
  signSaasB2bContract: (businessId: string, contractId: SaasB2bContractId) => boolean;
  hireSaasExecutive: (businessId: string, role: SaasExecutiveRole) => boolean;
  setSaasCeoStrategy: (businessId: string, strategy: SaasCeoStrategyId) => boolean;
  setSaasCeoBudgetCap: (businessId: string, cap: MoneyString) => boolean;
  upgradeEvBatteryRd: (businessId: string) => boolean;
  unlockEvModel: (businessId: string, modelId: EvModelId) => boolean;
  selectEvModel: (businessId: string, modelId: EvModelId) => boolean;
  setEvPricingMode: (businessId: string, pricingMode: EvPricingModeId) => boolean;
  upgradeEvChargerNetwork: (businessId: string) => boolean;
  signEsportsPlayer: (businessId: string, tier: EsportsPlayerTier) => boolean;
  releaseEsportsPlayer: (businessId: string, playerId: string) => boolean;
  startEsportsTournament: (businessId: string, tournamentId: EsportsTournamentId) => boolean;
  claimEsportsTournament: (businessId: string) => boolean;
  refreshAuctionMarket: (businessId: string, expressPaid?: boolean) => boolean;
  inspectAuctionOffer: (businessId: string, offerId: string) => boolean;
  buyAuctionOfferDirect: (businessId: string, offerId: string) => boolean;
  submitAuctionOfferBid: (
    businessId: string,
    offerId: string,
    bidPrice: MoneyString,
  ) => 'accepted' | 'countered' | 'walked_away' | null;
  restoreAuctionPart: (businessId: string, lotId: string, partKey: AuctionPartKey) => boolean;
  sellAuctionLotInstant: (businessId: string, lotId: string) => boolean;
  sellAuctionLotInstantDetailed: (
    businessId: string,
    lotId: string,
  ) => AuctionSaleFeedbackResult;
  listAuctionLotForSale: (businessId: string, lotId: string) => boolean;
  claimAuctionListedLot: (businessId: string, lotId: string) => boolean;
  claimAuctionListedLotDetailed: (
    businessId: string,
    lotId: string,
  ) => AuctionSaleFeedbackResult;
  collectAuctionLotToGallery: (businessId: string, lotId: string) => boolean;
  configureAuctionAutoSeller: (businessId: string, enabled: boolean, minMarginPct: number) => boolean;
  unlockAirlineRegion: (businessId: string, regionId: AirlineRegionId) => boolean;
  buyAirlineAircraftBatch: (
    businessId: string,
    aircraftClass: AirlineAircraftClassId,
    quantity: number,
  ) => boolean;
  openAirlineRoute: (
    businessId: string,
    routeId: string,
    serviceModel: AirlineServiceModelId,
  ) => boolean;
  assignAircraftToRoute: (
    businessId: string,
    routeId: string,
    aircraftClass: AirlineAircraftClassId,
    delta: number,
  ) => boolean;
  setAirlineRouteModel: (
    businessId: string,
    routeId: string,
    serviceModel: AirlineServiceModelId,
  ) => boolean;
  maintainAirlineFleet: (businessId: string) => boolean;
  hireAirlineOpsDirector: (businessId: string) => boolean;
  toggleAirlineOpsDirectorAuto: (businessId: string, enabled: boolean) => boolean;
  setNeobankRates: (businessId: string, depositRatePct: number, loanRatePct: number) => boolean;
  setNeobankCreditTier: (businessId: string, creditRiskTier: NeobankCreditTierId) => boolean;
  unlockNeobankProduct: (businessId: string, productId: NeobankProductId) => boolean;
  injectNeobankCapital: (businessId: string, amount: MoneyString) => boolean;
  hireNeobankRiskOfficer: (businessId: string) => boolean;
  toggleNeobankRiskShield: (businessId: string, enabled: boolean) => boolean;
  startPropertyDevelopment: (businessId: string, blueprintId: PropertyBlueprintId) => boolean;
  claimPropertyDevelopment: (businessId: string, disposition: 'sell' | 'hold') => boolean;
  setFashionPositioning: (businessId: string, positioning: FashionPositioningId) => boolean;
  launchFashionCollection: (businessId: string, dropId: FashionDropId) => boolean;
  setAiComputeMode: (businessId: string, computeMode: AiComputeModeId) => boolean;
  startAiModelTraining: (businessId: string, modelId: AiModelTierId) => boolean;
  claimAiModelTraining: (businessId: string) => boolean;
  executeBusinessMerger: (blueprintId: string, customName?: string) => boolean;
  startMergerOperation: (businessId: string, operationId: string) => boolean;
  claimMergerOperation: (businessId: string) => boolean;
  createHolding: (
    blueprintId: HoldingFocusId,
    customName: string | undefined,
    initialMemberIds: readonly string[],
  ) => boolean;
  renameHolding: (holdingId: string, nextName: string) => boolean;
  addBusinessToHolding: (holdingId: string, businessId: string) => boolean;
  removeBusinessFromHolding: (holdingId: string, businessId: string) => boolean;
  upgradeHoldingTier: (holdingId: string) => boolean;
  dissolveHolding: (holdingId: string) => boolean;
  establishEcosystemLink: (
    blueprintId: string,
    sourceBusinessId: string,
    targetBusinessId: string,
  ) => boolean;
  removeEcosystemLink: (linkId: string) => boolean;
  sellBusiness: (businessId: string) => boolean;
  buyFacility: (facilityId: FacilityId) => boolean;
  buyVehicleItem: (itemId: string) => boolean;
  sellVehicleItem: (ownedItemId: string) => boolean;
  buyCollectionItem: (collectionItemId: string) => boolean;
  selectBankCard: (cardId: BankCardId) => boolean;

  buyStockShares: (stockId: string, shares: number) => boolean;
  sellStockShares: (stockId: string, shares: number) => boolean;
  executeStockBuy: (
    stockId: string,
    shares: number,
  ) =>
    | {
        readonly ok: true;
        readonly assetId: string;
        readonly quantity: string;
        readonly grossAmount: MoneyString;
        readonly fee: MoneyString;
        readonly settledAmount: MoneyString;
      }
    | { readonly ok: false; readonly reason: string };
  executeStockSell: (
    stockId: string,
    shares: number,
  ) =>
    | {
        readonly ok: true;
        readonly assetId: string;
        readonly quantity: string;
        readonly grossAmount: MoneyString;
        readonly fee: MoneyString;
        readonly settledAmount: MoneyString;
        readonly realizedProfit: MoneyString;
      }
    | { readonly ok: false; readonly reason: string };
  executeCryptoBuyQuantity: (
    cryptoId: string,
    quantity: string,
  ) =>
    | {
        readonly ok: true;
        readonly assetId: string;
        readonly quantity: string;
        readonly grossAmount: MoneyString;
        readonly fee: MoneyString;
        readonly settledAmount: MoneyString;
      }
    | { readonly ok: false; readonly reason: string };
  executeCryptoSellQuantity: (
    cryptoId: string,
    quantity: string,
  ) =>
    | {
        readonly ok: true;
        readonly assetId: string;
        readonly quantity: string;
        readonly grossAmount: MoneyString;
        readonly fee: MoneyString;
        readonly settledAmount: MoneyString;
        readonly realizedProfit: MoneyString;
      }
    | { readonly ok: false; readonly reason: string };
  executeCryptoSellFraction: (
    cryptoId: string,
    fraction: number,
  ) =>
    | {
        readonly ok: true;
        readonly assetId: string;
        readonly quantity: string;
        readonly grossAmount: MoneyString;
        readonly fee: MoneyString;
        readonly settledAmount: MoneyString;
        readonly realizedProfit: MoneyString;
      }
    | { readonly ok: false; readonly reason: string };
  toggleWatchlistAsset: (assetId: string) => boolean;
  buyRealEstateProperty: (propertyId: string) => boolean;
  upgradeRealEstateProperty: (propertyId: string, track?: PropertyRenovationTrack) => boolean;
  sellRealEstateProperty: (propertyId: string) => boolean;
  executeRealEstateBuy: (
    propertyId: string,
  ) =>
    | {
        readonly ok: true;
        readonly property: OwnedProperty;
        readonly actualHourlyRent: MoneyString;
        readonly estimatedMinRent: MoneyString;
        readonly estimatedMaxRent: MoneyString;
        readonly totalHourlyRentAfter: MoneyString;
      }
    | { readonly ok: false; readonly reason: string };
  executeRealEstateRenovate: (
    propertyId: string,
    track: PropertyRenovationTrack,
  ) =>
    | {
        readonly ok: true;
        readonly property: OwnedProperty;
        readonly track: PropertyRenovationTrack;
        readonly cost: MoneyString;
        readonly previousHourlyRent: MoneyString;
        readonly newHourlyRent: MoneyString;
        readonly addedHourlyRent: MoneyString;
        readonly previousResaleValue: MoneyString;
        readonly newResaleValue: MoneyString;
      }
    | { readonly ok: false; readonly reason: string };
  executeRealEstateSell: (
    propertyId: string,
  ) =>
    | {
        readonly ok: true;
        readonly resaleValue: MoneyString;
        readonly lostHourlyRent: MoneyString;
        readonly investedTotal: MoneyString;
      }
    | { readonly ok: false; readonly reason: string };
  buyCryptoUsd: (cryptoId: string, usdAmount: MoneyString) => boolean;
  buyCryptoQuantity: (cryptoId: string, quantity: string) => boolean;
  sellCryptoFraction: (cryptoId: string, fraction: number) => boolean;
  sellCryptoQuantity: (cryptoId: string, quantity: string) => boolean;

  resolveExecutiveCrisis: (option: CrisisOptionId) => boolean;
  buyEstate: (estateId: EstateId) => boolean;
  upgradeResidenceSecurity: () => boolean;
  buyVaultAsset: (assetId: VaultAssetId, quantity: number) => boolean;
  sellVaultAsset: (assetId: VaultAssetId, quantity: number) => boolean;
  expandVaultChamber: (assetId: VaultAssetId, packageId: VaultExpansionPackageId) => boolean;

  tickForeground: () => void;
  flushActivePlaytime: () => void;
  flushSave: (force?: boolean) => Promise<void>;
  handleResume: () => Promise<void>;
  dismissOfflineModal: () => void;
  dismissAchievementToast: () => void;
  claimDailyContract: (contractId: string) => boolean;
  applyCoopDividendBridge: (
    coopUserId: string,
    receipts: readonly CoopDividendBridgeReceipt[],
  ) => { readonly creditedTotal: MoneyString; readonly newlyClaimedCount: number };
  applySoloToCoopContribution: (
    operationId: string,
    amount: MoneyString,
  ) => { readonly ok: boolean; readonly debitedAmount: MoneyString; readonly alreadyApplied: boolean };
  claimDailyStreakBonus: () => boolean;
  refreshDailyContracts: () => void;
  clearError: () => void;
  updatePreferences: (partial: Partial<UserPreferences>) => Promise<void>;
  exportBackupJson: () => Promise<ExportSaveResult>;
  importBackupJson: (rawJson: string) => Promise<ImportSaveResult>;
  restorePreviousBackup: () => Promise<ImportSaveResult>;
  bindPlayGamesOwner: (
    playerId: string,
  ) => Promise<{ readonly ok: boolean; readonly reason?: string }>;
  applyPlayGamesSyncUpdate: (updater: (state: GameState) => GameState) => Promise<void>;
  getStateGeneration: () => number;
  resetProgress: () => Promise<void>;
}

function createBootFallbackState(): GameState {
  const now = sessionClock.nowMs();
  return createInitialGameState(now & 0xffffffff, now);
}

function prependTransactions(
  existing: readonly TransactionRecord[],
  incoming: readonly TransactionRecord[],
): readonly TransactionRecord[] {
  if (incoming.length === 0) {
    return existing;
  }
  return [...incoming, ...existing].slice(0, 50);
}

const SAVE_DEBOUNCE_MS = 1200;
let saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSaveTransactions: TransactionRecord[] = [];
let stateGeneration = 0;
let tapRateLimiterState: TapRateLimiterState = createTapRateLimiterState();
let activePlayAnchorMonoMs: number | null = null;
let pendingActivePlayDeltaMs = 0;
let dailyFreeBoostClaimLock = false;

function resetTapRateLimiter(): void {
  tapRateLimiterState = createTapRateLimiterState();
  activePlayAnchorMonoMs = null;
  pendingActivePlayDeltaMs = 0;
}

function cancelScheduledSave(): void {
  if (saveDebounceTimer !== null) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }
}

export const useGameStore = create<GameStoreState>((set, get) => {
  const scheduleCoalescedSave = (txs: readonly TransactionRecord[]): void => {
    if (txs.length > 0) {
      pendingSaveTransactions.push(...txs);
    }
    cancelScheduledSave();
    saveDebounceTimer = setTimeout(() => {
      saveDebounceTimer = null;
      if (!get().autosaveBlocked) {
        void get().flushSave(false);
      }
    }, SAVE_DEBOUNCE_MS);
  };

  const hasQualifyingInvestmentSpend = (
    prevState: GameState,
    result: EngineResult<unknown>,
  ): boolean => {
    if (!result.ok) {
      return false;
    }
    const spent = subMoney(prevState.profile.balance, result.state.profile.balance);
    return gteMoney(spent, DAILY_CONTRACTS_CONFIG.MIN_INVESTMENT_TRADE_USD);
  };

  type ProgressTrackingOptions = {
    readonly metric?: DailyContractMetricId;
    readonly metricDelta?: number;
    readonly counter?: keyof Pick<
      AchievementsCounters,
      | 'crisesResolved'
      | 'positiveCrisesResolved'
      | 'auctionsWonAndSold'
      | 'profitableRestoredAuctions'
      | 'projectsCompletedOrLaunched'
      | 'esportsTournamentsWon'
      | 'excellentGamesReleased'
      | 'propertyProjectsCompleted'
      | 'fashionCollectionsLaunched'
      | 'fullContractDaysCompleted'
      | 'profitableInvestmentSales'
    >;
    readonly counterDelta?: number;
    readonly extraCounters?: Partial<
      Record<
        | 'crisesResolved'
        | 'positiveCrisesResolved'
        | 'auctionsWonAndSold'
        | 'profitableRestoredAuctions'
        | 'projectsCompletedOrLaunched'
        | 'esportsTournamentsWon'
        | 'excellentGamesReleased'
        | 'propertyProjectsCompleted'
        | 'fashionCollectionsLaunched'
        | 'fullContractDaysCompleted'
        | 'profitableInvestmentSales',
        number
      >
    >;
    readonly realizedInvestmentProfit?: MoneyString;
    readonly ignoreCashEarnedProgress?: boolean;
    readonly evaluationDomains?: readonly AchievementDomain[];
    readonly skipNetWorthEval?: boolean;
  };

  const buildAchievementToastFromIds = (
    ids: readonly string[],
  ): AchievementToastItem | null => {
    if (ids.length === 0) return null;
    let primaryId = ids[0]!;
    let unlockedCardId: BankCardId | undefined;
    let highestRankScore = -1;
    const rarityScore: Record<string, number> = {
      common: 0,
      uncommon: 1,
      rare: 2,
      epic: 3,
      legendary: 4,
      mythic: 5,
    };

    for (const achId of ids) {
      const spec = findAchievementSpec(achId);
      if (spec?.rewardCardId && !unlockedCardId) {
        unlockedCardId = spec.rewardCardId;
        primaryId = achId;
      }
      const score = spec ? (rarityScore[spec.rarity] ?? 0) : 0;
      if (!unlockedCardId && score > highestRankScore) {
        highestRankScore = score;
        primaryId = achId;
      }
    }

    if (ids.length === 1) {
      return {
        kind: 'single',
        achievementId: primaryId,
        unlockedCardId,
      };
    }

    return {
      kind: 'batch',
      count: ids.length,
      primaryAchievementId: primaryId,
      unlockedCardId,
    };
  };

  const enqueueAchievementToast = (toastItem: AchievementToastItem): void => {
    set((prev) => {
      const nextQueue = [...prev.achievementToastQueue, toastItem].slice(-3);
      return {
        achievementToastQueue: nextQueue,
        pendingAchievementToast: nextQueue[0] ?? null,
      };
    });
  };

  const syncDailyAndAchievements = (
    prevState: GameState,
    rawNextState: GameState,
    nowMs: number,
    options?: ProgressTrackingOptions,
  ): { readonly state: GameState; readonly unlockedIds: readonly string[] } => {
    let working = ensureDailyContractsCurrent(rawNextState, nowMs);

    if (!options?.ignoreCashEarnedProgress) {
      const earnedDelta = subMoney(
        working.profile.totalEarnedLifetime,
        prevState.profile.totalEarnedLifetime,
      );
      if (gtMoney(earnedDelta, ZERO_MONEY)) {
        working = recordDailyContractMoneyProgress(working, earnedDelta, nowMs);
      }
    }

    if (options?.metric) {
      working = recordDailyContractProgress(
        working,
        options.metric,
        options.metricDelta ?? 1,
        nowMs,
      );
    }

    // Track newly completed daily contracts in analytics
    const prevContracts = prevState.dailyContracts?.contracts ?? [];
    const nextContracts = working.dailyContracts?.contracts ?? [];
    if (prevContracts.length > 0 && nextContracts.length > 0) {
      for (const nextItem of nextContracts) {
        if (nextItem.claimed || !isDailyContractComplete(nextItem)) continue;
        const prevItem = prevContracts.find((p) => p.id === nextItem.id);
        if (prevItem && !isDailyContractComplete(prevItem)) {
          analyticsService.track({
            name: 'daily_contract_completed',
            params: {
              templateId: nextItem.templateId,
              difficulty: nextItem.difficulty ?? 'medium',
            },
          });
        }
      }
    }

    if (options?.counter) {
      working = incrementAchievementCounter(
        working,
        options.counter,
        options.counterDelta ?? 1,
      );
    }
    if (options?.extraCounters) {
      for (const [key, delta] of Object.entries(options.extraCounters)) {
        if (delta && delta > 0) {
          working = incrementAchievementCounter(
            working,
            key as NonNullable<ProgressTrackingOptions['counter']>,
            delta,
          );
        }
      }
    }

    if (options?.realizedInvestmentProfit !== undefined) {
      working = recordRealizedInvestmentProfit(working, options.realizedInvestmentProfit);
    }

    const evalRes = evaluateAchievements(
      working,
      nowMs,
      options?.evaluationDomains || options?.skipNetWorthEval
        ? {
            domains: options.evaluationDomains,
            skipNetWorth: options.skipNetWorthEval,
          }
        : undefined,
    );
    working = evalRes.state;

    if (evalRes.newlyUnlockedIds.length > 0) {
      for (const achId of evalRes.newlyUnlockedIds) {
        const spec = findAchievementSpec(achId);
        analyticsService.track({
          name: 'achievement_unlocked',
          params: {
            achievementId: achId,
            category: spec?.category,
            rarity: spec?.rarity,
            unlockedCardId: spec?.rewardCardId,
          },
        });
      }
      emitPlayGamesSyncTrigger('unlock');
      soundService.playSfx('achievement_unlocked');
      const toast = buildAchievementToastFromIds(evalRes.newlyUnlockedIds);
      if (toast) {
        enqueueAchievementToast(toast);
      }
    } else if (
      options?.metric === 'taps_performed' ||
      options?.counter ||
      options?.extraCounters
    ) {
      emitPlayGamesSyncTrigger('progress');
    }

    return { state: working, unlockedIds: evalRes.newlyUnlockedIds };
  };

  const commitEngineAction = (
    result: EngineResult<{ readonly transaction?: TransactionRecord }>,
    successSfx: SfxKey | null,
    progressOptions?: ProgressTrackingOptions,
  ): boolean => {
    if (!result.ok) {
      soundService.playSfx(
        result.reason === 'insufficient_funds' ? 'insufficient_funds' : 'ui_error',
      );
      set({ lastErrorReason: result.reason });
      return false;
    }

    const nowMs = sessionClock.nowMs();
    const prevState = get().gameState;
    const prevRank = prevState.empireProgression?.unlockedRankId;
    const rankedState = syncEmpireProgression(result.state, nowMs);
    const { state: nextGameState } = syncDailyAndAchievements(
      prevState,
      rankedState,
      nowMs,
      progressOptions,
    );
    const nextRank = nextGameState.empireProgression?.unlockedRankId;
    if (prevRank && nextRank && nextRank !== prevRank) {
      soundService.playSfx('rank_up');
    } else if (successSfx !== null) {
      soundService.playSfx(successSfx);
    }
    const txs = result.transaction ? [result.transaction] : [];
    const nextTransactions = prependTransactions(get().recentTransactions, txs);
    const persistBlocked = get().autosaveBlocked;
    set({
      gameState: nextGameState,
      recentTransactions: nextTransactions,
      lastErrorReason: null,
      isDirty: !persistBlocked,
    });
    if (!persistBlocked) {
      scheduleCoalescedSave(txs);
    }
    return true;
  };

  const runRewardedPlacement = async (
    placement: RewardedAdPlacement,
    sfx: SfxKey,
    buildResult: (
      rewardId: string,
      nowMs: number,
    ) => EngineResult<{ readonly transaction?: TransactionRecord }>,
  ): Promise<boolean> => {
    if (get().adWatchingPlacement !== null) {
      return false;
    }
    if (!isAdsUnlockedForPlayer(get().gameState, resolveAdGracePeriodMs())) {
      return false;
    }
    const startGen = stateGeneration;
    set({ adWatchingPlacement: placement, adErrorCode: null });
    analyticsService.track({ name: 'rewarded_ad_started', params: { placement } });
    try {
      const res = await adsService.showRewardedAd(placement);
      analyticsService.track({
        name: 'rewarded_ad_completed',
        params: { placement, rewarded: res.rewarded },
      });
      if (stateGeneration !== startGen) {
        return false;
      }
      if (!res.rewarded || res.placement !== placement || !res.rewardId) {
        set({ adErrorCode: res.errorCode ?? 'network_error' });
        soundService.playSfx(res.errorCode === 'user_dismissed' ? 'ui_cancel' : 'ui_error');
        return false;
      }
      return commitEngineAction(buildResult(res.rewardId, sessionClock.nowMs()), sfx);
    } catch {
      if (stateGeneration === startGen) {
        set({ adErrorCode: 'network_error' });
        soundService.playSfx('ui_error');
      }
      return false;
    } finally {
      set({ adWatchingPlacement: null });
    }
  };

  return {
    isHydrated: false,
    gameState: createBootFallbackState(),
    recentTransactions: [],
    preferences: DEFAULT_PREFERENCES,
    pendingOfflineModal: null,
    pendingAchievementToast: null,
    achievementToastQueue: [],
    feedbackModalOpen: false,
    feedbackModalSource: 'auto_prompt',
    adWatchingPlacement: null,
    adErrorCode: null,
    lastErrorReason: null,
    isDirty: false,
    persistenceStatus: 'uninitialized',
    autosaveBlocked: false,
    lastPersistenceMessage: null,

    bootstrap: async () => {
      if (get().isHydrated) {
        return;
      }

      await soundService.init();
      resetTapRateLimiter();

      const nowMs = sessionClock.syncOnResume();
      const [loadedPrefs, loadResult, loadedTx] = await Promise.all([
        loadPreferences(),
        loadGameStateDetailed(nowMs),
        loadRecentTransactions(30),
      ]);

      const mergedPrefs: Required<UserPreferences> = {
        audioEnabled: loadedPrefs.audioEnabled ?? DEFAULT_PREFERENCES.audioEnabled,
        sfxEnabled: loadedPrefs.sfxEnabled ?? DEFAULT_PREFERENCES.sfxEnabled,
        musicEnabled: loadedPrefs.musicEnabled ?? DEFAULT_PREFERENCES.musicEnabled,
        introSoundEnabled: loadedPrefs.introSoundEnabled ?? DEFAULT_PREFERENCES.introSoundEnabled,
        hapticsEnabled: loadedPrefs.hapticsEnabled ?? DEFAULT_PREFERENCES.hapticsEnabled,
        masterVolume: loadedPrefs.masterVolume ?? DEFAULT_PREFERENCES.masterVolume,
        musicVolume: loadedPrefs.musicVolume ?? DEFAULT_PREFERENCES.musicVolume,
        sfxVolume: loadedPrefs.sfxVolume ?? DEFAULT_PREFERENCES.sfxVolume,
        tutorialCompleted: loadedPrefs.tutorialCompleted ?? DEFAULT_PREFERENCES.tutorialCompleted,
        language: loadedPrefs.language ?? DEFAULT_PREFERENCES.language,
        feedbackSubmitted: loadedPrefs.feedbackSubmitted ?? DEFAULT_PREFERENCES.feedbackSubmitted,
        feedbackDismissedForever:
          loadedPrefs.feedbackDismissedForever ?? DEFAULT_PREFERENCES.feedbackDismissedForever,
        feedbackNextPromptAtMs:
          loadedPrefs.feedbackNextPromptAtMs ?? DEFAULT_PREFERENCES.feedbackNextPromptAtMs,
        feedbackActivePlayMs:
          loadedPrefs.feedbackActivePlayMs ?? DEFAULT_PREFERENCES.feedbackActivePlayMs,
      };

      soundService.setPreferences(mergedPrefs);
      if (i18n.language !== mergedPrefs.language) {
        await i18n.changeLanguage(mergedPrefs.language);
      }
      analyticsService.track({ name: 'app_opened', params: { language: mergedPrefs.language } });

      let finalState: GameState;
      let offlineModal: OfflineSettlementSummary | null = null;
      let transactions: readonly TransactionRecord[] = loadedTx;
      let autosaveBlocked = false;
      let lastPersistenceMessage: string | null = null;
      let retroactiveToast: AchievementToastItem | null = null;

      if (loadResult.status === 'ok' || loadResult.status === 'recovered_from_backup') {
        const settled = settleTimeElapsed(loadResult.state, nowMs);
        finalState = applyStudioOfflineDigests(settled.state, settled.summary);
        const newTxs = settled.transaction ? [settled.transaction] : [];
        if (newTxs.length > 0) {
          transactions = prependTransactions(transactions, newTxs);
        }
        if (
          settled.summary.cappedElapsedMs >= ECONOMY_CONFIG.MIN_OFFLINE_MODAL_SECONDS * 1000 &&
          gtMoney(settled.summary.earned, ZERO_MONEY)
        ) {
          offlineModal = settled.summary;
        }
        await saveGameSnapshot(finalState, newTxs);
        if (loadResult.status === 'recovered_from_backup') {
          lastPersistenceMessage = loadResult.message;
        }
        if (loadResult.retroactiveUnlockedIds && loadResult.retroactiveUnlockedIds.length > 0) {
          emitPlayGamesSyncTrigger('unlock');
          retroactiveToast = buildAchievementToastFromIds(loadResult.retroactiveUnlockedIds);
        }
      } else if (loadResult.status === 'empty') {
        finalState = createInitialGameState(nowMs & 0xffffffff, nowMs);
        await saveGameSnapshot(finalState);
      } else {
        // Explicit corruption / read / version / migration error: block autosaves to preserve SQLite evidence.
        finalState = createInitialGameState(nowMs & 0xffffffff, nowMs);
        autosaveBlocked = true;
        lastPersistenceMessage = loadResult.message;
      }

      const resolvedPrefs: Required<UserPreferences> = {
        ...mergedPrefs,
        tutorialCompleted:
          loadedPrefs.tutorialCompleted ??
          (loadResult.status !== 'empty' &&
            (finalState.businesses.length > 0 || finalState.profile.totalTaps > 0)),
      };

      const initialToastQueue = retroactiveToast ? [retroactiveToast] : [];
      activePlayAnchorMonoMs = sessionClock.monotonicNowMs();
      pendingActivePlayDeltaMs = 0;
      set({
        isHydrated: true,
        gameState: finalState,
        recentTransactions: transactions,
        preferences: resolvedPrefs,
        pendingOfflineModal: offlineModal,
        pendingAchievementToast: initialToastQueue[0] ?? null,
        achievementToastQueue: initialToastQueue,
        isDirty: false,
        persistenceStatus: loadResult.status,
        autosaveBlocked,
        lastPersistenceMessage,
      });
    },

    tap: () => {
      const nowMs = sessionClock.nowMs();
      const monoMs = sessionClock.monotonicNowMs();
      const prevState = get().gameState;
      const result = enginePerformTap(prevState, nowMs, {
        rateLimiter: tapRateLimiterState,
        monotonicNowMs: monoMs,
      });
      if (result.rateLimiter) {
        tapRateLimiterState = result.rateLimiter;
      }
      if (!result.accepted) {
        return null;
      }
      const nextThreshold = getNextLockedEmpireThreshold(result.state);
      const peakNw = result.state.achievements?.counters.peakNetWorth ?? ZERO_MONEY;
      const shouldCheckEmpire =
        nextThreshold !== null &&
        (gteMoney(addMoney(peakNw, result.earned), nextThreshold) ||
          gteMoney(result.state.profile.balance, nextThreshold));
      const { state: syncedState } = syncDailyAndAchievements(prevState, result.state, nowMs, {
        metric: 'taps_performed',
        metricDelta: 1,
        evaluationDomains: shouldCheckEmpire ? ['earnings', 'empire', 'secrets'] : ['earnings'],
        skipNetWorthEval: !shouldCheckEmpire,
      });
      soundService.playSfx('tap_money');
      set({
        gameState: syncedState,
        isDirty: true,
        lastErrorReason: null,
      });
      return result.earned;
    },

    tapBatch: (count) => {
      const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
      if (safeCount === 0) {
        return [];
      }

      const nowMs = sessionClock.nowMs();
      const monoMs = sessionClock.monotonicNowMs();
      const prevState = get().gameState;
      let nextState = prevState;
      let nextLimiter = tapRateLimiterState;
      const earnedList: MoneyString[] = [];

      for (let i = 0; i < safeCount; i += 1) {
        const result = enginePerformTap(nextState, nowMs, {
          rateLimiter: nextLimiter,
          monotonicNowMs: monoMs,
        });
        if (result.rateLimiter) {
          nextLimiter = result.rateLimiter;
        }
        if (!result.accepted) {
          break;
        }
        nextState = result.state;
        earnedList.push(result.earned);
      }

      tapRateLimiterState = nextLimiter;

      if (earnedList.length === 0) {
        return [];
      }

      const earnedTotal = subMoney(
        nextState.profile.totalEarnedLifetime,
        prevState.profile.totalEarnedLifetime,
      );
      const nextThreshold = getNextLockedEmpireThreshold(nextState);
      const peakNw = nextState.achievements?.counters.peakNetWorth ?? ZERO_MONEY;
      const shouldCheckEmpire =
        nextThreshold !== null &&
        (gteMoney(addMoney(peakNw, earnedTotal), nextThreshold) ||
          gteMoney(nextState.profile.balance, nextThreshold));

      const { state: syncedState } = syncDailyAndAchievements(prevState, nextState, nowMs, {
        metric: 'taps_performed',
        metricDelta: earnedList.length,
        evaluationDomains: shouldCheckEmpire ? ['earnings', 'empire', 'secrets'] : ['earnings'],
        skipNetWorthEval: !shouldCheckEmpire,
      });
      soundService.playSfx('tap_money');
      set({
        gameState: syncedState,
        isDirty: true,
        lastErrorReason: null,
      });
      return earnedList;
    },

    upgradeTap: () =>
      commitEngineAction(engineUpgradeTapLevel(get().gameState, sessionClock.nowMs()), 'tap_upgrade'),

    buyBusiness: (sectorId, customName) => {
      const ok = commitEngineAction(
        engineBuyBusiness(get().gameState, sectorId, customName, sessionClock.nowMs()),
        'business_open',
        { metric: 'business_opened_or_upgraded', metricDelta: 1 },
      );
      if (ok) {
        analyticsService.track({ name: 'business_purchased', params: { sectorId } });
      }
      return ok;
    },

    upgradeBusiness: (businessId) =>
      commitEngineAction(
        engineUpgradeBusiness(get().gameState, businessId, sessionClock.nowMs()),
        'business_upgrade',
        { metric: 'business_opened_or_upgraded', metricDelta: 1 },
      ),

    startBusinessUpgrade: (businessId) => {
      const nowMs = sessionClock.nowMs();
      const target = get().gameState.businesses.find((b) => b.id === businessId);
      const ok = commitEngineAction(
        engineStartBusinessUpgrade(get().gameState, businessId, nowMs),
        'project_started',
        { metric: 'business_opened_or_upgraded', metricDelta: 1 },
      );
      if (ok && target) {
        analyticsService.track({
          name: 'business_upgrade_started',
          params: {
            sectorId: target.sectorId,
            targetLevel: target.level + 1,
            durationSeconds: getBusinessUpgradeDurationSeconds(target.sectorId, target.level),
          },
        });
      }
      return ok;
    },

    clearAdError: () => {
      set({ adErrorCode: null });
    },

    watchAdForTapBoost: async () => {
      if (!isTapAdBoostAvailable(get().gameState.adBoosts, sessionClock.nowMs())) {
        return false;
      }
      return runRewardedPlacement('tap_boost_30s', 'rewarded_ad_success', (rewardId, nowMs) =>
        engineActivateTapAdBoost(get().gameState, rewardId, nowMs),
      );
    },

    claimDailyFreeTapBoost: () => {
      if (dailyFreeBoostClaimLock) {
        return false;
      }
      dailyFreeBoostClaimLock = true;
      try {
        const res = engineClaimDailyFreeTapBoost(get().gameState, sessionClock.nowMs());
        const ok = commitEngineAction(res, 'rewarded_ad_success');
        if (ok) {
          void get().flushSave(true);
        }
        return ok;
      } finally {
        dailyFreeBoostClaimLock = false;
      }
    },

    watchAdForBusinessIncomeBoost: async () =>
      runRewardedPlacement('income_boost_30pct_4h', 'income_boost', (rewardId, nowMs) =>
        engineActivateBusinessIncomeAdBoost(get().gameState, rewardId, nowMs),
      ),

    watchAdForUpgradeSpeedup: async (businessId) =>
      runRewardedPlacement('upgrade_speedup', 'rewarded_ad_success', (rewardId, nowMs) =>
        engineSpeedUpBusinessUpgrade(get().gameState, businessId, rewardId, nowMs),
      ),

    watchAdForOfflineDouble: async () => {
      const pending = get().pendingOfflineModal;
      if (!pending) return false;
      const ok = await runRewardedPlacement('offline_bonus_2x', 'offline_income_claim', (rewardId, nowMs) => {
        if (get().pendingOfflineModal !== pending) {
          return { ok: false, reason: 'project_not_ready', state: get().gameState };
        }
        return engineClaimOfflineAdDouble(get().gameState, pending.earned, rewardId, nowMs);
      });
      if (ok) {
        analyticsService.track({
          name: 'offline_income_claimed',
          params: {
            elapsedSeconds: Math.round(pending.cappedElapsedMs / 1000),
            boosted: true,
          },
        });
        set({ pendingOfflineModal: null });
      }
      return ok;
    },

    completeTutorial: async (skipped = false) => {
      analyticsService.track({ name: 'tutorial_completed', params: { skipped } });
      await get().updatePreferences({ tutorialCompleted: true });
    },

    openFeedbackModal: (source) => {
      set({ feedbackModalOpen: true, feedbackModalSource: source });
    },

    closeFeedbackModal: () => {
      set({ feedbackModalOpen: false });
    },

    snoozeFeedbackPrompt: async () => {
      const nextAt = Date.now() + FEEDBACK_CONFIG.LATER_COOLDOWN_MS;
      set({ feedbackModalOpen: false });
      await get().updatePreferences({ feedbackNextPromptAtMs: nextAt });
    },

    dismissFeedbackForever: async () => {
      set({ feedbackModalOpen: false });
      await get().updatePreferences({ feedbackDismissedForever: true });
    },

    recordFeedbackActivePlay: async (deltaMs) => {
      if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
        return;
      }
      const prefs = get().preferences;
      if (
        prefs.feedbackSubmitted ||
        prefs.feedbackDismissedForever ||
        prefs.feedbackActivePlayMs >= FEEDBACK_CONFIG.MIN_ACTIVE_PLAY_MS
      ) {
        return;
      }
      const nextPlayMs = Math.min(
        FEEDBACK_CONFIG.MIN_ACTIVE_PLAY_MS,
        prefs.feedbackActivePlayMs + Math.round(deltaMs),
      );
      const nextPrefs: Required<UserPreferences> = {
        ...prefs,
        feedbackActivePlayMs: nextPlayMs,
      };
      set({ preferences: nextPrefs });
      await savePreferences(nextPrefs);
    },

    submitPlayerFeedback: async (rating, message, source) => {
      const state = get().gameState;
      const prefs = get().preferences;
      const result = await feedbackService.submit({
        rating,
        message,
        source,
        language: prefs.language,
        businessesCount: state.businesses.length,
        tapLevel: state.profile.tapLevel,
        rankId: state.empireProgression.unlockedRankId,
      });

      if (result.ok) {
        soundService.playSfx('ui_confirm');
        analyticsService.track({
          name: 'feedback_submitted',
          params: { rating, length: message.trim().length, source },
        });
        await get().updatePreferences({
          feedbackSubmitted: true,
          feedbackNextPromptAtMs: 0,
        });
      }

      return result;
    },

    hireStreetStandClerk: (businessId) =>
      commitEngineAction(
        engineHireStreetStandClerk(get().gameState, businessId, sessionClock.nowMs()),
        'employee_hire',
      ),

    fireStreetStandClerk: (businessId) =>
      commitEngineAction(engineFireStreetStandClerk(get().gameState, businessId), null),

    unlockStreetStandUpgrade: (businessId, upgradeId) =>
      commitEngineAction(
        engineUnlockStreetStandUpgrade(get().gameState, businessId, upgradeId, sessionClock.nowMs()),
        'product_launch',
      ),

    hireCoffeeBarista: (businessId) =>
      commitEngineAction(
        engineHireCoffeeBarista(get().gameState, businessId, sessionClock.nowMs()),
        'employee_hire',
      ),

    fireCoffeeBarista: (businessId) =>
      commitEngineAction(engineFireCoffeeBarista(get().gameState, businessId), null),

    unlockCoffeeMenuItem: (businessId, itemId) =>
      commitEngineAction(
        engineUnlockCoffeeMenuItem(get().gameState, businessId, itemId, sessionClock.nowMs()),
        'product_launch',
      ),

    upgradeCoffeeFranchise: (businessId) =>
      commitEngineAction(
        engineUpgradeCoffeeFranchise(get().gameState, businessId, sessionClock.nowMs()),
        'business_upgrade',
      ),

    hireGameStudioStaff: (businessId, role) =>
      commitEngineAction(
        engineHireGameStudioStaff(get().gameState, businessId, role, sessionClock.nowMs()),
        'employee_hire',
      ),

    fireGameStudioStaff: (businessId, role) =>
      commitEngineAction(
        engineFireGameStudioStaff(get().gameState, businessId, role, sessionClock.nowMs()),
        null,
      ),

    startGameProject: (businessId, title, genre, scope, focus, franchiseId, themeId) =>
      commitEngineAction(
        engineStartGameProject(
          get().gameState,
          businessId,
          title,
          genre,
          scope,
          focus,
          sessionClock.nowMs(),
          { franchiseId, themeId },
        ),
        'project_started',
        { metric: 'sector_projects_launched', metricDelta: 1, counter: 'projectsCompletedOrLaunched', counterDelta: 1 },
      ),

    chooseGamePlaytest: (businessId, choice) =>
      commitEngineAction(
        engineChooseGamePlaytest(get().gameState, businessId, choice, sessionClock.nowMs()),
        'project_completed',
      ),

    releaseGameProjectDetailed: (businessId) => {
      const prevState = get().gameState;
      const prevBestScore =
        prevState.businesses.find((b) => b.id === businessId)?.gameStudioState?.lifetimeStats
          ?.bestScore ?? 0;
      const res = engineReleaseGameProject(prevState, businessId, sessionClock.nowMs());
      const isExcellent = res.ok && res.game.score >= GAME_STUDIO_EXCELLENT_SCORE;
      const isNewBestScore = res.ok && res.game.score > prevBestScore && prevBestScore > 0;
      const ok = commitEngineAction(res, 'product_launch', {
        metric: 'sector_projects_launched',
        metricDelta: 1,
        extraCounters: {
          projectsCompletedOrLaunched: 1,
          ...(isExcellent ? { excellentGamesReleased: 1 } : {}),
        },
      });
      if (!ok || !res.ok) {
        return {
          ok: false,
          reason: res.ok ? 'invalid_action' : res.reason,
        };
      }
      return {
        ok: true,
        game: res.game,
        payout: res.payout,
        fansGained: res.fansGained,
        franchiseCreated: res.franchiseCreated,
        isNewBestScore,
      };
    },

    releaseGameProject: (businessId) => get().releaseGameProjectDetailed(businessId).ok,

    patchPublishedGame: (businessId, gameId) =>
      commitEngineAction(
        enginePatchPublishedGame(get().gameState, businessId, gameId, sessionClock.nowMs()),
        'project_completed',
      ),

    boostPublishedGame: (businessId, gameId) =>
      commitEngineAction(
        engineBoostPublishedGame(get().gameState, businessId, gameId, sessionClock.nowMs()),
        'income_boost',
      ),

    releaseGameDlc: (businessId, gameId) =>
      commitEngineAction(
        engineReleaseGameDlc(get().gameState, businessId, gameId, sessionClock.nowMs()),
        'product_launch',
      ),

    retirePublishedGame: (businessId, gameId) =>
      commitEngineAction(
        engineRetirePublishedGame(get().gameState, businessId, gameId, sessionClock.nowMs()),
        null,
      ),

    dismissGameStudioDigest: (businessId) =>
      commitEngineAction(engineDismissGameStudioDigest(get().gameState, businessId), null),

    shipSaasFeature: (businessId) =>
      commitEngineAction(
        engineShipSaasFeature(get().gameState, businessId, sessionClock.nowMs()),
        'product_launch',
      ),

    runSaasGrowthCampaign: (businessId) =>
      commitEngineAction(
        engineRunSaasGrowthCampaign(get().gameState, businessId, sessionClock.nowMs()),
        'income_boost',
      ),

    hireSaasEngineer: (businessId) =>
      commitEngineAction(
        engineHireSaasEngineer(get().gameState, businessId, sessionClock.nowMs()),
        'employee_hire',
      ),

    setSaasPlanTier: (businessId, planTier) =>
      commitEngineAction(engineSetSaasPlanTier(get().gameState, businessId, planTier), null),

    unlockSaasModule: (businessId, moduleId) =>
      commitEngineAction(
        engineUnlockSaasModule(get().gameState, businessId, moduleId, sessionClock.nowMs()),
        'product_launch',
        { metric: 'sector_projects_launched', metricDelta: 1, counter: 'projectsCompletedOrLaunched', counterDelta: 1 },
      ),

    resolveSaasSprint: (businessId, sprintId) =>
      commitEngineAction(
        engineResolveSaasSprint(get().gameState, businessId, sprintId, sessionClock.nowMs()),
        'project_completed',
      ),

    signSaasB2bContract: (businessId, contractId) =>
      commitEngineAction(
        engineSignSaasB2bContract(get().gameState, businessId, contractId, sessionClock.nowMs()),
        'contract_signed',
      ),

    hireSaasExecutive: (businessId, role) =>
      commitEngineAction(
        engineHireSaasExecutive(get().gameState, businessId, role, sessionClock.nowMs()),
        'employee_hire',
      ),

    setSaasCeoStrategy: (businessId, strategy) =>
      commitEngineAction(engineSetSaasCeoStrategy(get().gameState, businessId, strategy), null),

    setSaasCeoBudgetCap: (businessId, cap) =>
      commitEngineAction(engineSetSaasCeoBudgetCap(get().gameState, businessId, cap), null),

    upgradeEvBatteryRd: (businessId) =>
      commitEngineAction(
        engineUpgradeEvBatteryRd(get().gameState, businessId, sessionClock.nowMs()),
        'project_completed',
      ),

    unlockEvModel: (businessId, modelId) =>
      commitEngineAction(
        engineUnlockEvModel(get().gameState, businessId, modelId, sessionClock.nowMs()),
        'product_launch',
        { metric: 'sector_projects_launched', metricDelta: 1, counter: 'projectsCompletedOrLaunched', counterDelta: 1 },
      ),

    selectEvModel: (businessId, modelId) =>
      commitEngineAction(engineSelectEvModel(get().gameState, businessId, modelId), null),

    setEvPricingMode: (businessId, pricingMode) =>
      commitEngineAction(engineSetEvPricingMode(get().gameState, businessId, pricingMode), null),

    upgradeEvChargerNetwork: (businessId) =>
      commitEngineAction(
        engineUpgradeEvChargerNetwork(get().gameState, businessId, sessionClock.nowMs()),
        'business_upgrade',
      ),

    signEsportsPlayer: (businessId, tier) =>
      commitEngineAction(
        engineSignEsportsPlayer(get().gameState, businessId, tier, sessionClock.nowMs()),
        'employee_hire',
      ),

    releaseEsportsPlayer: (businessId, playerId) =>
      commitEngineAction(
        engineReleaseEsportsPlayer(get().gameState, businessId, playerId),
        null,
      ),

    startEsportsTournament: (businessId, tournamentId) =>
      commitEngineAction(
        engineStartEsportsTournament(get().gameState, businessId, tournamentId, sessionClock.nowMs()),
        'project_started',
      ),

    claimEsportsTournament: (businessId) => {
      const res = engineClaimEsportsTournament(get().gameState, businessId, sessionClock.nowMs());
      const won = res.ok && res.placement === 1;
      const sfx: SfxKey = won ? 'tournament_win' : 'milestone_completed';
      return commitEngineAction(
        res,
        sfx,
        won ? { counter: 'esportsTournamentsWon', counterDelta: 1 } : undefined,
      );
    },

    refreshAuctionMarket: (businessId, expressPaid = false) =>
      commitEngineAction(
        engineRefreshAuctionMarket(get().gameState, businessId, sessionClock.nowMs(), expressPaid),
        expressPaid ? 'purchase_success' : null,
      ),

    inspectAuctionOffer: (businessId, offerId) =>
      commitEngineAction(
        engineInspectAuctionOffer(get().gameState, businessId, offerId, sessionClock.nowMs()),
        null,
      ),

    buyAuctionOfferDirect: (businessId, offerId) =>
      commitEngineAction(
        engineBuyAuctionOfferDirect(get().gameState, businessId, offerId, sessionClock.nowMs()),
        'auction_won',
      ),

    submitAuctionOfferBid: (businessId, offerId, bidPrice) => {
      const res = engineSubmitAuctionOfferBid(
        get().gameState,
        businessId,
        offerId,
        bidPrice,
        sessionClock.nowMs(),
      );
      const ok = commitEngineAction(
        res,
        res.ok && res.outcome === 'accepted' ? 'auction_won' : null,
      );
      return ok && res.ok ? res.outcome : null;
    },

    restoreAuctionPart: (businessId, lotId, partKey) =>
      commitEngineAction(
        engineRestoreAuctionPart(get().gameState, businessId, lotId, partKey, sessionClock.nowMs()),
        'project_completed',
      ),

    sellAuctionLotInstantDetailed: (businessId, lotId) => {
      const prevState = get().gameState;
      const targetLot = prevState.businesses
        .find((b) => b.id === businessId)
        ?.auctionState?.inventory.find((item) => item.id === lotId);
      const res = engineSellAuctionLotInstant(
        prevState,
        businessId,
        lotId,
        sessionClock.nowMs(),
      );
      const isProfitableRestored =
        res.ok && res.wasRestored && gtMoney(res.netProfit, ZERO_MONEY);
      const ok = commitEngineAction(res, 'sale_success', {
        metric: 'auctions_sold',
        metricDelta: 1,
        extraCounters: {
          auctionsWonAndSold: 1,
          ...(isProfitableRestored ? { profitableRestoredAuctions: 1 } : {}),
        },
      });
      if (!ok || !res.ok) {
        return { ok: false, reason: res.ok ? 'invalid_input' : res.reason };
      }
      return {
        ok: true,
        mode: 'instant',
        nameKey: targetLot?.nameKey ?? '',
        purchasePrice: targetLot?.purchasePrice ?? ZERO_MONEY,
        inspectionCost: res.inspectionCost,
        restorationSpent: targetLot?.restorationSpent ?? ZERO_MONEY,
        grossSalePrice: res.grossSalePrice,
        commissionFee: res.commissionFee,
        salePrice: res.salePrice,
        netProfit: res.netProfit,
      };
    },

    sellAuctionLotInstant: (businessId, lotId) =>
      get().sellAuctionLotInstantDetailed(businessId, lotId).ok,

    listAuctionLotForSale: (businessId, lotId) =>
      commitEngineAction(
        engineListAuctionLotForSale(get().gameState, businessId, lotId, sessionClock.nowMs()),
        null,
      ),

    claimAuctionListedLotDetailed: (businessId, lotId) => {
      const prevState = get().gameState;
      const targetLot = prevState.businesses
        .find((b) => b.id === businessId)
        ?.auctionState?.inventory.find((item) => item.id === lotId);
      const res = engineClaimAuctionListedLot(
        prevState,
        businessId,
        lotId,
        sessionClock.nowMs(),
      );
      const isProfitableRestored =
        res.ok && res.wasRestored && gtMoney(res.netProfit, ZERO_MONEY);
      const ok = commitEngineAction(res, 'sale_success', {
        metric: 'auctions_sold',
        metricDelta: 1,
        extraCounters: {
          auctionsWonAndSold: 1,
          ...(isProfitableRestored ? { profitableRestoredAuctions: 1 } : {}),
        },
      });
      if (!ok || !res.ok) {
        return { ok: false, reason: res.ok ? 'invalid_input' : res.reason };
      }
      return {
        ok: true,
        mode: 'listed',
        nameKey: targetLot?.nameKey ?? '',
        purchasePrice: targetLot?.purchasePrice ?? ZERO_MONEY,
        inspectionCost: res.inspectionCost,
        restorationSpent: targetLot?.restorationSpent ?? ZERO_MONEY,
        grossSalePrice: res.grossSalePrice,
        commissionFee: res.commissionFee,
        salePrice: res.salePrice,
        netProfit: res.netProfit,
      };
    },

    claimAuctionListedLot: (businessId, lotId) =>
      get().claimAuctionListedLotDetailed(businessId, lotId).ok,

    collectAuctionLotToGallery: (businessId, lotId) =>
      commitEngineAction(
        engineCollectAuctionLotToGallery(get().gameState, businessId, lotId, sessionClock.nowMs()),
        'collectible_obtained',
      ),

    configureAuctionAutoSeller: (businessId, enabled, minMarginPct) =>
      commitEngineAction(
        engineConfigureAuctionAutoSeller(get().gameState, businessId, enabled, minMarginPct),
        null,
      ),

    unlockAirlineRegion: (businessId, regionId) =>
      commitEngineAction(
        engineUnlockAirlineRegion(get().gameState, businessId, regionId, sessionClock.nowMs()),
        'business_upgrade',
      ),

    buyAirlineAircraftBatch: (businessId, aircraftClass, quantity) =>
      commitEngineAction(
        engineBuyAirlineAircraftBatch(
          get().gameState,
          businessId,
          aircraftClass,
          quantity,
          sessionClock.nowMs(),
        ),
        'vehicle_purchase',
      ),

    openAirlineRoute: (businessId, routeId, serviceModel) =>
      commitEngineAction(
        engineOpenAirlineRoute(
          get().gameState,
          businessId,
          routeId,
          serviceModel,
          sessionClock.nowMs(),
        ),
        'contract_signed',
        { metric: 'sector_projects_launched', metricDelta: 1, counter: 'projectsCompletedOrLaunched', counterDelta: 1 },
      ),

    assignAircraftToRoute: (businessId, routeId, aircraftClass, delta) =>
      commitEngineAction(
        engineAssignAircraftToRoute(get().gameState, businessId, routeId, aircraftClass, delta),
        null,
      ),

    setAirlineRouteModel: (businessId, routeId, serviceModel) =>
      commitEngineAction(
        engineSetAirlineRouteModel(get().gameState, businessId, routeId, serviceModel),
        null,
      ),

    maintainAirlineFleet: (businessId) =>
      commitEngineAction(
        engineMaintainAirlineFleet(get().gameState, businessId, sessionClock.nowMs()),
        'project_completed',
      ),

    hireAirlineOpsDirector: (businessId) =>
      commitEngineAction(
        engineHireAirlineOpsDirector(get().gameState, businessId, sessionClock.nowMs()),
        'employee_hire',
      ),

    toggleAirlineOpsDirectorAuto: (businessId, enabled) =>
      commitEngineAction(
        engineToggleAirlineOpsDirectorAuto(get().gameState, businessId, enabled),
        null,
      ),

    setNeobankRates: (businessId, depositRatePct, loanRatePct) =>
      commitEngineAction(
        engineSetNeobankRates(get().gameState, businessId, depositRatePct, loanRatePct),
        null,
      ),

    setNeobankCreditTier: (businessId, creditRiskTier) =>
      commitEngineAction(
        engineSetNeobankCreditTier(get().gameState, businessId, creditRiskTier),
        null,
      ),

    unlockNeobankProduct: (businessId, productId) =>
      commitEngineAction(
        engineUnlockNeobankProduct(get().gameState, businessId, productId, sessionClock.nowMs()),
        'product_launch',
      ),

    injectNeobankCapital: (businessId, amount) =>
      commitEngineAction(
        engineInjectNeobankCapital(get().gameState, businessId, amount, sessionClock.nowMs()),
        'purchase_success',
      ),

    hireNeobankRiskOfficer: (businessId) =>
      commitEngineAction(
        engineHireNeobankRiskOfficer(get().gameState, businessId, sessionClock.nowMs()),
        'employee_hire',
      ),

    toggleNeobankRiskShield: (businessId, enabled) =>
      commitEngineAction(
        engineToggleNeobankRiskShield(get().gameState, businessId, enabled),
        null,
      ),

    startPropertyDevelopment: (businessId, blueprintId) =>
      commitEngineAction(
        engineStartPropertyDevelopment(get().gameState, businessId, blueprintId, sessionClock.nowMs()),
        'project_started',
        { metric: 'sector_projects_launched', metricDelta: 1, counter: 'projectsCompletedOrLaunched', counterDelta: 1 },
      ),

    claimPropertyDevelopment: (businessId, disposition) =>
      commitEngineAction(
        engineClaimPropertyDevelopment(get().gameState, businessId, disposition, sessionClock.nowMs()),
        disposition === 'sell' ? 'sale_success' : 'residence_purchase',
        { counter: 'propertyProjectsCompleted', counterDelta: 1 },
      ),

    setFashionPositioning: (businessId, positioning) =>
      commitEngineAction(
        engineSetFashionPositioning(get().gameState, businessId, positioning),
        null,
      ),

    launchFashionCollection: (businessId, dropId) =>
      commitEngineAction(
        engineLaunchFashionCollection(get().gameState, businessId, dropId, sessionClock.nowMs()),
        'product_launch',
        {
          metric: 'sector_projects_launched',
          metricDelta: 1,
          extraCounters: {
            projectsCompletedOrLaunched: 1,
            fashionCollectionsLaunched: 1,
          },
        },
      ),

    setAiComputeMode: (businessId, computeMode) =>
      commitEngineAction(engineSetAiComputeMode(get().gameState, businessId, computeMode), null),

    startAiModelTraining: (businessId, modelId) =>
      commitEngineAction(
        engineStartAiModelTraining(get().gameState, businessId, modelId, sessionClock.nowMs()),
        'project_started',
        { metric: 'sector_projects_launched', metricDelta: 1, counter: 'projectsCompletedOrLaunched', counterDelta: 1 },
      ),

    claimAiModelTraining: (businessId) =>
      commitEngineAction(
        engineClaimAiModelTraining(get().gameState, businessId, sessionClock.nowMs()),
        'product_launch',
      ),

    executeBusinessMerger: (blueprintId, customName) =>
      commitEngineAction(
        engineExecuteBusinessMerger(get().gameState, blueprintId, customName, sessionClock.nowMs()),
        'holding_created',
      ),

    startMergerOperation: (businessId, operationId) =>
      commitEngineAction(
        engineStartMergerOperation(get().gameState, businessId, operationId, sessionClock.nowMs()),
        'project_started',
      ),

    claimMergerOperation: (businessId) =>
      commitEngineAction(
        engineClaimMergerOperation(get().gameState, businessId, sessionClock.nowMs()),
        'project_completed',
      ),

    createHolding: (blueprintId, customName, initialMemberIds) =>
      commitEngineAction(
        engineCreateHolding(
          get().gameState,
          blueprintId,
          customName,
          initialMemberIds,
          sessionClock.nowMs(),
        ),
        'holding_created',
      ),

    renameHolding: (holdingId, nextName) =>
      commitEngineAction(engineRenameHolding(get().gameState, holdingId, nextName), null),

    addBusinessToHolding: (holdingId, businessId) =>
      commitEngineAction(
        engineAddBusinessToHolding(get().gameState, holdingId, businessId),
        'business_upgrade',
      ),

    removeBusinessFromHolding: (holdingId, businessId) =>
      commitEngineAction(
        engineRemoveBusinessFromHolding(get().gameState, holdingId, businessId),
        null,
      ),

    upgradeHoldingTier: (holdingId) =>
      commitEngineAction(
        engineUpgradeHoldingTier(get().gameState, holdingId, sessionClock.nowMs()),
        'business_upgrade',
      ),

    dissolveHolding: (holdingId) =>
      commitEngineAction(engineDissolveHolding(get().gameState, holdingId), null),

    establishEcosystemLink: (blueprintId, sourceBusinessId, targetBusinessId) =>
      commitEngineAction(
        engineEstablishEcosystemLink(
          get().gameState,
          blueprintId,
          sourceBusinessId,
          targetBusinessId,
          sessionClock.nowMs(),
        ),
        'ecosystem_link_created',
      ),

    removeEcosystemLink: (linkId) =>
      commitEngineAction(engineRemoveEcosystemLink(get().gameState, linkId), null),

    sellBusiness: (businessId) =>
      commitEngineAction(engineSellBusiness(get().gameState, businessId, sessionClock.nowMs()), 'sale_success'),

    buyFacility: (facilityId) =>
      commitEngineAction(engineBuyFacility(get().gameState, facilityId, sessionClock.nowMs()), 'business_open'),

    buyVehicleItem: (itemId) =>
      commitEngineAction(engineBuyVehicleItem(get().gameState, itemId, sessionClock.nowMs()), 'vehicle_purchase'),

    sellVehicleItem: (ownedItemId) =>
      commitEngineAction(engineSellVehicleItem(get().gameState, ownedItemId, sessionClock.nowMs()), 'sale_success'),

    buyCollectionItem: (collectionItemId) =>
      commitEngineAction(
        engineBuyCollectionItem(get().gameState, collectionItemId, sessionClock.nowMs()),
        'collectible_obtained',
      ),

    selectBankCard: (cardId) =>
      commitEngineAction(engineSelectBankCard(get().gameState, cardId), 'luxury_purchase'),

    buyStockShares: (stockId, shares) => {
      const prev = get().gameState;
      const res = engineBuyStockShares(prev, stockId, shares, sessionClock.nowMs());
      const qualifies = hasQualifyingInvestmentSpend(prev, res);
      return commitEngineAction(
        res,
        'investment_buy',
        qualifies ? { metric: 'investments_bought', metricDelta: 1 } : undefined,
      );
    },

    sellStockShares: (stockId, shares) => {
      const res = engineSellStockShares(get().gameState, stockId, shares, sessionClock.nowMs());
      return commitEngineAction(
        res,
        'investment_sell',
        res.ok ? { realizedInvestmentProfit: res.realizedProfit } : undefined,
      );
    },

    executeStockBuy: (stockId, shares) => {
      const prev = get().gameState;
      const res = engineBuyStockShares(prev, stockId, shares, sessionClock.nowMs());
      const qualifies = hasQualifyingInvestmentSpend(prev, res);
      const ok = commitEngineAction(
        res,
        'investment_buy',
        qualifies ? { metric: 'investments_bought', metricDelta: 1 } : undefined,
      );
      if (!ok || !res.ok) {
        return { ok: false, reason: res.ok ? 'unknown_error' : res.reason };
      }
      return {
        ok: true,
        assetId: stockId,
        quantity: String(shares),
        grossAmount: res.grossAmount,
        fee: res.fee,
        settledAmount: res.totalCost,
      };
    },

    executeStockSell: (stockId, shares) => {
      const res = engineSellStockShares(get().gameState, stockId, shares, sessionClock.nowMs());
      const ok = commitEngineAction(
        res,
        'investment_sell',
        res.ok ? { realizedInvestmentProfit: res.realizedProfit } : undefined,
      );
      if (!ok || !res.ok) {
        return { ok: false, reason: res.ok ? 'unknown_error' : res.reason };
      }
      return {
        ok: true,
        assetId: stockId,
        quantity: String(shares),
        grossAmount: res.grossProceeds,
        fee: res.fee,
        settledAmount: res.proceeds,
        realizedProfit: res.realizedProfit,
      };
    },

    executeCryptoBuyQuantity: (cryptoId, quantity) => {
      const prev = get().gameState;
      const res = engineBuyCryptoQuantity(prev, cryptoId, quantity, sessionClock.nowMs());
      const qualifies = hasQualifyingInvestmentSpend(prev, res);
      const ok = commitEngineAction(
        res,
        'investment_buy',
        qualifies ? { metric: 'investments_bought', metricDelta: 1 } : undefined,
      );
      if (!ok || !res.ok) {
        return { ok: false, reason: res.ok ? 'unknown_error' : res.reason };
      }
      return {
        ok: true,
        assetId: cryptoId,
        quantity,
        grossAmount: res.grossAmount,
        fee: res.fee,
        settledAmount: res.totalCost,
      };
    },

    executeCryptoSellQuantity: (cryptoId, quantity) => {
      const res = engineSellCryptoQuantity(get().gameState, cryptoId, quantity, sessionClock.nowMs());
      const ok = commitEngineAction(
        res,
        'investment_sell',
        res.ok ? { realizedInvestmentProfit: res.realizedProfit } : undefined,
      );
      if (!ok || !res.ok) {
        return { ok: false, reason: res.ok ? 'unknown_error' : res.reason };
      }
      return {
        ok: true,
        assetId: cryptoId,
        quantity,
        grossAmount: res.grossProceeds,
        fee: res.fee,
        settledAmount: res.proceeds,
        realizedProfit: res.realizedProfit,
      };
    },

    executeCryptoSellFraction: (cryptoId, fraction) => {
      const prev = get().gameState;
      const prevHolding = prev.cryptoHoldings.find((h) => h.cryptoId === cryptoId);
      const res = engineSellCryptoFraction(prev, cryptoId, fraction, sessionClock.nowMs());
      const ok = commitEngineAction(
        res,
        'investment_sell',
        res.ok ? { realizedInvestmentProfit: res.realizedProfit } : undefined,
      );
      if (!ok || !res.ok) {
        return { ok: false, reason: res.ok ? 'unknown_error' : res.reason };
      }
      const afterHolding = res.state.cryptoHoldings.find((h) => h.cryptoId === cryptoId);
      const soldQtyStr = prevHolding
        ? (afterHolding
            ? toDecimal(prevHolding.quantity)
                .minus(toDecimal(afterHolding.quantity))
                .toDecimalPlaces(8)
                .toFixed(8)
            : prevHolding.quantity
          ).replace(/\.?0+$/, '') || '0'
        : '0';
      return {
        ok: true,
        assetId: cryptoId,
        quantity: soldQtyStr,
        grossAmount: res.grossProceeds,
        fee: res.fee,
        settledAmount: res.proceeds,
        realizedProfit: res.realizedProfit,
      };
    },

    toggleWatchlistAsset: (assetId) => {
      const prev = get().gameState;
      const res = engineToggleMarketWatchlistAsset(prev, assetId);
      if (!res.ok) {
        return false;
      }
      const persistBlocked = get().autosaveBlocked;
      set({
        gameState: res.state,
        isDirty: !persistBlocked,
      });
      if (!persistBlocked) {
        scheduleCoalescedSave([]);
      }
      return res.isWatchlisted;
    },

    buyRealEstateProperty: (propertyId) => {
      const prev = get().gameState;
      const res = engineBuyRealEstateProperty(prev, propertyId, sessionClock.nowMs());
      const qualifies = hasQualifyingInvestmentSpend(prev, res);
      return commitEngineAction(
        res,
        'residence_purchase',
        qualifies ? { metric: 'investments_bought', metricDelta: 1 } : undefined,
      );
    },

    upgradeRealEstateProperty: (propertyId, track = 'rental') =>
      commitEngineAction(
        engineUpgradeRealEstateProperty(get().gameState, propertyId, sessionClock.nowMs(), track),
        'business_upgrade',
      ),

    sellRealEstateProperty: (propertyId) =>
      commitEngineAction(
        engineSellRealEstateProperty(get().gameState, propertyId, sessionClock.nowMs()),
        'sale_success',
      ),

    executeRealEstateBuy: (propertyId) => {
      const prev = get().gameState;
      const res = engineBuyRealEstateProperty(prev, propertyId, sessionClock.nowMs());
      const qualifies = hasQualifyingInvestmentSpend(prev, res);
      const ok = commitEngineAction(
        res,
        'residence_purchase',
        qualifies ? { metric: 'investments_bought', metricDelta: 1 } : undefined,
      );
      if (!ok || !res.ok) {
        return { ok: false, reason: res.ok ? 'unknown_error' : res.reason };
      }
      return {
        ok: true,
        property: res.property,
        actualHourlyRent: res.actualHourlyRent,
        estimatedMinRent: res.estimatedMinRent,
        estimatedMaxRent: res.estimatedMaxRent,
        totalHourlyRentAfter: res.totalHourlyRentAfter,
      };
    },

    executeRealEstateRenovate: (propertyId, track) => {
      const res = engineUpgradeRealEstateProperty(
        get().gameState,
        propertyId,
        sessionClock.nowMs(),
        track,
      );
      const ok = commitEngineAction(res, 'business_upgrade');
      if (!ok || !res.ok) {
        return { ok: false, reason: res.ok ? 'unknown_error' : res.reason };
      }
      return {
        ok: true,
        property: res.property,
        track: res.track,
        cost: res.cost,
        previousHourlyRent: res.previousHourlyRent,
        newHourlyRent: res.newHourlyRent,
        addedHourlyRent: res.addedHourlyRent,
        previousResaleValue: res.previousResaleValue,
        newResaleValue: res.newResaleValue,
      };
    },

    executeRealEstateSell: (propertyId) => {
      const res = engineSellRealEstateProperty(get().gameState, propertyId, sessionClock.nowMs());
      const ok = commitEngineAction(res, 'sale_success');
      if (!ok || !res.ok) {
        return { ok: false, reason: res.ok ? 'unknown_error' : res.reason };
      }
      return {
        ok: true,
        resaleValue: res.resaleValue,
        lostHourlyRent: res.lostHourlyRent,
        investedTotal: res.investedTotal,
      };
    },

    buyCryptoUsd: (cryptoId, usdAmount) => {
      const prev = get().gameState;
      const res = engineBuyCryptoUsd(prev, cryptoId, usdAmount, sessionClock.nowMs());
      const qualifies = hasQualifyingInvestmentSpend(prev, res);
      return commitEngineAction(
        res,
        'investment_buy',
        qualifies ? { metric: 'investments_bought', metricDelta: 1 } : undefined,
      );
    },

    buyCryptoQuantity: (cryptoId, quantity) => {
      const prev = get().gameState;
      const res = engineBuyCryptoQuantity(prev, cryptoId, quantity, sessionClock.nowMs());
      const qualifies = hasQualifyingInvestmentSpend(prev, res);
      return commitEngineAction(
        res,
        'investment_buy',
        qualifies ? { metric: 'investments_bought', metricDelta: 1 } : undefined,
      );
    },

    sellCryptoFraction: (cryptoId, fraction) => {
      const res = engineSellCryptoFraction(get().gameState, cryptoId, fraction, sessionClock.nowMs());
      return commitEngineAction(
        res,
        'investment_sell',
        res.ok ? { realizedInvestmentProfit: res.realizedProfit } : undefined,
      );
    },

    sellCryptoQuantity: (cryptoId, quantity) => {
      const res = engineSellCryptoQuantity(get().gameState, cryptoId, quantity, sessionClock.nowMs());
      return commitEngineAction(
        res,
        'investment_sell',
        res.ok ? { realizedInvestmentProfit: res.realizedProfit } : undefined,
      );
    },

    resolveExecutiveCrisis: (option) => {
      const res = engineResolveExecutiveCrisis(get().gameState, option, sessionClock.nowMs());
      return commitEngineAction(res, 'crisis_resolved', {
        metric: 'crisis_resolved',
        metricDelta: 1,
        extraCounters: {
          crisesResolved: 1,
          ...(res.ok && res.wasPositiveOutcome ? { positiveCrisesResolved: 1 } : {}),
        },
      });
    },

    buyEstate: (estateId) =>
      commitEngineAction(engineBuyEstate(get().gameState, estateId, sessionClock.nowMs()), 'residence_purchase'),

    upgradeResidenceSecurity: () =>
      commitEngineAction(engineUpgradeResidenceSecurity(get().gameState, sessionClock.nowMs()), 'vault_open'),

    buyVaultAsset: (assetId, quantity) =>
      commitEngineAction(
        engineBuyVaultAsset(get().gameState, assetId, quantity, sessionClock.nowMs()),
        'metal_purchase',
      ),

    sellVaultAsset: (assetId, quantity) => {
      const res = engineSellVaultAsset(get().gameState, assetId, quantity, sessionClock.nowMs());
      return commitEngineAction(
        res,
        'sale_success',
        res.ok ? { realizedInvestmentProfit: res.realizedProfit } : undefined,
      );
    },

    expandVaultChamber: (assetId, packageId) =>
      commitEngineAction(
        engineExpandVaultChamber(get().gameState, assetId, packageId, sessionClock.nowMs()),
        'vault_open',
      ),

    tickForeground: () => {
      const { isHydrated, gameState, isDirty } = get();
      if (!isHydrated) {
        return;
      }

      const nowMs = sessionClock.nowMs();
      const monoMs = sessionClock.monotonicNowMs();
      const graceThresholdMs = resolveAdGracePeriodMs();
      let workingState = gameState;
      let activePlayChanged = false;
      let justUnlockedAds = false;
      if (!isAdsUnlockedForPlayer(workingState, graceThresholdMs) && get().adWatchingPlacement === null) {
        if (activePlayAnchorMonoMs !== null) {
          const rawMonoDelta = monoMs - activePlayAnchorMonoMs;
          if (Number.isFinite(rawMonoDelta) && rawMonoDelta > 0) {
            pendingActivePlayDeltaMs += Math.min(
              rawMonoDelta,
              AD_MONETIZATION_CONFIG.MAX_ACTIVE_PLAY_TICK_DELTA_MS,
            );
          }
        }
        activePlayAnchorMonoMs = monoMs;
        const currentAccum = workingState.adMonetization?.activePlayMs ?? 0;
        if (
          pendingActivePlayDeltaMs >= AD_MONETIZATION_CONFIG.ACTIVE_PLAYTIME_PERSIST_BATCH_MS ||
          currentAccum + pendingActivePlayDeltaMs >= graceThresholdMs
        ) {
          const batchDelta = pendingActivePlayDeltaMs;
          pendingActivePlayDeltaMs = 0;
          const acc = accumulateActivePlaytime(
            workingState,
            batchDelta,
            nowMs,
            graceThresholdMs,
            graceThresholdMs,
          );
          if (acc.state !== workingState) {
            workingState = acc.state;
            activePlayChanged = true;
            justUnlockedAds = acc.justUnlocked;
          }
        }
      } else {
        activePlayAnchorMonoMs = null;
        pendingActivePlayDeltaMs = 0;
      }

      const settled = settleTimeElapsed(workingState, nowMs);
      const { state: syncedNext, unlockedIds } = syncDailyAndAchievements(
        gameState,
        settled.state,
        nowMs,
      );
      if (syncedNext !== gameState) {
        const crisisSpawned = !gameState.pendingCrisis && Boolean(syncedNext.pendingCrisis);
        const rankAdvanced =
          Boolean(gameState.empireProgression?.unlockedRankId) &&
          Boolean(syncedNext.empireProgression?.unlockedRankId) &&
          gameState.empireProgression?.unlockedRankId !== syncedNext.empireProgression?.unlockedRankId;
        const upgradeFinished = gameState.businesses.some((prevBiz) => {
          if (!prevBiz.pendingUpgrade) {
            return false;
          }
          const nextBiz = syncedNext.businesses.find((b) => b.id === prevBiz.id);
          return Boolean(nextBiz && !nextBiz.pendingUpgrade && nextBiz.level > prevBiz.level);
        });
        if (unlockedIds.length === 0) {
          if (crisisSpawned) {
            soundService.playSfx('crisis_warning');
          } else if (rankAdvanced) {
            soundService.playSfx('rank_up');
          } else if (upgradeFinished) {
            soundService.playSfx('project_completed');
          }
        }

        set({
          gameState: syncedNext,
          isDirty: isDirty || activePlayChanged || syncedNext !== gameState,
        });
        if (justUnlockedAds) {
          void get().flushSave(true);
        }
      }
    },

    flushActivePlaytime: () => {
      const { isHydrated, gameState, isDirty } = get();
      if (!isHydrated) {
        activePlayAnchorMonoMs = null;
        pendingActivePlayDeltaMs = 0;
        return;
      }
      const monoMs = sessionClock.monotonicNowMs();
      const graceThresholdMs = resolveAdGracePeriodMs();
      if (isAdsUnlockedForPlayer(gameState, graceThresholdMs)) {
        activePlayAnchorMonoMs = null;
        pendingActivePlayDeltaMs = 0;
        return;
      }
      if (activePlayAnchorMonoMs !== null) {
        const rawDelta = monoMs - activePlayAnchorMonoMs;
        if (Number.isFinite(rawDelta) && rawDelta > 0) {
          pendingActivePlayDeltaMs += Math.min(
            rawDelta,
            AD_MONETIZATION_CONFIG.MAX_ACTIVE_PLAY_TICK_DELTA_MS,
          );
        }
      }
      activePlayAnchorMonoMs = null;
      if (pendingActivePlayDeltaMs <= 0) {
        return;
      }
      const batchDelta = pendingActivePlayDeltaMs;
      pendingActivePlayDeltaMs = 0;
      const acc = accumulateActivePlaytime(
        gameState,
        batchDelta,
        sessionClock.nowMs(),
        graceThresholdMs,
        graceThresholdMs,
      );
      if (acc.state !== gameState) {
        set({
          gameState: acc.state,
          isDirty: isDirty || true,
        });
      }
    },

    flushSave: async (force = false) => {
      cancelScheduledSave();
      const { isHydrated, isDirty, gameState, autosaveBlocked } = get();
      if (!isHydrated || autosaveBlocked || (!isDirty && pendingSaveTransactions.length === 0 && !force)) {
        return;
      }
      const drainedTxs = pendingSaveTransactions;
      pendingSaveTransactions = [];
      await saveGameSnapshot(gameState, drainedTxs);
      set({ isDirty: false });
    },

    handleResume: async () => {
      cancelScheduledSave();
      const { isHydrated, gameState, recentTransactions, autosaveBlocked } = get();
      if (!isHydrated || autosaveBlocked) {
        return;
      }
      const nowMs = sessionClock.syncOnResume();
      activePlayAnchorMonoMs = sessionClock.monotonicNowMs();
      pendingActivePlayDeltaMs = 0;
      const settled = settleTimeElapsed(gameState, nowMs);
      const nextWithDigests = applyStudioOfflineDigests(settled.state, settled.summary);
      const { state: nextState } = syncDailyAndAchievements(gameState, nextWithDigests, nowMs);
      const newTxs = settled.transaction ? [settled.transaction] : [];
      const combinedTxs = [...pendingSaveTransactions, ...newTxs];
      pendingSaveTransactions = [];
      const nextTxs = prependTransactions(recentTransactions, newTxs);

      const shouldShowModal =
        settled.summary.cappedElapsedMs >= ECONOMY_CONFIG.MIN_OFFLINE_MODAL_SECONDS * 1000 &&
        gtMoney(settled.summary.earned, ZERO_MONEY);

      set((prev) => ({
        gameState: nextState,
        recentTransactions: nextTxs,
        pendingOfflineModal: shouldShowModal ? settled.summary : prev.pendingOfflineModal,
        isDirty: false,
      }));

      await saveGameSnapshot(nextState, combinedTxs);
    },

    dismissOfflineModal: () => {
      if (get().adWatchingPlacement === 'offline_bonus_2x') {
        return;
      }
      soundService.playSfx('offline_claim');
      set({ pendingOfflineModal: null });
    },

    dismissAchievementToast: () => {
      set((prev) => {
        const nextQueue = prev.achievementToastQueue.slice(1);
        return {
          achievementToastQueue: nextQueue,
          pendingAchievementToast: nextQueue[0] ?? null,
        };
      });
    },

    claimDailyContract: (contractId) => {
      const target = get().gameState.dailyContracts?.contracts.find((c) => c.id === contractId);
      const res = engineClaimDailyContractReward(
        get().gameState,
        contractId,
        sessionClock.nowMs(),
      );
      const completedAllToday =
        res.ok &&
        Boolean(
          res.state.dailyContracts &&
            res.state.dailyContracts.contracts.length >= DAILY_CONTRACTS_CONFIG.CONTRACTS_PER_DAY &&
            res.state.dailyContracts.contracts.every((c) => c.claimed),
        );
      const ok = commitEngineAction(res, 'milestone_completed', {
        ignoreCashEarnedProgress: true,
        ...(completedAllToday ? { counter: 'fullContractDaysCompleted', counterDelta: 1 } : {}),
      });
      if (ok && target) {
        analyticsService.track({
          name: 'daily_contract_claimed',
          params: {
            templateId: target.templateId,
            streakDays: get().gameState.dailyContracts?.streakDays ?? 0,
          },
        });
        emitPlayGamesSyncTrigger('progress');
        void get().flushSave(true);
      }
      return ok;
    },

    applyCoopDividendBridge: (coopUserId, receipts) => {
      if (!get().isHydrated || receipts.length === 0) {
        return { creditedTotal: ZERO_MONEY, newlyClaimedCount: 0 };
      }
      const res = engineClaimCoopDividendBridge(
        get().gameState,
        coopUserId,
        receipts,
        sessionClock.nowMs(),
      );
      if (!res.ok || res.newlyClaimedCount === 0) {
        return { creditedTotal: ZERO_MONEY, newlyClaimedCount: 0 };
      }
      commitEngineAction(res, 'milestone_completed', {
        ignoreCashEarnedProgress: true,
      });
      void get().flushSave(true);
      return {
        creditedTotal: res.creditedTotal,
        newlyClaimedCount: res.newlyClaimedCount,
      };
    },

    applySoloToCoopContribution: (operationId, amount) => {
      if (!get().isHydrated) {
        return { ok: false, debitedAmount: ZERO_MONEY, alreadyApplied: false };
      }
      const res = engineApplySoloToCoopContribution(
        get().gameState,
        operationId,
        amount,
        sessionClock.nowMs(),
      );
      if (!res.ok) {
        return { ok: false, debitedAmount: ZERO_MONEY, alreadyApplied: false };
      }
      if (!res.alreadyApplied) {
        commitEngineAction(res, 'milestone_completed', {
          ignoreCashEarnedProgress: true,
        });
        void get().flushSave(true);
      }
      return {
        ok: true,
        debitedAmount: res.debitedAmount,
        alreadyApplied: res.alreadyApplied,
      };
    },

    claimDailyStreakBonus: () => {
      const res = engineClaimDailyStreakBonus(get().gameState, sessionClock.nowMs());
      const ok = commitEngineAction(res, 'rank_up', {
        ignoreCashEarnedProgress: true,
      });
      if (ok && res.ok) {
        analyticsService.track({
          name: 'daily_streak_claimed',
          params: { streakDays: res.streakDays },
        });
        void get().flushSave(true);
      }
      return ok;
    },

    refreshDailyContracts: () => {
      const nowMs = sessionClock.nowMs();
      const prev = get().gameState;
      const next = ensureDailyContractsCurrent(prev, nowMs);
      if (next !== prev) {
        set({ gameState: next, isDirty: true });
      }
    },

    clearError: () => {
      set({ lastErrorReason: null });
    },

    updatePreferences: async (partial) => {
      const nextPrefs: Required<UserPreferences> = {
        ...get().preferences,
        ...partial,
      };
      soundService.setPreferences(nextPrefs);
      if (partial.language && i18n.language !== partial.language) {
        await i18n.changeLanguage(partial.language);
      }
      set({ preferences: nextPrefs });
      await savePreferences(nextPrefs);
    },

    exportBackupJson: async () => {
      return exportSaveData(sessionClock.nowMs());
    },

    importBackupJson: async (rawJson) => {
      cancelScheduledSave();
      pendingSaveTransactions = [];
      const nowMs = sessionClock.syncOnResume();
      const result = await importSaveData(rawJson, nowMs);
      if (result.ok) {
        stateGeneration += 1;
        resetTapRateLimiter();
        const settled = settleTimeElapsed(result.state, nowMs);
        const recentTx = await loadRecentTransactions(30);
        set({
          gameState: settled.state,
          recentTransactions: recentTx,
          pendingOfflineModal: null,
          pendingAchievementToast: null,
          achievementToastQueue: [],
          lastErrorReason: null,
          isDirty: false,
          persistenceStatus: 'ok',
          autosaveBlocked: false,
          lastPersistenceMessage: null,
        });
      }
      return result;
    },

    restorePreviousBackup: async () => {
      cancelScheduledSave();
      pendingSaveTransactions = [];
      const nowMs = sessionClock.syncOnResume();
      const result = await restorePreImportBackup(nowMs);
      if (result.ok) {
        stateGeneration += 1;
        resetTapRateLimiter();
        const settled = settleTimeElapsed(result.state, nowMs);
        const recentTx = await loadRecentTransactions(30);
        set({
          gameState: settled.state,
          recentTransactions: recentTx,
          pendingOfflineModal: null,
          pendingAchievementToast: null,
          achievementToastQueue: [],
          lastErrorReason: null,
          isDirty: false,
          persistenceStatus: 'ok',
          autosaveBlocked: false,
          lastPersistenceMessage: null,
        });
      }
      return result;
    },

    bindPlayGamesOwner: async (playerId) => {
      if (get().autosaveBlocked) {
        return { ok: false, reason: 'persistence_blocked' };
      }
      const nowMs = sessionClock.nowMs();
      const current = get().gameState;
      const result = bindPlayGamesSaveOwner(current, playerId, nowMs);
      if (!result.ok) {
        return { ok: false, reason: result.reason };
      }
      if (!result.alreadyBound) {
        try {
          await saveGameSnapshot(result.state, []);
        } catch {
          return { ok: false, reason: 'persistence_failed' };
        }
        set({ gameState: result.state, isDirty: false });
      }
      return { ok: true };
    },

    applyPlayGamesSyncUpdate: async (updater) => {
      const current = get().gameState;
      const next = updater(current);
      if (next === current) {
        return;
      }
      set({ gameState: next, isDirty: true });
      scheduleCoalescedSave([]);
    },

    getStateGeneration: () => stateGeneration,

    resetProgress: async () => {
      cancelScheduledSave();
      pendingSaveTransactions = [];
      await clearAllSaveData();
      stateGeneration += 1;
      resetTapRateLimiter();
      const nowMs = sessionClock.syncOnResume();
      const freshState = createInitialGameState(nowMs & 0xffffffff, nowMs);
      await saveGameSnapshot(freshState);
      set({
        gameState: freshState,
        recentTransactions: [],
        pendingOfflineModal: null,
        pendingAchievementToast: null,
        achievementToastQueue: [],
        lastErrorReason: null,
        isDirty: false,
        persistenceStatus: 'ok',
        autosaveBlocked: false,
        lastPersistenceMessage: null,
      });
    },
  };
});

export type { SupportedLanguage };
