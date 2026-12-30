import { AD_BOOST_CONFIG, AD_MONETIZATION_CONFIG, resolveAdGracePeriodMs } from '@/config/ads';
import {
  accumulateActivePlaytime,
  activateTapAdBoost,
  buyBusiness,
  claimDailyFreeTapBoost,
  createInitialGameState,
  getRemainingAdGraceMs,
  hasClaimedDailyFreeBoostToday,
  isAdsUnlockedForPlayer,
  isDailyFreeBoostAvailable,
  isEstablishedLegacySave,
  migrateRawGameState,
  normalizeAdMonetizationState,
  performTap,
  SAVE_SCHEMA_VERSION,
  settleTimeElapsed,
} from '@/engine';

const DAY_1_MS = Date.UTC(2026, 11, 29, 10, 0, 0);
const DAY_1_LATER_MS = Date.UTC(2026, 11, 29, 18, 0, 0);
const DAY_2_MS = Date.UTC(2026, 11, 30, 0, 5, 0);

describe('Ad monetization: 15-minute grace period, daily free boost & reward integrity', () => {
  describe('New-player grace period (#1-#12)', () => {
    it('starts a fresh save advertisement-free with 15 minutes remaining', () => {
      const state = createInitialGameState(42, DAY_1_MS);
      expect(state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
      expect(state.adMonetization?.adsUnlocked).toBe(false);
      expect(state.adMonetization?.activePlayMs).toBe(0);
      expect(isAdsUnlockedForPlayer(state)).toBe(false);
      expect(getRemainingAdGraceMs(state)).toBe(AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS);
    });

    it('never allows dev grace-period overrides in production or non-dev runtimes', () => {
      expect(
        resolveAdGracePeriodMs({ appEnv: 'production', gracePeriodSeconds: '5' }, true),
      ).toBe(AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS);
      expect(
        resolveAdGracePeriodMs({ appEnv: 'preview', gracePeriodSeconds: '5' }, false),
      ).toBe(AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS);
      expect(
        resolveAdGracePeriodMs({ appEnv: 'development', gracePeriodSeconds: '10' }, true),
      ).toBe(10_000);
      expect(
        resolveAdGracePeriodMs({ appEnv: 'development', gracePeriodSeconds: 'invalid' }, true),
      ).toBe(AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS);
      expect(
        resolveAdGracePeriodMs({ appEnv: 'development', gracePeriodSeconds: '99999' }, true),
      ).toBe(AD_MONETIZATION_CONFIG.NEW_PLAYER_GRACE_PERIOD_MS);
    });

    it('does NOT count offline/background time toward the grace period', () => {
      const state = createInitialGameState(101, DAY_1_MS);
      const settled = settleTimeElapsed(state, DAY_1_MS + 4 * 3_600_000);
      expect(settled.state.adMonetization?.activePlayMs).toBe(0);
      expect(isAdsUnlockedForPlayer(settled.state)).toBe(false);
    });

    it('clamps single tick spikes, rejects non-positive/non-finite deltas, and unlocks permanently at 15 min', () => {
      let state = createInitialGameState(7, DAY_1_MS);

      // Clock rollback / negative / zero / NaN deltas ignored
      expect(accumulateActivePlaytime(state, -10_000, DAY_1_MS).state).toBe(state);
      expect(accumulateActivePlaytime(state, 0, DAY_1_MS).state).toBe(state);
      expect(accumulateActivePlaytime(state, Number.NaN, DAY_1_MS).state).toBe(state);

      // Large single spike clamped to MAX_ACTIVE_PLAY_TICK_DELTA_MS (5s)
      const spiked = accumulateActivePlaytime(state, 60 * 60_000, DAY_1_MS);
      expect(spiked.state.adMonetization?.activePlayMs).toBe(
        AD_MONETIZATION_CONFIG.MAX_ACTIVE_PLAY_TICK_DELTA_MS,
      );
      expect(spiked.justUnlocked).toBe(false);

      // Accumulate 900s across realistic 1s foreground ticks
      state = createInitialGameState(7, DAY_1_MS);
      let unlockedAtStep = -1;
      for (let i = 1; i <= 900; i += 1) {
        const res = accumulateActivePlaytime(state, 1_000, DAY_1_MS + i * 1_000);
        state = res.state;
        if (res.justUnlocked) {
          unlockedAtStep = i;
        }
      }
      expect(unlockedAtStep).toBe(900);
      expect(isAdsUnlockedForPlayer(state)).toBe(true);
      expect(getRemainingAdGraceMs(state)).toBe(0);

      // Persists unlocked state across migration/restart
      const migrated = migrateRawGameState(JSON.parse(JSON.stringify(state)), DAY_2_MS);
      expect(migrated.ok).toBe(true);
      if (migrated.ok) {
        expect(isAdsUnlockedForPlayer(migrated.state)).toBe(true);
        expect(migrated.state.adMonetization?.adsUnlockedAtMs).toBe(DAY_1_MS + 900_000);
      }
    });

    it('grandfathers established legacy saves without fabricating historical playtime', () => {
      const base = createInitialGameState(99, DAY_1_MS);
      const bought = buyBusiness(
        {
          ...base,
          profile: { ...base.profile, balance: '5000.00' },
        },
        'street_stand',
        'Kiosk',
        DAY_1_MS,
      );
      expect(bought.ok).toBe(true);
      if (!bought.ok) return;

      const legacyRaw = JSON.parse(JSON.stringify(bought.state)) as Record<string, unknown>;
      delete legacyRaw.adMonetization;

      expect(isEstablishedLegacySave(legacyRaw, SAVE_SCHEMA_VERSION)).toBe(true);
      const migrated = migrateRawGameState(legacyRaw, DAY_1_LATER_MS);
      expect(migrated.ok).toBe(true);
      if (migrated.ok) {
        expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
        expect(migrated.state.adMonetization?.adsUnlocked).toBe(true);
        expect(migrated.state.adMonetization?.activePlayMs).toBe(0);
        expect(migrated.state.adMonetization?.adsUnlockedAtMs).toBeNull();
      }
    });

    it('preserves grace period on a brand-new imported save without adMonetization', () => {
      const fresh = createInitialGameState(12, DAY_1_MS);
      const rawFresh = JSON.parse(JSON.stringify(fresh)) as Record<string, unknown>;
      delete rawFresh.adMonetization;
      expect(isEstablishedLegacySave(rawFresh, SAVE_SCHEMA_VERSION)).toBe(false);
      expect(normalizeAdMonetizationState(undefined, false).adsUnlocked).toBe(false);
    });
  });

  describe('Daily free boost (#25-#32)', () => {
    it('allows one free 6x 30s tap boost per UTC day using daily_reward tx type', () => {
      const state = createInitialGameState(55, DAY_1_MS);
      expect(isDailyFreeBoostAvailable(state, DAY_1_MS)).toBe(true);

      const first = claimDailyFreeTapBoost(state, DAY_1_MS);
      expect(first.ok).toBe(true);
      if (!first.ok) return;

      expect(first.transaction.type).toBe('daily_reward');
      expect(first.state.adBoosts?.tapBoostMultiplier).toBe(AD_BOOST_CONFIG.TAP_BOOST_MULTIPLIER);
      expect(first.state.adBoosts?.tapBoostEndsAtMs).toBe(
        DAY_1_MS + AD_BOOST_CONFIG.TAP_BOOST_DURATION_MS,
      );
      expect(first.state.adBoosts?.tapBoostCooldownEndsAtMs).toBe(
        DAY_1_MS + AD_BOOST_CONFIG.TAP_BOOST_DURATION_MS + AD_BOOST_CONFIG.TAP_BOOST_COOLDOWN_MS,
      );
      expect(first.state.adMonetization?.dailyFreeBoost.totalFreeClaims).toBe(1);
      expect(first.state.adMonetization?.dailyFreeBoost.lastClaimedUtcDayKey).toBe('2026-12-29');

      // Boost actually multiplies tap payout by 6x
      const tapRes = performTap(first.state, DAY_1_MS + 1000);
      const baseTapRes = performTap(state, DAY_1_MS + 1000);
      expect(tapRes.accepted && baseTapRes.accepted).toBe(true);
      expect(Number(tapRes.earned)).toBeCloseTo(
        Number(baseTapRes.earned) * AD_BOOST_CONFIG.TAP_BOOST_MULTIPLIER,
        2,
      );

      // Second same-day claim (even after cooldown & restart) is rejected atomically
      const second = claimDailyFreeTapBoost(first.state, DAY_1_LATER_MS);
      expect(second.ok).toBe(false);
      if (!second.ok) {
        expect(second.reason).toBe('already_owned');
        expect(second.state).toBe(first.state);
      }

      // Exact boost expiration boundary reverts tap payout to 1x
      const afterExpireTap = performTap(first.state, DAY_1_MS + AD_BOOST_CONFIG.TAP_BOOST_DURATION_MS + 100);
      expect(afterExpireTap.accepted).toBe(true);
      expect(Number(afterExpireTap.earned)).toBeCloseTo(Number(baseTapRes.earned), 2);

      // Direct offline income equivalence: daily free tap boost NEVER multiplies passive/offline earnings
      const bought = buyBusiness(
        { ...state, profile: { ...state.profile, balance: '5000.00' } },
        'street_stand',
        'Offline Check Stand',
        DAY_1_MS,
      );
      expect(bought.ok).toBe(true);
      if (bought.ok) {
        const withFree = claimDailyFreeTapBoost(bought.state, DAY_1_MS);
        expect(withFree.ok).toBe(true);
        if (withFree.ok) {
          const controlOffline = settleTimeElapsed(bought.state, DAY_1_MS + 8 * 3_600_000);
          const boostedOffline = settleTimeElapsed(withFree.state, DAY_1_MS + 8 * 3_600_000);
          expect(boostedOffline.state.profile.balance).toBe(controlOffline.state.profile.balance);
        }
      }

      const migrated = migrateRawGameState(JSON.parse(JSON.stringify(first.state)), DAY_1_LATER_MS);
      expect(migrated.ok).toBe(true);
      if (migrated.ok) {
        expect(hasClaimedDailyFreeBoostToday(migrated.state, DAY_1_LATER_MS)).toBe(true);
        expect(isDailyFreeBoostAvailable(migrated.state, DAY_1_LATER_MS)).toBe(false);
        // Conservative clock rollback guard: earlier UTC day stays blocked
        expect(hasClaimedDailyFreeBoostToday(migrated.state, DAY_1_MS - 86_400_000)).toBe(true);
        // Next UTC day restores eligibility
        expect(isDailyFreeBoostAvailable(migrated.state, DAY_2_MS)).toBe(true);
      }
    });

    it('enforces non-stacking cooldown between daily free boost and rewarded tap boost', () => {
      const state = createInitialGameState(77, DAY_1_MS);
      const free = claimDailyFreeTapBoost(state, DAY_1_MS);
      expect(free.ok).toBe(true);
      if (!free.ok) return;

      // Rewarded boost rejected while free boost is active or in 90s cooldown
      const duringActive = activateTapAdBoost(free.state, 'ad-1', DAY_1_MS + 10_000);
      expect(duringActive.ok).toBe(false);
      const duringCooldown = activateTapAdBoost(free.state, 'ad-2', DAY_1_MS + 60_000);
      expect(duringCooldown.ok).toBe(false);

      // Rewarded boost succeeds strictly after cooldown ends
      const afterCooldown = activateTapAdBoost(free.state, 'ad-3', DAY_1_MS + 125_000);
      expect(afterCooldown.ok).toBe(true);
      if (afterCooldown.ok) {
        expect(afterCooldown.transaction.type).toBe('ad_reward');
      }
    });

    it('does not allow free claim while rewarded tap boost is active or in cooldown', () => {
      const state = createInitialGameState(88, DAY_1_MS);
      const ad = activateTapAdBoost(state, 'ad-first', DAY_1_MS);
      expect(ad.ok).toBe(true);
      if (!ad.ok) return;

      const freeDuringAd = claimDailyFreeTapBoost(ad.state, DAY_1_MS + 5_000);
      expect(freeDuringAd.ok).toBe(false);
      if (!freeDuringAd.ok) {
        expect(freeDuringAd.reason).toBe('project_already_active');
      }

      const freeAfterCooldown = claimDailyFreeTapBoost(ad.state, DAY_1_MS + 125_000);
      expect(freeAfterCooldown.ok).toBe(true);
    });
  });

  describe('Reward integrity & duplicate callback prevention (#33-#38)', () => {
    it('rejects duplicate rewarded IDs and preserves strict separation from daily free claims', () => {
      const state = createInitialGameState(66, DAY_1_MS);
      const first = activateTapAdBoost(state, 'reward-unique-1', DAY_1_MS);
      expect(first.ok).toBe(true);
      if (!first.ok) return;

      const duplicate = activateTapAdBoost(first.state, 'reward-unique-1', DAY_1_MS + 200_000);
      expect(duplicate.ok).toBe(false);
      if (!duplicate.ok) {
        expect(duplicate.reason).toBe('already_owned');
      }
      // Free claim stays untouched and separate
      expect(first.state.adMonetization?.dailyFreeBoost.totalFreeClaims).toBe(0);
    });
  });
});
