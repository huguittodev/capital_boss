import Constants from 'expo-constants';
import { Platform } from 'react-native';

import {
  FEEDBACK_CONFIG,
  resolveFeedbackEndpoint,
  type GoogleFormsFeedbackEndpoint,
} from '@/config/feedback';

export type FeedbackSource = 'auto_prompt' | 'profile';

export interface FeedbackSubmissionPayload {
  readonly rating: number;
  readonly message: string;
  readonly source: FeedbackSource;
  readonly language: string;
  readonly businessesCount: number;
  readonly tapLevel: number;
  readonly rankId: string;
  readonly appVersion?: string;
  readonly platform?: string;
}

export type FeedbackSubmitErrorCode = 'invalid_rating' | 'network_error' | 'timeout' | 'not_configured';

export type FeedbackSubmitResult =
  | {
      readonly ok: true;
      readonly delivery: 'google_forms' | 'local_dev_fallback';
    }
  | {
      readonly ok: false;
      readonly errorCode: FeedbackSubmitErrorCode;
    };

export interface FeedbackPromptEligibilityInput {
  readonly isHydrated: boolean;
  readonly tutorialCompleted: boolean;
  readonly feedbackSubmitted: boolean;
  readonly feedbackDismissedForever: boolean;
  readonly feedbackNextPromptAtMs: number;
  readonly activePlayMs: number;
  readonly businessesCount: number;
  readonly hasBlockingModal: boolean;
  readonly nowMs: number;
}

/**
 * Pure eligibility rule for the smart non-intrusive feedback pop-up.
 * Triggers at key progression moments once onboarding is done, no blocking modal/ad is open,
 * and the player has not already submitted, dismissed, or snoozed:
 *  - Standard milestone: >= 1 business AND >= 5 min of active play.
 *  - Fast-progression milestone: >= 2 businesses AND >= 2 min of active play.
 */
export function shouldAutoPromptFeedback(input: FeedbackPromptEligibilityInput): boolean {
  if (!input.isHydrated || !input.tutorialCompleted) {
    return false;
  }
  if (input.feedbackSubmitted || input.feedbackDismissedForever) {
    return false;
  }
  if (input.hasBlockingModal) {
    return false;
  }
  if (input.feedbackNextPromptAtMs > 0 && input.nowMs < input.feedbackNextPromptAtMs) {
    return false;
  }
  const reachedStandardMilestone =
    input.businessesCount >= FEEDBACK_CONFIG.MIN_BUSINESSES_FOR_PROMPT &&
    input.activePlayMs >= FEEDBACK_CONFIG.MIN_ACTIVE_PLAY_MS;
  const reachedFastMilestone =
    input.businessesCount >= FEEDBACK_CONFIG.FAST_MILESTONE_BUSINESSES &&
    input.activePlayMs >= FEEDBACK_CONFIG.FAST_MILESTONE_ACTIVE_PLAY_MS;
  return reachedStandardMilestone || reachedFastMilestone;
}

export function sanitizeFeedbackMessage(raw: string): string {
  return raw.trim().slice(0, FEEDBACK_CONFIG.MAX_MESSAGE_LENGTH);
}

export function buildAnonymousFeedbackMeta(payload: FeedbackSubmissionPayload): string {
  const version = payload.appVersion ?? Constants.expoConfig?.version ?? '1.0.1';
  const platform = payload.platform ?? Platform.OS;
  return [
    `v${version}`,
    platform,
    payload.language,
    `biz=${payload.businessesCount}`,
    `tapLv=${payload.tapLevel}`,
    `rank=${payload.rankId}`,
    `src=${payload.source}`,
  ].join(' | ');
}

export function buildGoogleFormsRequestBody(
  endpoint: GoogleFormsFeedbackEndpoint,
  payload: FeedbackSubmissionPayload,
): string {
  const params = new URLSearchParams();
  params.append(endpoint.ratingEntryKey, String(payload.rating));
  params.append(endpoint.messageEntryKey, sanitizeFeedbackMessage(payload.message));
  if (endpoint.metaEntryKey) {
    params.append(endpoint.metaEntryKey, buildAnonymousFeedbackMeta(payload));
  }
  return params.toString();
}

export type FetchLike = (
  input: string,
  init?: {
    readonly method?: string;
    readonly headers?: Record<string, string>;
    readonly body?: string;
    readonly signal?: AbortSignal;
  },
) => Promise<{ readonly ok: boolean; readonly status: number; readonly type?: string }>;

export interface FeedbackService {
  submit(payload: FeedbackSubmissionPayload): Promise<FeedbackSubmitResult>;
}

export class GoogleFormsFeedbackService implements FeedbackService {
  private readonly getEndpoint: () => GoogleFormsFeedbackEndpoint | null;
  private readonly fetchImpl: FetchLike;
  private readonly allowLocalDevFallback: boolean;

  constructor(options?: {
    readonly getEndpoint?: () => GoogleFormsFeedbackEndpoint | null;
    readonly fetchImpl?: FetchLike;
    readonly allowLocalDevFallback?: boolean;
  }) {
    this.getEndpoint = options?.getEndpoint ?? (() => resolveFeedbackEndpoint(process.env));
    this.fetchImpl = options?.fetchImpl ?? ((url, init) => fetch(url, init));
    this.allowLocalDevFallback = options?.allowLocalDevFallback ?? Boolean(typeof __DEV__ !== 'undefined' && __DEV__);
  }

  async submit(payload: FeedbackSubmissionPayload): Promise<FeedbackSubmitResult> {
    if (
      !Number.isInteger(payload.rating) ||
      payload.rating < FEEDBACK_CONFIG.MIN_RATING ||
      payload.rating > FEEDBACK_CONFIG.MAX_RATING
    ) {
      return { ok: false, errorCode: 'invalid_rating' };
    }

    const endpoint = this.getEndpoint();
    if (!endpoint) {
      if (this.allowLocalDevFallback) {
        return { ok: true, delivery: 'local_dev_fallback' };
      }
      return { ok: false, errorCode: 'not_configured' };
    }

    const body = buildGoogleFormsRequestBody(endpoint, payload);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller
      ? setTimeout(() => {
          controller.abort();
        }, FEEDBACK_CONFIG.REQUEST_TIMEOUT_MS)
      : null;

    try {
      const response = await this.fetchImpl(endpoint.actionUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body,
        signal: controller?.signal,
      });

      // Google Forms returns 200 OK on native Android/iOS (and opaque 0 on web when no-cors).
      if (response.ok || response.status === 0 || response.type === 'opaque') {
        return { ok: true, delivery: 'google_forms' };
      }

      return { ok: false, errorCode: 'network_error' };
    } catch (error) {
      const isAbort =
        error instanceof Error && (error.name === 'AbortError' || error.message.includes('abort'));
      return { ok: false, errorCode: isAbort ? 'timeout' : 'network_error' };
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }
  }
}

export const feedbackService: FeedbackService = new GoogleFormsFeedbackService();
