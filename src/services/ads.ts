import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform, TurboModuleRegistry } from 'react-native';

import { ADMOB_TEST_IDS } from '@/config/ads';

export type RewardedAdPlacement =
  | 'tap_boost_30s'
  | 'income_boost_30pct_4h'
  | 'upgrade_speedup'
  | 'offline_bonus_2x'
  | 'income_boost_2x'
  | 'construction_speedup'
  | 'emergency_capital_grant';

export type RewardedAdErrorCode =
  | 'offline_no_internet'
  | 'ad_not_ready'
  | 'user_dismissed'
  | 'network_error'
  | 'ad_timeout'
  | 'sdk_unavailable';

export interface RewardedAdResult {
  readonly rewarded: boolean;
  readonly rewardId: string;
  readonly placement: RewardedAdPlacement;
  readonly errorCode?: RewardedAdErrorCode;
}

export interface AdsService {
  isRewardedAdReady(placement: RewardedAdPlacement): Promise<boolean>;
  showRewardedAd(placement: RewardedAdPlacement): Promise<RewardedAdResult>;
}

export interface NativeGoogleMobileAdsModule {
  default?: () => {
    initialize: () => Promise<unknown>;
  };
  BannerAd?: React.ComponentType<{
    unitId: string;
    size: string;
    onAdFailedToLoad?: () => void;
  }>;
  BannerAdSize?: {
    ANCHORED_ADAPTIVE_BANNER?: string;
    BANNER?: string;
  };
  RewardedAd: {
    createForAdRequest: (adUnitId: string) => {
      load: () => void;
      show: () => Promise<void>;
      addAdEventListener: (event: string, cb: (payload?: unknown) => void) => () => void;
    };
  };
  RewardedAdEventType: {
    LOADED: string;
    EARNED_REWARD: string;
  };
  AdEventType: {
    CLOSED: string;
    ERROR: string;
  };
}

let cachedNativeAdsModule: NativeGoogleMobileAdsModule | null | undefined;
let adsInitializePromise: Promise<void> | null = null;

function isNativeAdSdkLinked(): boolean {
  if (Constants?.executionEnvironment === ExecutionEnvironment.StoreClient) {
    // Running inside Expo Go — native AdMob TurboModule is absent.
    return false;
  }
  try {
    return Boolean(TurboModuleRegistry?.get?.('RNGoogleMobileAdsModule'));
  } catch {
    return false;
  }
}

export function getNativeAdsModule(): NativeGoogleMobileAdsModule | null {
  if (cachedNativeAdsModule !== undefined) {
    return cachedNativeAdsModule;
  }
  if (!isNativeAdSdkLinked()) {
    cachedNativeAdsModule = null;
    return null;
  }
  try {
    // Only loaded in Dev/Release builds where RNGoogleMobileAdsModule is linked natively.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-google-mobile-ads') as NativeGoogleMobileAdsModule;
    cachedNativeAdsModule = mod?.RewardedAd ? mod : null;
  } catch {
    cachedNativeAdsModule = null;
  }
  return cachedNativeAdsModule;
}

export function getNativeBannerModule(): NativeGoogleMobileAdsModule | null {
  const mod = getNativeAdsModule();
  return mod?.BannerAd ? mod : null;
}

export async function initializeMobileAds(): Promise<void> {
  if (adsInitializePromise) {
    return adsInitializePromise;
  }
  const mod = getNativeAdsModule();
  const initializer = mod?.default;
  if (!initializer) {
    const resolved = Promise.resolve();
    adsInitializePromise = resolved;
    return resolved;
  }
  try {
    const initPromise = initializer()
      .initialize()
      .then(
        () => undefined,
        () => undefined,
      );
    adsInitializePromise = initPromise;
    return initPromise;
  } catch {
    const resolved = Promise.resolve();
    adsInitializePromise = resolved;
    return resolved;
  }
}

export function whenMobileAdsInitialized(): Promise<void> {
  return initializeMobileAds();
}

async function probeEndpoint(url: string, timeoutMs: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    return response.status === 204 || response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies real internet connectivity before and after rewarded ad playback.
 * Fails closed on network loss, airplane mode, DNS failure, or timeout so players
 * cannot turn off connectivity to claim rewards without watching an ad.
 */
export async function verifyInternetConnectivity(timeoutMs = 3500): Promise<boolean> {
  if (await probeEndpoint('https://clients3.google.com/generate_204', timeoutMs)) {
    return true;
  }
  return probeEndpoint('https://1.1.1.1/cdn-cgi/trace', timeoutMs);
}

export function getRewardedAdUnitId(): string {
  if (Platform.OS === 'ios') {
    return process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED || ADMOB_TEST_IDS.IOS_REWARDED;
  }
  return process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARDED || ADMOB_TEST_IDS.ANDROID_REWARDED;
}

export function getBannerAdUnitId(): string {
  if (Platform.OS === 'ios') {
    return process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER || ADMOB_TEST_IDS.IOS_BANNER;
  }
  return process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER || ADMOB_TEST_IDS.ANDROID_BANNER;
}

const AD_LOAD_TIMEOUT_MS = 15_000;

/**
 * Production-safe AdMob wrapper with strict fail-closed anti-cheat verification:
 * - Requires verified online connectivity both before loading and before granting rewards.
 * - Requires native AdMob LOADED + EARNED_REWARD + CLOSED handshake in production.
 * - Expo Go fallback is restricted strictly to `__DEV__` development testing and still requires internet.
 */
export class ExpoGoSafeAdsService implements AdsService {
  private rewardSeq = 1;
  private readonly checkConnectivity: () => Promise<boolean>;

  constructor(checkConnectivity: () => Promise<boolean> = verifyInternetConnectivity) {
    this.checkConnectivity = checkConnectivity;
  }

  private createRewardId(placement: RewardedAdPlacement): string {
    const seq = this.rewardSeq;
    this.rewardSeq += 1;
    return `ad-${placement}-${Date.now()}-${seq}`;
  }

  async isRewardedAdReady(_placement: RewardedAdPlacement): Promise<boolean> {
    return this.checkConnectivity();
  }

  async showRewardedAd(placement: RewardedAdPlacement): Promise<RewardedAdResult> {
    const rewardId = this.createRewardId(placement);

    // 1. Pre-flight internet verification — fail closed when offline / airplane mode.
    const onlineBefore = await this.checkConnectivity();
    if (!onlineBefore) {
      return {
        rewarded: false,
        rewardId,
        placement,
        errorCode: 'offline_no_internet',
      };
    }

    const nativeAds = getNativeAdsModule();

    if (!nativeAds) {
      // Production binaries without the native AdMob SDK MUST fail closed cleanly.
      const isDevRuntime = typeof __DEV__ !== 'undefined' && __DEV__;
      if (!isDevRuntime) {
        return {
          rewarded: false,
          rewardId,
          placement,
          errorCode: 'sdk_unavailable',
        };
      }

      // Expo Go dev-only preview delay + post-watch connectivity check.
      await new Promise<void>((resolve) => setTimeout(resolve, 1200));
      const onlineAfter = await this.checkConnectivity();
      if (!onlineAfter) {
        return {
          rewarded: false,
          rewardId,
          placement,
          errorCode: 'offline_no_internet',
        };
      }

      return {
        rewarded: true,
        rewardId,
        placement,
      };
    }

    return new Promise<RewardedAdResult>((resolve) => {
      const ad = nativeAds.RewardedAd.createForAdRequest(getRewardedAdUnitId());
      let loaded = false;
      let earned = false;
      let settled = false;
      const unsubs: (() => void)[] = [];
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

      const cleanup = () => {
        if (timeoutHandle !== null) {
          clearTimeout(timeoutHandle);
          timeoutHandle = null;
        }
        for (const unsub of unsubs) {
          unsub();
        }
      };

      const finish = (result: RewardedAdResult) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };

      timeoutHandle = setTimeout(() => {
        finish({ rewarded: false, rewardId, placement, errorCode: 'ad_timeout' });
      }, AD_LOAD_TIMEOUT_MS);

      unsubs.push(
        ad.addAdEventListener(nativeAds.RewardedAdEventType.LOADED, () => {
          loaded = true;
          if (timeoutHandle !== null) {
            clearTimeout(timeoutHandle);
            timeoutHandle = null;
          }
          void ad.show().catch(() => {
            finish({ rewarded: false, rewardId, placement, errorCode: 'ad_not_ready' });
          });
        }),
      );
      unsubs.push(
        ad.addAdEventListener(nativeAds.RewardedAdEventType.EARNED_REWARD, () => {
          earned = true;
        }),
      );
      unsubs.push(
        ad.addAdEventListener(nativeAds.AdEventType.CLOSED, () => {
          if (!loaded || !earned) {
            finish({ rewarded: false, rewardId, placement, errorCode: 'user_dismissed' });
            return;
          }
          void this.checkConnectivity().then((onlineAfter) => {
            if (!onlineAfter) {
              finish({ rewarded: false, rewardId, placement, errorCode: 'offline_no_internet' });
              return;
            }
            finish({ rewarded: true, rewardId, placement });
          });
        }),
      );
      unsubs.push(
        ad.addAdEventListener(nativeAds.AdEventType.ERROR, () => {
          void this.checkConnectivity().then((onlineNow) => {
            finish({
              rewarded: false,
              rewardId,
              placement,
              errorCode: onlineNow ? 'network_error' : 'offline_no_internet',
            });
          });
        }),
      );

      ad.load();
    });
  }
}

export class NoopAdsService implements AdsService {
  async isRewardedAdReady(_placement: RewardedAdPlacement): Promise<boolean> {
    return false;
  }

  async showRewardedAd(placement: RewardedAdPlacement): Promise<RewardedAdResult> {
    return {
      rewarded: false,
      rewardId: `noop-${placement}-${Date.now()}`,
      placement,
      errorCode: 'ad_not_ready',
    };
  }
}

export const adsService: AdsService = new ExpoGoSafeAdsService();
