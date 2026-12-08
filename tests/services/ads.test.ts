import {
  activateBusinessIncomeAdBoost,
  activateTapAdBoost,
  buyBusiness,
  claimOfflineAdDouble,
  createInitialGameState,
  speedUpBusinessUpgrade,
  startBusinessUpgrade,
} from '@/engine';
import {
  gatherAdConsent,
  getAdConsentSnapshot,
  resetAdConsentStateForTests,
  setNativeConsentApiForTests,
  showAdPrivacyOptionsForm,
  type NativeConsentApi,
  type NativeConsentInfo,
} from '@/services/adConsent';
import {
  ExpoGoSafeAdsService,
  bootstrapAdsAndConsent,
  getAdsLifecycleSnapshot,
  resetAdsServiceStateForTests,
  setNativeAdsModuleForTests,
  type NativeGoogleMobileAdsModule,
} from '@/services/ads';

function createMockConsentInfo(overrides: Partial<NativeConsentInfo> = {}): NativeConsentInfo {
  return {
    status: 'OBTAINED',
    canRequestAds: true,
    privacyOptionsRequirementStatus: 'REQUIRED',
    isConsentFormAvailable: true,
    ...overrides,
  };
}

function createFakeNativeAdsModule() {
  const listeners = new Map<string, ((payload?: unknown) => void)[]>();
  let destroyed = false;
  let removedAll = false;
  const initializeMock = jest.fn(async () => undefined);
  const setRequestConfigurationMock = jest.fn(async () => undefined);
  const loadMock = jest.fn();
  const showMock = jest.fn(async () => undefined);
  const destroyMock = jest.fn(() => {
    destroyed = true;
  });
  const removeAllListenersMock = jest.fn(() => {
    removedAll = true;
    listeners.clear();
  });

  const emit = (event: string, payload?: unknown) => {
    const callbacks = listeners.get(event) ?? [];
    for (const cb of [...callbacks]) {
      cb(payload);
    }
  };

  const nativeModule: NativeGoogleMobileAdsModule = {
    default: () => ({
      initialize: initializeMock,
      setRequestConfiguration: setRequestConfigurationMock,
    }),
    RewardedAd: {
      createForAdRequest: jest.fn(() => ({
        load: loadMock,
        show: showMock,
        addAdEventListener: (event: string, cb: (payload?: unknown) => void) => {
          const list = listeners.get(event) ?? [];
          list.push(cb);
          listeners.set(event, list);
          return () => {
            const current = listeners.get(event) ?? [];
            listeners.set(
              event,
              current.filter((item) => item !== cb),
            );
          };
        },
        removeAllListeners: removeAllListenersMock,
        destroy: destroyMock,
      })),
    },
    RewardedAdEventType: {
      LOADED: 'loaded',
      EARNED_REWARD: 'earned_reward',
    },
    AdEventType: {
      CLOSED: 'closed',
      ERROR: 'error',
    },
  };

  return {
    nativeModule,
    initializeMock,
    setRequestConfigurationMock,
    loadMock,
    showMock,
    destroyMock,
    removeAllListenersMock,
    emit,
    isDestroyed: () => destroyed,
    isRemovedAll: () => removedAll,
    listenerCount: () =>
      Array.from(listeners.values()).reduce((sum, list) => sum + list.length, 0),
  };
}

describe('AdMob consent (UMP) & rewarded ad lifecycle', () => {
  const origAppEnv = process.env.EXPO_PUBLIC_APP_ENV;
  const origTestMode = process.env.EXPO_PUBLIC_ADMOB_TEST_MODE;

  beforeEach(() => {
    resetAdConsentStateForTests();
    resetAdsServiceStateForTests();
    process.env.EXPO_PUBLIC_APP_ENV = 'preview';
    process.env.EXPO_PUBLIC_ADMOB_TEST_MODE = 'true';
  });

  afterEach(() => {
    resetAdConsentStateForTests();
    resetAdsServiceStateForTests();
    if (origAppEnv === undefined) {
      delete process.env.EXPO_PUBLIC_APP_ENV;
    } else {
      process.env.EXPO_PUBLIC_APP_ENV = origAppEnv;
    }
    if (origTestMode === undefined) {
      delete process.env.EXPO_PUBLIC_ADMOB_TEST_MODE;
    } else {
      process.env.EXPO_PUBLIC_ADMOB_TEST_MODE = origTestMode;
    }
  });

  it('gathers UMP consent before initializing MobileAds SDK and applies request configuration', async () => {
    const callOrder: string[] = [];
    const consentApi: NativeConsentApi = {
      requestInfoUpdate: jest.fn(async () => {
        callOrder.push('requestInfoUpdate');
        return createMockConsentInfo({ status: 'REQUIRED', canRequestAds: false });
      }),
      loadAndShowConsentFormIfRequired: jest.fn(async () => {
        callOrder.push('loadAndShowConsentFormIfRequired');
        return createMockConsentInfo({ status: 'OBTAINED', canRequestAds: true });
      }),
      getConsentInfo: jest.fn(async () => createMockConsentInfo()),
      showPrivacyOptionsForm: jest.fn(async () => createMockConsentInfo()),
    };
    setNativeConsentApiForTests(consentApi);

    const fakeAds = createFakeNativeAdsModule();
    fakeAds.initializeMock.mockImplementation(async () => {
      callOrder.push('mobileAdsInitialize');
    });
    setNativeAdsModuleForTests(fakeAds.nativeModule);

    const lifecycle = await bootstrapAdsAndConsent();

    expect(callOrder).toEqual([
      'requestInfoUpdate',
      'loadAndShowConsentFormIfRequired',
      'mobileAdsInitialize',
    ]);
    expect(lifecycle.sdkInitialized).toBe(true);
    expect(lifecycle.canRequestAds).toBe(true);
    expect(fakeAds.setRequestConfigurationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        maxAdContentRating: 'T',
        tagForChildDirectedTreatment: false,
        tagForUnderAgeOfConsent: false,
      }),
    );
  });

  it('blocks MobileAds initialization when UMP reports canRequestAds=false', async () => {
    const consentApi: NativeConsentApi = {
      requestInfoUpdate: jest.fn(async () =>
        createMockConsentInfo({ status: 'REQUIRED', canRequestAds: false }),
      ),
      loadAndShowConsentFormIfRequired: jest.fn(async () =>
        createMockConsentInfo({ status: 'REQUIRED', canRequestAds: false }),
      ),
      getConsentInfo: jest.fn(async () =>
        createMockConsentInfo({ status: 'REQUIRED', canRequestAds: false }),
      ),
      showPrivacyOptionsForm: jest.fn(async () => createMockConsentInfo()),
    };
    setNativeConsentApiForTests(consentApi);

    const fakeAds = createFakeNativeAdsModule();
    setNativeAdsModuleForTests(fakeAds.nativeModule);

    const lifecycle = await bootstrapAdsAndConsent();
    expect(lifecycle.sdkInitialized).toBe(false);
    expect(lifecycle.canRequestAds).toBe(false);
    expect(fakeAds.initializeMock).not.toHaveBeenCalled();

    const service = new ExpoGoSafeAdsService(async () => true);
    const adRes = await service.showRewardedAd('tap_boost_30s');
    expect(adRes.rewarded).toBe(false);
    expect(adRes.errorCode).toBe('consent_required');
  });

  it('recovers cached consent offline and exposes showPrivacyOptionsForm updates', async () => {
    const consentApi: NativeConsentApi = {
      requestInfoUpdate: jest.fn(async () => {
        throw new Error('offline');
      }),
      loadAndShowConsentFormIfRequired: jest.fn(async () => createMockConsentInfo()),
      getConsentInfo: jest.fn(async () =>
        createMockConsentInfo({
          status: 'OBTAINED',
          canRequestAds: true,
          privacyOptionsRequirementStatus: 'REQUIRED',
        }),
      ),
      showPrivacyOptionsForm: jest.fn(async () =>
        createMockConsentInfo({
          status: 'OBTAINED',
          canRequestAds: true,
          privacyOptionsRequirementStatus: 'REQUIRED',
        }),
      ),
    };
    setNativeConsentApiForTests(consentApi);

    const snapshot = await gatherAdConsent();
    expect(snapshot.canRequestAds).toBe(true);
    expect(snapshot.failed).toBe(false);

    const formOutcome = await showAdPrivacyOptionsForm();
    expect(formOutcome.outcome).toBe('updated');
    expect(getAdConsentSnapshot().privacyOptionsRequired).toBe(true);
  });

  it('grants reward ONLY after LOADED + EARNED_REWARD + CLOSED + online check, and cleans up native listeners', async () => {
    setNativeConsentApiForTests(null);
    const fakeAds = createFakeNativeAdsModule();
    fakeAds.loadMock.mockImplementation(() => {
      fakeAds.emit('loaded');
      fakeAds.emit('earned_reward', { type: 'coins', amount: 1 });
      fakeAds.emit('closed');
    });
    setNativeAdsModuleForTests(fakeAds.nativeModule);

    const service = new ExpoGoSafeAdsService(async () => true);
    const result = await service.showRewardedAd('income_boost_30pct_4h');

    expect(result.rewarded).toBe(true);
    expect(result.rewardId).toMatch(/^ad-income_boost_30pct_4h-/);
    expect(fakeAds.isDestroyed()).toBe(true);
    expect(fakeAds.isRemovedAll()).toBe(true);
    expect(fakeAds.listenerCount()).toBe(0);
    expect(getAdsLifecycleSnapshot().sdkInitialized).toBe(true);
  });

  it('denies reward when user closes ad before EARNED_REWARD fires', async () => {
    setNativeConsentApiForTests(null);
    const fakeAds = createFakeNativeAdsModule();
    fakeAds.loadMock.mockImplementation(() => {
      fakeAds.emit('loaded');
      fakeAds.emit('closed');
    });
    setNativeAdsModuleForTests(fakeAds.nativeModule);

    const service = new ExpoGoSafeAdsService(async () => true);
    const result = await service.showRewardedAd('tap_boost_30s');

    expect(result.rewarded).toBe(false);
    expect(result.errorCode).toBe('user_dismissed');
    expect(fakeAds.isDestroyed()).toBe(true);
  });

  it('prevents concurrent overlapping rewarded ad calls and maps NO_FILL errors safely', async () => {
    setNativeConsentApiForTests(null);
    const fakeAds = createFakeNativeAdsModule();
    setNativeAdsModuleForTests(fakeAds.nativeModule);

    const service = new ExpoGoSafeAdsService(async () => true);
    const firstPromise = service.showRewardedAd('tap_boost_30s');
    // Wait a microtask tick so first call acquires activePresentation and invokes load().
    await new Promise((r) => setTimeout(r, 10));

    const concurrent = await service.showRewardedAd('income_boost_30pct_4h');
    expect(concurrent.rewarded).toBe(false);
    expect(concurrent.errorCode).toBe('ad_in_progress');

    fakeAds.emit('error', { code: 'googleMobileAds/no-fill', message: 'No fill' });
    const firstResult = await firstPromise;
    expect(firstResult.rewarded).toBe(false);
    expect(firstResult.errorCode).toBe('no_fill');
    expect(fakeAds.isDestroyed()).toBe(true);
  });

  it('fails closed in production when AdMob unit IDs are missing/misconfigured', async () => {
    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    process.env.EXPO_PUBLIC_ADMOB_TEST_MODE = 'false';

    const service = new ExpoGoSafeAdsService(async () => true);
    const result = await service.showRewardedAd('tap_boost_30s');

    expect(result.rewarded).toBe(false);
    expect(result.errorCode).toBe('misconfigured_production');
  });

  it('enforces engine idempotency against duplicate rewardId replay across all placements', () => {
    const now = 1_700_000_000_000;
    let state = createInitialGameState(42, now);
    state = {
      ...state,
      profile: {
        ...state.profile,
        balance: '1000000.00',
      },
    };
    const bought = buyBusiness(state, 'coffee_chain', undefined, now);
    expect(bought.ok).toBe(true);
    state = bought.state;
    const bizId = state.businesses[0]!.id;
    const started = startBusinessUpgrade(state, bizId, now);
    expect(started.ok).toBe(true);
    state = started.state;

    const tapRes1 = activateTapAdBoost(state, 'reward-dup-tap', now);
    expect(tapRes1.ok).toBe(true);
    const tapRes2 = activateTapAdBoost(tapRes1.state, 'reward-dup-tap', now + 500_000);
    expect(tapRes2.ok).toBe(false);

    const incRes1 = activateBusinessIncomeAdBoost(tapRes1.state, 'reward-dup-inc', now);
    expect(incRes1.ok).toBe(true);
    const incRes2 = activateBusinessIncomeAdBoost(incRes1.state, 'reward-dup-inc', now + 1000);
    expect(incRes2.ok).toBe(false);

    const spdRes1 = speedUpBusinessUpgrade(incRes1.state, bizId, 'reward-dup-spd', now + 1000);
    expect(spdRes1.ok).toBe(true);
    const spdRes2 = speedUpBusinessUpgrade(spdRes1.state, bizId, 'reward-dup-spd', now + 2000);
    expect(spdRes2.ok).toBe(false);

    const offRes1 = claimOfflineAdDouble(spdRes1.state, '500.00', 'reward-dup-off', now + 2000);
    expect(offRes1.ok).toBe(true);
    const offRes2 = claimOfflineAdDouble(offRes1.state, '500.00', 'reward-dup-off', now + 3000);
    expect(offRes2.ok).toBe(false);
  });
});
