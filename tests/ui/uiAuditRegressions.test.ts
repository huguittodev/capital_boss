import { ACHIEVEMENTS_CATALOG } from '@/config/achievements';
import { BUSINESS_CATEGORIES } from '@/config/businesses';
import {
  buyBusiness,
  createInitialGameState,
  ensureDailyContractsCurrent,
  getDailyContractsSummary,
  getFortuneBreakdown,
  getNetWorth,
  type GameState,
} from '@/engine';
import enLocale from '@/locales/en.json';
import esLocale from '@/locales/es.json';
import { colors } from '@/theme';
import { formatMoney } from '@/utils/format';
import { resolveSafeTopInset } from '@/utils/safeArea';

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

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function flattenLocale(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(out, flattenLocale(value as Record<string, unknown>, nextKey));
    } else {
      out[nextKey] = String(value);
    }
  }
  return out;
}

describe('Obsidian UI Audit — Safe Area, Contrast, Bilingual & Layout Regressions', () => {
  describe('Safe Area inset resolution', () => {
    it('falls back to StatusBar.currentHeight on Android when insets.top is 0', () => {
      expect(resolveSafeTopInset(0, 'android', 36)).toBe(36);
      expect(resolveSafeTopInset(Number.NaN, 'android', 28)).toBe(28);
    });

    it('never double-pads when native insets.top already covers StatusBar.currentHeight', () => {
      expect(resolveSafeTopInset(42, 'android', 36)).toBe(42);
      expect(resolveSafeTopInset(36, 'android', 36)).toBe(36);
    });

    it('uses native insets directly on iOS without Android fallback', () => {
      expect(resolveSafeTopInset(47, 'ios', 20)).toBe(47);
      expect(resolveSafeTopInset(0, 'ios', 20)).toBe(0);
    });

    it('wires SafeAreaProvider with initialWindowMetrics and useSafeTopInset in key shells', () => {
      expect(readSrc('src/app/_layout.tsx')).toContain('initialMetrics={initialWindowMetrics}');
      expect(readSrc('src/components/ScreenContainer.tsx')).toContain('useSafeTopInset');
      expect(readSrc('src/features/businesses/BusinessDetailScreen.tsx')).toContain('useSafeTopInset');
      expect(readSrc('src/features/businesses/HoldingDetailScreen.tsx')).toContain('useSafeTopInset');
      expect(readSrc('src/features/earnings/EarningsScreen.tsx')).toContain('useSafeTopInset');
      expect(readSrc('src/features/investing/InvestingScreen.tsx')).toContain('useSafeTopInset');
      expect(readSrc('src/features/investing/StockDetailScreen.tsx')).toContain('useSafeTopInset');
      expect(readSrc('src/features/investing/CryptoDetailScreen.tsx')).toContain('useSafeTopInset');
      expect(readSrc('src/features/investing/AssetTradeView.tsx')).toContain('useSafeTopInset');
      expect(readSrc('src/features/residence/VaultChamberScreen.tsx')).toContain('useSafeTopInset');
      expect(readSrc('src/components/AchievementToast.tsx')).toContain('useSafeTopInset');
    });
  });

  describe('Obsidian WCAG AA contrast ratios', () => {
    it('maintains >= 4.5:1 contrast for readable text tokens on Obsidian surfaces', () => {
      const surfaces = [colors.background, colors.surface, colors.surfaceElevated];
      const textTokens = [
        colors.textPrimary,
        colors.textSecondary,
        colors.textMuted,
        colors.primaryAccent,
        colors.successAccent,
        colors.dangerAccent,
        colors.warning,
        colors.prestige,
      ];

      for (const bg of surfaces) {
        for (const fg of textTokens) {
          expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  });

  describe('Extreme MoneyDecimal formatting in EN and ES', () => {
    const samples = [
      '0.00',
      '9.99',
      '999.99',
      '10000.00',
      '999999.99',
      '1000000.00',
      '1000000000.00',
      '1000000000000.00',
      '999999999999999.99',
      '-42500.50',
      '123456789012345678.90',
    ];

    it.each(['en', 'es'])('formats extreme and negative values cleanly in %s', (locale) => {
      for (const amount of samples) {
        const compact = formatMoney(amount, locale, { compact: true });
        const exact = formatMoney(amount, locale, { compact: false });
        expect(compact.length).toBeGreaterThan(0);
        expect(exact.length).toBeGreaterThan(0);
        expect(compact).not.toContain('NaN');
        expect(exact).not.toContain('NaN');
        expect(compact).not.toContain('Infinity');
        expect(exact).not.toContain('Infinity');
        if (amount.startsWith('-')) {
          expect(compact.startsWith('-')).toBe(true);
          expect(exact.startsWith('-')).toBe(true);
        }
      }
    });
  });

  describe('Bilingual EN / ES translation integrity', () => {
    const enFlat = flattenLocale(enLocale as Record<string, unknown>);
    const esFlat = flattenLocale(esLocale as Record<string, unknown>);

    it('has 100% key parity between EN and ES with non-empty values', () => {
      const enKeys = Object.keys(enFlat).sort();
      const esKeys = Object.keys(esFlat).sort();
      expect(esKeys).toEqual(enKeys);

      for (const key of enKeys) {
        expect(enFlat[key]!.trim().length).toBeGreaterThan(0);
        expect(esFlat[key]!.trim().length).toBeGreaterThan(0);
      }
    });

    it('has identical interpolation placeholders between EN and ES', () => {
      for (const key of Object.keys(enFlat)) {
        const enVars = [...enFlat[key]!.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
        const esVars = [...esFlat[key]!.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
        expect({ key, vars: esVars }).toEqual({ key, vars: enVars });
      }
    });
  });

  describe('Auction House, Workshop, Modals & Responsive Layout invariants', () => {
    it('prevents Auction House KPI truncation, Peritado misalignment, and Workshop overlap', () => {
      const src = readSrc('src/features/businesses/sectors/AuctionHouseSectorView.tsx');
      expect(src).toContain(
        "numberOfLines={2}>\n              {t('businesses.detail.auction.baysLabel')}",
      );
      expect(src).toContain(
        "numberOfLines={2}>\n              {t('businesses.detail.auction.profitLabel')}",
      );
      expect(src).toContain('inspectedStatusBadge');
      expect(src).toContain("textAlignVertical: 'center'");
      expect(src).toContain('localStyles.partCard');
      expect(src).toContain('localStyles.partHeaderRow');
      expect(src).toContain('localStyles.partFooterRow');
      expect(src).not.toContain('localStyles.partRow');
      expect(src).not.toContain('#B45309');
      expect(src).toContain('<KeyboardAvoidingView');
      expect(src).toContain('<ScrollView');
    });

    it('enforces centered actionWrapRow and accessible infoTipText in businessDetailStyles', () => {
      const src = readSrc('src/features/businesses/components/businessDetailStyles.ts');
      expect(src).toMatch(/actionWrapRow:\s*\{[^}]*alignItems:\s*'center'/s);
      expect(src).toMatch(/infoTipText:\s*\{[^}]*color:\s*colors\.primaryAccent/s);
    });

    it('wraps all TextInput modals in KeyboardAvoidingView and scrollable containers', () => {
      const modalFiles = [
        'src/features/businesses/NewBusinessScreen.tsx',
        'src/features/businesses/MergersScreen.tsx',
        'src/features/businesses/HoldingDetailScreen.tsx',
        'src/features/profile/ProfileScreen.tsx',
        'src/features/businesses/sectors/AuctionHouseSectorView.tsx',
        'src/components/ui/ObsidianPrimitives.tsx',
      ];
      for (const rel of modalFiles) {
        const src = readSrc(rel);
        expect(src).toContain('KeyboardAvoidingView');
        expect(src).toContain('ScrollView');
      }
    });

    it('protects OfflineEarningsModal and OnboardingTutorialModal from small-screen clipping', () => {
      const offlineSrc = readSrc('src/components/OfflineEarningsModal.tsx');
      const tutorialSrc = readSrc('src/components/OnboardingTutorialModal.tsx');
      expect(offlineSrc).toContain("maxHeight: '88%'");
      expect(offlineSrc).toContain('adjustsFontSizeToFit');
      expect(offlineSrc).toContain('<ScrollView');
      expect(tutorialSrc).toContain("maxHeight: '88%'");
      expect(tutorialSrc).toContain('adjustsFontSizeToFit');
      expect(tutorialSrc).toContain('<ScrollView');
      expect(tutorialSrc).toContain('styles.footerZone');
      expect(tutorialSrc).toContain('styles.progressZone');

      const toastSrc = readSrc('src/components/AchievementToast.tsx');
      expect(toastSrc).toContain('ACHIEVEMENT_TOAST_HEADER_CLEARANCE');
      expect(toastSrc).toContain('top: safeTop + ACHIEVEMENT_TOAST_HEADER_CLEARANCE');
    });

    it('prevents BusinessesScreen filter strip overflow and ItemsScreen shop strip truncation', () => {
      const bizSrc = readSrc('src/features/businesses/BusinessesScreen.tsx');
      expect(bizSrc).toMatch(/filterSortRow:\s*\{[^}]*flexWrap:\s*'wrap'/s);
      const itemsSrc = readSrc('src/features/items/ItemsScreen.tsx');
      expect(itemsSrc).toMatch(/styles\.shopBarText[\s\S]*adjustsFontSizeToFit/);
    });
  });

  describe('Dynamic gameplay state UI projection checks (all 11 sectors + contracts + achievements)', () => {
    it('computes clean display projections across beginner, all-11-sectors, and endgame states', () => {
      const nowMs = 1_760_000_000_000;
      const beginner = createInitialGameState(42, nowMs);
      expect(formatMoney(getNetWorth(beginner), 'es', { compact: true })).toBe('$0,00');

      let empire: GameState = {
        ...beginner,
        profile: {
          ...beginner.profile,
          balance: '999999999999999.99',
        },
        empireProgression: {
          unlockedRankId: 'capital_boss',
          preservedSlotCapacity: 25,
          unlockedAtMs: nowMs,
        },
      };

      for (const cat of BUSINESS_CATEGORIES) {
        const res = buyBusiness(
          empire,
          cat.sectorId,
          `Very Long Executive Corporation Name — ${cat.sectorId}`,
          nowMs,
        );
        expect(res.ok).toBe(true);
        empire = res.state;
      }

      expect(empire.businesses).toHaveLength(BUSINESS_CATEGORIES.length);
      const fortune = getFortuneBreakdown(empire);
      expect(formatMoney(fortune.totalFortune, 'es', { compact: true })).toMatch(
        /^\$[\d.,]+[TBMK]?$/,
      );
      expect(formatMoney(fortune.totalFortune, 'en', { compact: true })).toMatch(
        /^\$[\d.,]+[TBMK]?$/,
      );

      const refreshed = ensureDailyContractsCurrent(empire, nowMs);
      const dcSummary = getDailyContractsSummary(refreshed.dailyContracts);
      expect(dcSummary.totalCount).toBe(3);
      expect(dcSummary.allClaimedAndDone).toBe(false);
      expect(ACHIEVEMENTS_CATALOG.length).toBeGreaterThanOrEqual(60);
    });
  });
});
