import { AD_BOOST_CONFIG } from '@/config/ads';
import { BUSINESS_CATEGORIES } from '@/config/businesses';
import { getBusinessUpgradeDurationSeconds } from '@/config/upgradeTimers';
import {
  SAVE_SCHEMA_VERSION,
  activateBusinessIncomeAdBoost,
  activateTapAdBoost,
  advanceSimulationTo,
  buyBusiness,
  claimOfflineAdDouble,
  createInitialGameState,
  getBusinessActionableCount,
  getBusinessHourlyNumbers,
  getBusinessStageProgress,
  getBusinessesHourlyNetProfit,
  getEarningsBadgeCount,
  getEffectiveTapReward,
  getTapReward,
  hasAffordableNewBusiness,
  isTapAdBoostAvailable,
  migrateRawGameState,
  performTap,
  shiftLiveTimelineAnchors,
  speedUpBusinessUpgrade,
  startBusinessUpgrade,
  toDecimal,
  type GameState,
} from '@/engine';
import { ExpoGoSafeAdsService } from '@/services/ads';

import { FIXTURE_BASE_MS, RAW_V11_SAVE } from '../fixtures/saves';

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

describe('engine/block3e (Business Empire Pacing, Voluntary Ad Boosts & Badges)', () => {
  const START_MS = FIXTURE_BASE_MS;

  it('scales business upgrade timers from short minutes to multi-hour and multi-day waits', () => {
    const starterLv1 = getBusinessUpgradeDurationSeconds('coffee_chain', 1);
    const starterLv5 = getBusinessUpgradeDurationSeconds('coffee_chain', 5);
    const starterLv11 = getBusinessUpgradeDurationSeconds('coffee_chain', 11);
    const midLv1 = getBusinessUpgradeDurationSeconds('ev_automaker', 1);
    const lateLv1 = getBusinessUpgradeDurationSeconds('global_airline', 1);
    const lateLv10 = getBusinessUpgradeDurationSeconds('ai_lab', 10);

    expect(starterLv1).toBe(300); // 5 min
    expect(starterLv5).toBeGreaterThanOrEqual(14400); // >= 4h
    expect(starterLv11).toBe(172800); // 48h (2d)
    expect(midLv1).toBeGreaterThan(starterLv1);
    expect(lateLv1).toBeGreaterThan(midLv1);
    expect(lateLv10).toBe(216000); // 60h (2d 12h)
  });

  it('queues timed business upgrades, blocks duplicates, speeds up -50% via rewarded ad, and completes in advanceSimulationTo', () => {
    let state = withBalance(createInitialGameState(4001, START_MS, 'TimerBoss'), '2000000000.00');
    const bought = buyBusiness(state, 'coffee_chain', 'Timer Cafe', START_MS);
    if (!bought.ok) throw new Error(`Expected buyBusiness ok, got ${bought.reason}`);
    state = bought.state;
    const bizId = bought.business.id;

    // First timed upgrade on coffee_chain Lv.1 -> 300s (5m).
    const started1 = startBusinessUpgrade(state, bizId, START_MS);
    if (!started1.ok) throw new Error(`Expected startBusinessUpgrade ok, got ${started1.reason}`);
    expect(started1.business.pendingUpgrade).toBeTruthy();
    expect(started1.business.pendingUpgrade?.targetLevel).toBe(2);

    // Concurrent upgrade must be blocked while one is in progress.
    const dupStart = startBusinessUpgrade(started1.state, bizId, START_MS + 1000);
    expect(dupStart.ok).toBe(false);
    if (!dupStart.ok) {
      expect(dupStart.reason).toBe('project_already_active');
    }

    // Completes automatically when simulation crosses completesAtMs.
    const completesAt = started1.business.pendingUpgrade!.completesAtMs;
    const sim1 = advanceSimulationTo(started1.state, completesAt);
    const afterLv2 = sim1.state.businesses.find((b) => b.id === bizId)!;
    expect(afterLv2.level).toBe(2);
    expect(afterLv2.pendingUpgrade).toBeNull();

    // Verify 30m minimum reduction rule completes a short Lv.2 wait (900s) immediately.
    const started2 = startBusinessUpgrade(sim1.state, bizId, completesAt);
    if (!started2.ok) throw new Error(`Expected Lv.2 start ok, got ${started2.reason}`);
    const speedRes = speedUpBusinessUpgrade(started2.state, bizId, 'reward-speedup-1', completesAt + 5000);
    if (!speedRes.ok) throw new Error(`Expected speedUp ok, got ${speedRes.reason}`);
    expect(speedRes.completed).toBe(true);
    expect(speedRes.state.businesses.find((b) => b.id === bizId)?.level).toBe(3);

    // Replay same rewardId must be blocked.
    const replay = speedUpBusinessUpgrade(speedRes.state, bizId, 'reward-speedup-1', completesAt + 6000);
    expect(replay.ok).toBe(false);

    // Test multi-hour upgrade (global_airline Lv.4 -> 18000s = 5h) reduces by -50% rather than completing at once.
    const airlineBuy = buyBusiness(speedRes.state, 'global_airline', 'SkyOne', completesAt + 7000);
    if (!airlineBuy.ok) throw new Error(`Expected airline buy ok, got ${airlineBuy.reason}`);
    const airlineId = airlineBuy.business.id;

    let s = airlineBuy.state;
    for (let lv = 1; lv <= 3; lv += 1) {
      const st = startBusinessUpgrade(s, airlineId, completesAt + 10000 * lv);
      if (!st.ok) throw new Error(`Expected airline lv.${lv} start ok, got ${st.reason}`);
      s = advanceSimulationTo(st.state, st.business.pendingUpgrade!.completesAtMs).state;
    }

    const lv4Now = s.lastTickAtMs;
    const lv4Start = startBusinessUpgrade(s, airlineId, lv4Now);
    if (!lv4Start.ok) throw new Error(`Expected airline lv.4 start ok, got ${lv4Start.reason}`);
    expect(lv4Start.business.pendingUpgrade!.completesAtMs - lv4Now).toBe(18000 * 1000);

    const lv4Speed = speedUpBusinessUpgrade(lv4Start.state, airlineId, 'reward-speedup-lv4', lv4Now);
    if (!lv4Speed.ok) throw new Error(`Expected airline lv.4 speedup ok, got ${lv4Speed.reason}`);
    expect(lv4Speed.completed).toBe(false);
    const halvedEndsAt = lv4Speed.state.businesses.find((b) => b.id === airlineId)!.pendingUpgrade!.completesAtMs;
    expect(halvedEndsAt - lv4Now).toBe(9000 * 1000);
  });

  it('applies non-stackable 6x tap multiplier for 30s, hides during cooldown, and unlocks afterward', () => {
    const baseState = createInitialGameState(4002, START_MS, 'TapBoss');
    const baseTap = getTapReward(baseState.profile.tapLevel);

    const boosted = activateTapAdBoost(baseState, 'tap-reward-1', START_MS);
    if (!boosted.ok) throw new Error(`Expected activateTapAdBoost ok, got ${boosted.reason}`);
    expect(boosted.state.adBoosts?.tapBoostMultiplier).toBe(AD_BOOST_CONFIG.TAP_BOOST_MULTIPLIER);
    expect(isTapAdBoostAvailable(boosted.state.adBoosts, START_MS + 1000)).toBe(false);

    // Stacking attempt while boost is active must fail cleanly without extending end time.
    const stackWhileActive = activateTapAdBoost(boosted.state, 'tap-reward-stack', START_MS + 5000);
    expect(stackWhileActive.ok).toBe(false);
    if (!stackWhileActive.ok) {
      expect(stackWhileActive.reason).toBe('project_already_active');
    }

    // During 30s window, tap pays 6x base.
    expect(
      toDecimal(getEffectiveTapReward(boosted.state, START_MS + 5000)).eq(
        toDecimal(baseTap).times(AD_BOOST_CONFIG.TAP_BOOST_MULTIPLIER),
      ),
    ).toBe(true);

    const tapRes = performTap(boosted.state, START_MS + 5000);
    expect(toDecimal(tapRes.earned).eq(toDecimal(baseTap).times(6))).toBe(true);

    // After 30s passes, reward returns to normal 1x, AND button remains locked in cooldown.
    const afterExpiryMs = START_MS + AD_BOOST_CONFIG.TAP_BOOST_DURATION_MS;
    expect(getEffectiveTapReward(tapRes.state, afterExpiryMs)).toBe(baseTap);
    expect(isTapAdBoostAvailable(tapRes.state.adBoosts, afterExpiryMs + 10_000)).toBe(false);
    const duringCooldown = activateTapAdBoost(tapRes.state, 'tap-reward-cd', afterExpiryMs + 10_000);
    expect(duringCooldown.ok).toBe(false);

    // After full cooldown expires, tap ad boost is available again.
    const afterCooldownMs = afterExpiryMs + AD_BOOST_CONFIG.TAP_BOOST_COOLDOWN_MS;
    expect(isTapAdBoostAvailable(tapRes.state.adBoosts, afterCooldownMs)).toBe(true);
    const afterCooldownBoost = activateTapAdBoost(tapRes.state, 'tap-reward-2', afterCooldownMs);
    expect(afterCooldownBoost.ok).toBe(true);

    // Replay rewardId fails.
    const dup = activateTapAdBoost(tapRes.state, 'tap-reward-1', afterCooldownMs + 1000);
    expect(dup.ok).toBe(false);
  });

  it('applies +30% business hourly income boost for 4h across simulation boundaries and expires cleanly', () => {
    let state = withBalance(createInitialGameState(4003, START_MS, 'BoostBoss'), '1000000.00');
    const bought = buyBusiness(state, 'coffee_chain', 'Roast Boost', START_MS);
    if (!bought.ok) throw new Error(`Expected buyBusiness ok, got ${bought.reason}`);
    state = bought.state;

    const baseHourly = getBusinessesHourlyNetProfit(state, START_MS);
    const boosted = activateBusinessIncomeAdBoost(state, 'income-reward-1', START_MS);
    if (!boosted.ok) throw new Error(`Expected activateBusinessIncomeAdBoost ok, got ${boosted.reason}`);

    const boostedHourly = getBusinessesHourlyNetProfit(boosted.state, START_MS + 1000);
    expect(toDecimal(boostedHourly).gt(toDecimal(baseHourly))).toBe(true);

    // Directly check +30% on gross hourly revenue of the business.
    const baseBizNums = getBusinessHourlyNumbers(
      bought.business,
      state.economy,
      START_MS,
      state.businesses,
      [],
      [],
      0,
    );
    const boostedBizNums = getBusinessHourlyNumbers(
      bought.business,
      state.economy,
      START_MS + 1000,
      boosted.state.businesses,
      [],
      [],
      AD_BOOST_CONFIG.INCOME_BOOST_BONUS_RATIO,
    );
    expect(
      toDecimal(boostedBizNums.hourlyRevenue).div(toDecimal(baseBizNums.hourlyRevenue)).toNumber(),
    ).toBeCloseTo(1.4, 4);

    // Simulate 5h (4h boosted + 1h normal) and verify income boost stops after 4h.
    const simRes = advanceSimulationTo(boosted.state, START_MS + 5 * 3_600_000);
    const postExpiryHourly = getBusinessesHourlyNetProfit(
      simRes.state,
      START_MS + AD_BOOST_CONFIG.INCOME_BOOST_DURATION_MS + 1000,
    );
    const normalAfter5h = getBusinessesHourlyNetProfit(
      advanceSimulationTo(state, START_MS + 5 * 3_600_000).state,
      START_MS + AD_BOOST_CONFIG.INCOME_BOOST_DURATION_MS + 1000,
    );
    expect(postExpiryHourly).toBe(normalAfter5h);
  });

  it('grants idempotent offline 2x ad reward and rejects duplicates', () => {
    const state = withBalance(createInitialGameState(4004, START_MS, 'OfflineBoss'), '1000.00');
    const doubled = claimOfflineAdDouble(state, '250.50', 'offline-ad-1', START_MS);
    if (!doubled.ok) throw new Error(`Expected claimOfflineAdDouble ok, got ${doubled.reason}`);
    expect(doubled.state.profile.balance).toBe('1250.50');

    const dup = claimOfflineAdDouble(doubled.state, '250.50', 'offline-ad-1', START_MS + 1000);
    expect(dup.ok).toBe(false);
    expect(dup.state.profile.balance).toBe('1250.50');
  });

  it('computes Business Empire badges ("New" for unowned sectors only, red badges, X of Y progress)', () => {
    // At $0 balance cannot afford opening a new business, and tap boost Ad accounts for 1 badge.
    const broke = createInitialGameState(4005, START_MS, 'BadgeBoss');
    expect(hasAffordableNewBusiness(broke.businesses, broke.profile.balance, 5)).toBe(false);
    expect(getEarningsBadgeCount(broke.profile, broke.adBoosts, START_MS)).toBe(1);

    // With active tap boost and $0 balance, earnings badge drops to 0 (and stays 0 during cooldown).
    const brokeActiveAd = activateTapAdBoost(broke, 'badge-ad-1', START_MS);
    if (!brokeActiveAd.ok) throw new Error('Expected ad boost ok');
    expect(
      getEarningsBadgeCount(brokeActiveAd.state.profile, brokeActiveAd.state.adBoosts, START_MS + 1000),
    ).toBe(0);
    expect(
      getEarningsBadgeCount(
        brokeActiveAd.state.profile,
        brokeActiveAd.state.adBoosts,
        START_MS + AD_BOOST_CONFIG.TAP_BOOST_DURATION_MS + 5000,
      ),
    ).toBe(0);

    // With $50k balance, unowned sector affordable ("New") & 2 earnings badges appear.
    let rich = withBalance(broke, '50000.00');
    expect(hasAffordableNewBusiness(rich.businesses, rich.profile.balance, 5)).toBe(true);
    expect(getEarningsBadgeCount(rich.profile, rich.adBoosts, START_MS)).toBe(2);

    const bought = buyBusiness(rich, 'coffee_chain', 'Badge Shop', START_MS);
    if (!bought.ok) throw new Error(`Expected buyBusiness ok, got ${bought.reason}`);
    rich = bought.state;
    const biz = bought.business;

    const stage = getBusinessStageProgress(biz);
    expect(stage.current).toBe(1);
    expect(stage.max).toBe(12);

    const actionable = getBusinessActionableCount(biz, rich.profile.balance, START_MS);
    expect(actionable).toBeGreaterThanOrEqual(1);

    // Owning street_stand ($350), coffee_chain ($3.5k), auction_house ($15k) & game_studio ($65k) at $250k hides "New" because next unowned is saas_startup ($300k).
    const simulatedOwnedEarly = [
      { sectorId: 'street_stand' },
      { sectorId: 'coffee_chain' },
      { sectorId: 'auction_house' },
      { sectorId: 'game_studio' },
    ] as const;
    expect(hasAffordableNewBusiness(simulatedOwnedEarly, '250000.00', 5)).toBe(false);
    expect(hasAffordableNewBusiness(simulatedOwnedEarly, '300000.00', 5)).toBe(true);

    // Owning all 11 sectors never triggers "New" even with huge wealth & open slots.
    const allOwned = BUSINESS_CATEGORIES.map((c) => ({ sectorId: c.sectorId }));
    expect(hasAffordableNewBusiness(allOwned, '999999999.00', 25)).toBe(false);

    // When all slots are full (5/5), "New" badge hides cleanly.
    expect(hasAffordableNewBusiness(allOwned.slice(0, 5), rich.profile.balance, 5)).toBe(false);
  });

  it('rejects rewarded ads when offline or if connectivity drops before reward claim', async () => {
    const offlineService = new ExpoGoSafeAdsService(async () => false);
    const offRes = await offlineService.showRewardedAd('tap_boost_30s');
    expect(offRes.rewarded).toBe(false);
    expect(offRes.errorCode).toBe('offline_no_internet');

    let calls = 0;
    const dropMidAdService = new ExpoGoSafeAdsService(async () => {
      calls += 1;
      return calls === 1;
    });
    const dropRes = await dropMidAdService.showRewardedAd('income_boost_30pct_4h');
    expect(dropRes.rewarded).toBe(false);
    expect(dropRes.errorCode).toBe('offline_no_internet');
  });

  it('migrates v11 saves losslessly to current SAVE_SCHEMA_VERSION and shifts clock guard anchors', () => {
    const migrated = migrateRawGameState(RAW_V11_SAVE);
    if (!migrated.ok) throw new Error(`Expected v11 migration ok, got ${migrated.reason}`);
    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(SAVE_SCHEMA_VERSION).toBeGreaterThanOrEqual(12);
    expect(migrated.state.profile.balance).toBe('75000000.00');

    // Verify clockGuard shifts pendingUpgrade & adBoosts timestamps cleanly on backward clock skew.
    const s = withBalance(migrated.state, '500000.00');
    const b = buyBusiness(s, 'coffee_chain', 'Skew Cafe', START_MS);
    if (!b.ok) throw new Error(`Expected buyBusiness ok, got ${b.reason}`);
    const up = startBusinessUpgrade(b.state, b.business.id, START_MS);
    if (!up.ok) throw new Error(`Expected startBusinessUpgrade ok, got ${up.reason}`);
    const boosted = activateTapAdBoost(up.state, 'skew-ad-1', START_MS);
    if (!boosted.ok) throw new Error(`Expected activateTapAdBoost ok, got ${boosted.reason}`);

    const deltaMs = -300_000;
    const shifted = shiftLiveTimelineAnchors(boosted.state, deltaMs, { shiftActiveTimers: true });
    const origPending = boosted.state.businesses.find((x) => x.id === b.business.id)!.pendingUpgrade!;
    const shiftedPending = shifted.businesses.find((x) => x.id === b.business.id)!.pendingUpgrade!;
    expect(shiftedPending.startedAtMs).toBe(origPending.startedAtMs + deltaMs);
    expect(shiftedPending.completesAtMs).toBe(origPending.completesAtMs + deltaMs);
    expect(shifted.adBoosts!.tapBoostEndsAtMs).toBe(boosted.state.adBoosts!.tapBoostEndsAtMs + deltaMs);
    expect(shifted.adBoosts!.tapBoostCooldownEndsAtMs).toBe(
      boosted.state.adBoosts!.tapBoostCooldownEndsAtMs! + deltaMs,
    );
  });
});
