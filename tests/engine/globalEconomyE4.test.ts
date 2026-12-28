import {
  CRYPTO_CATALOG,
  FINANCIAL_MARKET_CONFIG,
  REAL_ESTATE_CATALOG,
  STOCK_CATALOG,
} from '@/config/markets';
import {
  SAVE_SCHEMA_VERSION,
  advanceSimulationTo,
  buyBusiness,
  buyRealEstateProperty,
  buyStockShares,
  createInitialGameState,
  getNetWorth,
  getPropertyCurrentMetrics,
  getPropertyEstimatedRentRange,
  migrateRawGameState,
  quoteRealEstateRenovation,
  quoteRealEstateSale,
  sellRealEstateProperty,
  settleTimeElapsed,
  toDecimal,
  toMoneyString,
  upgradeRealEstateProperty,
  type GameState,
  type OwnedProperty,
} from '@/engine';

const START_MS = 1_767_225_600_000;
const HOUR_MS = 3_600_000;

const EXPECTED_RE_PRE_E4: Record<string, string> = {
  re_lisbon_studio: '1150.00',
  re_madrid_loft: '5400.00',
  re_berlin_office: '24000.00',
  re_miami_villa: '110000.00',
  re_london_townhouse: '440000.00',
  re_tokyo_mall: '1850000.00',
  re_nyc_penthouse: '6200000.00',
  re_singapore_hub: '16500000.00',
  re_monaco_tower: '29500000.00',
  re_dubai_resort: '46000000.00',
};

const EXPECTED_DIV_PRE_E4: Record<string, number> = {
  add: 0.006,
  naek: 0.00175,
  renolt: 0.00375,
  hendaji: 0.0035,
  toyoda: 0.004,
  marcedes: 0.00325,
  dmw: 0.00275,
  fort: 0.0045,
  volgswagon: 0.003,
  xoml: 0.00525,
  vznx: 0.00575,
  koko: 0.0055,
  jjph: 0.005,
  bnva: 0.00475,
  aple: 0.002,
  nvdax: 0.00125,
  tslo: 0.001,
  amznx: 0.0015,
};

function funded(seed: number, cash = '100000000000.00'): GameState {
  const s = createInitialGameState(seed, START_MS, 'E4Test');
  return {
    ...s,
    profile: {
      ...s.profile,
      balance: cash,
      totalEarnedLifetime: cash,
    },
  };
}

describe('Phase 1.6.6.1 — Global Economy E4_focused_hybrid Calibration & Compatibility', () => {
  it('applies exact x0.55 RE base rent (preserving legacyBaseHourlyRent) and exact x1.25 stock dividends', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(17);
    expect(REAL_ESTATE_CATALOG).toHaveLength(10);
    expect(STOCK_CATALOG).toHaveLength(18);
    expect(CRYPTO_CATALOG).toHaveLength(8);

    for (const spec of REAL_ESTATE_CATALOG) {
      const preE4 = EXPECTED_RE_PRE_E4[spec.id];
      expect(preE4).toBeDefined();
      expect(spec.legacyBaseHourlyRent).toBe(preE4);
      expect(spec.baseHourlyRent).toBe(toMoneyString(toDecimal(preE4!).times('0.55')));
    }

    for (const stock of STOCK_CATALOG) {
      const preE4 = EXPECTED_DIV_PRE_E4[stock.id];
      expect(preE4).toBeDefined();
      expect(stock.dividendHourlyRate).toBeCloseTo(preE4! * 1.25, 12);
    }

    // Cryptocurrencies remain strictly zero-dividend.
    for (const crypto of CRYPTO_CATALOG) {
      expect('dividendHourlyRate' in crypto).toBe(false);
    }

    // Fees & highlight threshold stay untouched.
    expect(FINANCIAL_MARKET_CONFIG.FEES.STOCK_SIDE_RATE).toBe('0.004');
    expect(FINANCIAL_MARKET_CONFIG.FEES.CRYPTO_SIDE_RATE).toBe('0.0085');
    expect(FINANCIAL_MARKET_CONFIG.DIVIDEND_HIGHLIGHT_MIN_RATE).toBe(0.0045);
  });

  it('preserves 100% of legacy pre-R2 property rents across Lv0-Lv3 and subsequent renovations', () => {
    for (const spec of REAL_ESTATE_CATALOG) {
      const preE4Base = EXPECTED_RE_PRE_E4[spec.id]!;
      for (let lv = 0; lv <= 3; lv += 1) {
        const legacyOwned: OwnedProperty = {
          propertyId: spec.id,
          upgradeLevel: lv,
          investedTotal: spec.price,
          purchasedAtMs: START_MS - 10_000,
          economicModel: 'legacy_v1',
          legacyUpgradeCount: lv,
        };
        const expectedRent = toMoneyString(
          toDecimal(preE4Base).times(toDecimal(1).plus(toDecimal(spec.rentBoostPerUpgrade).times(lv))),
        );
        const metrics = getPropertyCurrentMetrics(legacyOwned)!;
        expect(metrics.isLegacy).toBe(true);
        expect(metrics.hourlyRent).toBe(expectedRent);
        expect(toDecimal(metrics.hourlyRent).greaterThan(toDecimal(spec.baseHourlyRent))).toBe(true);
      }
    }

    // Renovating a legacy property continues applying boosts on its preserved pre-E4 base.
    const state: GameState = {
      ...funded(1001),
      ownedProperties: [
        {
          propertyId: 're_madrid_loft',
          upgradeLevel: 1,
          investedTotal: '162000.00',
          purchasedAtMs: START_MS - 5000,
          economicModel: 'legacy_v1',
          legacyUpgradeCount: 1,
        },
      ],
    };
    const quote = quoteRealEstateRenovation(state, 're_madrid_loft', 'rental')!;
    expect(quote.ok).toBe(true);
    const upg = upgradeRealEstateProperty(state, 're_madrid_loft', START_MS, 'rental');
    expect(upg.ok).toBe(true);
    if (upg.ok) {
      // 5400 * (1 + 0.25 legacy + 0.25 rental) = 8100.00
      expect(upg.newHourlyRent).toBe('8100.00');
      expect(upg.newHourlyRent).toBe(quote.expectedHourlyRent);
    }
  });

  it('preserves grandfathered R2 contracts across renovations and transitions cleanly to E4 on sell+reacquire', () => {
    const preE4MadridBase = '5724.00'; // e.g. 5400 * 1.06 high demand * 1.0000 factor
    const grandfathered: GameState = {
      ...funded(2002),
      ownedProperties: [
        {
          propertyId: 're_madrid_loft',
          upgradeLevel: 0,
          investedTotal: '120000.00',
          purchasedAtMs: START_MS - 10_000,
          economicModel: 'r2_v1',
          rentalMultiplier: '1.0000',
          demandAtPurchase: 'high',
          contractedBaseRent: preE4MadridBase,
          legacyUpgradeCount: 0,
          renovations: [],
        },
      ],
    };

    const m0 = getPropertyCurrentMetrics(grandfathered.ownedProperties[0]!)!;
    expect(m0.hourlyRent).toBe(preE4MadridBase);

    const upg = upgradeRealEstateProperty(grandfathered, 're_madrid_loft', START_MS, 'rental');
    expect(upg.ok).toBe(true);
    if (!upg.ok) return;
    expect(upg.property.contractedBaseRent).toBe(preE4MadridBase);
    expect(upg.newHourlyRent).toBe(toMoneyString(toDecimal(preE4MadridBase).times('1.25')));

    // Sell ends the grandfathered contract; rebuy issues a new E4 contract inside E4 range.
    const sold = sellRealEstateProperty(upg.state, 're_madrid_loft', START_MS + 100);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    // Resale proceeds are strictly less than total invested capital (no instant profit).
    expect(toDecimal(sold.resaleValue).lessThan(toDecimal(upg.property.investedTotal))).toBe(true);
    expect(toDecimal(sold.state.profile.balance).lessThan(toDecimal(getNetWorth(grandfathered)))).toBe(true);

    const rebuy = buyRealEstateProperty(sold.state, 're_madrid_loft', START_MS + 200);
    expect(rebuy.ok).toBe(true);
    if (!rebuy.ok) return;
    const range = getPropertyEstimatedRentRange(REAL_ESTATE_CATALOG[1]!);
    expect(toDecimal(rebuy.actualHourlyRent).greaterThanOrEqualTo(toDecimal(range.estimatedMinRent))).toBe(true);
    expect(toDecimal(rebuy.actualHourlyRent).lessThanOrEqualTo(toDecimal(range.estimatedMaxRent))).toBe(true);
    expect(toDecimal(rebuy.actualHourlyRent).lessThan(toDecimal(preE4MadridBase))).toBe(true);

    // No reroll farming on repeated sell+rebuy.
    const sold2 = sellRealEstateProperty(rebuy.state, 're_madrid_loft', START_MS + 300);
    expect(sold2.ok).toBe(true);
    if (!sold2.ok) return;
    const rebuy2 = buyRealEstateProperty(sold2.state, 're_madrid_loft', START_MS + 400);
    expect(rebuy2.ok).toBe(true);
    if (!rebuy2.ok) return;
    expect(rebuy2.actualHourlyRent).toBe(rebuy.actualHourlyRent);
    expect(rebuy2.property.rentalMultiplier).toBe(rebuy.property.rentalMultiplier);
  });

  it('maintains deterministic offline equivalence (1h, 8h, save/reload) with mixed legacy, E4 R2, biz, and dividends', () => {
    let base: GameState = {
      ...funded(3003, '50000000.00'),
      ownedProperties: [
        {
          propertyId: 're_lisbon_studio',
          upgradeLevel: 1,
          investedTotal: '31250.00',
          purchasedAtMs: START_MS - 5000,
          economicModel: 'legacy_v1',
          legacyUpgradeCount: 1,
        },
      ],
    };
    base = buyRealEstateProperty(base, 're_madrid_loft', START_MS).state;
    base = buyBusiness(base, 'coffee_chain', 'Brew', START_MS).state;
    base = buyStockShares(base, 'add', 2000, START_MS).state;

    const full8 = advanceSimulationTo(base, START_MS + 8 * HOUR_MS, {
      logOfflineTransaction: false,
    }).state;

    let step = base;
    for (let h = 1; h <= 8; h += 1) {
      step = advanceSimulationTo(step, START_MS + h * HOUR_MS, {
        logOfflineTransaction: false,
      }).state;
      if (h === 4) {
        const reloaded = migrateRawGameState(JSON.parse(JSON.stringify(step)), step.lastTickAtMs);
        expect(reloaded.ok).toBe(true);
        if (reloaded.ok) step = reloaded.state;
      }
    }
    expect(step.profile.balance).toBe(full8.profile.balance);
    expect(getNetWorth(step)).toBe(getNetWorth(full8));
    expect(step.financialStats?.totalDividendsEarned).toBe(full8.financialStats?.totalDividendsEarned);
  });

  it('blocks targeted adversarial edge cases (duplicate buy/sell, invalid ids/tracks, zero/huge elapsed, cap, immutability)', () => {
    const s0 = funded(4004, '10000000.00');
    const b1 = buyRealEstateProperty(s0, 're_madrid_loft', START_MS);
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;

    // Repeated purchase blocked
    const dupBuy = buyRealEstateProperty(b1.state, 're_madrid_loft', START_MS + 1);
    expect(dupBuy.ok).toBe(false);
    expect(dupBuy.state).toBe(b1.state);

    // Invalid property ID & track blocked
    expect(buyRealEstateProperty(s0, 're_atlantis', START_MS).ok).toBe(false);
    expect(upgradeRealEstateProperty(b1.state, 're_madrid_loft', START_MS, 'invalid' as 'rental').ok).toBe(false);
    expect(quoteRealEstateSale(s0, 're_madrid_loft')).toBeNull();

    // Repeated sell blocked
    const s1 = sellRealEstateProperty(b1.state, 're_madrid_loft', START_MS + 10);
    expect(s1.ok).toBe(true);
    if (!s1.ok) return;
    expect(sellRealEstateProperty(s1.state, 're_madrid_loft', START_MS + 20).ok).toBe(false);

    // Zero-duration and huge 72h elapsed capped at 8h
    expect(settleTimeElapsed(b1.state, START_MS).summary.earned).toBe('0.00');
    const exact8 = settleTimeElapsed(b1.state, START_MS + 8 * HOUR_MS);
    const huge72 = settleTimeElapsed(b1.state, START_MS + 72 * HOUR_MS);
    expect(huge72.summary.wasCapped).toBe(true);
    expect(huge72.summary.earned).toBe(exact8.summary.earned);

    // Repeated identical resume awards $0.00
    expect(settleTimeElapsed(huge72.state, START_MS + 72 * HOUR_MS).summary.earned).toBe('0.00');

    // Original state untouched & finite net worth
    expect(b1.state.ownedProperties).toHaveLength(1);
    expect(Number.isFinite(Number(getNetWorth(b1.state)))).toBe(true);
  });
});
