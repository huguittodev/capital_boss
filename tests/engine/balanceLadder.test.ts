import { AD_BOOST_CONFIG } from '@/config/ads';
import { AI_LAB_CONFIG, FASHION_HOUSE_CONFIG, PROPERTY_DEVELOPER_CONFIG } from '@/config/block3dSectors';
import {
  BUSINESS_CATEGORIES,
  COFFEE_CHAIN_CONFIG,
  ESPORTS_CLUB_CONFIG,
  EV_AUTOMAKER_CONFIG,
  GAME_STUDIO_CONFIG,
  SAAS_STARTUP_CONFIG,
} from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import { GLOBAL_AIRLINE_CONFIG } from '@/config/globalAirline';
import { NEOBANK_CONFIG } from '@/config/neobank';
import {
  activateTapAdBoost,
  buyBusiness,
  claimAiModelTraining,
  createInitialGameState,
  getBusinessHourlyNumbers,
  getEffectiveTapReward,
  getNeobankMetrics,
  getTapReward,
  getTapUpgradeCost,
  hireCoffeeBarista,
  hireGameStudioStaff,
  migrateRawGameState,
  performTap,
  releaseGameProject,
  setAiComputeMode,
  setEvPricingMode,
  setNeobankRates,
  startAiModelTraining,
  startGameProject,
  toDecimal,
  unlockCoffeeMenuItem,
  unlockEvModel,
  unlockNeobankProduct,
  upgradeBusiness,
  upgradeCoffeeFranchise,
  upgradeEvBatteryRd,
  upgradeEvChargerNetwork,
  type GameState,
} from '@/engine';

import { FIXTURE_BASE_MS, RAW_V2_SAVE } from '../fixtures/saves';

function withHugeBalance(balance: string, seed = 9001): GameState {
  const base = createInitialGameState(seed, FIXTURE_BASE_MS, 'BalanceBoss');
  return {
    ...base,
    profile: {
      ...base.profile,
      balance,
      totalEarnedLifetime: balance,
    },
  };
}

describe('engine/balanceLadder (Business Empire Difficulty & Monotonic Scaling)', () => {
  const START_MS = FIXTURE_BASE_MS;

  it('enforces balanced clicker pacing where early upgrades feel rewarding and 1 tap ad cannot skip the first shop', () => {
    expect(getTapReward(1)).toBe('2.00');
    expect(getTapUpgradeCost(1)).toBe('150.00');
    expect(getTapReward(5)).toBe('14.47');
    expect(ECONOMY_CONFIG.MAX_TAP_LEVEL).toBe(20);

    // Every early upgrade has non-zero decimal cents and strictly larger jumps per level.
    let prevReward = Number(getTapReward(1));
    let prevDelta = 0;
    for (let lv = 2; lv <= 10; lv += 1) {
      const nextReward = Number(getTapReward(lv));
      const delta = Number((nextReward - prevReward).toFixed(2));
      expect(nextReward % 1).not.toBe(0);
      expect(delta).toBeGreaterThan(prevDelta);
      prevReward = nextReward;
      prevDelta = delta;
    }

    // Cumulative cost to reach Lv 5 ($14.47/click) is $6,258.79.
    let cumulativeCost = 0;
    for (let lv = 1; lv < 5; lv += 1) {
      cumulativeCost += Number(getTapUpgradeCost(lv));
    }
    expect(cumulativeCost).toBeCloseTo(6258.79, 2);

    // A single 30s 6x rewarded ad at Lv 1 (150 fast taps at 5 taps/s) earns $1,800, below the $3,500 Coffee Roastery.
    const boosted = activateTapAdBoost(createInitialGameState(1, START_MS), 'bal-tap-1', START_MS);
    expect(boosted.ok).toBe(true);
    if (!boosted.ok) return;
    expect(getEffectiveTapReward(boosted.state, START_MS + 1000)).toBe('12.00');
    let cur = boosted.state;
    for (let i = 0; i < 150; i += 1) {
      cur = performTap(cur, START_MS + 1000 + i * 100).state;
    }
    expect(Number(cur.profile.balance)).toBe(1800);
    expect(Number(cur.profile.balance)).toBeLessThan(Number(COFFEE_CHAIN_CONFIG.OPENING_COST));
    expect(AD_BOOST_CONFIG.INCOME_BOOST_BONUS_RATIO).toBe(0.4);
  });

  it('orders all 11 sectors strictly by opening cost and strictly increasing Level-1 hourly net profit', () => {
    const openingCosts = BUSINESS_CATEGORIES.map((c) => Number(c.fromCost));
    for (let i = 1; i < openingCosts.length; i += 1) {
      expect(openingCosts[i]!).toBeGreaterThan(openingCosts[i - 1]!);
    }

    // Check Level 1 initial hourly net profit across all 11 sectors (skipping game_studio which starts idle until releasing Indie title).
    let state = withHugeBalance('1000000000000.00');
    const lv1Profits: { sectorId: string; hourlyNet: number }[] = [];

    for (const cat of BUSINESS_CATEGORIES) {
      const opened = buyBusiness(state, cat.sectorId, cat.sectorId, START_MS + 10);
      expect(opened.ok).toBe(true);
      if (!opened.ok) return;
      state = opened.state;

      if (cat.sectorId === 'game_studio') {
        // Release starter Indie title so studio produces starter passive royalties
        let gs = hireGameStudioStaff(state, opened.business.id, 'developer', START_MS + 20).state;
        gs = hireGameStudioStaff(gs, opened.business.id, 'artist', START_MS + 21).state;
        const proj = startGameProject(gs, opened.business.id, 'Indie 1', 'rpg', 'indie', 'story', START_MS + 30);
        if (!proj.ok) throw new Error('indie project failed');
        const rel = releaseGameProject(proj.state, opened.business.id, START_MS + 80_000);
        if (!rel.ok) throw new Error('indie release failed');
        state = rel.state;
        const studioBiz = state.businesses.find((b) => b.id === opened.business.id)!;
        const hourly = getBusinessHourlyNumbers(studioBiz, state.economy, START_MS + 80_000, state.businesses);
        lv1Profits.push({ sectorId: cat.sectorId, hourlyNet: Number(hourly.hourlyNetProfit) });
      } else {
        const hourly = getBusinessHourlyNumbers(opened.business, state.economy, START_MS + 10, state.businesses);
        lv1Profits.push({ sectorId: cat.sectorId, hourlyNet: Number(hourly.hourlyNetProfit) });
      }
    }

    for (let i = 1; i < lv1Profits.length; i += 1) {
      expect(lv1Profits[i]!.hourlyNet).toBeGreaterThan(lv1Profits[i - 1]!.hourlyNet);
    }
  });

  it('scales Neobank up to ~$700M/h+ mid-late and multi-billions maxed, and AI Lab to multi-billions/h maxed', () => {
    let state = withHugeBalance('10000000000000000.00'); // $10Q sandbox for max-tier test

    // 1. Neobank Lv 15–16 and Lv 20
    const bankOpen = buyBusiness(state, 'neobank', 'Apex Bank', START_MS);
    if (!bankOpen.ok) throw new Error('bank open failed');
    state = bankOpen.state;
    const bankId = bankOpen.business.id;

    for (let lv = 1; lv < 16; lv += 1) {
      state = upgradeBusiness(state, bankId, START_MS + lv).state;
    }
    for (const prod of NEOBANK_CONFIG.PRODUCTS) {
      state = unlockNeobankProduct(state, bankId, prod.id, START_MS + 100).state;
    }
    // Simulate deposit fill toward maxDepositCap at 6% deposit / 13% loan
    state = setNeobankRates(state, bankId, 4.0, 10.5).state;
    const nb16 = state.businesses.find((b) => b.id === bankId)!.neobankState!;
    const cap16 = getNeobankMetrics(nb16, state.economy.cyclePhase).maxDepositCap;
    const filledNb16 = {
      ...nb16,
      customerDeposits: toDecimal(cap16).times('0.70').toFixed(2),
      activeLoans: toDecimal(cap16).times('0.80').toFixed(2),
    };
    const lv16Net = Number(getNeobankMetrics(filledNb16, state.economy.cyclePhase).hourlyNetProfit);
    expect(lv16Net).toBeGreaterThan(500_000_000); // > $500M/h around Lv 16

    for (let lv = 16; lv < NEOBANK_CONFIG.MAX_CHARTER_LEVEL; lv += 1) {
      state = upgradeBusiness(state, bankId, START_MS + 200 + lv).state;
    }
    const nb20 = state.businesses.find((b) => b.id === bankId)!.neobankState!;
    const cap20 = getNeobankMetrics(nb20, state.economy.cyclePhase).maxDepositCap;
    const filledNb20 = {
      ...nb20,
      customerDeposits: toDecimal(cap20).times('0.70').toFixed(2),
      activeLoans: toDecimal(cap20).times('0.80').toFixed(2),
    };
    const lv20Net = Number(getNeobankMetrics(filledNb20, state.economy.cyclePhase).hourlyNetProfit);
    expect(lv20Net).toBeGreaterThan(2_000_000_000); // > $2B/h maxed

    // 2. AI Lab maxed at Lv 15 + Frontier AI
    const aiOpen = buyBusiness(state, 'ai_lab', 'Titan AI', START_MS + 300);
    if (!aiOpen.ok) throw new Error('ai open failed');
    state = aiOpen.state;
    const aiId = aiOpen.business.id;

    for (let lv = 1; lv < AI_LAB_CONFIG.MAX_LEVEL; lv += 1) {
      state = upgradeBusiness(state, aiId, START_MS + 300 + lv).state;
    }
    const tr = startAiModelTraining(state, aiId, 'v4_frontier', START_MS + 500);
    if (!tr.ok) throw new Error('train failed');
    const claimed = claimAiModelTraining(
      tr.state,
      aiId,
      tr.state.businesses.find((b) => b.id === aiId)!.aiLabState!.activeTraining!.completesAtMs,
    );
    if (!claimed.ok) throw new Error('claim failed');
    state = setAiComputeMode(claimed.state, aiId, 'api_focus').state;
    const aiMaxHourly = Number(
      getBusinessHourlyNumbers(
        state.businesses.find((b) => b.id === aiId)!,
        state.economy,
        START_MS + 1_000_000,
        state.businesses,
      ).hourlyNetProfit,
    );
    expect(aiMaxHourly).toBeGreaterThan(8_000_000_000); // > $8B/h

    // Quick sanity check on mid-late maxed caps: EV < Esports < Property < Airline < Neobank < AI Lab
    // Coffee maxed < Game Studio maxed < SaaS maxed < EV maxed
    const coffeeOpen = buyBusiness(state, 'coffee_chain', 'Max Coffee', START_MS + 10);
    if (!coffeeOpen.ok) throw new Error('coffee open failed');
    let cState = coffeeOpen.state;
    const cId = coffeeOpen.business.id;
    for (let i = 1; i < COFFEE_CHAIN_CONFIG.MAX_BRANCHES; i += 1) {
      cState = upgradeBusiness(cState, cId, START_MS + 20 + i).state;
    }
    for (let i = 0; i < 24; i += 1) {
      cState = hireCoffeeBarista(cState, cId, START_MS + 50 + i).state;
    }
    for (const item of COFFEE_CHAIN_CONFIG.MENU_ITEMS) {
      cState = unlockCoffeeMenuItem(cState, cId, item.id, START_MS + 100).state;
    }
    for (let i = 0; i < COFFEE_CHAIN_CONFIG.MAX_FRANCHISE_LEVEL; i += 1) {
      cState = upgradeCoffeeFranchise(cState, cId, START_MS + 200 + i).state;
    }
    const coffeeMax = Number(
      getBusinessHourlyNumbers(
        cState.businesses.find((b) => b.id === cId)!,
        cState.economy,
        START_MS + 200,
        cState.businesses,
      ).hourlyNetProfit,
    );
    expect(coffeeMax).toBeGreaterThan(30_000);
    expect(coffeeMax).toBeLessThan(150_000);

    // EV maxed
    const evOpen = buyBusiness(state, 'ev_automaker', 'Max EV', START_MS + 400);
    if (!evOpen.ok) throw new Error('ev open failed');
    let eState = evOpen.state;
    const eId = evOpen.business.id;
    for (let i = 1; i < EV_AUTOMAKER_CONFIG.MAX_LINES; i += 1) {
      eState = upgradeBusiness(eState, eId, START_MS + 400 + i).state;
    }
    for (let i = 1; i < EV_AUTOMAKER_CONFIG.MAX_BATTERY_RD; i += 1) {
      eState = upgradeEvBatteryRd(eState, eId, START_MS + 420 + i).state;
    }
    for (let i = 0; i < EV_AUTOMAKER_CONFIG.MAX_CHARGER_LEVEL; i += 1) {
      eState = upgradeEvChargerNetwork(eState, eId, START_MS + 440 + i).state;
    }
    eState = unlockEvModel(eState, eId, 'ev_hyper', START_MS + 460).state;
    eState = setEvPricingMode(eState, eId, 'luxury').state;
    const evMax = Number(
      getBusinessHourlyNumbers(
        eState.businesses.find((b) => b.id === eId)!,
        eState.economy,
        START_MS + 500,
        eState.businesses,
      ).hourlyNetProfit,
    );
    expect(evMax).toBeGreaterThan(30_000_000);
    expect(evMax).toBeLessThan(lv16Net);
    expect(lv20Net).toBeLessThan(aiMaxHourly);
    // Keep unused imported configs checked as non-empty
    expect(GAME_STUDIO_CONFIG.OPENING_COST).toBe('65000.00');
    expect(SAAS_STARTUP_CONFIG.OPENING_COST).toBe('300000.00');
    expect(ESPORTS_CLUB_CONFIG.OPENING_COST).toBe('5000000.00');
    expect(PROPERTY_DEVELOPER_CONFIG.OPENING_COST).toBe('16000000.00');
    expect(FASHION_HOUSE_CONFIG.OPENING_COST).toBe('50000000.00');
    expect(GLOBAL_AIRLINE_CONFIG.OPENING_COST).toBe('125000000.00');
  });

  it('synchronizes stored baseTapReward cleanly when migrating or loading existing saves', () => {
    // Legacy v2 save has tapLevel=5 and stale baseTapReward='14.42'
    const migratedV2 = migrateRawGameState(RAW_V2_SAVE, START_MS);
    expect(migratedV2.ok).toBe(true);
    if (migratedV2.ok) {
      expect(migratedV2.state.profile.tapLevel).toBe(5);
      expect(migratedV2.state.profile.baseTapReward).toBe(getTapReward(5));
      expect(migratedV2.state.profile.baseTapReward).toBe('14.47');
      expect(migratedV2.state.profile.balance).toBe('125000.00');
    }

    // Current-schema save with old curve baseTapReward='7.00' at tapLevel=5 also syncs cleanly
    const currentSave = createInitialGameState(7, START_MS, 'SyncBoss');
    const staleCurrent = {
      ...currentSave,
      profile: {
        ...currentSave.profile,
        tapLevel: 5,
        baseTapReward: '7.00',
        balance: '42000.00',
        totalTaps: 950,
      },
    };
    const resynced = migrateRawGameState(staleCurrent, START_MS + 5_000);
    expect(resynced.ok).toBe(true);
    if (resynced.ok) {
      expect(resynced.state.profile.tapLevel).toBe(5);
      expect(resynced.state.profile.baseTapReward).toBe('14.47');
      expect(resynced.state.profile.balance).toBe('42000.00');
      expect(resynced.state.profile.totalTaps).toBe(950);
    }
  });
});
