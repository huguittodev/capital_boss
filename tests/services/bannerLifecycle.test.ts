import {
  BANNER_RECOVERY_BACKOFF_MS,
  MAX_CONSECUTIVE_FOREGROUND_RECOVERIES,
  PROLONGED_RECOVERY_INTERVAL_MS,
  classifyBannerLoadError,
  createInitialBannerLifecycleState,
  getRecoveryDelayMs,
  reduceBannerLifecycle,
} from '@/services/bannerLifecycle';

describe('Banner lifecycle state machine & 60-minute simulation (#13-#24)', () => {
  const ELIGIBLE_EVENT = {
    type: 'ELIGIBILITY_CHANGED' as const,
    isGraceComplete: true,
    canRequestAds: true,
    sdkInitialized: true,
    isMisconfiguredProduction: false,
    hasNativeBanner: true,
  };

  it('stays ineligible during grace period and blocks mounting before consent/SDK ready', () => {
    let s = createInitialBannerLifecycleState();
    s = reduceBannerLifecycle(s, {
      ...ELIGIBLE_EVENT,
      isGraceComplete: false,
    });
    expect(s.status).toBe('ineligible');
    expect(s.shouldMountNativeBanner).toBe(false);

    s = reduceBannerLifecycle(s, {
      ...ELIGIBLE_EVENT,
      canRequestAds: false,
    });
    expect(s.status).toBe('waiting_for_consent');
    expect(s.shouldMountNativeBanner).toBe(false);

    s = reduceBannerLifecycle(s, ELIGIBLE_EVENT);
    expect(s.status).toBe('eligible');
    expect(s.shouldMountNativeBanner).toBe(true);
  });

  it('keeps native banner mounted across transient no-fill/network errors and schedules bounded backoff', () => {
    let s = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
    s = reduceBannerLifecycle(s, { type: 'MOUNTED' });
    s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
    expect(s.status).toBe('loaded');
    expect(s.hasLoadedOnce).toBe(true);

    // Transient no-fill error MUST NOT unmount the native BannerAd host
    s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 3, message: 'no-fill' } });
    expect(s.status).toBe('temporarily_unavailable');
    expect(s.lastErrorCategory).toBe('no_fill');
    expect(s.shouldMountNativeBanner).toBe(true);
    expect(s.shouldScheduleRecovery).toBe(true);
    expect(s.nextRetryDelayMs).toBe(BANNER_RECOVERY_BACKOFF_MS[0]);

    // Imperative ref.load() keeps loadGeneration unchanged (no React remount!)
    const prevGen = s.loadGeneration;
    s = reduceBannerLifecycle(s, { type: 'RECOVERY_TIMER_FIRED', hasImperativeLoad: true });
    expect(s.status).toBe('recovering');
    expect(s.loadGeneration).toBe(prevGen);

    // Successful load resets consecutiveFailures to 0!
    s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
    expect(s.status).toBe('loaded');
    expect(s.consecutiveFailures).toBe(0);
    expect(s.shouldScheduleRecovery).toBe(false);
  });

  it('transitions to low-frequency prolonged recovery after 6 consecutive transient failures and resets safely on resume (B01-B02)', () => {
    let s = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
    for (let i = 1; i <= MAX_CONSECUTIVE_FOREGROUND_RECOVERIES + 3; i += 1) {
      s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 2, message: 'network' } });
      expect(s.shouldScheduleRecovery).toBe(true);
      if (i <= MAX_CONSECUTIVE_FOREGROUND_RECOVERIES) {
        expect(s.nextRetryDelayMs).toBe(getRecoveryDelayMs(i));
      } else {
        expect(s.nextRetryDelayMs).toBe(PROLONGED_RECOVERY_INTERVAL_MS);
      }
      // Native host always remains mounted for SDK auto-refresh
      expect(s.shouldMountNativeBanner).toBe(true);
    }

    // Background suspends; foreground resume restores conservative 60s recovery without remount
    s = reduceBannerLifecycle(s, { type: 'APP_STATE_CHANGED', isAppActive: false });
    expect(s.status).toBe('suspended');
    expect(s.shouldScheduleRecovery).toBe(false);

    s = reduceBannerLifecycle(s, { type: 'APP_STATE_CHANGED', isAppActive: true });
    expect(s.status).toBe('temporarily_unavailable');
    expect(s.consecutiveFailures).toBe(1);
    expect(s.shouldScheduleRecovery).toBe(true);
    expect(s.nextRetryDelayMs).toBe(60_000);
  });

  it('classifies errors accurately and stops retrying invalid_request / fatal render errors', () => {
    expect(classifyBannerLoadError({ code: 3 })).toBe('no_fill');
    expect(classifyBannerLoadError({ message: 'No ad to show' })).toBe('no_fill');
    expect(classifyBannerLoadError({ code: 2 })).toBe('network_error');
    expect(classifyBannerLoadError({ message: 'error_code_invalid_request' })).toBe('invalid_request');
    expect(classifyBannerLoadError({ message: 'UMP consent required' })).toBe('consent_restricted');

    let s = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
    s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { message: 'invalid-request' } });
    expect(s.status).toBe('permanently_failed');
    expect(s.shouldMountNativeBanner).toBe(false);
    expect(s.shouldScheduleRecovery).toBe(false);

    let s2 = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
    s2 = reduceBannerLifecycle(s2, { type: 'FATAL_RENDER_ERROR' });
    expect(s2.status).toBe('permanently_failed');
    expect(s2.shouldMountNativeBanner).toBe(false);
  });

  it('suspends recovery during full-screen rewarded ads and resumes without unmounting', () => {
    let s = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
    s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 3 } });
    expect(s.shouldScheduleRecovery).toBe(true);

    s = reduceBannerLifecycle(s, { type: 'REWARDED_AD_CHANGED', isRewardedAdActive: true });
    expect(s.status).toBe('suspended');
    expect(s.shouldScheduleRecovery).toBe(false);
    expect(s.shouldMountNativeBanner).toBe(true);

    s = reduceBannerLifecycle(s, { type: 'REWARDED_AD_CHANGED', isRewardedAdActive: false });
    expect(s.status).toBe('temporarily_unavailable');
    expect(s.shouldScheduleRecovery).toBe(true);
    expect(s.shouldMountNativeBanner).toBe(true);
  });

  it('survives a deterministic 60-minute simulated session with refreshes, outages, rewarded ads, and bg/fg', () => {
    let s = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
    let remounts = 0;
    let totalRecoveries = 0;
    let totalLoads = 0;
    const initialGen = s.loadGeneration;

    // Simulate 60 minutes (1-minute ticks): initial load, 5 transient no-fills, outage, bg/fg, rewarded ad
    for (let min = 1; min <= 60; min += 1) {
      if (min === 1) {
        s = reduceBannerLifecycle(s, { type: 'MOUNTED' });
        s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
        totalLoads += 1;
      } else if ([6, 12, 18, 24, 42].includes(min)) {
        // Transient no-fill / refresh failure -> MUST stay mounted & recover next minute
        s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 3, message: 'no-fill' } });
        expect(s.shouldMountNativeBanner).toBe(true);
        expect(s.shouldScheduleRecovery).toBe(true);
      } else if ([7, 13, 19, 25, 43].includes(min)) {
        const before = s.loadGeneration;
        s = reduceBannerLifecycle(s, { type: 'RECOVERY_TIMER_FIRED', hasImperativeLoad: true });
        if (s.loadGeneration > before) remounts += 1;
        totalRecoveries += 1;
        s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
        totalLoads += 1;
      } else if (min === 30) {
        s = reduceBannerLifecycle(s, { type: 'APP_STATE_CHANGED', isAppActive: false });
        expect(s.shouldScheduleRecovery).toBe(false);
      } else if (min === 33) {
        s = reduceBannerLifecycle(s, { type: 'APP_STATE_CHANGED', isAppActive: true });
        expect(s.shouldMountNativeBanner).toBe(true);
      } else if (min === 48) {
        s = reduceBannerLifecycle(s, { type: 'REWARDED_AD_CHANGED', isRewardedAdActive: true });
      } else if (min === 49) {
        s = reduceBannerLifecycle(s, { type: 'REWARDED_AD_CHANGED', isRewardedAdActive: false });
        expect(s.shouldMountNativeBanner).toBe(true);
      }
    }

    expect(remounts).toBe(0);
    expect(s.loadGeneration).toBe(initialGen);
    expect(totalRecoveries).toBe(5);
    expect(totalLoads).toBe(6);
    expect(s.status).toBe('loaded');
    expect(s.consecutiveFailures).toBe(0);
    expect(s.shouldMountNativeBanner).toBe(true);
  });

  describe('Prolonged failure matrix (B01-B15) & refresh coordination', () => {
    it('recovers after 10m and 30m foreground outages without leaving the app (B03-B07)', () => {
      const simulateOutage = (outageMs: number) => {
        let s = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
        s = reduceBannerLifecycle(s, { type: 'MOUNTED' });
        s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 2, message: 'offline' } });
        let elapsedMs = 0;
        let probes = 0;

        while (elapsedMs < outageMs && s.shouldScheduleRecovery && s.nextRetryDelayMs !== null) {
          elapsedMs += s.nextRetryDelayMs;
          s = reduceBannerLifecycle(s, { type: 'RECOVERY_TIMER_FIRED', hasImperativeLoad: true });
          probes += 1;
          if (elapsedMs < outageMs) {
            s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 2, message: 'offline' } });
          } else {
            // Network restored / inventory available on recovery probe
            s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
          }
        }
        return { state: s, probes, elapsedMs };
      };

      const tenMin = simulateOutage(10 * 60_000);
      expect(tenMin.state.status).toBe('loaded');
      expect(tenMin.state.consecutiveFailures).toBe(0);
      expect(tenMin.probes).toBeLessThanOrEqual(5);

      const thirtyMin = simulateOutage(30 * 60_000);
      expect(thirtyMin.state.status).toBe('loaded');
      expect(thirtyMin.state.consecutiveFailures).toBe(0);
      expect(thirtyMin.state.shouldMountNativeBanner).toBe(true);
      expect(thirtyMin.probes).toBeLessThanOrEqual(8);
    });

    it('keeps 2h and 4h continuous foreground outages conservatively bounded (B08-B10)', () => {
      const runOutageHorizon = (horizonMs: number) => {
        let s = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
        s = reduceBannerLifecycle(s, { type: 'MOUNTED' });
        s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 3, message: 'no-fill' } });
        let elapsedMs = 0;
        let probes = 0;
        while (elapsedMs < horizonMs) {
          expect(s.shouldScheduleRecovery).toBe(true);
          expect(s.nextRetryDelayMs).not.toBeNull();
          elapsedMs += s.nextRetryDelayMs!;
          s = reduceBannerLifecycle(s, { type: 'RECOVERY_TIMER_FIRED', hasImperativeLoad: true });
          probes += 1;
          s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 3, message: 'no-fill' } });
        }
        // Native refresh succeeding after recovery exhaustion immediately clears failure streak (B07)
        s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
        expect(s.status).toBe('loaded');
        expect(s.consecutiveFailures).toBe(0);
        expect(s.shouldScheduleRecovery).toBe(false);
        return probes;
      };

      const probes2h = runOutageHorizon(2 * 60 * 60_000);
      const probes4h = runOutageHorizon(4 * 60 * 60_000);
      expect(probes2h).toBeLessThanOrEqual(14);
      expect(probes4h).toBeLessThanOrEqual(22);
    });

    it('stops permanently on invalid_request and stays immutable across subsequent events (B14)', () => {
      let s = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
      s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { message: 'invalid-request' } });
      expect(s.status).toBe('permanently_failed');
      expect(s.shouldMountNativeBanner).toBe(false);
      expect(s.shouldScheduleRecovery).toBe(false);

      // Even if a stale AD_LOADED or transient AD_FAILED or resume arrives, stay permanently_failed
      s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
      s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 3 } });
      s = reduceBannerLifecycle(s, { type: 'APP_STATE_CHANGED', isAppActive: false });
      s = reduceBannerLifecycle(s, { type: 'APP_STATE_CHANGED', isAppActive: true });
      expect(s.status).toBe('permanently_failed');
      expect(s.shouldMountNativeBanner).toBe(false);
      expect(s.shouldScheduleRecovery).toBe(false);
    });

    it('halts recovery immediately on consent revocation and resumes on consent restore (B11-B12)', () => {
      let s = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
      s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 3 } });
      expect(s.shouldScheduleRecovery).toBe(true);

      s = reduceBannerLifecycle(s, { ...ELIGIBLE_EVENT, canRequestAds: false });
      expect(s.status).toBe('waiting_for_consent');
      expect(s.shouldMountNativeBanner).toBe(false);
      expect(s.shouldScheduleRecovery).toBe(false);

      s = reduceBannerLifecycle(s, ELIGIBLE_EVENT);
      expect(s.status).toBe('eligible');
      expect(s.shouldMountNativeBanner).toBe(true);
    });

    it('handles refresh coordination: duplicate callbacks, overlays, rapid bg/fg, and timer cancellation', () => {
      let s = reduceBannerLifecycle(createInitialBannerLifecycleState(), ELIGIBLE_EVENT);
      s = reduceBannerLifecycle(s, { type: 'MOUNTED' });
      expect(s.status).toBe('loading');
      expect(s.shouldScheduleRecovery).toBe(false);

      // Duplicate AD_LOADED is idempotent and never arms a periodic refresh timer
      s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
      s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
      expect(s.status).toBe('loaded');
      expect(s.shouldScheduleRecovery).toBe(false);

      // Overlay/navigation changes never unmount or trigger reload
      const gen = s.loadGeneration;
      s = reduceBannerLifecycle(s, { type: 'OVERLAY_CHANGED', isBlockedByOverlay: true });
      s = reduceBannerLifecycle(s, { type: 'OVERLAY_CHANGED', isBlockedByOverlay: false });
      expect(s.status).toBe('loaded');
      expect(s.loadGeneration).toBe(gen);

      // Failure schedules single timer; native load before timer fires cancels it
      s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 3 } });
      expect(s.shouldScheduleRecovery).toBe(true);
      s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
      expect(s.shouldScheduleRecovery).toBe(false);
      expect(s.consecutiveFailures).toBe(0);

      // Duplicate failure callbacks escalate backoff without concurrent timers
      s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 2 } });
      s = reduceBannerLifecycle(s, { type: 'AD_FAILED', error: { code: 2 } });
      expect(s.consecutiveFailures).toBe(2);
      expect(s.nextRetryDelayMs).toBe(120_000);

      // Rapid bg/fg transitions stay safe and cancel recovery while backgrounded
      s = reduceBannerLifecycle(s, { type: 'APP_STATE_CHANGED', isAppActive: false });
      expect(s.shouldScheduleRecovery).toBe(false);
      s = reduceBannerLifecycle(s, { type: 'APP_STATE_CHANGED', isAppActive: true });
      expect(s.shouldScheduleRecovery).toBe(true);
      expect(s.nextRetryDelayMs).toBe(60_000);

      // Rewarded ad during pending recovery suspends timer cleanly (B13)
      s = reduceBannerLifecycle(s, { type: 'REWARDED_AD_CHANGED', isRewardedAdActive: true });
      expect(s.shouldScheduleRecovery).toBe(false);
      s = reduceBannerLifecycle(s, { type: 'REWARDED_AD_CHANGED', isRewardedAdActive: false });
      expect(s.shouldScheduleRecovery).toBe(true);

      // MOUNTED is ignored when already permanently_failed or loaded
      s = reduceBannerLifecycle(s, { type: 'AD_LOADED' });
      expect(reduceBannerLifecycle(s, { type: 'MOUNTED' })).toBe(s);
    });
  });
});
