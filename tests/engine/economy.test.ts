import {
  ZERO_MONEY,
  addMoney,
  buyBusiness,
  buyFacility,
  buyTaxiCar,
  buyVehicleItem,
  claimItProject,
  createInitialGameState,
  expandTaxiSlots,
  getBusinessHourlyNumbers,
  getNetWorth,
  getTapReward,
  getTapUpgradeCost,
  getTotalHourlyNetProfit,
  hireItStaff,
  performTap,
  sellTaxiCar,
  setShopPricingMode,
  setTaxiFareMode,
  settleTimeElapsed,
  startItProject,
  upgradeBusiness,
  upgradeTapLevel,
} from '@/engine';

describe('engine/economy', () => {
  const START_MS = 1_700_000_000_000;

  it('starts strictly from $0.00 and $1.00 per click at Level 1', () => {
    const state = createInitialGameState(42, START_MS, 'Alex');
    expect(state.profile.balance).toBe('0.00');
    expect(state.profile.tapLevel).toBe(1);
    expect(getTapReward(1)).toBe('1.00');
    expect(getTapUpgradeCost(1)).toBe('50.00');
    expect(state.businesses).toHaveLength(0);
    expect(getNetWorth(state)).toBe('0.00');
  });

  it('handles taps and early tap level upgrades deterministically', () => {
    let state = createInitialGameState(42, START_MS);

    const failed = upgradeTapLevel(state, START_MS + 100);
    expect(failed.ok).toBe(false);

    // Tap 50 times -> $50.00
    for (let i = 1; i <= 50; i += 1) {
      state = performTap(state, START_MS + i * 20).state;
    }
    expect(state.profile.balance).toBe('50.00');

    const upgraded = upgradeTapLevel(state, START_MS + 1500);
    expect(upgraded.ok).toBe(true);
    if (upgraded.ok) {
      expect(upgraded.newLevel).toBe(2);
      expect(upgraded.state.profile.balance).toBe('0.00');
      expect(getTapReward(2)).toBe('2.50');
    }
  });

  it('supports shop subtypes, upgrades, and pricing margin strategy', () => {
    let state = createInitialGameState(99, START_MS);
    // Give capital via taps at lv 1..3 or direct clicks
    for (let i = 1; i <= 1500; i += 1) {
      state = performTap(state, START_MS + i).state;
    }
    expect(state.profile.balance).toBe('1500.00');

    const bought = buyBusiness(state, 'shop', 'Corner Market', START_MS + 2000, 'local_shop');
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    expect(bought.business.subtypeId).toBe('local_shop');
    const balBase = getBusinessHourlyNumbers(
      bought.business,
      bought.state.economy,
      START_MS + 2000,
    ).hourlyNetProfit;

    const highPricing = setShopPricingMode(bought.state, bought.business.id, 'high');
    expect(highPricing.ok).toBe(true);
    if (!highPricing.ok) return;

    const highNet = getBusinessHourlyNumbers(
      highPricing.business,
      highPricing.state.economy,
      START_MS + 2000,
    ).hourlyNetProfit;
    expect(Number(highNet)).toBeGreaterThan(Number(balBase));

    // Settle 2h -> upgrade shop
    const afterTwoHours = settleTimeElapsed(highPricing.state, START_MS + 2000 + 2 * 3_600_000);
    const upg = upgradeBusiness(
      afterTwoHours.state,
      bought.business.id,
      START_MS + 2000 + 2 * 3_600_000,
    );
    expect(upg.ok).toBe(true);
    if (upg.ok) {
      expect(upg.business.level).toBe(2);
    }
  });

  it('manages taxi fleet cars, slots, fare tariffs, and $0/hr empty baseline', () => {
    let state = createInitialGameState(11, START_MS);
    // Earn $12,000 via taps
    for (let i = 0; i < 12000; i += 1) {
      state = performTap(state, START_MS + i).state;
    }

    const boughtTaxi = buyBusiness(state, 'taxi', 'Metro Cabs', START_MS + 10_000);
    expect(boughtTaxi.ok).toBe(true);
    if (!boughtTaxi.ok) return;

    // 0 cars -> $0.00/hr!
    expect(getTotalHourlyNetProfit(boughtTaxi.state)).toBe('0.00');

    // Buy 3 cars (fills initial 3 slots)
    let s = boughtTaxi.state;
    for (let i = 0; i < 3; i += 1) {
      const carRes = buyTaxiCar(s, boughtTaxi.business.id, 'taxi_compact', START_MS + 11_000 + i);
      expect(carRes.ok).toBe(true);
      if (carRes.ok) s = carRes.state;
    }
    expect(Number(getTotalHourlyNetProfit(s))).toBeGreaterThan(0);

    // 4th car blocked until slots expanded
    const blockedCar = buyTaxiCar(s, boughtTaxi.business.id, 'taxi_compact', START_MS + 12_000);
    expect(blockedCar.ok).toBe(false);
    if (!blockedCar.ok) {
      expect(blockedCar.reason).toBe('max_slots_reached');
    }

    // Premium fare boosts hourly income
    const baseNet = Number(getTotalHourlyNetProfit(s));
    const prem = setTaxiFareMode(s, boughtTaxi.business.id, 'premium');
    expect(prem.ok).toBe(true);
    if (prem.ok) {
      expect(Number(getTotalHourlyNetProfit(prem.state))).toBeGreaterThan(baseNet);
      s = prem.state;
    }

    // Expand slots -> buy 4th car -> sell 1 car
    const expanded = expandTaxiSlots(s, boughtTaxi.business.id, START_MS + 13_000);
    expect(expanded.ok).toBe(true);
    if (!expanded.ok) return;
    expect(expanded.business.taxiState?.fleetSlots).toBe(6);

    const carToSell = expanded.business.taxiState!.cars[0]!;
    const sold = sellTaxiCar(expanded.state, boughtTaxi.business.id, carToSell.id, START_MS + 14_000);
    expect(sold.ok).toBe(true);
    if (sold.ok) {
      expect(sold.business.taxiState?.cars).toHaveLength(2);
    }
  });

  it('runs IT company salaries and timed software project payouts', () => {
    let state = createInitialGameState(33, START_MS);
    for (let i = 0; i < 35000; i += 1) {
      state = performTap(state, START_MS + i).state;
    }

    const boughtIt = buyBusiness(state, 'it_company', 'NovaSoft', START_MS + 40_000);
    expect(boughtIt.ok).toBe(true);
    if (!boughtIt.ok) return;

    let s = boughtIt.state;
    const hDev = hireItStaff(s, boughtIt.business.id, 'developer', START_MS + 41_000);
    expect(hDev.ok).toBe(true);
    if (hDev.ok) s = hDev.state;

    const hDes = hireItStaff(s, boughtIt.business.id, 'designer', START_MS + 42_000);
    expect(hDes.ok).toBe(true);
    if (hDes.ok) s = hDes.state;

    // Idle IT team draws negative hourly salary
    expect(Number(getTotalHourlyNetProfit(s))).toBeLessThan(0);

    // Start 60s Corporate Website project ($2,000 budget -> $8,500 payout)
    const started = startItProject(s, boughtIt.business.id, 'corp_site', START_MS + 43_000);
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    // Cannot claim before 60s
    const earlyClaim = claimItProject(started.state, boughtIt.business.id, START_MS + 45_000);
    expect(earlyClaim.ok).toBe(false);

    // Claim after 60s
    const balanceBeforeClaim = Number(started.state.profile.balance);
    const claimed = claimItProject(started.state, boughtIt.business.id, START_MS + 110_000);
    expect(claimed.ok).toBe(true);
    if (claimed.ok) {
      expect(claimed.payout).toBe('8500.00');
      expect(Number(claimed.state.profile.balance)).toBe(balanceBeforeClaim + 8500);
      expect(claimed.business.itState?.completedProjectsCount).toBe(1);
    }
  });

  it('requires Hangar for Charter Aviation and integrates owned aircraft revenue', () => {
    let state = createInitialGameState(77, START_MS);
    // Give enough cash for Hangar ($120k) + Cesna ($320k) + Charter ($250k) = $690k
    state = {
      ...state,
      profile: {
        ...state.profile,
        balance: '1000000.00',
        totalEarnedLifetime: '1000000.00',
      },
    };

    const blockedCharter = buyBusiness(state, 'charter_airline', 'SkyBoss', START_MS + 100);
    expect(blockedCharter.ok).toBe(false);
    if (!blockedCharter.ok) {
      expect(blockedCharter.reason).toBe('facility_required');
    }

    const hangarRes = buyFacility(state, 'hangar', START_MS + 200);
    expect(hangarRes.ok).toBe(true);
    if (!hangarRes.ok) return;

    const planeRes = buyVehicleItem(hangarRes.state, 'air_cesna', START_MS + 300);
    expect(planeRes.ok).toBe(true);
    if (!planeRes.ok) return;

    const charterRes = buyBusiness(planeRes.state, 'charter_airline', 'SkyBoss', START_MS + 400);
    expect(charterRes.ok).toBe(true);
    if (!charterRes.ok) return;

    // Cesna ($18,500/hr) - Overhead ($4,500/hr * inflation) > 0
    expect(Number(getTotalHourlyNetProfit(charterRes.state))).toBeGreaterThan(10_000);
  });

  it('matches 3600 x 1s foreground ticks to 1 x 3600s analytical settlement and 8h cap', () => {
    let state = createInitialGameState(123, START_MS);
    state = {
      ...state,
      profile: { ...state.profile, balance: '5000.00', totalEarnedLifetime: '5000.00' },
    };
    const bought = buyBusiness(state, 'shop', 'Drift Shop', START_MS + 1000, 'local_shop');
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    let tickState = bought.state;
    for (let sec = 1; sec <= 3600; sec += 1) {
      tickState = settleTimeElapsed(tickState, START_MS + 1000 + sec * 1000).state;
    }

    const jumpResult = settleTimeElapsed(bought.state, START_MS + 1000 + 3600 * 1000);
    expect(tickState.profile.balance).toBe(jumpResult.state.profile.balance);

    // 24h capped to 8h
    const eightHours = settleTimeElapsed(bought.state, START_MS + 1000 + 8 * 3_600_000);
    const twentyFourHours = settleTimeElapsed(bought.state, START_MS + 1000 + 24 * 3_600_000);
    expect(twentyFourHours.summary.wasCapped).toBe(true);
    expect(twentyFourHours.summary.earned).toBe(eightHours.summary.earned);

    // Clock rollback safety
    const backward = settleTimeElapsed(bought.state, START_MS);
    expect(backward.summary.earned).toBe(ZERO_MONEY);

    // Event integration check
    const baseStart = START_MS + 1000;
    const hourMs = 3_600_000;
    const withEvent = {
      ...bought.state,
      economy: {
        ...bought.state.economy,
        activeEvents: [
          {
            id: 'boom',
            titleKey: 't',
            summaryKey: 's',
            affectedSectors: ['shop'] as const,
            revenueMultiplier: 2.0,
            expenseMultiplier: 1.0,
            startsAtMs: baseStart + 2 * hourMs,
            endsAtMs: baseStart + 4 * hourMs,
          },
        ],
      },
    };
    const settledEvent = settleTimeElapsed(withEvent, baseStart + 6 * hourMs);
    const normalHourly = getBusinessHourlyNumbers(
      bought.business,
      withEvent.economy,
      baseStart,
    ).hourlyNetProfit;
    let sixNormal = ZERO_MONEY;
    for (let i = 0; i < 6; i += 1) sixNormal = addMoney(sixNormal, normalHourly);
    expect(Number(settledEvent.summary.earned)).toBeGreaterThan(Number(sixNormal));
  });
});
