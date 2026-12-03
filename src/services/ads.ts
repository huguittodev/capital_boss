export type RewardedAdPlacement =
  | 'income_boost_2x'
  | 'offline_bonus_2x'
  | 'construction_speedup'
  | 'emergency_capital_grant';

export interface RewardedAdResult {
  readonly rewarded: boolean;
  readonly rewardId: string;
  readonly placement: RewardedAdPlacement;
  readonly errorCode?: 'ad_not_ready' | 'user_dismissed' | 'network_error';
}

export interface AdsService {
  isRewardedAdReady(placement: RewardedAdPlacement): Promise<boolean>;
  showRewardedAd(placement: RewardedAdPlacement): Promise<RewardedAdResult>;
}

/**
 * Development / Phase 0-1 no-op implementation.
 * Real Google AdMob adapter (with test ad unit IDs & UMP consent) replaces this in Phase 2.
 */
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
