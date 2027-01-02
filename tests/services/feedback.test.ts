import { FEEDBACK_CONFIG, resolveFeedbackEndpoint } from '@/config/feedback';
import {
  buildAnonymousFeedbackMeta,
  buildGoogleFormsRequestBody,
  GoogleFormsFeedbackService,
  sanitizeFeedbackMessage,
  shouldAutoPromptFeedback,
  type FeedbackSubmissionPayload,
} from '@/services/feedback';

const SAMPLE_PAYLOAD: FeedbackSubmissionPayload = {
  rating: 5,
  message: 'Love the dark Obsidian cards! Would love a space sector next.',
  source: 'auto_prompt',
  language: 'es',
  businessesCount: 2,
  tapLevel: 4,
  rankId: 'entrepreneur',
  appVersion: '1.0.1',
  platform: 'android',
};

describe('Feedback config, trigger eligibility, and Google Forms service', () => {
  describe('resolveFeedbackEndpoint', () => {
    it('returns null when required environment variables are missing or invalid', () => {
      expect(resolveFeedbackEndpoint({})).toBeNull();
      expect(
        resolveFeedbackEndpoint({
          EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL: 'https://evil.example.com/steal',
          EXPO_PUBLIC_FEEDBACK_ENTRY_RATING: 'entry.123',
          EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE: 'entry.456',
        }),
      ).toBeNull();
      expect(
        resolveFeedbackEndpoint({
          EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL: 'https://docs.google.com/forms/d/e/abc/formResponse',
          EXPO_PUBLIC_FEEDBACK_ENTRY_RATING: 'not-valid',
          EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE: 'entry.456',
        }),
      ).toBeNull();
    });

    it('normalizes viewform links to formResponse and accepts raw numeric entry IDs', () => {
      const endpoint = resolveFeedbackEndpoint({
        EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL:
          'https://docs.google.com/forms/d/e/1FAIpQLTest/viewform?usp=sf_link',
        EXPO_PUBLIC_FEEDBACK_ENTRY_RATING: '111111',
        EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE: 'entry.222222',
        EXPO_PUBLIC_FEEDBACK_ENTRY_META: '333333',
      });

      expect(endpoint).toEqual({
        actionUrl: 'https://docs.google.com/forms/d/e/1FAIpQLTest/formResponse',
        ratingEntryKey: 'entry.111111',
        messageEntryKey: 'entry.222222',
        metaEntryKey: 'entry.333333',
      });
    });

    it('uses literal process.env.EXPO_PUBLIC_FEEDBACK_* accesses for Expo/Metro release inlining', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs') as { readFileSync: (p: string, enc: string) => string };
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const path = require('path') as { resolve: (...s: string[]) => string };
      const src = fs.readFileSync(path.resolve(process.cwd(), 'src/config/feedback.ts'), 'utf8');

      expect(src).toContain('process.env.EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL');
      expect(src).toContain('process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_RATING');
      expect(src).toContain('process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE');
      expect(src).toContain('process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_META');

      const prevUrl = process.env.EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL;
      const prevRating = process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_RATING;
      const prevMsg = process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE;
      const prevMeta = process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_META;
      try {
        process.env.EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL =
          'https://docs.google.com/forms/d/e/1FAIpQLRuntime/formResponse';
        process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_RATING = 'entry.9001';
        process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE = 'entry.9002';
        process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_META = 'entry.9003';
        expect(resolveFeedbackEndpoint()).toEqual({
          actionUrl: 'https://docs.google.com/forms/d/e/1FAIpQLRuntime/formResponse',
          ratingEntryKey: 'entry.9001',
          messageEntryKey: 'entry.9002',
          metaEntryKey: 'entry.9003',
        });
      } finally {
        if (prevUrl === undefined) delete process.env.EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL;
        else process.env.EXPO_PUBLIC_FEEDBACK_FORM_ACTION_URL = prevUrl;
        if (prevRating === undefined) delete process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_RATING;
        else process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_RATING = prevRating;
        if (prevMsg === undefined) delete process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE;
        else process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_MESSAGE = prevMsg;
        if (prevMeta === undefined) delete process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_META;
        else process.env.EXPO_PUBLIC_FEEDBACK_ENTRY_META = prevMeta;
      }
    });
  });

  describe('shouldAutoPromptFeedback', () => {
    const baseEligible = {
      isHydrated: true,
      tutorialCompleted: true,
      feedbackSubmitted: false,
      feedbackDismissedForever: false,
      feedbackNextPromptAtMs: 0,
      activePlayMs: FEEDBACK_CONFIG.MIN_ACTIVE_PLAY_MS,
      businessesCount: 1,
      hasBlockingModal: false,
      nowMs: 1_770_000_000_000,
    };

    it('triggers only when all milestone and calm-state conditions are satisfied', () => {
      expect(shouldAutoPromptFeedback(baseEligible)).toBe(true);
      expect(shouldAutoPromptFeedback({ ...baseEligible, isHydrated: false })).toBe(false);
      expect(shouldAutoPromptFeedback({ ...baseEligible, tutorialCompleted: false })).toBe(false);
      expect(shouldAutoPromptFeedback({ ...baseEligible, businessesCount: 0 })).toBe(false);
      expect(
        shouldAutoPromptFeedback({
          ...baseEligible,
          activePlayMs: FEEDBACK_CONFIG.MIN_ACTIVE_PLAY_MS - 1,
        }),
      ).toBe(false);
      expect(shouldAutoPromptFeedback({ ...baseEligible, hasBlockingModal: true })).toBe(false);
      expect(shouldAutoPromptFeedback({ ...baseEligible, feedbackSubmitted: true })).toBe(false);
      expect(shouldAutoPromptFeedback({ ...baseEligible, feedbackDismissedForever: true })).toBe(
        false,
      );
    });

    it('also triggers on the fast-progression key moment (2+ businesses & 2+ min played)', () => {
      expect(
        shouldAutoPromptFeedback({
          ...baseEligible,
          businessesCount: 2,
          activePlayMs: FEEDBACK_CONFIG.FAST_MILESTONE_ACTIVE_PLAY_MS - 1,
        }),
      ).toBe(false);
      expect(
        shouldAutoPromptFeedback({
          ...baseEligible,
          businessesCount: 2,
          activePlayMs: FEEDBACK_CONFIG.FAST_MILESTONE_ACTIVE_PLAY_MS,
        }),
      ).toBe(true);
    });

    it('respects the 48-hour snooze window and becomes eligible once expired', () => {
      const snoozedUntil = baseEligible.nowMs + FEEDBACK_CONFIG.LATER_COOLDOWN_MS;
      expect(
        shouldAutoPromptFeedback({
          ...baseEligible,
          feedbackNextPromptAtMs: snoozedUntil,
        }),
      ).toBe(false);
      expect(
        shouldAutoPromptFeedback({
          ...baseEligible,
          feedbackNextPromptAtMs: snoozedUntil,
          nowMs: snoozedUntil,
        }),
      ).toBe(true);
    });
  });

  describe('GoogleFormsFeedbackService', () => {
    it('rejects out-of-range or non-integer ratings', async () => {
      const service = new GoogleFormsFeedbackService({
        getEndpoint: () => null,
        allowLocalDevFallback: true,
      });

      expect(await service.submit({ ...SAMPLE_PAYLOAD, rating: 0 })).toEqual({
        ok: false,
        errorCode: 'invalid_rating',
      });
      expect(await service.submit({ ...SAMPLE_PAYLOAD, rating: 6 })).toEqual({
        ok: false,
        errorCode: 'invalid_rating',
      });
      expect(await service.submit({ ...SAMPLE_PAYLOAD, rating: 3.5 })).toEqual({
        ok: false,
        errorCode: 'invalid_rating',
      });
    });

    it('submits URL-encoded form data with rating, sanitized message, and anonymous metadata', async () => {
      const endpoint = {
        actionUrl: 'https://docs.google.com/forms/d/e/1FAIpQLTest/formResponse',
        ratingEntryKey: 'entry.101',
        messageEntryKey: 'entry.202',
        metaEntryKey: 'entry.303',
      };
      const captured: { url: string; body: string; method?: string }[] = [];

      const service = new GoogleFormsFeedbackService({
        getEndpoint: () => endpoint,
        fetchImpl: async (url, init) => {
          captured.push({ url, body: init?.body ?? '', method: init?.method });
          return { ok: true, status: 200 };
        },
        allowLocalDevFallback: false,
      });

      const res = await service.submit(SAMPLE_PAYLOAD);
      expect(res).toEqual({ ok: true, delivery: 'google_forms' });
      expect(captured).toHaveLength(1);
      expect(captured[0]?.url).toBe(endpoint.actionUrl);
      expect(captured[0]?.method).toBe('POST');

      const expectedBody = buildGoogleFormsRequestBody(endpoint, SAMPLE_PAYLOAD);
      expect(captured[0]?.body).toBe(expectedBody);
      expect(buildAnonymousFeedbackMeta(SAMPLE_PAYLOAD)).toBe(
        'v1.0.1 | android | es | biz=2 | tapLv=4 | rank=entrepreneur | src=auto_prompt',
      );
      expect(sanitizeFeedbackMessage('  hello  ')).toBe('hello');
    });

    it('handles network failures cleanly and returns not_configured in production when unconfigured', async () => {
      const failingService = new GoogleFormsFeedbackService({
        getEndpoint: () => ({
          actionUrl: 'https://docs.google.com/forms/d/e/1FAIpQLTest/formResponse',
          ratingEntryKey: 'entry.101',
          messageEntryKey: 'entry.202',
          metaEntryKey: '',
        }),
        fetchImpl: async () => {
          throw new Error('Network request failed');
        },
        allowLocalDevFallback: false,
      });

      expect(await failingService.submit(SAMPLE_PAYLOAD)).toEqual({
        ok: false,
        errorCode: 'network_error',
      });

      const unconfiguredProd = new GoogleFormsFeedbackService({
        getEndpoint: () => null,
        allowLocalDevFallback: false,
      });
      expect(await unconfiguredProd.submit(SAMPLE_PAYLOAD)).toEqual({
        ok: false,
        errorCode: 'not_configured',
      });
    });
  });
});
