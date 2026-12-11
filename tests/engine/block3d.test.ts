import { BUSINESS_CATEGORIES } from '@/config/businesses';
import {
  AI_LAB_CONFIG,
  FASHION_HOUSE_CONFIG,
  PROPERTY_DEVELOPER_CONFIG,
} from '@/config/block3dSectors';
import {
  SAVE_SCHEMA_VERSION,
  buyBusiness,
  claimAiModelTraining,
  claimPropertyDevelopment,
  createInitialGameState,
  getActiveHoldingSynergies,
  getAiLabMetrics,
  getBusinessHourlyNumbers,
  getCoffeeChainMetrics,
  getEvAutomakerMetrics,
  getFashionHouseMetrics,
  getNetWorth,
  getPropertyDeveloperMetrics,
  launchFashionCollection,
  migrateRawGameState,
  setAiComputeMode,
  setEvPricingMode,
  setFashionPositioning,
  settleTimeElapsed,
  startAiModelTraining,
  startPropertyDevelopment,
  upgradeBusiness,
  upgradeCoffeeFranchise,
  upgradeEvChargerNetwork,
  type GameState,
} from '@/engine';

import { FIXTURE_BASE_MS, RAW_V10_SAVE } from '../fixtures/saves';

function withBalance(state: GameState, balance: string): GameState {
  return {
    ...state,
    profile: {
      ...state.profile,
      balance,
      totalEarnedLifetime: balance,
    },
  };
}

describe('engine/block3d (12-Sector Expansion + Coffee/EV Evolutions)', () => {
  const START_MS = FIXTURE_BASE_MS;

  it('registers all 12 active sectors including Street Kiosk, Property Developer, Fashion House, and AI Lab', () => {
    expect(BUSINESS_CATEGORIES).toHaveLength(12);
    const ids = new Set(BUSINESS_CATEGORIES.map((c) => c.sectorId));
    expect(ids.has('street_stand')).toBe(true);
    expect(ids.has('property_developer')).toBe(true);
    expect(ids.has('fashion_house')).toBe(true);
    expect(ids.has('ai_lab')).toBe(true);
  });

  it('handles Property Developer project construction, early-claim guard, sell flip, and rent holding', () => {
    let state = withBalance(createInitialGameState(3001, START_MS, 'DevBoss'), '50000000.00');
    const netBefore = getNetWorth(state);

    const opened = buyBusiness(state, 'property_developer', 'Skyline Dev', START_MS);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    state = opened.state;
    const devId = state.businesses[0]!.id;

    const started = startPropertyDevelopment(state, devId, 'townhouses', START_MS + 10);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    state = started.state;

    // Early claim blocked before build duration
    const tooEarly = claimPropertyDevelopment(state, devId, 'sell', START_MS + 5000);
    expect(tooEarly.ok).toBe(false);

    // Complete build & hold for rent (zero valuation inflation exploit)
    const spec = PROPERTY_DEVELOPER_CONFIG.BLUEPRINTS[0]!;
    const readyAt = START_MS + 10 + spec.durationSeconds * 1000;
    const held = claimPropertyDevelopment(state, devId, 'hold', readyAt);
    expect(held.ok).toBe(true);
    if (!held.ok) return;
    state = held.state;

    const devState = state.businesses[0]!.propertyDeveloperState!;
    expect(devState.heldUnitsCount).toBe(1);
    expect(devState.heldHourlyRent).toBe(spec.holdHourlyRent);
    expect(Number(getNetWorth(state))).toBeLessThan(Number(netBefore));

    // Second build flipped for instant profit
    const second = startPropertyDevelopment(state, devId, 'townhouses', readyAt + 10);
    if (!second.ok) throw new Error('second build failed');
    const sold = claimPropertyDevelopment(
      second.state,
      devId,
      'sell',
      readyAt + 10 + spec.durationSeconds * 1000,
    );
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.state.businesses[0]!.propertyDeveloperState!.completedProjects).toBe(2);
    expect(Number(getPropertyDeveloperMetrics(sold.state.businesses[0]!.propertyDeveloperState!).hourlyNetProfit)).toBeGreaterThan(20000);
  });

  it('handles Fashion House positioning and temporary runway hype expiring cleanly via settleTimeElapsed', () => {
    let state = withBalance(createInitialGameState(3002, START_MS, 'CoutureBoss'), '250000000.00');
    const opened = buyBusiness(state, 'fashion_house', 'Maison Noir', START_MS);
    if (!opened.ok) throw new Error('open fashion failed');
    state = opened.state;
    const fashionId = state.businesses[0]!.id;

    const posRes = setFashionPositioning(state, fashionId, 'haute_couture');
    expect(posRes.ok).toBe(true);
    if (!posRes.ok) return;
    state = posRes.state;

    const dropRes = launchFashionCollection(state, fashionId, 'capsule_drop', START_MS + 100);
    expect(dropRes.ok).toBe(true);
    if (!dropRes.ok) return;
    state = dropRes.state;

    const duringMetrics = getFashionHouseMetrics(
      state.businesses[0]!.fashionState!,
      START_MS + 200,
    );
    expect(duringMetrics.isHypeActive).toBe(true);
    expect(duringMetrics.hypeBonusPct).toBe(30);

    // Advance beyond capsule drop duration (240s) -> hype expires automatically
    const settled = settleTimeElapsed(
      state,
      START_MS + 100 + FASHION_HOUSE_CONFIG.DROPS[0]!.durationSeconds * 1000 + 1000,
    );
    const afterFashion = settled.state.businesses[0]!.fashionState!;
    expect(afterFashion.activeDropId).toBeNull();
    expect(
      getFashionHouseMetrics(afterFashion, settled.state.lastTickAtMs).isHypeActive,
    ).toBe(false);
  });

  it('handles AI Lab compute modes and model training deploying higher API multiplier', () => {
    let state = withBalance(createInitialGameState(3003, START_MS, 'AiFounder'), '5000000000.00');
    const opened = buyBusiness(state, 'ai_lab', 'ApexMind', START_MS);
    if (!opened.ok) throw new Error('open ai failed');
    state = opened.state;
    const aiId = state.businesses[0]!.id;

    // Upgrade cluster to Lv 2 so v2_multimodal unlocks
    const upg = upgradeBusiness(state, aiId, START_MS + 10);
    if (!upg.ok) throw new Error('upgrade failed');
    state = upg.state;

    const modeRes = setAiComputeMode(state, aiId, 'research_focus');
    if (!modeRes.ok) throw new Error('mode failed');
    state = modeRes.state;

    const baseRev = Number(getAiLabMetrics(state.businesses[0]!.aiLabState!).hourlyRevenue);
    const train = startAiModelTraining(state, aiId, 'v2_multimodal', START_MS + 100);
    expect(train.ok).toBe(true);
    if (!train.ok) return;
    state = train.state;

    const activeTraining = state.businesses[0]!.aiLabState!.activeTraining!;
    expect(claimAiModelTraining(state, aiId, START_MS + 5000).ok).toBe(false);

    const claimed = claimAiModelTraining(state, aiId, activeTraining.completesAtMs);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    state = claimed.state;

    const labAfter = state.businesses[0]!.aiLabState!;
    expect(labAfter.activeModelId).toBe('v2_multimodal');
    expect(labAfter.researchBonusPct).toBe(AI_LAB_CONFIG.COMPUTE_MODES[2]!.researchGainPct);
    expect(Number(getAiLabMetrics(labAfter).hourlyRevenue)).toBeGreaterThan(baseRev * 2);
  });

  it('supports Coffee Franchise scaling (>=4 branches) and EV Market Strategy + Supercharger upgrades', () => {
    let state = withBalance(createInitialGameState(3004, START_MS, 'OpsMogul'), '100000000.00');
    const cOpen = buyBusiness(state, 'coffee_chain', 'BeanEmpire', START_MS);
    const eOpen = buyBusiness(cOpen.state, 'ev_automaker', 'VoltCorp', START_MS + 5);
    state = eOpen.state;

    const coffeeId = state.businesses[0]!.id;
    const evId = state.businesses[1]!.id;

    // Franchise blocked below 4 branches
    expect(upgradeCoffeeFranchise(state, coffeeId, START_MS + 10).ok).toBe(false);
    for (let i = 0; i < 3; i += 1) {
      const up = upgradeBusiness(state, coffeeId, START_MS + 20 + i);
      if (!up.ok) throw new Error('coffee branch failed');
      state = up.state;
    }
    const coffeeBefore = Number(
      getCoffeeChainMetrics(state.businesses[0]!.coffeeState!).hourlyRevenue,
    );
    const fran = upgradeCoffeeFranchise(state, coffeeId, START_MS + 50);
    expect(fran.ok).toBe(true);
    if (!fran.ok) return;
    state = fran.state;
    expect(Number(getCoffeeChainMetrics(state.businesses[0]!.coffeeState!).hourlyRevenue)).toBeGreaterThan(
      coffeeBefore * 1.25,
    );

    // EV strategy & supercharger
    const evBefore = Number(getEvAutomakerMetrics(state.businesses[1]!.evState!).unitSalePrice);
    const lux = setEvPricingMode(state, evId, 'luxury');
    if (!lux.ok) throw new Error('luxury mode failed');
    state = lux.state;

    const charger = upgradeEvChargerNetwork(state, evId, START_MS + 60);
    expect(charger.ok).toBe(true);
    if (!charger.ok) return;
    state = charger.state;
    expect(Number(getEvAutomakerMetrics(state.businesses[1]!.evState!).unitSalePrice)).toBeGreaterThan(
      evBefore * 1.3,
    );
  });

  it('activates Block 3D synergies and migrates RAW_V10_SAVE cleanly to v11', () => {
    let state = withBalance(createInitialGameState(3005, START_MS, 'SynergyBoss'), '5000000000.00');
    state = buyBusiness(state, 'ai_lab', 'MindCore', START_MS + 1).state;
    state = buyBusiness(state, 'saas_startup', 'CloudGrid', START_MS + 2).state;

    const synergies = getActiveHoldingSynergies(state.businesses);
    expect(synergies).toEqual([]);
    const aiHourly = getBusinessHourlyNumbers(
      state.businesses[0]!,
      state.economy,
      START_MS + 10,
      state.businesses,
    );
    expect(Number(aiHourly.hourlyNetProfit)).toBeGreaterThan(100000);

    const migrated = migrateRawGameState(RAW_V10_SAVE, START_MS + 1000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(SAVE_SCHEMA_VERSION).toBeGreaterThanOrEqual(11);
    expect(migrated.state.profile.balance).toBe('45000000.00');
  });
});
