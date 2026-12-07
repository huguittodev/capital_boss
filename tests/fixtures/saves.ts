import {
  addMoney,
  buyBusiness,
  buyCollectionItem,
  buyCryptoQuantity,
  buyEstate,
  buyFacility,
  buyRealEstateProperty,
  buyStockShares,
  buyVaultAsset,
  buyVehicleItem,
  createInitialGameState,
  hireCoffeeBarista,
  hireGameStudioStaff,
  hireSaasEngineer,
  releaseGameProject,
  selectBankCard,
  setSaasPlanTier,
  shipSaasFeature,
  signEsportsPlayer,
  startGameProject,
  unlockCoffeeMenuItem,
  upgradeBusiness,
  upgradeEvBatteryRd,
  upgradeResidenceSecurity,
  type GameState,
} from '@/engine';

export const FIXTURE_BASE_MS = 1_700_000_000_000;

/**
 * Legacy v1 save shape (pre-investments, pre-residence, optional arrays omitted).
 * Used to verify backward-compatible migrations and recovery tests.
 */
export const RAW_V1_SAVE: Record<string, unknown> = {
  schemaVersion: 1,
  profile: {
    id: 'player-1',
    bossName: 'Hugo',
    balance: '2450.50',
    totalEarnedLifetime: '5890.50',
    totalTaps: 420,
    tapLevel: 3,
    baseTapReward: '6.00',
    accruedFraction: '0.25',
    claimedRewardIds: ['reward-legacy-1'],
  },
  businesses: [
    {
      id: 'biz-legacy-shop',
      name: 'Corner Shop',
      sectorId: 'shop', // Removed legacy sector: should refund valuation into balance cleanly
      level: 2,
      employees: 4,
      initialCapital: '500.00',
      baseHourlyRevenue: '120.00',
      baseHourlyExpense: '30.00',
      reputation: 50,
      marketShare: 0.01,
      debt: '0.00',
      valuation: '1200.00',
      strategy: 'balanced',
      createdAtMs: FIXTURE_BASE_MS - 100_000,
    },
  ],
  economy: {
    cyclePhase: 'expansion',
    inflationRateAnnual: 0.025,
    interestRateAnnual: 0.045,
    laborCostIndex: 1.02,
    sectorMultipliers: {},
    activeEvents: [],
    lastUpdatedAtMs: FIXTURE_BASE_MS - 60_000,
  },
  rng: { seed: 987654321, calls: 12 },
  lastTickAtMs: FIXTURE_BASE_MS - 60_000,
  lastSavedAtMs: FIXTURE_BASE_MS - 60_000,
};

/**
 * Legacy v2 save shape (facilities + items + cards + stock/real-estate/crypto).
 */
export const RAW_V2_SAVE: Record<string, unknown> = {
  schemaVersion: 2,
  profile: {
    id: 'player-1',
    bossName: 'Boss v2',
    balance: '125000.00',
    totalEarnedLifetime: '250000.00',
    totalTaps: 850,
    tapLevel: 5,
    baseTapReward: '14.42',
    accruedFraction: '0.0045',
    claimedRewardIds: [],
  },
  businesses: [
    {
      id: 'biz-coffee-v2',
      name: 'Roast House',
      sectorId: 'coffee_chain',
      level: 2,
      employees: 4,
      initialCapital: '1500.00',
      baseHourlyRevenue: '1160.00',
      baseHourlyExpense: '220.00',
      reputation: 45,
      marketShare: 0.01,
      debt: '0.00',
      valuation: '2700.00',
      strategy: 'balanced',
      coffeeState: {
        branches: 2,
        baristas: 4,
        unlockedMenuItems: ['pastries'],
        reputation: 45,
      },
      createdAtMs: FIXTURE_BASE_MS - 500_000,
    },
  ],
  ownedFacilities: ['garage'],
  ownedItems: [
    {
      id: 'item-car-1',
      itemId: 'car_dmw_m4',
      category: 'car',
      purchasePrice: '68000.00',
      purchasedAtMs: FIXTURE_BASE_MS - 200_000,
    },
  ],
  ownedCollectionIds: ['coin_silver_mint'],
  selectedCardId: 'silver',
  stockHoldings: [{ stockId: 'add', shares: 100, averageBuyPrice: '28.50' }],
  ownedProperties: [
    {
      propertyId: 're_miami_villa',
      upgradeLevel: 1,
      investedTotal: '2400000.00',
      purchasedAtMs: FIXTURE_BASE_MS - 300_000,
    },
  ],
  cryptoHoldings: [{ cryptoId: 'btcx', quantity: '0.5', totalCostBasis: '21000.00' }],
  economy: {
    cyclePhase: 'recovery',
    inflationRateAnnual: 0.02,
    interestRateAnnual: 0.04,
    laborCostIndex: 1.0,
    sectorMultipliers: {},
    activeEvents: [],
    lastUpdatedAtMs: FIXTURE_BASE_MS - 30_000,
  },
  rng: { seed: 123456789, calls: 40 },
  lastTickAtMs: FIXTURE_BASE_MS - 30_000,
  lastSavedAtMs: FIXTURE_BASE_MS - 30_000,
};

/**
 * Builds a complete, deterministic v3 GameState exercising all 5 sectors,
 * investments, facilities/items, residence vault, active events, and crises.
 */
export function buildFullBaselineV3GameState(
  startMs: number = FIXTURE_BASE_MS,
  seed: number = 4242,
): GameState {
  let state = createInitialGameState(seed, startMs, 'Baseline Boss');
  state = {
    ...state,
    profile: {
      ...state.profile,
      balance: '50000000.00',
      totalEarnedLifetime: '50000000.00',
    },
  };

  // 1. Coffee chain
  const coffeeBuy = buyBusiness(state, 'coffee_chain', 'Velvet Roast', startMs + 10);
  if (!coffeeBuy.ok) throw new Error(`Coffee buy failed: ${coffeeBuy.reason}`);
  state = coffeeBuy.state;
  const coffeeMenu = unlockCoffeeMenuItem(state, coffeeBuy.business.id, 'pastries', startMs + 20);
  if (coffeeMenu.ok) state = coffeeMenu.state;
  const coffeeUp = upgradeBusiness(state, coffeeBuy.business.id, startMs + 30);
  if (coffeeUp.ok) state = coffeeUp.state;
  const coffeeBarista = hireCoffeeBarista(state, coffeeBuy.business.id, startMs + 40);
  if (coffeeBarista.ok) state = coffeeBarista.state;

  // 2. Game Studio (start + release 1 indie game)
  const studioBuy = buyBusiness(state, 'game_studio', 'Apex Pixels', startMs + 50);
  if (!studioBuy.ok) throw new Error(`Studio buy failed: ${studioBuy.reason}`);
  state = studioBuy.state;
  const studioDev = hireGameStudioStaff(state, studioBuy.business.id, 'developer', startMs + 60);
  if (studioDev.ok) state = studioDev.state;
  const studioProj = startGameProject(
    state,
    studioBuy.business.id,
    'Neon Realm',
    'rpg',
    'indie',
    'story',
    startMs + 100,
  );
  if (studioProj.ok) {
    state = studioProj.state;
    const rel = releaseGameProject(state, studioBuy.business.id, startMs + 60_000);
    if (rel.ok) state = rel.state;
  }

  // 3. SaaS Startup (synergizes with Game Studio)
  const saasBuy = buyBusiness(state, 'saas_startup', 'Nimbus Ops', startMs + 60_100);
  if (!saasBuy.ok) throw new Error(`SaaS buy failed: ${saasBuy.reason}`);
  state = saasBuy.state;
  const saasFeat = shipSaasFeature(state, saasBuy.business.id, startMs + 60_110);
  if (saasFeat.ok) state = saasFeat.state;
  const saasEng = hireSaasEngineer(state, saasBuy.business.id, startMs + 60_120);
  if (saasEng.ok) state = saasEng.state;
  const saasTier = setSaasPlanTier(state, saasBuy.business.id, 'pro');
  if (saasTier.ok) state = saasTier.state;

  // 4. EV Automaker (synergizes with SaaS)
  const evBuy = buyBusiness(state, 'ev_automaker', 'Volt Motors', startMs + 60_130);
  if (!evBuy.ok) throw new Error(`EV buy failed: ${evBuy.reason}`);
  state = evBuy.state;
  const evRd = upgradeEvBatteryRd(state, evBuy.business.id, startMs + 60_140);
  if (evRd.ok) state = evRd.state;

  // 5. Esports Club
  const esportsBuy = buyBusiness(state, 'esports_club', 'Titan Five', startMs + 60_150);
  if (!esportsBuy.ok) throw new Error(`Esports buy failed: ${esportsBuy.reason}`);
  state = esportsBuy.state;
  const esportsSign = signEsportsPlayer(state, esportsBuy.business.id, 'rookie', startMs + 60_160);
  if (esportsSign.ok) state = esportsSign.state;

  // 6. Investments + Items + Residence
  const stockBuy = buyStockShares(state, 'add', 50, startMs + 60_170);
  if (!stockBuy.ok) throw new Error(`Stock buy failed: ${stockBuy.reason}`);
  state = stockBuy.state;
  const propBuy = buyRealEstateProperty(state, 're_miami_villa', startMs + 60_180);
  if (!propBuy.ok) throw new Error(`Property buy failed: ${propBuy.reason}`);
  state = propBuy.state;
  const cryptoBuy = buyCryptoQuantity(state, 'btcx', '0.25', startMs + 60_190);
  if (!cryptoBuy.ok) throw new Error(`Crypto buy failed: ${cryptoBuy.reason}`);
  state = cryptoBuy.state;
  const facBuy = buyFacility(state, 'garage', startMs + 60_200);
  if (!facBuy.ok) throw new Error(`Facility buy failed: ${facBuy.reason}`);
  state = facBuy.state;
  const vehBuy = buyVehicleItem(state, 'car_dmw_m4', startMs + 60_210);
  if (!vehBuy.ok) throw new Error(`Vehicle buy failed: ${vehBuy.reason}`);
  state = vehBuy.state;
  const colBuy = buyCollectionItem(state, 'coin_silver_mint', startMs + 60_220);
  if (!colBuy.ok) throw new Error(`Collection buy failed: ${colBuy.reason}`);
  state = colBuy.state;

  const estateBuy = buyEstate(state, 'penthouse_suite', startMs + 60_230);
  if (estateBuy.ok) {
    state = estateBuy.state;
    const secUp = upgradeResidenceSecurity(state, startMs + 60_240);
    if (secUp.ok) state = secUp.state;
    const goldBuy = buyVaultAsset(state, 'gold', 2, startMs + 60_250);
    if (goldBuy.ok) state = goldBuy.state;
  }

  const cardSel = selectBankCard(state, 'gold');
  if (cardSel.ok) state = cardSel.state;

  // Ensure deterministic money sum in tests uses addMoney cleanly
  state = {
    ...state,
    profile: {
      ...state.profile,
      balance: addMoney(state.profile.balance, '0.00'),
    },
  };

  return state;
}

export const RAW_V3_SAVE: GameState = buildFullBaselineV3GameState();

/**
 * Legacy pre-3.0.4 v3 raw save payload (no rngStreams, no profile.nextTxSeq)
 * used to verify v3 -> v4 migration integrity.
 */
export const RAW_V3_LEGACY_SAVE: Record<string, unknown> = (() => {
  const built = buildFullBaselineV3GameState();
  const { rngStreams: _streams, profile, clockMeta: _clock, market, residence, ...rest } = built;
  const { nextTxSeq: _seq, ...legacyProfile } = profile;
  const { commodities: _commodities, ...legacyMarket } = market;
  return {
    ...rest,
    schemaVersion: 3,
    profile: legacyProfile,
    market: legacyMarket,
    residence: {
      estateId: residence.estateId,
      securityLevel: residence.securityLevel,
      vaultAssets: {
        gold_bar: residence.chambers.gold.ownedUnits,
        platinum_ingot: 2,
        diamond_case: 1,
      },
    },
  };
})();

/**
 * Legacy Block 3A v5 raw save payload (pre-3B GameStudio & SaaS fields)
 * used to verify lossless v5 -> v6 migration.
 */
export const RAW_V5_SAVE: Record<string, unknown> = (() => {
  const built = buildFullBaselineV3GameState();
  return {
    ...built,
    schemaVersion: 5,
    businesses: built.businesses.map((biz) => {
      if (biz.sectorId === 'game_studio' && biz.gameStudioState) {
        return {
          ...biz,
          gameStudioState: {
            developers: biz.gameStudioState.developers,
            artists: biz.gameStudioState.artists,
            engineLevel: biz.gameStudioState.engineLevel,
            activeProject: null,
            publishedGames: biz.gameStudioState.publishedGames.map((g) => ({
              id: g.id,
              title: g.title,
              genre: g.genre,
              scope: g.scope,
              score: g.score,
              copiesSold: g.copiesSold,
              hourlyRoyalty: g.hourlyRoyalty,
              releasedAtMs: g.releasedAtMs,
            })),
            fanbase: biz.gameStudioState.fanbase,
          },
        };
      }
      if (biz.sectorId === 'saas_startup' && biz.saasState) {
        return {
          ...biz,
          saasState: {
            productQuality: biz.saasState.productQuality,
            serverRacks: biz.saasState.serverRacks,
            engineers: biz.saasState.engineers,
            subscribers: biz.saasState.subscribers,
            planTier: biz.saasState.planTier,
          },
        };
      }
      return biz;
    }),
  };
})();

/**
 * Legacy Block 3B v6 raw save payload (pre-3C.1 empireProgression, non-destructive holdings,
 * and ecosystemLinks) used to verify v6 -> v7 migration & preserved legacy 10-slot capacity.
 */
export const RAW_V6_SAVE: Record<string, unknown> = (() => {
  const built = buildFullBaselineV3GameState();
  const {
    holdings: _holdings,
    ecosystemLinks: _links,
    empireProgression: _prog,
    ...v6Fields
  } = built;
  return {
    ...v6Fields,
    schemaVersion: 6,
    profile: {
      ...built.profile,
      balance: '5000.00',
    },
  };
})();

/**
 * Block 3C.1 v7 raw save payload (pre-3C.2 auction_house sector)
 * used to verify lossless v7 -> v8 save migration.
 */
export const RAW_V7_SAVE: Record<string, unknown> = (() => {
  const built = buildFullBaselineV3GameState();
  return {
    ...built,
    schemaVersion: 7,
    profile: {
      ...built.profile,
      balance: '25000.00',
    },
  };
})();

/**
 * Block 3C.2 v8 raw save payload (pre-3C.3 global_airline sector)
 * used to verify lossless v8 -> v9 save migration.
 */
export const RAW_V8_SAVE: Record<string, unknown> = (() => {
  const built = buildFullBaselineV3GameState();
  return {
    ...built,
    schemaVersion: 8,
    profile: {
      ...built.profile,
      balance: '5000000.00',
    },
  };
})();

/**
 * Block 3C.3 v9 raw save payload (pre-3C.4 neobank sector)
 * used to verify lossless v9 -> v10 save migration.
 */
export const RAW_V9_SAVE: Record<string, unknown> = (() => {
  const built = buildFullBaselineV3GameState();
  return {
    ...built,
    schemaVersion: 9,
    profile: {
      ...built.profile,
      balance: '20000000.00',
    },
  };
})();

/**
 * Block 3C.4 v10 raw save payload (pre-3D 12-sector expansion)
 * used to verify lossless v10 -> v11 save migration.
 */
export const RAW_V10_SAVE: Record<string, unknown> = (() => {
  const built = buildFullBaselineV3GameState();
  return {
    ...built,
    schemaVersion: 10,
    profile: {
      ...built.profile,
      balance: '45000000.00',
    },
  };
})();

/**
 * Block 3D v11 raw save payload (pre-3E timers & voluntary ad boosts)
 * used to verify lossless v11 -> v12 save migration.
 */
export const RAW_V11_SAVE: Record<string, unknown> = (() => {
  const built = buildFullBaselineV3GameState();
  return {
    ...built,
    schemaVersion: 11,
    profile: {
      ...built.profile,
      balance: '75000000.00',
    },
  };
})();
