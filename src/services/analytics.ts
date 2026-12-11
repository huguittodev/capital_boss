export type AnalyticsEvent =
  | { readonly name: 'app_opened'; readonly params?: { readonly language: string } }
  | { readonly name: 'tutorial_completed'; readonly params: { readonly skipped: boolean } }
  | { readonly name: 'business_purchased'; readonly params: { readonly sectorId: string } }
  | {
      readonly name: 'business_upgrade_started';
      readonly params: { readonly sectorId: string; readonly targetLevel: number; readonly durationSeconds: number };
    }
  | { readonly name: 'business_upgraded'; readonly params: { readonly sectorId: string; readonly level: number } }
  | { readonly name: 'empire_rank_reached'; readonly params: { readonly rankId: string } }
  | { readonly name: 'offline_income_claimed'; readonly params: { readonly elapsedSeconds: number; readonly boosted: boolean } }
  | { readonly name: 'rewarded_ad_started'; readonly params: { readonly placement: string } }
  | { readonly name: 'rewarded_ad_completed'; readonly params: { readonly placement: string; readonly rewarded: boolean } }
  | { readonly name: 'daily_contract_claimed'; readonly params: { readonly templateId: string; readonly streakDays: number } }
  | { readonly name: 'daily_contract_completed'; readonly params: { readonly templateId: string; readonly difficulty: string } }
  | { readonly name: 'daily_contracts_card_opened'; readonly params: { readonly status: string; readonly claimableCount: number } }
  | { readonly name: 'daily_streak_claimed'; readonly params: { readonly streakDays: number } }
  | {
      readonly name: 'achievement_unlocked';
      readonly params: {
        readonly achievementId: string;
        readonly category?: string;
        readonly rarity?: string;
        readonly unlockedCardId?: string;
      };
    }
  | { readonly name: 'achievement_screen_opened' }
  | {
      readonly name: 'feedback_submitted';
      readonly params: { readonly rating: number; readonly length: number; readonly source: string };
    };

export interface RecordedAnalyticsEntry {
  readonly event: AnalyticsEvent;
  readonly timestampMs: number;
}

export interface AnalyticsService {
  track(event: AnalyticsEvent): void;
  getRecentEvents?(): readonly RecordedAnalyticsEntry[];
}

export class BufferedAnalyticsService implements AnalyticsService {
  private readonly events: RecordedAnalyticsEntry[] = [];

  track(event: AnalyticsEvent): void {
    this.events.push({ event, timestampMs: Date.now() });
    if (this.events.length > 200) {
      this.events.shift();
    }
  }

  getRecentEvents(): readonly RecordedAnalyticsEntry[] {
    return this.events;
  }
}

export class NoopAnalyticsService implements AnalyticsService {
  track(_event: AnalyticsEvent): void {
    // Intentionally silent in isolated tests.
  }
}

export const analyticsService: AnalyticsService = new BufferedAnalyticsService();
