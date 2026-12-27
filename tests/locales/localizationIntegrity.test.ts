import i18next from 'i18next';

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

const EN_PATH = path.resolve(__dirname, '../../src/locales/en.json');
const ES_PATH = path.resolve(__dirname, '../../src/locales/es.json');

function flatten(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flatten(v as Record<string, unknown>, key));
    } else {
      out[key] = String(v);
    }
  }
  return out;
}

function findDuplicateKeys(raw: string): string[] {
  const dups: string[] = [];
  const tokens = raw.match(/"(?:\\.|[^"\\])*"|\{|\}|\[|\]|:|,/g) ?? [];
  const stack: Array<{ type: 'obj' | 'arr'; keys: Set<string>; expectKey: boolean }> = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok === '{') {
      stack.push({ type: 'obj', keys: new Set(), expectKey: true });
    } else if (tok === '[') {
      stack.push({ type: 'arr', keys: new Set(), expectKey: false });
    } else if (tok === '}' || tok === ']') {
      stack.pop();
    } else if (tok === ',') {
      const top = stack[stack.length - 1];
      if (top && top.type === 'obj') top.expectKey = true;
    } else if (tok.startsWith('"')) {
      const top = stack[stack.length - 1];
      if (top && top.type === 'obj' && top.expectKey && tokens[i + 1] === ':') {
        const key = JSON.parse(tok) as string;
        if (top.keys.has(key)) dups.push(key);
        top.keys.add(key);
        top.expectKey = false;
      }
    }
  }
  return dups;
}

function extractPlaceholders(str: string): string {
  const matches = [...str.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1]!).sort();
  return matches.join(',');
}

function pseudoLocalize(text: string, expansionRatio: number): string {
  const placeholders: string[] = [];
  const stripped = text.replace(/\{\{[^}]+\}\}/g, (match) => {
    placeholders.push(match);
    return `__PH${placeholders.length - 1}__`;
  });
  const extraCount = Math.max(2, Math.ceil(stripped.length * expansionRatio));
  const padded = `${stripped} ${'~'.repeat(extraCount)}`;
  return padded.replace(/__PH(\d+)__/g, (_m, idx) => placeholders[Number(idx)] ?? '');
}

describe('Phase 1.6.3.3.1 — Bilingual Localization Integrity', () => {
  const rawEn = fs.readFileSync(EN_PATH, 'utf8');
  const rawEs = fs.readFileSync(ES_PATH, 'utf8');
  const enFlat = flatten(JSON.parse(rawEn) as Record<string, unknown>);
  const esFlat = flatten(JSON.parse(rawEs) as Record<string, unknown>);
  const enKeys = Object.keys(enFlat).sort();
  const esKeys = Object.keys(esFlat).sort();

  it('has zero duplicate JSON keys in both en.json and es.json', () => {
    expect(findDuplicateKeys(rawEn)).toEqual([]);
    expect(findDuplicateKeys(rawEs)).toEqual([]);
  });

  it('maintains 100% key parity and non-empty strings', () => {
    expect(esKeys).toEqual(enKeys);
    for (const key of enKeys) {
      expect(enFlat[key]!.trim().length).toBeGreaterThan(0);
      expect(esFlat[key]!.trim().length).toBeGreaterThan(0);
    }
  });

  it('maintains 100% interpolation placeholder parity across EN and ES', () => {
    const mismatches: string[] = [];
    for (const key of enKeys) {
      if (extractPlaceholders(enFlat[key]!) !== extractPlaceholders(esFlat[key]!)) {
        mismatches.push(key);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('eliminates untranslated English leaks and respects Spanish inverted punctuation', () => {
    const forbiddenInEs = [
      /\bAdMob Test Mode\b/i,
      /\bINGRESOS OFFLINE\b/i,
      /\bIngresos Offline\b/,
      /\bhoras offline\b/i,
      /\bUptime\b/i,
      /\bChurn\b/i,
    ];
    for (const [key, val] of Object.entries(esFlat)) {
      // Strip {{variable}} placeholders so variable names like {{uptime}} do not trigger false positives.
      const visibleVal = val.replace(/\{\{[^}]+\}\}/g, '');
      for (const pattern of forbiddenInEs) {
        expect({ key, val, matches: pattern.test(visibleVal) }).toEqual({
          key,
          val,
          matches: false,
        });
      }
      if (visibleVal.includes('?')) {
        expect({ key, val, hasInverted: visibleVal.includes('¿') }).toEqual({
          key,
          val,
          hasInverted: true,
        });
      }
      if (visibleVal.includes('!')) {
        expect({ key, val, hasInverted: visibleVal.includes('¡') }).toEqual({
          key,
          val,
          hasInverted: true,
        });
      }
    }
  });

  it('keeps compact tab, pill, and banner labels concise and pseudo-localization safe (+30%/+50%)', () => {
    const compactKeys = [
      'tabs.investing',
      'tabs.business',
      'tabs.earnings',
      'tabs.items',
      'tabs.profile',
      'investing.filters.all',
      'investing.discovery.deepDeclinesShort',
      'investing.discovery.biggestGainsShort',
      'investing.filters.dividends',
      'ads.bannerSlotText',
      'earnings.tapLevelLabel',
    ];
    for (const key of compactKeys) {
      expect(enFlat[key]).toBeDefined();
      expect(esFlat[key]).toBeDefined();
      if (key !== 'ads.bannerSlotText') {
        expect(enFlat[key]!.length).toBeLessThanOrEqual(18);
        expect(esFlat[key]!.length).toBeLessThanOrEqual(18);
      } else {
        expect(enFlat[key]!.length).toBeLessThanOrEqual(34);
        expect(esFlat[key]!.length).toBeLessThanOrEqual(34);
      }
      // Pseudo-localization (+30% and +50%) must preserve placeholders verbatim.
      const expectedPh = extractPlaceholders(esFlat[key]!);
      expect(extractPlaceholders(pseudoLocalize(esFlat[key]!, 0.3))).toBe(expectedPh);
      expect(extractPlaceholders(pseudoLocalize(esFlat[key]!, 0.5))).toBe(expectedPh);
    }
  });

  it('switches cleanly between en and es at runtime via i18next without losing interpolation', async () => {
    const enJson = JSON.parse(rawEn) as Record<string, unknown>;
    const esJson = JSON.parse(rawEs) as Record<string, unknown>;
    const instance = i18next.createInstance();
    await instance.init({
      lng: 'en',
      fallbackLng: 'en',
      interpolation: { escapeValue: false },
      resources: {
        en: { translation: enJson },
        es: { translation: esJson },
      },
    });

    expect(instance.t('earnings.tapLevelLabel', { level: 10 })).toBe('Level 10');
    expect(instance.t('investing.discovery.deepDeclinesShort')).toBe('Deep drops');
    expect(instance.t('ads.bannerSlotText')).toBe('Dev test banner (320×50)');
    expect(instance.t('offlineModal.badge')).toBe('OFFLINE EARNINGS');

    await instance.changeLanguage('es');
    expect(instance.t('earnings.tapLevelLabel', { level: 10 })).toBe('Nivel 10');
    expect(instance.t('investing.discovery.deepDeclinesShort')).toBe('En caída');
    expect(instance.t('ads.bannerSlotText')).toBe('Banner de prueba (desarrollo)');
    expect(instance.t('offlineModal.badge')).toBe('INGRESOS SIN CONEXIÓN');

    await instance.changeLanguage('en');
    expect(instance.t('earnings.tapLevelLabel', { level: 10 })).toBe('Level 10');
    expect(instance.t('investing.discovery.deepDeclinesShort')).toBe('Deep drops');
    expect(instance.t('contracts.templates.market_accumulation.description', { target: '1', count: 1 })).toBe(
      'Make 1 purchase in stocks, crypto, or real estate.',
    );
    expect(instance.t('contracts.templates.market_accumulation.description', { target: '5', count: 5 })).toBe(
      'Make 5 purchases in stocks, crypto, or real estate.',
    );

    await instance.changeLanguage('es');
    expect(instance.t('contracts.templates.market_accumulation.description', { target: '1', count: 1 })).toBe(
      'Realiza 1 compra en bolsa, cripto o inmuebles.',
    );
    expect(instance.t('contracts.templates.market_accumulation.description', { target: '5', count: 5 })).toBe(
      'Realiza 5 compras en bolsa, cripto o inmuebles.',
    );
    expect(instance.t('businesses.detail.churnLabel')).toBe('Bajas mensuales');
  });
});
