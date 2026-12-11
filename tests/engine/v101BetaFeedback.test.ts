import {
  BUSINESS_CATEGORIES,
  COFFEE_CHAIN_CONFIG,
  MERGER_BLUEPRINTS,
  SECTOR_ICON_THEMES,
  STREET_STAND_CONFIG,
} from '@/config/businesses';
import { FORBS_NPCS } from '@/config/forbs';
import { VEHICLE_ITEMS_CATALOG } from '@/config/items';
import { CRYPTO_CATALOG, REAL_ESTATE_CATALOG, STOCK_CATALOG } from '@/config/markets';
import {
  buyBusiness,
  buyCryptoQuantity,
  buyStockShares,
  createInitialGameState,
  evaluateAchievements,
  fireStreetStandClerk,
  getBusinessHourlyNumbers,
  getBusinessUpgradeCost,
  getNetWorth,
  getSectorOpeningPreview,
  getStreetStandMetrics,
  hasAffordableNewProperty,
  hireStreetStandClerk,
  migrateRawGameState,
  performTap,
  settleTimeElapsed,
  unlockStreetStandUpgrade,
  upgradeBusiness,
  upgradeTapLevel,
} from '@/engine';
import { formatCryptoDisplayQuantity } from '@/features/investing/marketFormatters';
import enLocale from '@/locales/en.json';
import esLocale from '@/locales/es.json';

const START_MS = 1_770_000_000_000;

function collectStringValues(obj: unknown, out: string[] = []): string[] {
  if (typeof obj === 'string') {
    out.push(obj);
  } else if (Array.isArray(obj)) {
    for (const item of obj) collectStringValues(item, out);
  } else if (obj && typeof obj === 'object') {
    for (const val of Object.values(obj)) collectStringValues(val, out);
  }
  return out;
}

describe('v1.0.1 Closed Beta Feedback — Early Game, Brands, i18n & Save Compatibility', () => {
  describe('Early-game starter business (Street Kiosk)', () => {
    it('is strictly more accessible than Coffee Roastery and matches opening preview exactly', () => {
      expect(Number(STREET_STAND_CONFIG.OPENING_COST)).toBe(350);
      expect(Number(STREET_STAND_CONFIG.OPENING_COST)).toBeLessThan(
        Number(COFFEE_CHAIN_CONFIG.OPENING_COST),
      );
      expect(BUSINESS_CATEGORIES[0]?.sectorId).toBe('street_stand');

      let state = createInitialGameState(42, START_MS);
      state = { ...state, profile: { ...state.profile, balance: '500.00' } };
      const preview = getSectorOpeningPreview('street_stand', state.economy, START_MS + 100);

      const bought = buyBusiness(state, 'street_stand', 'Urban Bite Stand', START_MS + 100);
      expect(bought.ok).toBe(true);
      if (!bought.ok) return;

      const liveHourly = getBusinessHourlyNumbers(
        bought.business,
        bought.state.economy,
        START_MS + 100,
        bought.state.businesses,
      );
      expect(preview.cost).toBe(STREET_STAND_CONFIG.OPENING_COST);
      expect(preview.hourlyRevenue).toBe(liveHourly.hourlyRevenue);
      expect(preview.hourlyExpense).toBe(liveHourly.hourlyExpense);
      expect(preview.hourlyNetProfit).toBe(liveHourly.hourlyNetProfit);
      expect(Number(preview.hourlyNetProfit)).toBeGreaterThan(0);

      // Coffee Roastery Lv.1 net profit must remain strictly higher than Street Kiosk Lv.1
      const coffeePreview = getSectorOpeningPreview('coffee_chain');
      expect(Number(coffeePreview.hourlyNetProfit)).toBeGreaterThan(Number(preview.hourlyNetProfit));
    });

    it('supports full staffing, menu upgrades, stand expansion to max, and passive/offline income', () => {
      let state = createInitialGameState(42, START_MS);
      state = { ...state, profile: { ...state.profile, balance: '50000.00' } };

      const opened = buyBusiness(state, 'street_stand', 'Corner Bites', START_MS + 10);
      expect(opened.ok).toBe(true);
      if (!opened.ok) return;
      state = opened.state;
      const bizId = opened.business.id;

      // Firing clerk reduces service quality from 100% to 60%
      const fired = fireStreetStandClerk(state, bizId);
      expect(fired.ok).toBe(true);
      if (!fired.ok) return;
      state = fired.state;
      const understaffed = getStreetStandMetrics(state.businesses[0]!.streetStandState!);
      expect(understaffed.serviceQualityRatio).toBeCloseTo(0.6, 5);

      // Re-hiring restores 100%
      const hired = hireStreetStandClerk(state, bizId, START_MS + 20);
      expect(hired.ok).toBe(true);
      if (!hired.ok) return;
      state = hired.state;
      const fullStaff = getStreetStandMetrics(state.businesses[0]!.streetStandState!);
      expect(fullStaff.serviceQualityRatio).toBeCloseTo(1.0, 5);

      // Unlock all 3 upgrades and confirm net profit grows monotonically
      let prevNet = Number(fullStaff.hourlyNetProfit);
      for (const upg of STREET_STAND_CONFIG.UPGRADES) {
        const res = unlockStreetStandUpgrade(state, bizId, upg.id, START_MS + 30);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        state = res.state;
        const nextNet = Number(
          getStreetStandMetrics(state.businesses[0]!.streetStandState!).hourlyNetProfit,
        );
        expect(nextNet).toBeGreaterThan(prevNet);
        prevNet = nextNet;
      }

      // Expand to MAX_STANDS (6)
      for (let i = 1; i < STREET_STAND_CONFIG.MAX_STANDS; i += 1) {
        const up = upgradeBusiness(state, bizId, START_MS + 100 + i);
        expect(up.ok).toBe(true);
        if (!up.ok) return;
        state = up.state;
      }
      expect(getBusinessUpgradeCost(state.businesses[0]!)).toBeNull();

      // Offline income settles cleanly over 2 hours
      const balanceBefore = Number(state.profile.balance);
      const settled = settleTimeElapsed(state, START_MS + 1000 + 2 * 3600 * 1000);
      expect(Number(settled.state.profile.balance)).toBeGreaterThan(balanceBefore + 1000);
    });

    it('lets a new $0 player reach their first business in <= 350 taps without ads', () => {
      let state = createInitialGameState(42, START_MS);
      let taps = 0;
      let t = START_MS;

      // Upgrade Tap to Lv 2 as soon as $150 is reached, then save $350 for Street Kiosk
      while (taps < 400) {
        t += 200; // 5 taps/sec
        const res = performTap(state, t);
        state = res.state;
        taps += 1;

        if (state.profile.tapLevel === 1 && Number(state.profile.balance) >= 150) {
          const up = upgradeTapLevel(state, t);
          if (up.ok) state = up.state;
        }
        if (state.profile.tapLevel >= 2 && Number(state.profile.balance) >= 350) {
          const buy = buyBusiness(state, 'street_stand', 'First Stand', t);
          expect(buy.ok).toBe(true);
          if (buy.ok) {
            state = buy.state;
            break;
          }
        }
      }

      expect(state.businesses).toHaveLength(1);
      expect(state.businesses[0]?.sectorId).toBe('street_stand');
      expect(taps).toBeLessThanOrEqual(350);

      // First business achievement unlocks right away
      const ach = evaluateAchievements(state, t);
      expect(ach.newlyUnlockedIds).toContain('first_business');
    });
  });

  describe('Market catalog, original vehicles/ranking & v1.0.0 save preservation', () => {
    it('keeps recognizable parody stock & crypto identities and preserves all persistent IDs for existing saves', () => {
      const stockNames = STOCK_CATALOG.map((s) => s.name);
      const cryptoNames = CRYPTO_CATALOG.map((c) => c.name);
      expect(stockNames).toEqual(
        expect.arrayContaining(['AD&D', 'Naek', 'Aple Tech', 'Nvidya AI', 'Teslo Motors', 'Amazoon']),
      );
      expect(cryptoNames).toEqual(
        expect.arrayContaining(['BitCoinX', 'Etherium', 'Solano', 'Cardana', 'Dogge', 'Litecoyn']),
      );

      // Vehicles and Capital 100 rivals keep original names
      const nonMarketDisplayNames = [
        ...VEHICLE_ITEMS_CATALOG.map((v) => v.name),
        ...FORBS_NPCS.map((n) => n.name),
      ];
      expect(nonMarketDisplayNames).not.toContain('Eliot Misk');

      // Simulate a v1.0.0 player holding shares in 'add', 'naek', and 'btcx'
      let legacyState = createInitialGameState(42, START_MS);
      legacyState = { ...legacyState, profile: { ...legacyState.profile, balance: '50000.00' } };

      const buyAdd = buyStockShares(legacyState, 'add', 7, START_MS + 10);
      expect(buyAdd.ok).toBe(true);
      if (!buyAdd.ok) return;
      const buyNaek = buyStockShares(buyAdd.state, 'naek', 3, START_MS + 20);
      expect(buyNaek.ok).toBe(true);
      if (!buyNaek.ok) return;
      const buyBtcx = buyCryptoQuantity(buyNaek.state, 'btcx', '0.1', START_MS + 30);
      expect(buyBtcx.ok).toBe(true);
      if (!buyBtcx.ok) return;

      const migrationResult = migrateRawGameState(buyBtcx.state);
      expect(migrationResult.ok).toBe(true);
      if (!migrationResult.ok) return;
      const migrated = migrationResult.state;
      expect(migrated.stockHoldings.find((h) => h.stockId === 'add')?.shares).toBe(7);
      expect(migrated.stockHoldings.find((h) => h.stockId === 'naek')?.shares).toBe(3);
      expect(Number(migrated.cryptoHoldings.find((h) => h.cryptoId === 'btcx')?.quantity)).toBeCloseTo(0.1, 6);
      expect(Number(getNetWorth(migrated))).toBeCloseTo(Number(getNetWorth(buyBtcx.state)), 2);
    });
  });

  describe('Internationalization — Tap terminology & contextual asset units', () => {
    it('contains zero legacy click/clic/pzas/pcs./Forbs user-facing strings in EN and ES', () => {
      const enStrings = collectStringValues(enLocale);
      const esStrings = collectStringValues(esLocale);

      for (const text of enStrings) {
        expect(text).not.toMatch(/\bclick(s|er)?\b/i);
        expect(text).not.toMatch(/\bpcs\./i);
        expect(text).not.toMatch(/\bforbs\b/i);
      }

      for (const text of esStrings) {
        expect(text).not.toMatch(/\bclics?\b/i);
        expect(text).not.toMatch(/\bclicker\b/i);
        expect(text).not.toMatch(/\bpzas\.?/i);
        expect(text).not.toMatch(/\buds\.\s*disponibles/i);
        expect(text).not.toMatch(/\bforbs\b/i);
      }
    });

    it('provides singular/plural stock & property units and localized crypto decimals', () => {
      expect(enLocale.investing.stockDetail.sharesCount_one).toBe('{{formattedCount}} share');
      expect(enLocale.investing.stockDetail.sharesCount_other).toBe('{{formattedCount}} shares');
      expect(esLocale.investing.stockDetail.sharesCount_one).toBe('{{formattedCount}} acción');
      expect(esLocale.investing.stockDetail.sharesCount_other).toBe('{{formattedCount}} acciones');

      expect(enLocale.investing.trade.pcsAvailable_one).toBe('{{formattedCount}} share available');
      expect(enLocale.investing.trade.pcsAvailable_other).toBe('{{formattedCount}} shares available');
      expect(esLocale.investing.trade.pcsAvailable_one).toBe('{{formattedCount}} acción disponible');
      expect(esLocale.investing.trade.pcsAvailable_other).toBe('{{formattedCount}} acciones disponibles');

      expect(enLocale.investing.propertyDetail.propertiesCount_one).toBe('{{formattedCount}} property');
      expect(enLocale.investing.propertyDetail.propertiesCount_other).toBe('{{formattedCount}} properties');
      expect(esLocale.investing.propertyDetail.propertiesCount_one).toBe('{{formattedCount}} propiedad');
      expect(esLocale.investing.propertyDetail.propertiesCount_other).toBe('{{formattedCount}} propiedades');

      expect(formatCryptoDisplayQuantity('0.42500000', 'en')).toBe('0.425');
      expect(formatCryptoDisplayQuantity('0.42500000', 'es')).toBe('0,425');
    });
  });

  describe('Real Estate New badge & Circular Sector Icon Themes', () => {
    it('flags affordable unowned properties accurately and clears once all are owned', () => {
      expect(hasAffordableNewProperty([], '0.00')).toBe(false);
      expect(hasAffordableNewProperty([], '24999.99')).toBe(false);
      expect(hasAffordableNewProperty([], '25000.00')).toBe(true);

      // Owning the cheapest property ($25k) clears the badge until balance reaches the next tier ($120k)
      const owningCheapest = [
        {
          propertyId: REAL_ESTATE_CATALOG[0]!.id,
          purchasedAtMs: START_MS,
          purchasedImprovements: [],
        },
      ];
      expect(hasAffordableNewProperty(owningCheapest, REAL_ESTATE_CATALOG[0]!.price)).toBe(false);
      expect(hasAffordableNewProperty(owningCheapest, '119999.99')).toBe(false);
      expect(hasAffordableNewProperty(owningCheapest, REAL_ESTATE_CATALOG[1]!.price)).toBe(true);

      // Owning all properties always returns false regardless of balance
      const allOwned = REAL_ESTATE_CATALOG.map((prop) => ({
        propertyId: prop.id,
        purchasedAtMs: START_MS,
        purchasedImprovements: [],
      }));
      expect(hasAffordableNewProperty(allOwned, '999999999999.00')).toBe(false);
    });

    it('defines a distinct circular gradient icon theme for every business sector and holding', () => {
      const allSectorIds = [
        ...BUSINESS_CATEGORIES.map((c) => c.sectorId),
        ...MERGER_BLUEPRINTS.map((m) => m.resultSectorId),
      ];
      const primaryColors = new Set<string>();
      for (const sectorId of allSectorIds) {
        const theme = SECTOR_ICON_THEMES[sectorId];
        expect(theme).toBeDefined();
        expect(theme.gradient).toHaveLength(2);
        expect(theme.iconColor).toMatch(/^#/);
        expect(theme.ringColor).toBeTruthy();
        primaryColors.add(theme.gradient[0]);
      }
      expect(primaryColors.size).toBe(allSectorIds.length);
    });
  });
});
