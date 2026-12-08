import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform, TurboModuleRegistry } from 'react-native';

import {
  readRuntimeAdEnv,
  resolveRuntimeAdConfig,
  type UmpDebugGeographyName,
} from '@/config/ads';

export type AdConsentStatusValue = 'UNKNOWN' | 'REQUIRED' | 'NOT_REQUIRED' | 'OBTAINED';

export interface AdConsentSnapshot {
  readonly status: AdConsentStatusValue;
  readonly canRequestAds: boolean;
  readonly privacyOptionsRequired: boolean;
  readonly isConsentFormAvailable: boolean;
  readonly initialized: boolean;
  readonly failed: boolean;
}

export interface PrivacyOptionsFormResult {
  readonly outcome: 'updated' | 'not_required' | 'unavailable' | 'error';
  readonly snapshot: AdConsentSnapshot;
}

export interface NativeConsentInfo {
  readonly status: string;
  readonly canRequestAds: boolean;
  readonly privacyOptionsRequirementStatus: string;
  readonly isConsentFormAvailable: boolean;
}

export interface NativeConsentApi {
  readonly requestInfoUpdate: (options?: {
    readonly debugGeography?: number;
    readonly tagForUnderAgeOfConsent?: boolean;
    readonly testDeviceIdentifiers?: string[];
  }) => Promise<NativeConsentInfo>;
  readonly loadAndShowConsentFormIfRequired: () => Promise<NativeConsentInfo>;
  readonly getConsentInfo: () => Promise<NativeConsentInfo>;
  readonly showPrivacyOptionsForm: () => Promise<NativeConsentInfo>;
}

const CONSENT_TIMEOUT_MS = 12_000;
const REFRESH_THROTTLE_MS = 30_000;

const INITIAL_CONSENT_SNAPSHOT: AdConsentSnapshot = {
  status: 'UNKNOWN',
  canRequestAds: false,
  privacyOptionsRequired: false,
  isConsentFormAvailable: false,
  initialized: false,
  failed: false,
};

let consentSnapshot: AdConsentSnapshot = INITIAL_CONSENT_SNAPSHOT;
let inFlightConsentPromise: Promise<AdConsentSnapshot> | null = null;
let lastAttemptAtMs = 0;
let injectedConsentApi: NativeConsentApi | null | undefined;
const subscribers = new Set<(snapshot: AdConsentSnapshot) => void>();

function emitSnapshot(next: AdConsentSnapshot): AdConsentSnapshot {
  consentSnapshot = next;
  for (const listener of subscribers) {
    try {
      listener(next);
    } catch {
      // Never let a UI subscriber error break the consent pipeline.
    }
  }
  return next;
}

function normalizeConsentStatus(raw?: string): AdConsentStatusValue {
  if (
    raw === 'REQUIRED' ||
    raw === 'NOT_REQUIRED' ||
    raw === 'OBTAINED' ||
    raw === 'UNKNOWN'
  ) {
    return raw;
  }
  return 'UNKNOWN';
}

function mapDebugGeographyCode(name: UmpDebugGeographyName): number | undefined {
  switch (name) {
    case 'EEA':
      return 1;
    case 'REGULATED_US_STATE':
      return 3;
    case 'OTHER':
      return 4;
    default:
      return undefined;
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('ump_timeout'));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function getNativeConsentApi(): NativeConsentApi | null {
  if (injectedConsentApi !== undefined) {
    return injectedConsentApi;
  }
  if (Constants?.executionEnvironment === ExecutionEnvironment.StoreClient) {
    // Running inside Expo Go — native UMP consent module is absent.
    return null;
  }
  try {
    const hasNative = Boolean(TurboModuleRegistry?.get?.('RNGoogleMobileAdsConsentModule'));
    if (!hasNative) {
      return null;
    }
    // Lazy-load only after verifying native TurboModule exists.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-google-mobile-ads') as { AdsConsent?: NativeConsentApi };
    return mod?.AdsConsent ?? null;
  } catch {
    return null;
  }
}

function snapshotFromNativeInfo(info: NativeConsentInfo, failed = false): AdConsentSnapshot {
  return {
    status: normalizeConsentStatus(info.status),
    canRequestAds: Boolean(info.canRequestAds),
    privacyOptionsRequired: info.privacyOptionsRequirementStatus === 'REQUIRED',
    isConsentFormAvailable: Boolean(info.isConsentFormAvailable),
    initialized: true,
    failed,
  };
}

export function getAdConsentSnapshot(): AdConsentSnapshot {
  return consentSnapshot;
}

export function subscribeAdConsent(
  listener: (snapshot: AdConsentSnapshot) => void,
): () => void {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

/**
 * Runs Google UMP `requestInfoUpdate` + `loadAndShowConsentFormIfRequired` before any ads
 * are initialized or requested. Coalesces concurrent calls and fails safely if offline.
 */
export async function gatherAdConsent(): Promise<AdConsentSnapshot> {
  if (inFlightConsentPromise) {
    return inFlightConsentPromise;
  }

  lastAttemptAtMs = Date.now();

  inFlightConsentPromise = (async () => {
    const consentApi = getNativeConsentApi();
    if (!consentApi) {
      // Expo Go, web, or environment without native UMP SDK: allow non-native dev flows cleanly.
      return emitSnapshot({
        status: 'NOT_REQUIRED',
        canRequestAds: true,
        privacyOptionsRequired: false,
        isConsentFormAvailable: false,
        initialized: true,
        failed: false,
      });
    }

    const platform = Platform.OS === 'ios' ? 'ios' : 'android';
    const adConfig = resolveRuntimeAdConfig(readRuntimeAdEnv(), platform);

    const requestOptions: {
      tagForUnderAgeOfConsent: boolean;
      debugGeography?: number;
      testDeviceIdentifiers?: string[];
    } = {
      tagForUnderAgeOfConsent: false,
    };

    if (adConfig.isTestMode) {
      const geoCode = mapDebugGeographyCode(adConfig.umpDebugGeography);
      if (geoCode !== undefined) {
        requestOptions.debugGeography = geoCode;
      }
      if (adConfig.testDeviceIdentifiers.length > 0) {
        requestOptions.testDeviceIdentifiers = [...adConfig.testDeviceIdentifiers];
      }
    }

    try {
      await withTimeout(consentApi.requestInfoUpdate(requestOptions), CONSENT_TIMEOUT_MS);
      const info = await withTimeout(
        consentApi.loadAndShowConsentFormIfRequired(),
        CONSENT_TIMEOUT_MS,
      );
      return emitSnapshot(snapshotFromNativeInfo(info, false));
    } catch {
      try {
        const cached = await consentApi.getConsentInfo();
        const cachedSnapshot = snapshotFromNativeInfo(cached, !cached.canRequestAds);
        return emitSnapshot(cachedSnapshot);
      } catch {
        return emitSnapshot({
          ...consentSnapshot,
          canRequestAds: consentSnapshot.canRequestAds,
          initialized: true,
          failed: true,
        });
      }
    }
  })();

  try {
    return await inFlightConsentPromise;
  } finally {
    inFlightConsentPromise = null;
  }
}

/**
 * Re-checks UMP consent when recovering from an offline launch or missing consent,
 * throttled to avoid redundant UMP requests on rapid foreground switches.
 */
export async function refreshAdConsentIfNeeded(): Promise<AdConsentSnapshot> {
  if (consentSnapshot.initialized && consentSnapshot.canRequestAds && !consentSnapshot.failed) {
    return consentSnapshot;
  }
  if (inFlightConsentPromise) {
    return inFlightConsentPromise;
  }
  if (consentSnapshot.initialized && Date.now() - lastAttemptAtMs < REFRESH_THROTTLE_MS) {
    return consentSnapshot;
  }
  return gatherAdConsent();
}

/**
 * Presents Google UMP's regional privacy options form (GDPR / US states) from Profile settings.
 */
export async function showAdPrivacyOptionsForm(): Promise<PrivacyOptionsFormResult> {
  const consentApi = getNativeConsentApi();
  if (!consentApi) {
    return {
      outcome: 'unavailable',
      snapshot: consentSnapshot,
    };
  }

  let current = consentSnapshot;
  if (!current.initialized || current.failed) {
    current = await gatherAdConsent();
  }

  if (!current.privacyOptionsRequired) {
    try {
      const refreshed = await withTimeout(consentApi.getConsentInfo(), CONSENT_TIMEOUT_MS);
      current = emitSnapshot(snapshotFromNativeInfo(refreshed, false));
    } catch {
      // Keep current snapshot.
    }
  }

  if (!current.privacyOptionsRequired) {
    return {
      outcome: 'not_required',
      snapshot: current,
    };
  }

  try {
    const updatedInfo = await consentApi.showPrivacyOptionsForm();
    const updatedSnapshot = emitSnapshot(snapshotFromNativeInfo(updatedInfo, false));
    return {
      outcome: 'updated',
      snapshot: updatedSnapshot,
    };
  } catch {
    return {
      outcome: 'error',
      snapshot: consentSnapshot,
    };
  }
}

/**
 * Testing hooks (unused in production code paths).
 */
export function setNativeConsentApiForTests(api: NativeConsentApi | null | undefined): void {
  injectedConsentApi = api;
}

export function resetAdConsentStateForTests(): void {
  consentSnapshot = INITIAL_CONSENT_SNAPSHOT;
  inFlightConsentPromise = null;
  lastAttemptAtMs = 0;
  injectedConsentApi = undefined;
  subscribers.clear();
}
