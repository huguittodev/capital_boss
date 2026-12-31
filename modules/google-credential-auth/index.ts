import { requireOptionalNativeModule } from 'expo-modules-core';

export interface NativeGoogleCredentialResult {
  readonly ok: boolean;
  readonly idToken?: string;
  readonly code?: string;
  readonly message?: string;
}

export interface CapitalBossGoogleAuthNativeModule {
  isAvailable(): boolean;
  signInAsync(webClientId: string, hashedNonce: string): Promise<NativeGoogleCredentialResult>;
  signOutAsync(): Promise<void>;
}

export function getOptionalGoogleCredentialAuthModule(): CapitalBossGoogleAuthNativeModule | null {
  try {
    return (
      requireOptionalNativeModule<CapitalBossGoogleAuthNativeModule>('CapitalBossGoogleAuth') ??
      null
    );
  } catch {
    return null;
  }
}
