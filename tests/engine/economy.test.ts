import {
  ZERO_MONEY,
  addMoney,
  buyBusiness,
  createInitialGameState,
  executeBusinessMerger,
  fireCoffeeBarista,
  getActiveHoldingSynergies,
  getBusinessHourlyNumbers,
  getBusinessResaleValue,
  getCoffeeChainMetrics,
  getEsportsMetrics,
  getEvAutomakerMetrics,
  getNetWorth,
  getNextUpgradeProfitGrowth,
  getSaasMetrics,
  getTapReward,
  getTapUpgradeCost,
  hireCoffeeBarista,
  hireGameStudioStaff,
  hireSaasEngineer,
  performTap,
  releaseGameProject,
  runSaasGrowthCampaign,
  selectEvModel,
  sellBusiness,
  setSaasPlanTier,
  settleTimeElapsed,
  shipSaasFeature,
  signEsportsPlayer,
  startEsportsTournament,
  startGameProject,
  unlockCoffeeMenuItem,
  unlockEvModel,
  upgradeBusiness,
  upgradeEvBatteryRd,
  upgradeTapLevel,
  claimEsportsTournament,
} from '@/engine';

describe('engine/economy', () => {
  const START_MS = 1_700_000_000_000;

  function withBalance(balance: string, seed = 42) {
    const state = createInitialGameState(seed, START_MS, 'Alex');
    return {
      ...state,
      profile: {
        ...state.profile,
        balance,
        totalEarnedLifetime: balance,
      },
    };
  }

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

  it('simulates Coffee Roastery baristas, menu unlocks, branch growth preview, and reputation', () => {
    const state = withBalance('15000.00', 11);
    const bought = buyBusiness(state, 'coffee_chain', 'Roast & Velvet', START_MS + 100);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    const baselineNet = getBusinessHourlyNumbers(
      bought.business,
      bought.state.economy,
      START_MS + 100,
      bought.state.businesses,
    ).hourlyNetProfit;

    // Firing 1 barista drops Service Quality from 100% -> 50% and cuts net profit sharply
    const fired = fireCoffeeBarista(bought.state, bought.business.id);
    expect(fired.ok).toBe(true);
    if (!fired.ok) return;
    const understaffedMetrics = getCoffeeChainMetrics(fired.business.coffeeState!);
    expect(understaffedMetrics.serviceQualityRatio).toBeLessThan(1);
    expect(Number(understaffedMetrics.hourlyNetProfit)).toBeLessThan(Number(baselineNet));

    // Re-hire barista back to 100% + unlock Pastries (+10 rep) + expand branch (+5 rep)
    const rehired = hireCoffeeBarista(fired.state, bought.business.id, START_MS + 200);
    expect(rehired.ok).toBe(true);
    if (!rehired.ok) return;

    const menuRes = unlockCoffeeMenuItem(
      rehired.state,
      bought.business.id,
      'pastries',
      START_MS + 300,
    );
    expect(menuRes.ok).toBe(true);
    if (!menuRes.ok) return;

    const menuBiz = menuRes.state.businesses[0]!;
    expect(menuBiz.coffeeState!.reputation).toBe(45);

    const growthPreview = getNextUpgradeProfitGrowth(
      menuBiz,
      menuRes.state.economy,
      menuRes.state.businesses,
    );
    expect(growthPreview).not.toBeNull();
    expect(Number(growthPreview)).toBeGreaterThan(0);

    const expanded = upgradeBusiness(menuRes.state, bought.business.id, START_MS + 1000);
    expect(expanded.ok).toBe(true);
    if (!expanded.ok) return;

    const upgradedBiz = expanded.state.businesses[0]!;
    expect(upgradedBiz.coffeeState!.branches).toBe(2);
    expect(upgradedBiz.coffeeState!.reputation).toBe(50);

    const expandedHourly = getBusinessHourlyNumbers(
      upgradedBiz,
      expanded.state.economy,
      START_MS + 1000,
      expanded.state.businesses,
    ).hourlyNetProfit;
    expect(Number(expandedHourly)).toBeGreaterThan(Number(baselineNet));
  });

  it('simulates Game Studio development, critic score release, and hourly royalties', () => {
    const state = withBalance('150000.00', 22);
    const bought = buyBusiness(state, 'game_studio', 'Vertex Games', START_MS + 100);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    // Before first game launch, ongoing revenue is $0 while salaries tick negatively
    const idleHourly = getBusinessHourlyNumbers(
      bought.business,
      bought.state.economy,
      START_MS + 100,
      bought.state.businesses,
    );
    expect(idleHourly.hourlyRevenue).toBe('0.00');
    expect(Number(idleHourly.hourlyNetProfit)).toBeLessThan(0);

    const hiredDev = hireGameStudioStaff(bought.state, bought.business.id, 'developer', START_MS + 200);
    expect(hiredDev.ok).toBe(true);
    if (!hiredDev.ok) return;

    const upgEngine = upgradeBusiness(hiredDev.state, bought.business.id, START_MS + 300);
    expect(upgEngine.ok).toBe(true);
    if (!upgEngine.ok) return;

    const devStarted = startGameProject(
      upgEngine.state,
      bought.business.id,
      'Chrono Odyssey',
      'rpg',
      'indie',
      'story',
      START_MS + 1000,
    );
    expect(devStarted.ok).toBe(true);
    if (!devStarted.ok) return;

    const tooEarly = releaseGameProject(devStarted.state, bought.business.id, START_MS + 10_000);
    expect(tooEarly.ok).toBe(false);

    const released = releaseGameProject(
      devStarted.state,
      bought.business.id,
      START_MS + 1000 + 50_000,
    );
    expect(released.ok).toBe(true);
    if (!released.ok) return;

    expect(released.game.score).toBeGreaterThanOrEqual(4.5);
    expect(released.game.score).toBeLessThanOrEqual(9.8);
    expect(Number(released.payout)).toBeGreaterThan(20_000);

    const studioAfter = released.state.businesses[0]!;
    expect(studioAfter.gameStudioState!.publishedGames).toHaveLength(1);
    expect(studioAfter.gameStudioState!.fanbase).toBeGreaterThan(500);

    const postReleaseNet = getBusinessHourlyNumbers(
      studioAfter,
      released.state.economy,
      START_MS + 60_000,
      released.state.businesses,
    ).hourlyNetProfit;
    expect(Number(postReleaseNet)).toBeGreaterThan(0);
  });

  it('models Cloud SaaS server overload penalty and plan quality trade-offs', () => {
    const state = withBalance('600000.00', 33);
    const bought = buyBusiness(state, 'saas_startup', 'CloudStack IO', START_MS + 100);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    // At starter quality (35%), Starter plan beats Enterprise because Enterprise conversion is low
    const starterMetrics = getSaasMetrics(bought.business.saasState!);
    const entEarly = setSaasPlanTier(bought.state, bought.business.id, 'enterprise');
    expect(entEarly.ok).toBe(true);
    if (!entEarly.ok) return;
    const entEarlyMetrics = getSaasMetrics(entEarly.business.saasState!);
    expect(Number(entEarlyMetrics.hourlyRevenue)).toBeLessThan(Number(starterMetrics.hourlyRevenue));

    // Raise Product Quality >= 80% by hiring engineers and shipping features
    let cur = setSaasPlanTier(entEarly.state, bought.business.id, 'starter').state;
    cur = hireSaasEngineer(cur, bought.business.id, START_MS + 200).state;
    cur = hireSaasEngineer(cur, bought.business.id, START_MS + 300).state;
    for (let i = 0; i < 6; i += 1) {
      const feat = shipSaasFeature(cur, bought.business.id, START_MS + 400 + i);
      if (feat.ok) cur = feat.state;
    }
    expect(cur.businesses[0]!.saasState!.productQuality).toBeGreaterThanOrEqual(80);

    const entReady = setSaasPlanTier(cur, bought.business.id, 'enterprise');
    expect(entReady.ok).toBe(true);
    if (!entReady.ok) return;
    expect(Number(getSaasMetrics(entReady.business.saasState!).hourlyRevenue)).toBeGreaterThan(
      Number(starterMetrics.hourlyRevenue),
    );

    // Push subscribers past 85% rack capacity to trigger overload penalty, then fix with a new rack
    let overloadedState = entReady.state;
    let guard = 0;
    while (!getSaasMetrics(overloadedState.businesses[0]!.saasState!).isOverloaded && guard < 10) {
      overloadedState = runSaasGrowthCampaign(
        overloadedState,
        bought.business.id,
        START_MS + 2000 + guard,
      ).state;
      guard += 1;
    }
    const overloadMetrics = getSaasMetrics(overloadedState.businesses[0]!.saasState!);
    expect(overloadMetrics.isOverloaded).toBe(true);

    const expanded = upgradeBusiness(overloadedState, bought.business.id, START_MS + 5000);
    expect(expanded.ok).toBe(true);
    if (!expanded.ok) return;
    const recoveredMetrics = getSaasMetrics(expanded.business.saasState!);
    expect(recoveredMetrics.isOverloaded).toBe(false);
    expect(Number(recoveredMetrics.hourlyRevenue)).toBeGreaterThan(
      Number(overloadMetrics.hourlyRevenue),
    );
  });

  it('models EV Automaker R&D margin gains and model unlocks', () => {
    const state = withBalance('3000000.00', 44);
    const bought = buyBusiness(state, 'ev_automaker', 'VoltMotors', START_MS + 100);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    const m1 = getEvAutomakerMetrics(bought.business.evState!);

    // Battery R&D Lv.2 cuts build cost & raises sale price
    const rdUp = upgradeEvBatteryRd(bought.state, bought.business.id, START_MS + 200);
    expect(rdUp.ok).toBe(true);
    if (!rdUp.ok) return;

    const m2 = getEvAutomakerMetrics(rdUp.state.businesses[0]!.evState!);
    expect(Number(m2.unitProfit)).toBeGreaterThan(Number(m1.unitProfit));

    // Unlock & produce Volt Atlas SUV
    const suvUnlocked = unlockEvModel(rdUp.state, bought.business.id, 'ev_suv', START_MS + 300);
    expect(suvUnlocked.ok).toBe(true);
    if (!suvUnlocked.ok) return;

    const switchedBack = selectEvModel(suvUnlocked.state, bought.business.id, 'ev_compact');
    expect(switchedBack.ok).toBe(true);
    if (!switchedBack.ok) return;
    expect(switchedBack.business.evState!.activeModelId).toBe('ev_compact');
  });

  it('simulates Esports Club roster signing, arena upgrades, and seeded tournaments', () => {
    const state = withBalance('5000000.00', 55);
    const bought = buyBusiness(state, 'esports_club', 'Apex Titans', START_MS + 100);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    // Cannot enter tournament before reaching minTeamPower (20)
    const blocked = startEsportsTournament(
      bought.state,
      bought.business.id,
      'city_open',
      START_MS + 200,
    );
    expect(blocked.ok).toBe(false);

    // Sign 2 rookies (skill 11 + 11 = 22 >= 20)
    const s1 = signEsportsPlayer(bought.state, bought.business.id, 'rookie', START_MS + 300);
    expect(s1.ok).toBe(true);
    if (!s1.ok) return;
    const s2 = signEsportsPlayer(s1.state, bought.business.id, 'rookie', START_MS + 400);
    expect(s2.ok).toBe(true);
    if (!s2.ok) return;
    expect(getEsportsMetrics(s2.state.businesses[0]!.esportsState!).teamPower).toBe(22);

    const entered = startEsportsTournament(
      s2.state,
      bought.business.id,
      'city_open',
      START_MS + 1000,
    );
    expect(entered.ok).toBe(true);
    if (!entered.ok) return;

    const claimed = claimEsportsTournament(entered.state, bought.business.id, START_MS + 60_000);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect([1, 2, 3]).toContain(claimed.placement);
    expect(Number(claimed.prizeMoney)).toBeGreaterThanOrEqual(55_000);
  });

  it('applies +15% Vertical Holding Synergies and supports Mergers & 70% resale', () => {
    const state = withBalance('25000000.00', 77);

    // Buy Cloud SaaS + Game Studio -> Cloud Gaming Network synergy (+15% on both)
    const saasRes = buyBusiness(state, 'saas_startup', 'CloudStack', START_MS + 100);
    expect(saasRes.ok).toBe(true);
    if (!saasRes.ok) return;

    const soloSaasHourly = getBusinessHourlyNumbers(
      saasRes.business,
      saasRes.state.economy,
      START_MS + 100,
      saasRes.state.businesses,
    ).hourlyRevenue;

    const studioRes = buyBusiness(saasRes.state, 'game_studio', 'Vertex Games', START_MS + 200);
    expect(studioRes.ok).toBe(true);
    if (!studioRes.ok) return;

    expect(getActiveHoldingSynergies(studioRes.state.businesses).map((s) => s.id)).toContain(
      'cloud_gaming',
    );

    const synergizedSaasHourly = getBusinessHourlyNumbers(
      saasRes.business,
      studioRes.state.economy,
      START_MS + 200,
      studioRes.state.businesses,
    ).hourlyRevenue;
    expect(Number(synergizedSaasHourly)).toBeGreaterThan(Number(soloSaasHourly) * 1.14);

    // Build 2x Coffee Chain Lv.4 + upgrade Game Studio Lv.2 -> Merge into Entertainment Holding
    let cur = studioRes.state;
    cur = upgradeBusiness(cur, studioRes.business.id, START_MS + 300).state;
    for (let idx = 0; idx < 2; idx += 1) {
      const cRes = buyBusiness(cur, 'coffee_chain', `Roast ${idx}`, START_MS + 400 + idx);
      expect(cRes.ok).toBe(true);
      if (!cRes.ok) return;
      cur = cRes.state;
      for (let lv = 1; lv < 4; lv += 1) {
        cur = upgradeBusiness(cur, cRes.business.id, START_MS + 500 + lv).state;
      }
    }

    const merged = executeBusinessMerger(
      cur,
      'entertainment_holding',
      'Pixel & Roast Group',
      START_MS + 2000,
    );
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;

    const holding = merged.business;
    expect(holding.sectorId).toBe('entertainment_holding');
    expect(holding.mergerStage).toBe(1);

    const resale = getBusinessResaleValue(holding);
    const sold = sellBusiness(merged.state, holding.id, START_MS + 3000);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.state.profile.balance).toBe(addMoney(merged.state.profile.balance, resale));
  });

  it('matches 3600 x 1s foreground ticks to 1 x 3600s analytical settlement and 8h cap', () => {
    const state = withBalance('5000.00', 123);
    const bought = buyBusiness(state, 'coffee_chain', 'Drift Cafe', START_MS + 1000);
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
            affectedSectors: ['coffee_chain'] as const,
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
      withEvent.businesses,
    ).hourlyNetProfit;
    let sixNormal = ZERO_MONEY;
    for (let i = 0; i < 6; i += 1) sixNormal = addMoney(sixNormal, normalHourly);
    expect(Number(settledEvent.summary.earned)).toBeGreaterThan(Number(sixNormal));
  });
});
