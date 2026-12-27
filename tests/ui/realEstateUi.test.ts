import { REAL_ESTATE_CATALOG } from '@/config/markets';
import {
  buyRealEstateProperty,
  createInitialGameState,
  getPropertyEstimatedRentRange,
  getRealEstateSummary,
  quoteRealEstateRenovation,
  quoteRealEstateSale,
  toDecimal,
} from '@/engine';
import { formatMoney, formatPropertyListPrice, formatRealEstateRentRange } from '@/utils/format';

interface FsModule {
  readFileSync: (filePath: string, encoding: 'utf8') => string;
}
interface PathModule {
  resolve: (...segments: string[]) => string;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as FsModule;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as PathModule;
declare const __dirname: string;

const readRepoFile = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '../..', relPath), 'utf8');

function parseDisplayedCompactMoney(text: string, locale: 'en' | 'es'): number {
  const clean = text.replace(/\$/g, '').trim();
  const suffix = clean.match(/[KMBTQ]$/)?.[0] ?? '';
  let numStr = suffix ? clean.slice(0, -1) : clean;
  if (locale === 'es') {
    numStr = numStr.replace(/\./g, '').replace(',', '.');
  } else {
    numStr = numStr.replace(/,/g, '');
  }
  const mult =
    suffix === 'K'
      ? 1e3
      : suffix === 'M'
        ? 1e6
        : suffix === 'B'
          ? 1e9
          : suffix === 'T'
            ? 1e12
            : 1;
  return Number(numStr) * mult;
}

describe('Phase 1.6.4.1 — Real Estate UI Formatting, Quotes & Localization Guards', () => {
  const START_MS = 1_760_000_000_000;

  it('fixes RE-007: formatPropertyListPrice has zero stray space after $ in EN and ES', () => {
    expect(formatPropertyListPrice('25000.00', 'en')).toBe('$25,000');
    expect(formatPropertyListPrice('25000.00', 'es')).toBe('$25.000');
    expect(formatPropertyListPrice('540000.00', 'en')).toBe('$540,000');
    expect(formatPropertyListPrice('540000.00', 'es')).toBe('$540.000');
    expect(formatPropertyListPrice('2400000.00', 'en')).not.toContain('$ ');
    expect(formatPropertyListPrice('2400000.00', 'es')).not.toContain('$ ');
  });

  it('guarantees outward rounding in formatRealEstateRentRange across all 10 properties and both locales', () => {
    for (const locale of ['en', 'es'] as const) {
      for (const spec of REAL_ESTATE_CATALOG) {
        const range = getPropertyEstimatedRentRange(spec);
        const formatted = formatRealEstateRentRange(range.estimatedMinRent, range.estimatedMaxRent, locale);
        const minDisp = parseDisplayedCompactMoney(formatted.minText, locale);
        const maxDisp = parseDisplayedCompactMoney(formatted.maxText, locale);

        // Verify min, mid, and max actual outcomes all visually fit inside [minDisp, maxDisp].
        for (const edgeVal of [range.estimatedMinRent, range.knownRent, range.estimatedMaxRent]) {
          const edgeDisplayed = parseDisplayedCompactMoney(
            formatMoney(edgeVal, locale, { compact: true }),
            locale,
          );
          expect(edgeDisplayed).toBeGreaterThanOrEqual(minDisp - 0.01);
          expect(edgeDisplayed).toBeLessThanOrEqual(maxDisp + 0.01);
        }

        expect(toDecimal(range.estimatedMinRent).lessThanOrEqualTo(toDecimal(range.estimatedMaxRent))).toBe(true);
      }
    }
  });

  it('provides accurate portfolio summary separating invested value from liquidation sale proceeds', () => {
    let state = {
      ...createInitialGameState(1234, START_MS),
      profile: {
        ...createInitialGameState(1234, START_MS).profile,
        balance: '50000000.00',
        totalEarnedLifetime: '50000000.00',
      },
    };
    const b1 = buyRealEstateProperty(state, 're_madrid_loft', START_MS); // residential 0.90
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    const b2 = buyRealEstateProperty(b1.state, 're_berlin_office', START_MS); // commercial 0.88
    expect(b2.ok).toBe(true);
    if (!b2.ok) return;
    state = b2.state;

    const summary = getRealEstateSummary(state);
    expect(summary.ownedCount).toBe(2);
    expect(summary.totalValue).toBe('660000.00'); // 120k + 540k
    expect(summary.totalResaleValue).toBe('583200.00'); // 120k*0.90 + 540k*0.88 = 108k + 475.2k

    const saleQuote = quoteRealEstateSale(state, 're_berlin_office')!;
    expect(saleQuote.resaleValue).toBe('475200.00');
    expect(saleQuote.resaleRecoveryPct).toBeCloseTo(88, 5);

    const renRental = quoteRealEstateRenovation(state, 're_berlin_office', 'rental')!;
    const renValue = quoteRealEstateRenovation(state, 're_berlin_office', 'value')!;
    expect(renRental.cost).toBe(renValue.cost);
    expect(toDecimal(renRental.addedHourlyRent).greaterThan(toDecimal(renValue.addedHourlyRent))).toBe(true);
    expect(toDecimal(renValue.addedResaleValue).greaterThan(toDecimal(renRental.addedResaleValue))).toBe(true);
  });

  it('enforces EN/ES natural property naming (RE-008) and key structural layout guards', () => {
    const en = JSON.parse(readRepoFile('src/locales/en.json')) as {
      investing: { properties: Record<string, string>; cities: Record<string, string> };
    };
    const es = JSON.parse(readRepoFile('src/locales/es.json')) as {
      investing: { properties: Record<string, string>; cities: Record<string, string> };
    };
    expect(en.investing.properties.re_lisbon_studio).toBe('Family House with Porch');
    expect(es.investing.properties.re_lisbon_studio).toBe('Casa familiar con porche');
    expect(en.investing.cities.lisbon).toBe('Detroit, Michigan');
    expect(es.investing.cities.lisbon).toBe('Detroit, Míchigan');

    const uiFiles = [
      'src/features/investing/RealEstateMarketScreen.tsx',
      'src/features/investing/MyPropertiesScreen.tsx',
      'src/features/investing/components/PropertyAcquiredModal.tsx',
      'src/features/investing/components/PropertyRenovationModal.tsx',
      'src/features/investing/components/PropertySaleConfirmModal.tsx',
    ];
    for (const rel of uiFiles) {
      const src = readRepoFile(rel);
      expect({ file: rel, hasRawToFixed: src.includes('.toFixed(') }).toEqual({
        file: rel,
        hasRawToFixed: false,
      });
      expect({ file: rel, hasMathRandom: src.includes('Math.random') }).toEqual({
        file: rel,
        hasMathRandom: false,
      });
    }

    // Confirm AdBannerSlot invariant remains untouched.
    const adSrc = readRepoFile('src/components/AdBannerSlot.tsx');
    expect(adSrc).toContain('export const COMPACT_BANNER_CREATIVE_HEIGHT = 50;');
  });

  it('removes purchased properties from the real estate market list like vehicles and collections', () => {
    const marketSrc = readRepoFile('src/features/investing/RealEstateMarketScreen.tsx');
    expect(marketSrc).toContain('REAL_ESTATE_CATALOG.filter((item) => !ownedSet.has(item.id))');
    expect(marketSrc).toContain('!previouslyOwned ? <PropertyNewBadge');
    expect(marketSrc).toContain("router.replace('/investing/my-properties')");
    expect(marketSrc).not.toContain('styles.ownedBadge');
  });

  it('derives Value renovation unavailability from authoritative engine quote and displays localized explanation', () => {
    const modalSrc = readRepoFile('src/features/investing/components/PropertyRenovationModal.tsx');
    expect(modalSrc).toContain("!valueQuote.isEligible && valueQuote.reason === 'value_renovation_cap_reached'");
    expect(modalSrc).toContain("t('investing.realEstate.renovation.valueCapReached')");
    expect(modalSrc).toContain('disabled={isValueUnavailable}');
    expect(modalSrc).toContain('activeQuote.ok && activeQuote.isEligible && !isMaxLevel');
  });
});
