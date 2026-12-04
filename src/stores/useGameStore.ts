import { create } from 'zustand';

import type { ActiveBusinessSectorId, GameStudioStaffRole } from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  clearAllSaveData,
  loadGameState,
  loadPreferences,
  loadRecentTransactions,
  saveGameSnapshot,
  savePreferences,
  type UserPreferences,
} from '@/database/saveRepository';
import {
  ZERO_MONEY,
  advanceLivingEconomy,
  advanceMarketPrices,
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
  claimEsportsTournament as engineClaimEsportsTournament,
  createInitialGameState,
  executeBusinessMerger as engineExecuteBusinessMerger,
  fireCoffeeBarista as engineFireCoffeeBarista,
  fireGameStudioStaff as engineFireGameStudioStaff,
  hireCoffeeBarista as engineHireCoffeeBarista,
  hireGameStudioStaff as engineHireGameStudioStaff,
  hireSaasEngineer as engineHireSaasEngineer,
  performTap as enginePerformTap,
  releaseEsportsPlayer as engineReleaseEsportsPlayer,
  releaseGameProject as engineReleaseGameProject,
  resolveExecutiveCrisis as engineResolveExecutiveCrisis,
  runSaasGrowthCampaign as engineRunSaasGrowthCampaign,
  selectBankCard as engineSelectBankCard,
  selectEvModel as engineSelectEvModel,
  sellBusiness as engineSellBusiness,
  sellCryptoFraction as engineSellCryptoFraction,
  sellCryptoQuantity as engineSellCryptoQuantity,
  sellRealEstateProperty as engineSellRealEstateProperty,
  sellStockShares as engineSellStockShares,
  sellVaultAsset as engineSellVaultAsset,
  sellVehicleItem as engineSellVehicleItem,
  setSaasPlanTier as engineSetSaasPlanTier,
  settleTimeElapsed,
  shipSaasFeature as engineShipSaasFeature,
  signEsportsPlayer as engineSignEsportsPlayer,
  startEsportsTournament as engineStartEsportsTournament,
  startGameProject as engineStartGameProject,
  unlockCoffeeMenuItem as engineUnlockCoffeeMenuItem,
  unlockEvModel as engineUnlockEvModel,
  upgradeBusiness as engineUpgradeBusiness,
  upgradeEvBatteryRd as engineUpgradeEvBatteryRd,
  upgradeRealEstateProperty as engineUpgradeRealEstateProperty,
  upgradeResidenceSecurity as engineUpgradeResidenceSecurity,
  upgradeTapLevel as engineUpgradeTapLevel,
  gtMoney,
  type BankCardId,
  type CoffeeMenuItemId,
  type CrisisOptionId,
  type EngineFailureReason,
  type EngineResult,
  type EsportsPlayerTier,
  type EsportsTournamentId,
  type EstateId,
  type EvModelId,
  type FacilityId,
  type GameFocusId,
  type GameGenreId,
  type GameScopeId,
  type GameState,
  type MoneyString,
  type OfflineSettlementSummary,
  type SaasPlanTier,
  type TransactionRecord,
  type VaultAssetId,
} from '@/engine';
import i18n, { type SupportedLanguage } from '@/locales/i18n';
import { soundService, type SfxKey } from '@/services/sound';

const DEFAULT_PREFERENCES: Required<UserPreferences> = {
  sfxEnabled: true,
  musicEnabled: true,
  hapticsEnabled: true,
  language: i18n.language === 'es' ? 'es' : 'en',
};

interface GameStoreState {
  readonly isHydrated: boolean;
  readonly gameState: GameState;
  readonly recentTransactions: readonly TransactionRecord[];
  readonly preferences: Required<UserPreferences>;
  readonly pendingOfflineModal: OfflineSettlementSummary | null;
  readonly lastErrorReason: EngineFailureReason | null;
  readonly isDirty: boolean;

  bootstrap: () => Promise<void>;
  tap: () => MoneyString;
  upgradeTap: () => boolean;
  buyBusiness: (sectorId: ActiveBusinessSectorId, customName?: string) => boolean;
  upgradeBusiness: (businessId: string) => boolean;
  hireCoffeeBarista: (businessId: string) => boolean;
  fireCoffeeBarista: (businessId: string) => boolean;
  unlockCoffeeMenuItem: (businessId: string, itemId: CoffeeMenuItemId) => boolean;
  hireGameStudioStaff: (businessId: string, role: GameStudioStaffRole) => boolean;
  fireGameStudioStaff: (businessId: string, role: GameStudioStaffRole) => boolean;
  startGameProject: (
    businessId: string,
    title: string,
    genre: GameGenreId,
    scope: GameScopeId,
    focus: GameFocusId,
  ) => boolean;
  releaseGameProject: (businessId: string) => boolean;
  shipSaasFeature: (businessId: string) => boolean;
  runSaasGrowthCampaign: (businessId: string) => boolean;
  hireSaasEngineer: (businessId: string) => boolean;
  setSaasPlanTier: (businessId: string, planTier: SaasPlanTier) => boolean;
  upgradeEvBatteryRd: (businessId: string) => boolean;
  unlockEvModel: (businessId: string, modelId: EvModelId) => boolean;
  selectEvModel: (businessId: string, modelId: EvModelId) => boolean;
  signEsportsPlayer: (businessId: string, tier: EsportsPlayerTier) => boolean;
  releaseEsportsPlayer: (businessId: string, playerId: string) => boolean;
  startEsportsTournament: (businessId: string, tournamentId: EsportsTournamentId) => boolean;
  claimEsportsTournament: (businessId: string) => boolean;
  executeBusinessMerger: (blueprintId: string, customName?: string) => boolean;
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

  tickForeground: () => void;
  flushSave: (force?: boolean) => Promise<void>;
  handleResume: () => Promise<void>;
  dismissOfflineModal: () => void;
  clearError: () => void;
  updatePreferences: (partial: Partial<UserPreferences>) => Promise<void>;
  resetProgress: () => Promise<void>;
}

function createBootFallbackState(): GameState {
  const now = Date.now();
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

export const useGameStore = create<GameStoreState>((set, get) => {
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
    const txs = result.transaction ? [result.transaction] : [];
    const nextTransactions = prependTransactions(get().recentTransactions, txs);
    set({
      gameState: result.state,
      recentTransactions: nextTransactions,
      lastErrorReason: null,
      isDirty: false,
    });
    void saveGameSnapshot(result.state, txs);
    return true;
  };

  return {
    isHydrated: false,
    gameState: createBootFallbackState(),
    recentTransactions: [],
    preferences: DEFAULT_PREFERENCES,
    pendingOfflineModal: null,
    lastErrorReason: null,
    isDirty: false,

    bootstrap: async () => {
      if (get().isHydrated) {
        return;
      }

      await soundService.init();

      const [loadedPrefs, loadedState, loadedTx] = await Promise.all([
        loadPreferences(),
        loadGameState(),
        loadRecentTransactions(30),
      ]);

      const mergedPrefs: Required<UserPreferences> = {
        sfxEnabled: loadedPrefs.sfxEnabled ?? DEFAULT_PREFERENCES.sfxEnabled,
        musicEnabled: loadedPrefs.musicEnabled ?? DEFAULT_PREFERENCES.musicEnabled,
        hapticsEnabled: loadedPrefs.hapticsEnabled ?? DEFAULT_PREFERENCES.hapticsEnabled,
        language: loadedPrefs.language ?? DEFAULT_PREFERENCES.language,
      };

      soundService.setPreferences(mergedPrefs);
      if (i18n.language !== mergedPrefs.language) {
        await i18n.changeLanguage(mergedPrefs.language);
      }

      const nowMs = Date.now();
      let finalState: GameState;
      let offlineModal: OfflineSettlementSummary | null = null;
      let transactions: readonly TransactionRecord[] = loadedTx;

      if (loadedState) {
        const settled = settleTimeElapsed(loadedState, nowMs);
        finalState = advanceMarketPrices(settled.state, nowMs);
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
      } else {
        finalState = createInitialGameState(nowMs & 0xffffffff, nowMs);
        await saveGameSnapshot(finalState);
      }

      set({
        isHydrated: true,
        gameState: finalState,
        recentTransactions: transactions,
        preferences: mergedPrefs,
        pendingOfflineModal: offlineModal,
        isDirty: false,
      });
    },

    tap: () => {
      const nowMs = Date.now();
      const { state, earned } = enginePerformTap(get().gameState, nowMs);
      soundService.playSfx('tap_money');
      set({
        gameState: state,
        isDirty: true,
        lastErrorReason: null,
      });
      return earned;
    },

    upgradeTap: () => commitEngineAction(engineUpgradeTapLevel(get().gameState, Date.now()), 'upgrade'),

    buyBusiness: (sectorId, customName) =>
      commitEngineAction(
        engineBuyBusiness(get().gameState, sectorId, customName, Date.now()),
        'buy_business',
      ),

    upgradeBusiness: (businessId) =>
      commitEngineAction(engineUpgradeBusiness(get().gameState, businessId, Date.now()), 'upgrade'),

    hireCoffeeBarista: (businessId) =>
      commitEngineAction(engineHireCoffeeBarista(get().gameState, businessId, Date.now()), 'upgrade'),

    fireCoffeeBarista: (businessId) =>
      commitEngineAction(engineFireCoffeeBarista(get().gameState, businessId), 'tap_money'),

    unlockCoffeeMenuItem: (businessId, itemId) =>
      commitEngineAction(
        engineUnlockCoffeeMenuItem(get().gameState, businessId, itemId, Date.now()),
        'buy_business',
      ),

    hireGameStudioStaff: (businessId, role) =>
      commitEngineAction(
        engineHireGameStudioStaff(get().gameState, businessId, role, Date.now()),
        'upgrade',
      ),

    fireGameStudioStaff: (businessId, role) =>
      commitEngineAction(engineFireGameStudioStaff(get().gameState, businessId, role), 'tap_money'),

    startGameProject: (businessId, title, genre, scope, focus) =>
      commitEngineAction(
        engineStartGameProject(get().gameState, businessId, title, genre, scope, focus, Date.now()),
        'buy_business',
      ),

    releaseGameProject: (businessId) =>
      commitEngineAction(
        engineReleaseGameProject(get().gameState, businessId, Date.now()),
        'offline_claim',
      ),

    shipSaasFeature: (businessId) =>
      commitEngineAction(engineShipSaasFeature(get().gameState, businessId, Date.now()), 'upgrade'),

    runSaasGrowthCampaign: (businessId) =>
      commitEngineAction(
        engineRunSaasGrowthCampaign(get().gameState, businessId, Date.now()),
        'buy_business',
      ),

    hireSaasEngineer: (businessId) =>
      commitEngineAction(engineHireSaasEngineer(get().gameState, businessId, Date.now()), 'upgrade'),

    setSaasPlanTier: (businessId, planTier) =>
      commitEngineAction(engineSetSaasPlanTier(get().gameState, businessId, planTier), 'tap_money'),

    upgradeEvBatteryRd: (businessId) =>
      commitEngineAction(engineUpgradeEvBatteryRd(get().gameState, businessId, Date.now()), 'upgrade'),

    unlockEvModel: (businessId, modelId) =>
      commitEngineAction(
        engineUnlockEvModel(get().gameState, businessId, modelId, Date.now()),
        'buy_business',
      ),

    selectEvModel: (businessId, modelId) =>
      commitEngineAction(engineSelectEvModel(get().gameState, businessId, modelId), 'tap_money'),

    signEsportsPlayer: (businessId, tier) =>
      commitEngineAction(
        engineSignEsportsPlayer(get().gameState, businessId, tier, Date.now()),
        'buy_business',
      ),

    releaseEsportsPlayer: (businessId, playerId) =>
      commitEngineAction(
        engineReleaseEsportsPlayer(get().gameState, businessId, playerId),
        'tap_money',
      ),

    startEsportsTournament: (businessId, tournamentId) =>
      commitEngineAction(
        engineStartEsportsTournament(get().gameState, businessId, tournamentId, Date.now()),
        'buy_business',
      ),

    claimEsportsTournament: (businessId) =>
      commitEngineAction(
        engineClaimEsportsTournament(get().gameState, businessId, Date.now()),
        'offline_claim',
      ),

    executeBusinessMerger: (blueprintId, customName) =>
      commitEngineAction(
        engineExecuteBusinessMerger(get().gameState, blueprintId, customName, Date.now()),
        'buy_business',
      ),

    sellBusiness: (businessId) =>
      commitEngineAction(engineSellBusiness(get().gameState, businessId, Date.now()), 'offline_claim'),

    buyFacility: (facilityId) =>
      commitEngineAction(engineBuyFacility(get().gameState, facilityId, Date.now()), 'buy_business'),

    buyVehicleItem: (itemId) =>
      commitEngineAction(engineBuyVehicleItem(get().gameState, itemId, Date.now()), 'buy_business'),

    sellVehicleItem: (ownedItemId) =>
      commitEngineAction(engineSellVehicleItem(get().gameState, ownedItemId, Date.now()), 'offline_claim'),

    buyCollectionItem: (collectionItemId) =>
      commitEngineAction(
        engineBuyCollectionItem(get().gameState, collectionItemId, Date.now()),
        'buy_business',
      ),

    selectBankCard: (cardId) =>
      commitEngineAction(engineSelectBankCard(get().gameState, cardId), 'upgrade'),

    buyStockShares: (stockId, shares) =>
      commitEngineAction(engineBuyStockShares(get().gameState, stockId, shares, Date.now()), 'buy_business'),

    sellStockShares: (stockId, shares) =>
      commitEngineAction(engineSellStockShares(get().gameState, stockId, shares, Date.now()), 'offline_claim'),

    buyRealEstateProperty: (propertyId) =>
      commitEngineAction(engineBuyRealEstateProperty(get().gameState, propertyId, Date.now()), 'buy_business'),

    upgradeRealEstateProperty: (propertyId) =>
      commitEngineAction(engineUpgradeRealEstateProperty(get().gameState, propertyId, Date.now()), 'upgrade'),

    sellRealEstateProperty: (propertyId) =>
      commitEngineAction(engineSellRealEstateProperty(get().gameState, propertyId, Date.now()), 'offline_claim'),

    buyCryptoUsd: (cryptoId, usdAmount) =>
      commitEngineAction(engineBuyCryptoUsd(get().gameState, cryptoId, usdAmount, Date.now()), 'buy_business'),

    buyCryptoQuantity: (cryptoId, quantity) =>
      commitEngineAction(engineBuyCryptoQuantity(get().gameState, cryptoId, quantity, Date.now()), 'buy_business'),

    sellCryptoFraction: (cryptoId, fraction) =>
      commitEngineAction(engineSellCryptoFraction(get().gameState, cryptoId, fraction, Date.now()), 'offline_claim'),

    sellCryptoQuantity: (cryptoId, quantity) =>
      commitEngineAction(engineSellCryptoQuantity(get().gameState, cryptoId, quantity, Date.now()), 'offline_claim'),

    resolveExecutiveCrisis: (option) =>
      commitEngineAction(engineResolveExecutiveCrisis(get().gameState, option, Date.now()), 'upgrade'),

    buyEstate: (estateId) =>
      commitEngineAction(engineBuyEstate(get().gameState, estateId, Date.now()), 'buy_business'),

    upgradeResidenceSecurity: () =>
      commitEngineAction(engineUpgradeResidenceSecurity(get().gameState, Date.now()), 'upgrade'),

    buyVaultAsset: (assetId, quantity) =>
      commitEngineAction(
        engineBuyVaultAsset(get().gameState, assetId, quantity, Date.now()),
        'buy_business',
      ),

    sellVaultAsset: (assetId, quantity) =>
      commitEngineAction(
        engineSellVaultAsset(get().gameState, assetId, quantity, Date.now()),
        'offline_claim',
      ),

    tickForeground: () => {
      const { isHydrated, gameState, isDirty } = get();
      if (!isHydrated) {
        return;
      }

      const nowMs = Date.now();
      let nextState = gameState;
      let changed = false;

      const hasPassiveStreams =
        gameState.businesses.length > 0 ||
        gameState.stockHoldings.length > 0 ||
        gameState.ownedProperties.length > 0;

      if (hasPassiveStreams) {
        nextState = settleTimeElapsed(nextState, nowMs).state;
        changed = true;
      }

      if (nowMs - nextState.market.lastUpdatedAtMs >= ECONOMY_CONFIG.MARKET_TICK_INTERVAL_MS) {
        nextState = advanceMarketPrices(nextState, nowMs);
        nextState = advanceLivingEconomy(nextState, nowMs);
        changed = true;
      }

      if (changed) {
        set({
          gameState: nextState,
          isDirty: isDirty || hasPassiveStreams || changed,
        });
      }
    },

    flushSave: async (force = false) => {
      const { isHydrated, isDirty, gameState } = get();
      if (!isHydrated || (!isDirty && !force)) {
        return;
      }
      await saveGameSnapshot(gameState);
      set({ isDirty: false });
    },

    handleResume: async () => {
      const { isHydrated, gameState, recentTransactions } = get();
      if (!isHydrated) {
        return;
      }
      const nowMs = Date.now();
      const settled = settleTimeElapsed(gameState, nowMs);
      const nextState = advanceMarketPrices(settled.state, nowMs);
      const newTxs = settled.transaction ? [settled.transaction] : [];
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

      await saveGameSnapshot(nextState, newTxs);
    },

    dismissOfflineModal: () => {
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

    resetProgress: async () => {
      await clearAllSaveData();
      const nowMs = Date.now();
      const freshState = createInitialGameState(nowMs & 0xffffffff, nowMs);
      await saveGameSnapshot(freshState);
      set({
        gameState: freshState,
        recentTransactions: [],
        pendingOfflineModal: null,
        lastErrorReason: null,
        isDirty: false,
      });
    },
  };
});

export type { SupportedLanguage };
