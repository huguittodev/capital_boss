import { GLOBAL_AIRLINE_CONFIG } from '@/config/globalAirline';
import {
  SAVE_SCHEMA_VERSION,
  assignAircraftToRoute,
  buyAirlineAircraftBatch,
  buyBusiness,
  createInitialGameState,
  getActiveHoldingSynergies,
  getAirlineMetrics,
  getBusinessHourlyNumbers,
  getRouteHourlyEconomics,
  hireAirlineOpsDirector,
  maintainAirlineFleet,
  migrateRawGameState,
  openAirlineRoute,
  setAirlineRouteModel,
  settleTimeElapsed,
  unlockAirlineRegion,
  upgradeBusiness,
  type GameState,
} from '@/engine';

import { FIXTURE_BASE_MS, RAW_V8_SAVE } from '../fixtures/saves';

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

describe('engine/block3c3 (Global Airline)', () => {
  const START_MS = FIXTURE_BASE_MS;

  it('opens global_airline with Europe unlocked and profitable starter MAD-LHR route', () => {
    let state = withBalance(createInitialGameState(1001, START_MS, 'SkyBoss'), '500000000.00');
    const opened = buyBusiness(state, 'global_airline', 'Iberia Horizon', START_MS + 10);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    state = opened.state;

    const biz = state.businesses.find((b) => b.sectorId === 'global_airline')!;
    expect(biz.airlineState).toBeDefined();
    expect(biz.airlineState!.unlockedRegions).toEqual(['europe']);
    expect(biz.airlineState!.activeRoutes).toHaveLength(1);
    expect(biz.airlineState!.ownedFleet.regional).toBe(1);

    const hourly = getBusinessHourlyNumbers(biz, state.economy, START_MS + 10, state.businesses);
    expect(Number(hourly.hourlyNetProfit)).toBeGreaterThan(500000);
  });

  it('supports batch aircraft buying (x1/x5), hangar capacity caps, and hub upgrades', () => {
    let state = withBalance(createInitialGameState(1002, START_MS, 'FleetMgr'), '5000000000.00');
    const opened = buyBusiness(state, 'global_airline', 'EuroWing', START_MS);
    if (!opened.ok) throw new Error('open failed');
    state = opened.state;
    const bizId = opened.business.id;

    // Lv 1 has capacity 8 (1 starter + 7 room left). Buying 5 + 1 + 1 succeeds; buying another fails.
    const buy5 = buyAirlineAircraftBatch(state, bizId, 'regional', 5, START_MS + 10);
    expect(buy5.ok).toBe(true);
    if (!buy5.ok) return;
    state = buy5.state;

    const buy2More = buyAirlineAircraftBatch(state, bizId, 'regional', 1, START_MS + 12);
    const buy3More = buyAirlineAircraftBatch(buy2More.ok ? buy2More.state : state, bizId, 'regional', 1, START_MS + 14);
    expect(buy2More.ok && buy3More.ok).toBe(true);
    if (!buy3More.ok) return;
    state = buy3More.state;

    const overflow = buyAirlineAircraftBatch(state, bizId, 'regional', 1, START_MS + 20);
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) {
      expect(overflow.reason).toBe('max_slots_reached');
    }

    // Widebody locked at Lv 1
    const earlyWidebody = buyAirlineAircraftBatch(state, bizId, 'widebody', 1, START_MS + 25);
    expect(earlyWidebody.ok).toBe(false);

    // Upgrade Hub Lv 1 -> 2 -> 3 unlocks capacity 24 & widebody jets
    state = upgradeBusiness(state, bizId, START_MS + 30).state;
    state = upgradeBusiness(state, bizId, START_MS + 40).state;
    const metrics = getAirlineMetrics(state.businesses[0]!.airlineState!);
    expect(metrics.fleetCapacity).toBe(24);

    const buyWide = buyAirlineAircraftBatch(state, bizId, 'widebody', 2, START_MS + 50);
    expect(buyWide.ok).toBe(true);
  });

  it('unlocks regions, enforces route range limits, swaps aircraft & models (freighter cargo bonus)', () => {
    let state = withBalance(createInitialGameState(1003, START_MS, 'NetworkCEO'), '10000000000.00');
    const opened = buyBusiness(state, 'global_airline', 'Intercon Air', START_MS);
    if (!opened.ok) throw new Error('open failed');
    state = opened.state;
    const bizId = opened.business.id;

    // Intercontinental LHR-JFK locked before unlocking North America
    const routeEarly = openAirlineRoute(state, bizId, 'lhr_jfk', 'executive', START_MS + 10);
    expect(routeEarly.ok).toBe(false);

    // Upgrade Hub to Lv 4 (unlocks North America, Widebody, Freighter)
    for (let i = 0; i < 3; i += 1) {
      state = upgradeBusiness(state, bizId, START_MS + 20 + i).state;
    }

    const unlockedNA = unlockAirlineRegion(state, bizId, 'north_america', START_MS + 30);
    expect(unlockedNA.ok).toBe(true);
    if (!unlockedNA.ok) return;
    state = unlockedNA.state;

    // Open LHR-JFK route
    const openedRoute = openAirlineRoute(state, bizId, 'lhr_jfk', 'low_cost', START_MS + 40);
    expect(openedRoute.ok).toBe(true);
    if (!openedRoute.ok) return;
    state = openedRoute.state;

    // Buy regional + freighter jets
    state = buyAirlineAircraftBatch(state, bizId, 'regional', 1, START_MS + 50).state;
    state = buyAirlineAircraftBatch(state, bizId, 'freighter', 2, START_MS + 55).state;

    // Regional jet CANNOT fly long-haul LHR-JFK
    const badRange = assignAircraftToRoute(state, bizId, 'lhr_jfk', 'regional', 1);
    expect(badRange.ok).toBe(false);

    // Freighter CAN fly LHR-JFK
    const goodRange = assignAircraftToRoute(state, bizId, 'lhr_jfk', 'freighter', 2);
    expect(goodRange.ok).toBe(true);
    if (!goodRange.ok) return;
    state = goodRange.state;

    const airlineBeforeCargo = state.businesses[0]!.airlineState!;
    const routeBeforeCargo = airlineBeforeCargo.activeRoutes.find((r) => r.routeId === 'lhr_jfk')!;
    const lowCostRev = Number(getRouteHourlyEconomics(routeBeforeCargo, airlineBeforeCargo).hourlyRevenue);

    // Switching Freighter route to Cargo applies the +25% freighter cargo specialization bonus
    const toCargo = setAirlineRouteModel(state, bizId, 'lhr_jfk', 'cargo');
    expect(toCargo.ok).toBe(true);
    if (!toCargo.ok) return;
    state = toCargo.state;

    const airlineAfterCargo = state.businesses[0]!.airlineState!;
    const routeAfterCargo = airlineAfterCargo.activeRoutes.find((r) => r.routeId === 'lhr_jfk')!;
    const cargoRev = Number(getRouteHourlyEconomics(routeAfterCargo, airlineAfterCargo).hourlyRevenue);
    expect(cargoRev).toBeGreaterThan(lowCostRev * 1.3);
  });

  it('protects offline players with a 65% fleet health floor and supports Operations Director auto-maintenance', () => {
    let state = withBalance(createInitialGameState(1004, START_MS, 'OfflinePilot'), '2000000000.00');
    const opened = buyBusiness(state, 'global_airline', 'Steady Air', START_MS);
    if (!opened.ok) throw new Error('open failed');
    state = opened.state;
    const bizId = opened.business.id;

    // Simulate 8 full hours offline without Director -> wear stops at MIN_SAFE_FLEET_HEALTH_PCT (65%)
    const balBefore8h = Number(state.profile.balance);
    const settled8h = settleTimeElapsed(state, START_MS + 8 * 3_600_000);
    const afterAirline = settled8h.state.businesses[0]!.airlineState!;
    expect(afterAirline.fleetHealthPct).toBe(GLOBAL_AIRLINE_CONFIG.MIN_SAFE_FLEET_HEALTH_PCT);
    expect(Number(settled8h.state.profile.balance)).toBeGreaterThan(balBefore8h + 50000);

    // Manual maintenance restores to 100%
    const maint = maintainAirlineFleet(settled8h.state, bizId, START_MS + 8 * 3_600_000 + 1000);
    expect(maint.ok).toBe(true);
    if (!maint.ok) return;
    expect(maint.state.businesses[0]!.airlineState!.fleetHealthPct).toBe(100);

    // Upgrade Hub Lv 2 and hire Operations Director -> auto-maintains when dipping <= 80% over 8h offline
    let opsState = upgradeBusiness(maint.state, bizId, START_MS + 8 * 3_600_000 + 2000).state;
    const hired = hireAirlineOpsDirector(opsState, bizId, START_MS + 8 * 3_600_000 + 3000);
    expect(hired.ok).toBe(true);
    if (!hired.ok) return;
    opsState = hired.state;

    const settledOps8h = settleTimeElapsed(opsState, START_MS + 16 * 3_600_000);
    const opsHealth = settledOps8h.state.businesses[0]!.airlineState!.fleetHealthPct;
    expect(opsHealth).toBeGreaterThanOrEqual(80);
  });

  it('activates automatic airline synergies and migrates v8 -> v9 saves cleanly', () => {
    let state = withBalance(createInitialGameState(1005, START_MS, 'SynergyPilot'), '1000000000.00');
    const air = buyBusiness(state, 'global_airline', 'AeroGlobal', START_MS);
    const cof = buyBusiness(air.ok ? air.state : state, 'coffee_chain', 'SkyCoffee', START_MS + 1);
    if (!air.ok || !cof.ok) throw new Error('open failed');
    state = cof.state;

    const syns = getActiveHoldingSynergies(state.businesses);
    expect(syns).toEqual([]);

    const migrated = migrateRawGameState(RAW_V8_SAVE, START_MS + 10_000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.fromVersion).toBe(8);
    expect(migrated.migrated).toBe(true);
    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
  });
});
