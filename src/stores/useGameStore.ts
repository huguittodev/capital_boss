import { create } from 'zustand';

import type {
  ItStaffRole,
  ShopPricingMode,
  ShopSubtypeId,
  TaxiFareMode,
} from '@/config/businesses';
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
  advanceMarketPrices,
  buyBusiness as engineBuyBusiness,
  buyCollectionItem as engineBuyCollectionItem,
  buyCryptoQuantity as engineBuyCryptoQuantity,
  buyCryptoUsd as engineBuyCryptoUsd,
  buyFacility as engineBuyFacility,
  buyRealEstateProperty as engineBuyRealEstateProperty,
  buyStockShares as engineBuyStockShares,
  buyTaxiCar as engineBuyTaxiCar,
  buyVehicleItem as engineBuyVehicleItem,
  claimItProject as engineClaimItProject,
  createInitialGameState,
  expandTaxiSlots as engineExpandTaxiSlots,
  fireItStaff as engineFireItStaff,
  hireItStaff as engineHireItStaff,
  performTap as enginePerformTap,
  selectBankCard as engineSelectBankCard,
  sellCryptoFraction as engineSellCryptoFraction,
  sellCryptoQuantity as engineSellCryptoQuantity,
  sellRealEstateProperty as engineSellRealEstateProperty,
  sellStockShares as engineSellStockShares,
  sellTaxiCar as engineSellTaxiCar,
  sellVehicleItem as engineSellVehicleItem,
  setShopPricingMode as engineSetShopPricingMode,
  setTaxiFareMode as engineSetTaxiFareMode,
  settleTimeElapsed,
  startItProject as engineStartItProject,
  upgradeBusiness as engineUpgradeBusiness,
  upgradeRealEstateProperty as engineUpgradeRealEstateProperty,
  upgradeTapLevel as engineUpgradeTapLevel,
  gtMoney,
  type BankCardId,
  type EngineFailureReason,
  type EngineResult,
  type FacilityId,
  type GameState,
  type MoneyString,
  type OfflineSettlementSummary,
  type SectorId,
  type TransactionRecord,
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
  buyBusiness: (sectorId: SectorId, customName?: string, subtypeId?: ShopSubtypeId) => boolean;
  upgradeBusiness: (businessId: string) => boolean;
  setShopPricingMode: (businessId: string, mode: ShopPricingMode) => boolean;
  buyTaxiCar: (businessId: string, carModelId: string) => boolean;
  sellTaxiCar: (businessId: string, carInstanceId: string) => boolean;
  expandTaxiSlots: (businessId: string) => boolean;
  setTaxiFareMode: (businessId: string, mode: TaxiFareMode) => boolean;
  hireItStaff: (businessId: string, role: ItStaffRole) => boolean;
  fireItStaff: (businessId: string, role: ItStaffRole) => boolean;
  startItProject: (businessId: string, projectId: string) => boolean;
  claimItProject: (businessId: string) => boolean;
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

    buyBusiness: (sectorId, customName, subtypeId) =>
      commitEngineAction(
        engineBuyBusiness(get().gameState, sectorId, customName, Date.now(), subtypeId),
        'buy_business',
      ),

    upgradeBusiness: (businessId) =>
      commitEngineAction(engineUpgradeBusiness(get().gameState, businessId, Date.now()), 'upgrade'),

    setShopPricingMode: (businessId, mode) =>
      commitEngineAction(engineSetShopPricingMode(get().gameState, businessId, mode), 'tap_money'),

    buyTaxiCar: (businessId, carModelId) =>
      commitEngineAction(
        engineBuyTaxiCar(get().gameState, businessId, carModelId, Date.now()),
        'buy_business',
      ),

    sellTaxiCar: (businessId, carInstanceId) =>
      commitEngineAction(
        engineSellTaxiCar(get().gameState, businessId, carInstanceId, Date.now()),
        'offline_claim',
      ),

    expandTaxiSlots: (businessId) =>
      commitEngineAction(engineExpandTaxiSlots(get().gameState, businessId, Date.now()), 'upgrade'),

    setTaxiFareMode: (businessId, mode) =>
      commitEngineAction(engineSetTaxiFareMode(get().gameState, businessId, mode), 'tap_money'),

    hireItStaff: (businessId, role) =>
      commitEngineAction(engineHireItStaff(get().gameState, businessId, role, Date.now()), 'upgrade'),

    fireItStaff: (businessId, role) =>
      commitEngineAction(engineFireItStaff(get().gameState, businessId, role), 'tap_money'),

    startItProject: (businessId, projectId) =>
      commitEngineAction(
        engineStartItProject(get().gameState, businessId, projectId, Date.now()),
        'buy_business',
      ),

    claimItProject: (businessId) =>
      commitEngineAction(engineClaimItProject(get().gameState, businessId, Date.now()), 'offline_claim'),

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
