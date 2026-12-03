export type AnalyticsEvent =
  | { readonly name: 'app_opened'; readonly params?: { readonly language: string } }
  | { readonly name: 'business_purchased'; readonly params: { readonly sectorId: string } }
  | { readonly name: 'business_upgraded'; readonly params: { readonly sectorId: string; readonly level: number } }
  | { readonly name: 'offline_income_claimed'; readonly params: { readonly elapsedSeconds: number; readonly boosted: boolean } }
  | { readonly name: 'rewarded_ad_completed'; readonly params: { readonly placement: string } };

export interface AnalyticsService {
  track(event: AnalyticsEvent): void;
}

/**
 * Development / Phase 0-1 no-op implementation.
 * Firebase Analytics + Sentry integration replaces this in Phase 2.
 */
export class NoopAnalyticsService implements AnalyticsService {
  track(_event: AnalyticsEvent): void {
    // Intentionally silent in Phase 0-1 local builds.
  }
}
