import { create } from 'zustand';

import type { ActiveBusinessSectorId, GameStudioStaffRole } from '@/config/businesses';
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
import { getBusinessUpgradeDurationSeconds } from '@/config/upgradeTimers';
import {
  ZERO_MONEY,
  activateBusinessIncomeAdBoost as engineActivateBusinessIncomeAdBoost,
  activateTapAdBoost as engineActivateTapAdBoost,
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
  buyVaultAsset as engineBuyVaultAsset,
  buyVehicleItem as engineBuyVehicleItem,
  claimAuctionListedLot as engineClaimAuctionListedLot,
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
  establishEcosystemLink as engineEstablishEcosystemLink,
  executeBusinessMerger as engineExecuteBusinessMerger,
  expandVaultChamber as engineExpandVaultChamber,
  fireCoffeeBarista as engineFireCoffeeBarista,
  fireGameStudioStaff as engineFireGameStudioStaff,
  hireAirlineOpsDirector as engineHireAirlineOpsDirector,
  hireCoffeeBarista as engineHireCoffeeBarista,
  hireGameStudioStaff as engineHireGameStudioStaff,
  hireNeobankRiskOfficer as engineHireNeobankRiskOfficer,
  hireSaasEngineer as engineHireSaasEngineer,
  hireSaasExecutive as engineHireSaasExecutive,
  injectNeobankCapital as engineInjectNeobankCapital,
  inspectAuctionOffer as engineInspectAuctionOffer,
  isTapAdBoostAvailable,
  launchFashionCollection as engineLaunchFashionCollection,
  listAuctionLotForSale as engineListAuctionLotForSale,
  maintainAirlineFleet as engineMaintainAirlineFleet,
  openAirlineRoute as engineOpenAirlineRoute,
  patchPublishedGame as enginePatchPublishedGame,
  performTap as enginePerformTap,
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
  upgradeBusiness as engineUpgradeBusiness,
  upgradeCoffeeFranchise as engineUpgradeCoffeeFranchise,
  upgradeEvBatteryRd as engineUpgradeEvBatteryRd,
  upgradeEvChargerNetwork as engineUpgradeEvChargerNetwork,
  upgradeHoldingTier as engineUpgradeHoldingTier,
  upgradeRealEstateProperty as engineUpgradeRealEstateProperty,
  upgradeResidenceSecurity as engineUpgradeResidenceSecurity,
  upgradeTapLevel as engineUpgradeTapLevel,
  gtMoney,
  type AiComputeModeId,
  type AiModelTierId,
  type AirlineAircraftClassId,
  type AirlineRegionId,
  type AirlineServiceModelId,
  type AuctionPartKey,
  type BankCardId,
  type CoffeeMenuItemId,
  type CrisisOptionId,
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
  type GameScopeId,
  type GameState,
  type HoldingFocusId,
  type MoneyString,
  type NeobankCreditTierId,
  type NeobankProductId,
  type OfflineSettlementSummary,
  type PropertyBlueprintId,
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
import { sessionClock } from '@/services/sessionClock';
import { soundService, type SfxKey } from '@/services/sound';

const DEFAULT_PREFERENCES: Required<UserPreferences> = {
  sfxEnabled: true,
  musicEnabled: true,
  hapticsEnabled: true,
  tutorialCompleted: false,
  language: i18n.language === 'es' ? 'es' : 'en',
};

interface GameStoreState {
  readonly isHydrated: boolean;
  readonly gameState: GameState;
  readonly recentTransactions: readonly TransactionRecord[];
  readonly preferences: Required<UserPreferences>;
  readonly pendingOfflineModal: OfflineSettlementSummary | null;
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
  watchAdForBusinessIncomeBoost: () => Promise<boolean>;
  watchAdForUpgradeSpeedup: (businessId: string) => Promise<boolean>;
  watchAdForOfflineDouble: () => Promise<boolean>;
  completeTutorial: (skipped?: boolean) => Promise<void>;
  submitFeedback: (category: string, message: string) => void;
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
  ) => boolean;
  releaseGameProject: (businessId: string) => boolean;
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
  listAuctionLotForSale: (businessId: string, lotId: string) => boolean;
  claimAuctionListedLot: (businessId: string, lotId: string) => boolean;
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
  buyRealEstateProperty: (propertyId: string) => boolean;
  upgradeRealEstateProperty: (propertyId: string) => boolean;
  sellRealEstateProperty: (propertyId: string) => boolean;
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
  flushSave: (force?: boolean) => Promise<void>;
  handleResume: () => Promise<void>;
  dismissOfflineModal: () => void;
  clearError: () => void;
  updatePreferences: (partial: Partial<UserPreferences>) => Promise<void>;
  exportBackupJson: () => Promise<ExportSaveResult>;
  importBackupJson: (rawJson: string) => Promise<ImportSaveResult>;
  restorePreviousBackup: () => Promise<ImportSaveResult>;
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

function resetTapRateLimiter(): void {
  tapRateLimiterState = createTapRateLimiterState();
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

  const commitEngineAction = (
    result: EngineResult<{ readonly transaction?: TransactionRecord }>,
    successSfx: SfxKey,
  ): boolean => {
    if (!result.ok) {
      soundService.playSfx('error');
      set({ lastErrorReason: result.reason });
      return false;
    }

    soundService.playSfx(successSfx);
    const nextGameState = syncEmpireProgression(result.state, sessionClock.nowMs());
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
        soundService.playSfx('error');
        return false;
      }
      return commitEngineAction(buildResult(res.rewardId, sessionClock.nowMs()), sfx);
    } catch {
      if (stateGeneration === startGen) {
        set({ adErrorCode: 'network_error' });
        soundService.playSfx('error');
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
        sfxEnabled: loadedPrefs.sfxEnabled ?? DEFAULT_PREFERENCES.sfxEnabled,
        musicEnabled: loadedPrefs.musicEnabled ?? DEFAULT_PREFERENCES.musicEnabled,
        hapticsEnabled: loadedPrefs.hapticsEnabled ?? DEFAULT_PREFERENCES.hapticsEnabled,
        tutorialCompleted: loadedPrefs.tutorialCompleted ?? DEFAULT_PREFERENCES.tutorialCompleted,
        language: loadedPrefs.language ?? DEFAULT_PREFERENCES.language,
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

      set({
        isHydrated: true,
        gameState: finalState,
        recentTransactions: transactions,
        preferences: resolvedPrefs,
        pendingOfflineModal: offlineModal,
        isDirty: false,
        persistenceStatus: loadResult.status,
        autosaveBlocked,
        lastPersistenceMessage,
      });
    },

    tap: () => {
      const nowMs = sessionClock.nowMs();
      const monoMs = sessionClock.monotonicNowMs();
      const result = enginePerformTap(get().gameState, nowMs, {
        rateLimiter: tapRateLimiterState,
        monotonicNowMs: monoMs,
      });
      if (result.rateLimiter) {
        tapRateLimiterState = result.rateLimiter;
      }
      if (!result.accepted) {
        return null;
      }
      soundService.playSfx('tap_money');
      set({
        gameState: result.state,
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
      let nextState = get().gameState;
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

      soundService.playSfx('tap_money');
      set({
        gameState: nextState,
        isDirty: true,
        lastErrorReason: null,
      });
      return earnedList;
    },

    upgradeTap: () => commitEngineAction(engineUpgradeTapLevel(get().gameState, sessionClock.nowMs()), 'upgrade'),

    buyBusiness: (sectorId, customName) => {
      const ok = commitEngineAction(
        engineBuyBusiness(get().gameState, sectorId, customName, sessionClock.nowMs()),
        'buy_business',
      );
      if (ok) {
        analyticsService.track({ name: 'business_purchased', params: { sectorId } });
      }
      return ok;
    },

    upgradeBusiness: (businessId) =>
      commitEngineAction(engineUpgradeBusiness(get().gameState, businessId, sessionClock.nowMs()), 'upgrade'),

    startBusinessUpgrade: (businessId) => {
      const nowMs = sessionClock.nowMs();
      const target = get().gameState.businesses.find((b) => b.id === businessId);
      const ok = commitEngineAction(
        engineStartBusinessUpgrade(get().gameState, businessId, nowMs),
        'upgrade',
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
      return runRewardedPlacement('tap_boost_30s', 'offline_claim', (rewardId, nowMs) =>
        engineActivateTapAdBoost(get().gameState, rewardId, nowMs),
      );
    },

    watchAdForBusinessIncomeBoost: async () =>
      runRewardedPlacement('income_boost_30pct_4h', 'offline_claim', (rewardId, nowMs) =>
        engineActivateBusinessIncomeAdBoost(get().gameState, rewardId, nowMs),
      ),

    watchAdForUpgradeSpeedup: async (businessId) =>
      runRewardedPlacement('upgrade_speedup', 'upgrade', (rewardId, nowMs) =>
        engineSpeedUpBusinessUpgrade(get().gameState, businessId, rewardId, nowMs),
      ),

    watchAdForOfflineDouble: async () => {
      const pending = get().pendingOfflineModal;
      if (!pending) return false;
      const ok = await runRewardedPlacement('offline_bonus_2x', 'offline_claim', (rewardId, nowMs) => {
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

    submitFeedback: (category, message) => {
      analyticsService.track({
        name: 'feedback_submitted',
        params: { category, length: message.trim().length },
      });
    },

    hireCoffeeBarista: (businessId) =>
      commitEngineAction(engineHireCoffeeBarista(get().gameState, businessId, sessionClock.nowMs()), 'upgrade'),

    fireCoffeeBarista: (businessId) =>
      commitEngineAction(engineFireCoffeeBarista(get().gameState, businessId), 'tap_money'),

    unlockCoffeeMenuItem: (businessId, itemId) =>
      commitEngineAction(
        engineUnlockCoffeeMenuItem(get().gameState, businessId, itemId, sessionClock.nowMs()),
        'buy_business',
      ),

    upgradeCoffeeFranchise: (businessId) =>
      commitEngineAction(
        engineUpgradeCoffeeFranchise(get().gameState, businessId, sessionClock.nowMs()),
        'upgrade',
      ),

    hireGameStudioStaff: (businessId, role) =>
      commitEngineAction(
        engineHireGameStudioStaff(get().gameState, businessId, role, sessionClock.nowMs()),
        'upgrade',
      ),

    fireGameStudioStaff: (businessId, role) =>
      commitEngineAction(engineFireGameStudioStaff(get().gameState, businessId, role), 'tap_money'),

    startGameProject: (businessId, title, genre, scope, focus, franchiseId) =>
      commitEngineAction(
        engineStartGameProject(
          get().gameState,
          businessId,
          title,
          genre,
          scope,
          focus,
          sessionClock.nowMs(),
          { franchiseId },
        ),
        'buy_business',
      ),

    releaseGameProject: (businessId) =>
      commitEngineAction(
        engineReleaseGameProject(get().gameState, businessId, sessionClock.nowMs()),
        'offline_claim',
      ),

    patchPublishedGame: (businessId, gameId) =>
      commitEngineAction(
        enginePatchPublishedGame(get().gameState, businessId, gameId, sessionClock.nowMs()),
        'upgrade',
      ),

    boostPublishedGame: (businessId, gameId) =>
      commitEngineAction(
        engineBoostPublishedGame(get().gameState, businessId, gameId, sessionClock.nowMs()),
        'upgrade',
      ),

    releaseGameDlc: (businessId, gameId) =>
      commitEngineAction(
        engineReleaseGameDlc(get().gameState, businessId, gameId, sessionClock.nowMs()),
        'buy_business',
      ),

    retirePublishedGame: (businessId, gameId) =>
      commitEngineAction(
        engineRetirePublishedGame(get().gameState, businessId, gameId, sessionClock.nowMs()),
        'tap_money',
      ),

    dismissGameStudioDigest: (businessId) =>
      commitEngineAction(engineDismissGameStudioDigest(get().gameState, businessId), 'tap_money'),

    shipSaasFeature: (businessId) =>
      commitEngineAction(engineShipSaasFeature(get().gameState, businessId, sessionClock.nowMs()), 'upgrade'),

    runSaasGrowthCampaign: (businessId) =>
      commitEngineAction(
        engineRunSaasGrowthCampaign(get().gameState, businessId, sessionClock.nowMs()),
        'buy_business',
      ),

    hireSaasEngineer: (businessId) =>
      commitEngineAction(engineHireSaasEngineer(get().gameState, businessId, sessionClock.nowMs()), 'upgrade'),

    setSaasPlanTier: (businessId, planTier) =>
      commitEngineAction(engineSetSaasPlanTier(get().gameState, businessId, planTier), 'tap_money'),

    unlockSaasModule: (businessId, moduleId) =>
      commitEngineAction(
        engineUnlockSaasModule(get().gameState, businessId, moduleId, sessionClock.nowMs()),
        'buy_business',
      ),

    resolveSaasSprint: (businessId, sprintId) =>
      commitEngineAction(
        engineResolveSaasSprint(get().gameState, businessId, sprintId, sessionClock.nowMs()),
        'upgrade',
      ),

    signSaasB2bContract: (businessId, contractId) =>
      commitEngineAction(
        engineSignSaasB2bContract(get().gameState, businessId, contractId, sessionClock.nowMs()),
        'buy_business',
      ),

    hireSaasExecutive: (businessId, role) =>
      commitEngineAction(
        engineHireSaasExecutive(get().gameState, businessId, role, sessionClock.nowMs()),
        'buy_business',
      ),

    setSaasCeoStrategy: (businessId, strategy) =>
      commitEngineAction(engineSetSaasCeoStrategy(get().gameState, businessId, strategy), 'tap_money'),

    setSaasCeoBudgetCap: (businessId, cap) =>
      commitEngineAction(engineSetSaasCeoBudgetCap(get().gameState, businessId, cap), 'tap_money'),

    upgradeEvBatteryRd: (businessId) =>
      commitEngineAction(engineUpgradeEvBatteryRd(get().gameState, businessId, sessionClock.nowMs()), 'upgrade'),

    unlockEvModel: (businessId, modelId) =>
      commitEngineAction(
        engineUnlockEvModel(get().gameState, businessId, modelId, sessionClock.nowMs()),
        'buy_business',
      ),

    selectEvModel: (businessId, modelId) =>
      commitEngineAction(engineSelectEvModel(get().gameState, businessId, modelId), 'tap_money'),

    setEvPricingMode: (businessId, pricingMode) =>
      commitEngineAction(engineSetEvPricingMode(get().gameState, businessId, pricingMode), 'tap_money'),

    upgradeEvChargerNetwork: (businessId) =>
      commitEngineAction(
        engineUpgradeEvChargerNetwork(get().gameState, businessId, sessionClock.nowMs()),
        'upgrade',
      ),

    signEsportsPlayer: (businessId, tier) =>
      commitEngineAction(
        engineSignEsportsPlayer(get().gameState, businessId, tier, sessionClock.nowMs()),
        'buy_business',
      ),

    releaseEsportsPlayer: (businessId, playerId) =>
      commitEngineAction(
        engineReleaseEsportsPlayer(get().gameState, businessId, playerId),
        'tap_money',
      ),

    startEsportsTournament: (businessId, tournamentId) =>
      commitEngineAction(
        engineStartEsportsTournament(get().gameState, businessId, tournamentId, sessionClock.nowMs()),
        'buy_business',
      ),

    claimEsportsTournament: (businessId) =>
      commitEngineAction(
        engineClaimEsportsTournament(get().gameState, businessId, sessionClock.nowMs()),
        'offline_claim',
      ),

    refreshAuctionMarket: (businessId, expressPaid = false) =>
      commitEngineAction(
        engineRefreshAuctionMarket(get().gameState, businessId, sessionClock.nowMs(), expressPaid),
        expressPaid ? 'buy_business' : 'tap_money',
      ),

    inspectAuctionOffer: (businessId, offerId) =>
      commitEngineAction(
        engineInspectAuctionOffer(get().gameState, businessId, offerId, sessionClock.nowMs()),
        'tap_money',
      ),

    buyAuctionOfferDirect: (businessId, offerId) =>
      commitEngineAction(
        engineBuyAuctionOfferDirect(get().gameState, businessId, offerId, sessionClock.nowMs()),
        'buy_business',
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
        res.ok && res.outcome === 'accepted'
          ? 'buy_business'
          : res.ok && res.outcome === 'walked_away'
            ? 'error'
            : 'tap_money',
      );
      return ok && res.ok ? res.outcome : null;
    },

    restoreAuctionPart: (businessId, lotId, partKey) =>
      commitEngineAction(
        engineRestoreAuctionPart(get().gameState, businessId, lotId, partKey, sessionClock.nowMs()),
        'upgrade',
      ),

    sellAuctionLotInstant: (businessId, lotId) =>
      commitEngineAction(
        engineSellAuctionLotInstant(get().gameState, businessId, lotId, sessionClock.nowMs()),
        'offline_claim',
      ),

    listAuctionLotForSale: (businessId, lotId) =>
      commitEngineAction(
        engineListAuctionLotForSale(get().gameState, businessId, lotId, sessionClock.nowMs()),
        'tap_money',
      ),

    claimAuctionListedLot: (businessId, lotId) =>
      commitEngineAction(
        engineClaimAuctionListedLot(get().gameState, businessId, lotId, sessionClock.nowMs()),
        'offline_claim',
      ),

    collectAuctionLotToGallery: (businessId, lotId) =>
      commitEngineAction(
        engineCollectAuctionLotToGallery(get().gameState, businessId, lotId, sessionClock.nowMs()),
        'upgrade',
      ),

    configureAuctionAutoSeller: (businessId, enabled, minMarginPct) =>
      commitEngineAction(
        engineConfigureAuctionAutoSeller(get().gameState, businessId, enabled, minMarginPct),
        'tap_money',
      ),

    unlockAirlineRegion: (businessId, regionId) =>
      commitEngineAction(
        engineUnlockAirlineRegion(get().gameState, businessId, regionId, sessionClock.nowMs()),
        'buy_business',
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
        'buy_business',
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
        'buy_business',
      ),

    assignAircraftToRoute: (businessId, routeId, aircraftClass, delta) =>
      commitEngineAction(
        engineAssignAircraftToRoute(get().gameState, businessId, routeId, aircraftClass, delta),
        'tap_money',
      ),

    setAirlineRouteModel: (businessId, routeId, serviceModel) =>
      commitEngineAction(
        engineSetAirlineRouteModel(get().gameState, businessId, routeId, serviceModel),
        'tap_money',
      ),

    maintainAirlineFleet: (businessId) =>
      commitEngineAction(
        engineMaintainAirlineFleet(get().gameState, businessId, sessionClock.nowMs()),
        'upgrade',
      ),

    hireAirlineOpsDirector: (businessId) =>
      commitEngineAction(
        engineHireAirlineOpsDirector(get().gameState, businessId, sessionClock.nowMs()),
        'upgrade',
      ),

    toggleAirlineOpsDirectorAuto: (businessId, enabled) =>
      commitEngineAction(
        engineToggleAirlineOpsDirectorAuto(get().gameState, businessId, enabled),
        'tap_money',
      ),

    setNeobankRates: (businessId, depositRatePct, loanRatePct) =>
      commitEngineAction(
        engineSetNeobankRates(get().gameState, businessId, depositRatePct, loanRatePct),
        'tap_money',
      ),

    setNeobankCreditTier: (businessId, creditRiskTier) =>
      commitEngineAction(
        engineSetNeobankCreditTier(get().gameState, businessId, creditRiskTier),
        'tap_money',
      ),

    unlockNeobankProduct: (businessId, productId) =>
      commitEngineAction(
        engineUnlockNeobankProduct(get().gameState, businessId, productId, sessionClock.nowMs()),
        'buy_business',
      ),

    injectNeobankCapital: (businessId, amount) =>
      commitEngineAction(
        engineInjectNeobankCapital(get().gameState, businessId, amount, sessionClock.nowMs()),
        'upgrade',
      ),

    hireNeobankRiskOfficer: (businessId) =>
      commitEngineAction(
        engineHireNeobankRiskOfficer(get().gameState, businessId, sessionClock.nowMs()),
        'upgrade',
      ),

    toggleNeobankRiskShield: (businessId, enabled) =>
      commitEngineAction(
        engineToggleNeobankRiskShield(get().gameState, businessId, enabled),
        'tap_money',
      ),

    startPropertyDevelopment: (businessId, blueprintId) =>
      commitEngineAction(
        engineStartPropertyDevelopment(get().gameState, businessId, blueprintId, sessionClock.nowMs()),
        'buy_business',
      ),

    claimPropertyDevelopment: (businessId, disposition) =>
      commitEngineAction(
        engineClaimPropertyDevelopment(get().gameState, businessId, disposition, sessionClock.nowMs()),
        disposition === 'sell' ? 'offline_claim' : 'upgrade',
      ),

    setFashionPositioning: (businessId, positioning) =>
      commitEngineAction(
        engineSetFashionPositioning(get().gameState, businessId, positioning),
        'tap_money',
      ),

    launchFashionCollection: (businessId, dropId) =>
      commitEngineAction(
        engineLaunchFashionCollection(get().gameState, businessId, dropId, sessionClock.nowMs()),
        'buy_business',
      ),

    setAiComputeMode: (businessId, computeMode) =>
      commitEngineAction(engineSetAiComputeMode(get().gameState, businessId, computeMode), 'tap_money'),

    startAiModelTraining: (businessId, modelId) =>
      commitEngineAction(
        engineStartAiModelTraining(get().gameState, businessId, modelId, sessionClock.nowMs()),
        'buy_business',
      ),

    claimAiModelTraining: (businessId) =>
      commitEngineAction(
        engineClaimAiModelTraining(get().gameState, businessId, sessionClock.nowMs()),
        'offline_claim',
      ),

    executeBusinessMerger: (blueprintId, customName) =>
      commitEngineAction(
        engineExecuteBusinessMerger(get().gameState, blueprintId, customName, sessionClock.nowMs()),
        'buy_business',
      ),

    startMergerOperation: (businessId, operationId) =>
      commitEngineAction(
        engineStartMergerOperation(get().gameState, businessId, operationId, sessionClock.nowMs()),
        'upgrade',
      ),

    claimMergerOperation: (businessId) =>
      commitEngineAction(
        engineClaimMergerOperation(get().gameState, businessId, sessionClock.nowMs()),
        'offline_claim',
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
        'buy_business',
      ),

    renameHolding: (holdingId, nextName) =>
      commitEngineAction(engineRenameHolding(get().gameState, holdingId, nextName), 'tap_money'),

    addBusinessToHolding: (holdingId, businessId) =>
      commitEngineAction(
        engineAddBusinessToHolding(get().gameState, holdingId, businessId),
        'upgrade',
      ),

    removeBusinessFromHolding: (holdingId, businessId) =>
      commitEngineAction(
        engineRemoveBusinessFromHolding(get().gameState, holdingId, businessId),
        'tap_money',
      ),

    upgradeHoldingTier: (holdingId) =>
      commitEngineAction(
        engineUpgradeHoldingTier(get().gameState, holdingId, sessionClock.nowMs()),
        'upgrade',
      ),

    dissolveHolding: (holdingId) =>
      commitEngineAction(engineDissolveHolding(get().gameState, holdingId), 'offline_claim'),

    establishEcosystemLink: (blueprintId, sourceBusinessId, targetBusinessId) =>
      commitEngineAction(
        engineEstablishEcosystemLink(
          get().gameState,
          blueprintId,
          sourceBusinessId,
          targetBusinessId,
          sessionClock.nowMs(),
        ),
        'buy_business',
      ),

    removeEcosystemLink: (linkId) =>
      commitEngineAction(engineRemoveEcosystemLink(get().gameState, linkId), 'tap_money'),

    sellBusiness: (businessId) =>
      commitEngineAction(engineSellBusiness(get().gameState, businessId, sessionClock.nowMs()), 'offline_claim'),

    buyFacility: (facilityId) =>
      commitEngineAction(engineBuyFacility(get().gameState, facilityId, sessionClock.nowMs()), 'buy_business'),

    buyVehicleItem: (itemId) =>
      commitEngineAction(engineBuyVehicleItem(get().gameState, itemId, sessionClock.nowMs()), 'buy_business'),

    sellVehicleItem: (ownedItemId) =>
      commitEngineAction(engineSellVehicleItem(get().gameState, ownedItemId, sessionClock.nowMs()), 'offline_claim'),

    buyCollectionItem: (collectionItemId) =>
      commitEngineAction(
        engineBuyCollectionItem(get().gameState, collectionItemId, sessionClock.nowMs()),
        'buy_business',
      ),

    selectBankCard: (cardId) =>
      commitEngineAction(engineSelectBankCard(get().gameState, cardId), 'upgrade'),

    buyStockShares: (stockId, shares) =>
      commitEngineAction(engineBuyStockShares(get().gameState, stockId, shares, sessionClock.nowMs()), 'buy_business'),

    sellStockShares: (stockId, shares) =>
      commitEngineAction(engineSellStockShares(get().gameState, stockId, shares, sessionClock.nowMs()), 'offline_claim'),

    buyRealEstateProperty: (propertyId) =>
      commitEngineAction(engineBuyRealEstateProperty(get().gameState, propertyId, sessionClock.nowMs()), 'buy_business'),

    upgradeRealEstateProperty: (propertyId) =>
      commitEngineAction(engineUpgradeRealEstateProperty(get().gameState, propertyId, sessionClock.nowMs()), 'upgrade'),

    sellRealEstateProperty: (propertyId) =>
      commitEngineAction(engineSellRealEstateProperty(get().gameState, propertyId, sessionClock.nowMs()), 'offline_claim'),

    buyCryptoUsd: (cryptoId, usdAmount) =>
      commitEngineAction(engineBuyCryptoUsd(get().gameState, cryptoId, usdAmount, sessionClock.nowMs()), 'buy_business'),

    buyCryptoQuantity: (cryptoId, quantity) =>
      commitEngineAction(engineBuyCryptoQuantity(get().gameState, cryptoId, quantity, sessionClock.nowMs()), 'buy_business'),

    sellCryptoFraction: (cryptoId, fraction) =>
      commitEngineAction(engineSellCryptoFraction(get().gameState, cryptoId, fraction, sessionClock.nowMs()), 'offline_claim'),

    sellCryptoQuantity: (cryptoId, quantity) =>
      commitEngineAction(engineSellCryptoQuantity(get().gameState, cryptoId, quantity, sessionClock.nowMs()), 'offline_claim'),

    resolveExecutiveCrisis: (option) =>
      commitEngineAction(engineResolveExecutiveCrisis(get().gameState, option, sessionClock.nowMs()), 'upgrade'),

    buyEstate: (estateId) =>
      commitEngineAction(engineBuyEstate(get().gameState, estateId, sessionClock.nowMs()), 'buy_business'),

    upgradeResidenceSecurity: () =>
      commitEngineAction(engineUpgradeResidenceSecurity(get().gameState, sessionClock.nowMs()), 'upgrade'),

    buyVaultAsset: (assetId, quantity) =>
      commitEngineAction(
        engineBuyVaultAsset(get().gameState, assetId, quantity, sessionClock.nowMs()),
        'buy_business',
      ),

    sellVaultAsset: (assetId, quantity) =>
      commitEngineAction(
        engineSellVaultAsset(get().gameState, assetId, quantity, sessionClock.nowMs()),
        'offline_claim',
      ),

    expandVaultChamber: (assetId, packageId) =>
      commitEngineAction(
        engineExpandVaultChamber(get().gameState, assetId, packageId, sessionClock.nowMs()),
        'upgrade',
      ),

    tickForeground: () => {
      const { isHydrated, gameState, isDirty } = get();
      if (!isHydrated) {
        return;
      }

      const nowMs = sessionClock.nowMs();
      const settled = settleTimeElapsed(gameState, nowMs);
      if (settled.state !== gameState) {
        set({
          gameState: settled.state,
          isDirty: isDirty || settled.state !== gameState,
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
      const settled = settleTimeElapsed(gameState, nowMs);
      const nextState = applyStudioOfflineDigests(settled.state, settled.summary);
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
          lastErrorReason: null,
          isDirty: false,
          persistenceStatus: 'ok',
          autosaveBlocked: false,
          lastPersistenceMessage: null,
        });
      }
      return result;
    },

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
