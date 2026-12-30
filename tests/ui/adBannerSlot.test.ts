interface FsModule {
  readFileSync: (filePath: string, encoding: 'utf8') => string;
}

interface PathModule {
  resolve: (...segments: string[]) => string;
  join: (...segments: string[]) => string;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as FsModule;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as PathModule;

declare const __dirname: string;

const ROOT = path.resolve(__dirname, '..', '..');

jest.mock('@/components/icons', () => ({
  Tv: () => null,
}));

jest.mock('@/stores/useGameStore', () => ({
  useGameStore: jest.fn(() => undefined),
}));

jest.mock('@/services/ads', () => ({
  bootstrapAdsAndConsent: jest.fn(async () => undefined),
  getAdsLifecycleSnapshot: jest.fn(() => ({
    consent: { canRequestAds: false },
    sdkInitialized: false,
    canRequestAds: false,
    isTestMode: true,
    isMisconfiguredProduction: false,
    appEnv: 'development',
  })),
  getBannerAdUnitId: jest.fn(() => 'ca-app-pub-3940256099942544/6300978111'),
  getNativeBannerModule: jest.fn(() => null),
  subscribeAdsLifecycle: jest.fn(() => () => undefined),
}));

import {
  COMPACT_BANNER_CREATIVE_HEIGHT,
  COMPACT_BANNER_MIN_PADDING_BOTTOM,
  COMPACT_BANNER_PADDING_TOP,
  computeCompactBannerBottomPadding,
  computeCompactBannerReservedHeight,
  resolveCompactBannerSize,
} from '@/components/AdBannerSlot';

describe('AdBannerSlot compact banner layout (Phase 1.6.3.0.1)', () => {
  it('always selects fixed compact BANNER (320x50 dp) even when adaptive sizes are present', () => {
    const fakeSdkSizes = {
      ANCHORED_ADAPTIVE_BANNER: 'ANCHORED_ADAPTIVE_BANNER',
      LARGE_ANCHORED_ADAPTIVE_BANNER: 'LARGE_ANCHORED_ADAPTIVE_BANNER',
      INLINE_ADAPTIVE_BANNER: 'INLINE_ADAPTIVE_BANNER',
      BANNER: 'BANNER_TOKEN',
    };
    expect(resolveCompactBannerSize(fakeSdkSizes)).toBe('BANNER_TOKEN');
    expect(resolveCompactBannerSize({})).toBe('BANNER');
    expect(resolveCompactBannerSize(undefined)).toBe('BANNER');
  });

  it('computes safe-area bottom padding exactly once without negative or NaN drift', () => {
    expect(computeCompactBannerBottomPadding(0)).toBe(COMPACT_BANNER_MIN_PADDING_BOTTOM);
    expect(computeCompactBannerBottomPadding(2)).toBe(COMPACT_BANNER_MIN_PADDING_BOTTOM);
    expect(computeCompactBannerBottomPadding(16)).toBe(16);
    expect(computeCompactBannerBottomPadding(24)).toBe(24);
    expect(computeCompactBannerBottomPadding(48)).toBe(48);
    expect(computeCompactBannerBottomPadding(-10)).toBe(COMPACT_BANNER_MIN_PADDING_BOTTOM);
    expect(computeCompactBannerBottomPadding(Number.NaN)).toBe(COMPACT_BANNER_MIN_PADDING_BOTTOM);
  });

  it('reserves compact vertical height (~58 dp at zero inset, 54 + inset otherwise)', () => {
    expect(COMPACT_BANNER_CREATIVE_HEIGHT).toBe(50);
    expect(COMPACT_BANNER_PADDING_TOP).toBe(4);
    expect(computeCompactBannerReservedHeight(0)).toBe(58);
    expect(computeCompactBannerReservedHeight(16)).toBe(70);
    expect(computeCompactBannerReservedHeight(24)).toBe(78);
  });

  it('enforces non-clipping, non-scaling AdMob compliance and preserves lifecycle guards', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/components/AdBannerSlot.tsx'), 'utf8');

    // Requests fixed BANNER via helper; never passes adaptive enum values to NativeBannerAd.
    expect(src).toContain('resolveCompactBannerSize(nativeBanner?.BannerAdSize)');
    expect(src).not.toContain('BannerAdSize?.ANCHORED_ADAPTIVE_BANNER');
    expect(src).not.toContain('BannerAdSize?.LARGE_ANCHORED_ADAPTIVE_BANNER');
    expect(src).not.toContain('BannerAdSize?.INLINE_ADAPTIVE_BANNER');

    // No prohibited cropping/scaling of the native ad view.
    expect(src).not.toContain("overflow: 'hidden'");
    expect(src).not.toContain('maxHeight');
    expect(src).not.toContain('scaleY');
    expect(src).not.toContain('scale(');

    // Zero horizontal padding on outer container so 320 dp phones never squeeze the banner.
    expect(src).toContain('paddingHorizontal: 0');

    // Preserves consent, SDK initialization, fail-closed production check, and error boundary.
    expect(src).toContain('AdBannerErrorBoundary');
    expect(src).toContain('bootstrapAdsAndConsent');
    expect(src).toContain('lifecycle.canRequestAds');
    expect(src).toContain('lifecycle.sdkInitialized');
    expect(src).toContain('!lifecycle.isMisconfiguredProduction');
    expect(src).toContain('onAdFailedToLoad');
    expect(src).toContain('return null;');

    // Review 2 refresh coordination & stale-callback protection (no independent setInterval loop).
    expect(src).not.toContain('setInterval');
    expect(src).toContain('isMountedRef');
    expect(src).toContain('activeInstanceKeyRef');
    expect(src).toContain("dispatchBanner({ type: 'MOUNTED' })");
    expect(src).toContain('useLayoutEffect');
  });
});
