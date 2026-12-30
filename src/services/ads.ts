import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform, TurboModuleRegistry } from 'react-native';

import {
  readRuntimeAdEnv,
  resolveRuntimeAdConfig,
  type AppEnvironment,
  type ResolvedRuntimeAdConfig,
} from '@/config/ads';
import {
  gatherAdConsent,
  getAdConsentSnapshot,
  refreshAdConsentIfNeeded,
  subscribeAdConsent,
  type AdConsentSnapshot,
} from '@/services/adConsent';
import { soundService } from '@/services/sound';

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
  | 'sdk_unavailable'
  | 'no_fill'
  | 'consent_required'
  | 'ad_in_progress'
  | 'misconfigured_production';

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

export interface NativeRewardedAdInstance {
  load: () => void;
  show: () => Promise<void>;
  addAdEventListener: (event: string, cb: (payload?: unknown) => void) => () => void;
  removeAllListeners?: () => void;
  destroy?: () => void;
}

export interface NativeGoogleMobileAdsModule {
  default?: () => {
    initialize: () => Promise<unknown>;
    setRequestConfiguration?: (cfg: Record<string, unknown>) => Promise<void>;
  };
  BannerAd?: React.ComponentType<{
    ref?: React.Ref<{ load?: () => void }>;
    unitId: string;
    size: string;
    onAdFailedToLoad?: (error?: unknown) => void;
    onAdLoaded?: () => void;
  }>;
  BannerAdSize?: {
    ANCHORED_ADAPTIVE_BANNER?: string;
    BANNER?: string;
  };
  RewardedAd: {
    createForAdRequest: (adUnitId: string) => NativeRewardedAdInstance;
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

export interface AdsLifecycleSnapshot {
  readonly consent: AdConsentSnapshot;
  readonly sdkInitialized: boolean;
  readonly canRequestAds: boolean;
  readonly isTestMode: boolean;
  readonly isMisconfiguredProduction: boolean;
  readonly appEnv: AppEnvironment;
}

const AD_LOAD_TIMEOUT_MS = 15_000;
const AD_PRESENTATION_TIMEOUT_MS = 180_000;

let cachedNativeAdsModule: NativeGoogleMobileAdsModule | null | undefined;
let sdkInitialized = false;
let sdkInitializeInFlight: Promise<boolean> | null = null;
let bootstrapInFlight: Promise<AdsLifecycleSnapshot> | null = null;
let consentSubscriptionAttached = false;
const lifecycleSubscribers = new Set<(snapshot: AdsLifecycleSnapshot) => void>();

export function getResolvedRuntimeAdConfig(): ResolvedRuntimeAdConfig {
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  return resolveRuntimeAdConfig(readRuntimeAdEnv(), platform);
}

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

export function getAdsLifecycleSnapshot(): AdsLifecycleSnapshot {
  const consent = getAdConsentSnapshot();
  const cfg = getResolvedRuntimeAdConfig();
  return {
    consent,
    sdkInitialized,
    canRequestAds: consent.canRequestAds && !cfg.isMisconfiguredProduction,
    isTestMode: cfg.isTestMode,
    isMisconfiguredProduction: cfg.isMisconfiguredProduction,
    appEnv: cfg.appEnv,
  };
}

function emitLifecycle(): AdsLifecycleSnapshot {
  const snapshot = getAdsLifecycleSnapshot();
  for (const listener of lifecycleSubscribers) {
    try {
      listener(snapshot);
    } catch {
      // Isolate subscriber errors.
    }
  }
  return snapshot;
}

export function subscribeAdsLifecycle(
  listener: (snapshot: AdsLifecycleSnapshot) => void,
): () => void {
  lifecycleSubscribers.add(listener);
  return () => {
    lifecycleSubscribers.delete(listener);
  };
}

function ensureConsentSubscription(): void {
  if (consentSubscriptionAttached) {
    return;
  }
  consentSubscriptionAttached = true;
  subscribeAdConsent((nextConsent) => {
    emitLifecycle();
    if (nextConsent.canRequestAds && !sdkInitialized) {
      void ensureMobileAdsSdkInitialized();
    }
  });
}

async function ensureMobileAdsSdkInitialized(): Promise<boolean> {
  if (sdkInitialized) {
    return true;
  }
  if (sdkInitializeInFlight) {
    return sdkInitializeInFlight;
  }

  const consent = getAdConsentSnapshot();
  const cfg = getResolvedRuntimeAdConfig();
  if (!consent.canRequestAds || cfg.isMisconfiguredProduction) {
    return false;
  }

  const mod = getNativeAdsModule();
  const mobileAdsFactory = mod?.default;
  if (!mobileAdsFactory) {
    return false;
  }

  sdkInitializeInFlight = (async () => {
    try {
      const mobileAdsInstance = mobileAdsFactory();
      if (typeof mobileAdsInstance?.setRequestConfiguration === 'function') {
        const requestCfg: Record<string, unknown> = {
          maxAdContentRating: 'T',
          tagForChildDirectedTreatment: false,
          tagForUnderAgeOfConsent: false,
        };
        if (cfg.isTestMode && cfg.testDeviceIdentifiers.length > 0) {
          requestCfg.testDeviceIdentifiers = [...cfg.testDeviceIdentifiers];
        }
        await mobileAdsInstance.setRequestConfiguration(requestCfg).catch(() => undefined);
      }

      await mobileAdsInstance.initialize();
      sdkInitialized = true;
      emitLifecycle();
      return true;
    } catch {
      sdkInitialized = false;
      emitLifecycle();
      return false;
    } finally {
      sdkInitializeInFlight = null;
    }
  })();

  return sdkInitializeInFlight;
}

/**
 * Bootstraps UMP user consent first and only initializes the Google Mobile Ads SDK
 * once consent permits requesting ads and environment configuration is valid.
 */
export async function bootstrapAdsAndConsent(): Promise<AdsLifecycleSnapshot> {
  if (bootstrapInFlight) {
    return bootstrapInFlight;
  }

  ensureConsentSubscription();

  bootstrapInFlight = (async () => {
    await gatherAdConsent();
    await ensureMobileAdsSdkInitialized();
    return emitLifecycle();
  })();

  try {
    return await bootstrapInFlight;
  } finally {
    bootstrapInFlight = null;
  }
}

/**
 * Re-validates consent (when previously failed or required) and initializes the SDK if unlocked.
 */
export async function refreshAdsIfNeeded(): Promise<AdsLifecycleSnapshot> {
  ensureConsentSubscription();
  await refreshAdConsentIfNeeded();
  await ensureMobileAdsSdkInitialized();
  return emitLifecycle();
}

export async function initializeMobileAds(): Promise<void> {
  await bootstrapAdsAndConsent();
}

export function whenMobileAdsInitialized(): Promise<void> {
  return bootstrapAdsAndConsent().then(() => undefined);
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
  return getResolvedRuntimeAdConfig().rewardedUnitId;
}

export function getBannerAdUnitId(): string {
  return getResolvedRuntimeAdConfig().bannerUnitId;
}

function isNoFillError(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') {
    return false;
  }
  const maybeRecord = payload as { code?: unknown; message?: unknown };
  const codeText = typeof maybeRecord.code === 'string' ? maybeRecord.code : '';
  const messageText = typeof maybeRecord.message === 'string' ? maybeRecord.message : '';
  const combined = `${codeText} ${messageText}`.toLowerCase();
  return (
    combined.includes('no-fill') ||
    combined.includes('no fill') ||
    combined.includes('error_code_no_fill') ||
    combined.includes('no ad to show')
  );
}

function isValidEarnedRewardPayload(payload: unknown): boolean {
  if (payload === undefined || payload === null) {
    return true;
  }
  if (typeof payload !== 'object') {
    return false;
  }
  const record = payload as { amount?: unknown };
  if (record.amount === undefined) {
    return true;
  }
  const numericAmount = Number(record.amount);
  return Number.isFinite(numericAmount) && numericAmount > 0;
}

/**
 * Production-safe AdMob wrapper with strict fail-closed verification:
 * - Single-flight presentation guard prevents concurrent rewarded requests/races.
 * - Requires valid production configuration (never falls back to test units in production).
 * - Requires UMP consent clearance before loading/requesting ads.
 * - Requires verified online connectivity both before loading and before granting rewards.
 * - Requires native AdMob LOADED + EARNED_REWARD + CLOSED handshake in production.
 * - Releases native listeners and ad instances unconditionally on finish/error/timeout.
 */
export class ExpoGoSafeAdsService implements AdsService {
  private rewardSeq = 1;
  private activePresentation: RewardedAdPlacement | null = null;
  private readonly checkConnectivity: () => Promise<boolean>;

  constructor(checkConnectivity: () => Promise<boolean> = verifyInternetConnectivity) {
    this.checkConnectivity = checkConnectivity;
  }

  private createRewardId(placement: RewardedAdPlacement): string {
    const seq = this.rewardSeq;
    this.rewardSeq += 1;
    const entropy = Math.random().toString(36).slice(2, 8);
    return `ad-${placement}-${Date.now()}-${seq}-${entropy}`;
  }

  async isRewardedAdReady(_placement: RewardedAdPlacement): Promise<boolean> {
    if (this.activePresentation !== null) {
      return false;
    }
    const cfg = getResolvedRuntimeAdConfig();
    if (cfg.isMisconfiguredProduction) {
      return false;
    }
    const online = await this.checkConnectivity();
    if (!online) {
      return false;
    }
    const lifecycle = await refreshAdsIfNeeded();
    return lifecycle.canRequestAds;
  }

  async showRewardedAd(placement: RewardedAdPlacement): Promise<RewardedAdResult> {
    const rewardId = this.createRewardId(placement);

    if (this.activePresentation !== null) {
      return {
        rewarded: false,
        rewardId,
        placement,
        errorCode: 'ad_in_progress',
      };
    }

    this.activePresentation = placement;

    try {
      const adCfg = getResolvedRuntimeAdConfig();
      if (adCfg.isMisconfiguredProduction || !adCfg.rewardedUnitId) {
        return {
          rewarded: false,
          rewardId,
          placement,
          errorCode: 'misconfigured_production',
        };
      }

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

      // 2. Ensure UMP consent and SDK readiness before making an ad request.
      const lifecycle = await refreshAdsIfNeeded();
      if (!lifecycle.canRequestAds) {
        return {
          rewarded: false,
          rewardId,
          placement,
          errorCode: 'consent_required',
        };
      }

      const nativeAds = getNativeAdsModule();

      if (!nativeAds) {
        // Production binaries or non-test builds without the native AdMob SDK fail closed.
        const isDevRuntime = typeof __DEV__ !== 'undefined' && __DEV__;
        if (!isDevRuntime || !adCfg.isTestMode) {
          return {
            rewarded: false,
            rewardId,
            placement,
            errorCode: 'sdk_unavailable',
          };
        }

        // Expo Go dev-only preview delay + post-watch connectivity check.
        soundService.suspendForAd();
        try {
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
        } finally {
          soundService.resumeAfterAd();
        }
      }

      return await new Promise<RewardedAdResult>((resolve) => {
        let ad: NativeRewardedAdInstance;
        try {
          ad = nativeAds.RewardedAd.createForAdRequest(adCfg.rewardedUnitId);
        } catch {
          resolve({
            rewarded: false,
            rewardId,
            placement,
            errorCode: 'sdk_unavailable',
          });
          return;
        }

        let loaded = false;
        let earned = false;
        let settled = false;
        let audioSuspended = false;
        const unsubs: (() => void)[] = [];
        let loadTimeoutHandle: ReturnType<typeof setTimeout> | null = null;
        let presentationTimeoutHandle: ReturnType<typeof setTimeout> | null = null;

        const releaseAdAudio = () => {
          if (audioSuspended) {
            audioSuspended = false;
            soundService.resumeAfterAd();
          }
        };

        const cleanup = () => {
          releaseAdAudio();
          if (loadTimeoutHandle !== null) {
            clearTimeout(loadTimeoutHandle);
            loadTimeoutHandle = null;
          }
          if (presentationTimeoutHandle !== null) {
            clearTimeout(presentationTimeoutHandle);
            presentationTimeoutHandle = null;
          }
          for (const unsub of unsubs) {
            try {
              unsub();
            } catch {
              // Ignore listener unsubscribe failures during teardown.
            }
          }
          unsubs.length = 0;
          try {
            ad.removeAllListeners?.();
          } catch {
            // Best-effort cleanup.
          }
          try {
            ad.destroy?.();
          } catch {
            // Best-effort native release.
          }
        };

        const finish = (result: RewardedAdResult) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(result);
        };

        loadTimeoutHandle = setTimeout(() => {
          finish({ rewarded: false, rewardId, placement, errorCode: 'ad_timeout' });
        }, AD_LOAD_TIMEOUT_MS);

        unsubs.push(
          ad.addAdEventListener(nativeAds.RewardedAdEventType.LOADED, () => {
            loaded = true;
            if (loadTimeoutHandle !== null) {
              clearTimeout(loadTimeoutHandle);
              loadTimeoutHandle = null;
            }
            presentationTimeoutHandle = setTimeout(() => {
              finish({ rewarded: false, rewardId, placement, errorCode: 'ad_timeout' });
            }, AD_PRESENTATION_TIMEOUT_MS);

            if (!audioSuspended) {
              audioSuspended = true;
              soundService.suspendForAd();
            }
            void ad.show().catch(() => {
              finish({ rewarded: false, rewardId, placement, errorCode: 'ad_not_ready' });
            });
          }),
        );

        unsubs.push(
          ad.addAdEventListener(nativeAds.RewardedAdEventType.EARNED_REWARD, (payload) => {
            if (isValidEarnedRewardPayload(payload)) {
              earned = true;
            }
          }),
        );

        unsubs.push(
          ad.addAdEventListener(nativeAds.AdEventType.CLOSED, () => {
            releaseAdAudio();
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
          ad.addAdEventListener(nativeAds.AdEventType.ERROR, (errorPayload) => {
            const noFill = isNoFillError(errorPayload);
            void this.checkConnectivity().then((onlineNow) => {
              if (!onlineNow) {
                finish({
                  rewarded: false,
                  rewardId,
                  placement,
                  errorCode: 'offline_no_internet',
                });
                return;
              }
              finish({
                rewarded: false,
                rewardId,
                placement,
                errorCode: noFill ? 'no_fill' : 'network_error',
              });
            });
          }),
        );

        try {
          ad.load();
        } catch {
          finish({ rewarded: false, rewardId, placement, errorCode: 'ad_not_ready' });
        }
      });
    } finally {
      this.activePresentation = null;
    }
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

/**
 * Testing hooks (unused in production code paths).
 */
export function setNativeAdsModuleForTests(mod: NativeGoogleMobileAdsModule | null | undefined): void {
  cachedNativeAdsModule = mod;
}

export function resetAdsServiceStateForTests(): void {
  cachedNativeAdsModule = undefined;
  sdkInitialized = false;
  sdkInitializeInFlight = null;
  bootstrapInFlight = null;
  consentSubscriptionAttached = false;
  lifecycleSubscribers.clear();
}

export const adsService: AdsService = new ExpoGoSafeAdsService();
