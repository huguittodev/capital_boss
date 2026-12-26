'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../..');

const DEFAULT_LOCALE = 'en-US';
const SECONDARY_LOCALES = Object.freeze(['es-ES']);

const MAX_ACHIEVEMENTS_LIFETIME = 400;
const MAX_TOTAL_XP = 2000;
const MIN_XP_PER_ACHIEVEMENT = 5;
const MAX_XP_PER_ACHIEVEMENT = 200;
const XP_MULTIPLE = 5;
const MAX_NAME_CHARS = 100;
const MAX_DESC_CHARS = 500;
const MIN_INCREMENTAL_STEPS = 2;
const MAX_INCREMENTAL_STEPS = 10000;

/**
 * Approved rarity-based Google Play Games XP table (Phase 1.2).
 * 8*5 + 12*10 + 19*15 + 20*20 + 9*40 + 2*50 = 1,305 XP (695 XP reserved out of 2,000 XP).
 */
const RARITY_XP_TABLE = Object.freeze({
  common: 5,
  uncommon: 10,
  rare: 15,
  epic: 20,
  legendary: 40,
  mythic: 50,
});

/**
 * Strictly monotonic integer counters eligible for Google Play Games incremental achievements
 * (2 <= steps <= 10,000). All monetary milestones (decimal.js), one_time, current_state,
 * composite, non-monotonic streaks/ranks, and target === 1 achievements remain Standard.
 */
const INCREMENTAL_SPECS = Object.freeze({
  gaming_legend: {
    steps: 10,
    source: 'state.achievements.counters.excellentGamesReleased',
    formula: 'clampInt(counters.excellentGamesReleased, 0, 10)',
  },
  esports_king_10: {
    steps: 10,
    source: 'state.achievements.counters.esportsTournamentsWon',
    formula: 'clampInt(counters.esportsTournamentsWon, 0, 10)',
  },
  auction_master: {
    steps: 3,
    source: 'state.achievements.counters.auctionsWonAndSold',
    formula: 'clampInt(counters.auctionsWonAndSold, 0, 3)',
  },
  collectors_eye_10: {
    steps: 10,
    source: 'state.achievements.counters.profitableRestoredAuctions',
    formula: 'clampInt(counters.profitableRestoredAuctions, 0, 10)',
  },
  city_builder_10: {
    steps: 10,
    source: 'state.achievements.counters.propertyProjectsCompleted',
    formula: 'clampInt(counters.propertyProjectsCompleted, 0, 10)',
  },
  fashion_icon_10: {
    steps: 10,
    source: 'state.achievements.counters.fashionCollectionsLaunched',
    formula: 'clampInt(counters.fashionCollectionsLaunched, 0, 10)',
  },
  crisis_proof: {
    steps: 3,
    source: 'state.achievements.counters.crisesResolved',
    formula: 'clampInt(counters.crisesResolved, 0, 3)',
  },
  taps_100: {
    steps: 100,
    source: 'state.profile.totalTaps',
    formula: 'clampInt(profile.totalTaps, 0, 100)',
  },
  taps_1000: {
    steps: 1000,
    source: 'state.profile.totalTaps',
    formula: 'clampInt(profile.totalTaps, 0, 1000)',
  },
  taps_10000: {
    steps: 10000,
    source: 'state.profile.totalTaps',
    formula: 'clampInt(profile.totalTaps, 0, 10000)',
  },
  contracts_claimed_10: {
    steps: 10,
    source: 'state.dailyContracts.totalContractsClaimed',
    formula: 'clampInt(dailyContracts.totalContractsClaimed, 0, 10)',
  },
  contracts_claimed_50: {
    steps: 50,
    source: 'state.dailyContracts.totalContractsClaimed',
    formula: 'clampInt(dailyContracts.totalContractsClaimed, 0, 50)',
  },
  contracts_claimed_100: {
    steps: 100,
    source: 'state.dailyContracts.totalContractsClaimed',
    formula: 'clampInt(dailyContracts.totalContractsClaimed, 0, 100)',
  },
  against_all_odds: {
    steps: 5,
    source: 'state.achievements.counters.positiveCrisesResolved',
    formula: 'clampInt(counters.positiveCrisesResolved, 0, 5)',
  },
  obsidian_legend: {
    steps: 69,
    source: 'unlockedNonMetaCount',
    formula: 'clampInt(unlockedNonMetaCount, 0, 69)',
  },
});

const STANDARD_REASON_BY_MODE = Object.freeze({
  peak_milestone: 'Monetary (decimal.js) or rank/streak peak milestone; unsafe or unsuitable for int32 steps.',
  one_time: 'Single boolean milestone; cannot be meaningfully incremented.',
  current_state: 'Reversible live state snapshot (assets/companies owned can be sold); not strictly monotonic.',
  composite: 'Multi-condition conjunction across distinct mechanics.',
  cumulative_counter: 'Target equals 1 (GPGS incremental requires 2..10,000 steps).',
});

function getNestedValue(obj, dottedPath) {
  return String(dottedPath || '')
    .split('.')
    .reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), obj);
}

/**
 * Google Play Console bulk-import CSV parser does NOT allow raw commas inside any field
 * and forbids header rows. This helper sanitizes commas ONLY for exported CSV strings
 * while leaving in-app en.json / es.json untouched.
 */
function sanitizeCsvField(raw) {
  let text = String(raw ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Compact dollar thousands cleanly (e.g. $1,000 -> $1K, $10,000 -> $10K, $100,000 -> $100K)
  text = text.replace(/\$100,000\b/g, '$100K');
  text = text.replace(/\$10,000\b/g, '$10K');
  text = text.replace(/\$1,000\b/g, '$1K');

  // Remove comma separators inside remaining whole integers (e.g. 1,000 -> 1000, 10,000 -> 10000)
  while (/(\d),(\d{3})\b/.test(text)) {
    text = text.replace(/(\d),(\d{3})\b/g, '$1$2');
  }

  // Replace remaining list commas with clean slash/semicolon phrasing
  text = text.replace(/,\s*(and|or|y|o)\b/gi, ' $1');
  text = text.replace(/,\s*/g, ' / ');
  return text.trim();
}

function parseAchievementsCatalog(rootDir = ROOT_DIR) {
  const catalogPath = path.join(rootDir, 'src/config/achievements.ts');
  const enPath = path.join(rootDir, 'src/locales/en.json');
  const esPath = path.join(rootDir, 'src/locales/es.json');

  const tsSource = fs.readFileSync(catalogPath, 'utf8');
  const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
  const es = JSON.parse(fs.readFileSync(esPath, 'utf8'));

  const catalogStart = tsSource.indexOf('export const ACHIEVEMENTS_CATALOG');
  if (catalogStart < 0) {
    throw new Error('Could not locate ACHIEVEMENTS_CATALOG in src/config/achievements.ts');
  }
  const blocks = tsSource.slice(catalogStart).split(/\{\s*\n\s*id:\s*'/).slice(1);

  return blocks.map((block, index) => {
    const idMatch = /^([^']+)'/.exec(block);
    if (!idMatch) {
      throw new Error(`Could not parse achievement id at index ${index}`);
    }
    const id = idMatch[1];
    const category = (/category:\s*'([^']+)'/.exec(block) || [])[1];
    const rarity = (/rarity:\s*'([^']+)'/.exec(block) || [])[1];
    const progressMode = (/progressMode:\s*'([^']+)'/.exec(block) || [])[1];
    const icon = (/icon:\s*'([^']+)'/.exec(block) || [])[1];
    const titleKey = (/titleKey:\s*'([^']+)'/.exec(block) || [])[1];
    const descriptionKey = (/descriptionKey:\s*'([^']+)'/.exec(block) || [])[1];
    const targetRaw = (/target:\s*([^,\n]+)/.exec(block) || [])[1]?.trim() || '1';
    const targetMoney = (/targetMoney:\s*'([^']+)'/.exec(block) || [])[1] || null;
    const isSecret = /isSecret:\s*true/.test(block);
    const rewardCardId = (/rewardCardId:\s*'([^']+)'/.exec(block) || [])[1] || null;
    const playGamesEnvKey = (/playGamesEnvKey:\s*'([^']+)'/.exec(block) || [])[1];

    const enTitleRaw = getNestedValue(en, titleKey);
    const esTitleRaw = getNestedValue(es, titleKey);
    const enDescRaw = getNestedValue(en, descriptionKey);
    const esDescRaw = getNestedValue(es, descriptionKey);

    if (!enTitleRaw || !esTitleRaw || !enDescRaw || !esDescRaw) {
      throw new Error(`Missing EN/ES localization for achievement "${id}"`);
    }

    const incrementalSpec = INCREMENTAL_SPECS[id] || null;
    const xp = RARITY_XP_TABLE[rarity];
    if (typeof xp !== 'number') {
      throw new Error(`Unknown rarity "${rarity}" for achievement "${id}"`);
    }

    const enTitleCsv = sanitizeCsvField(enTitleRaw);
    const enDescCsv = sanitizeCsvField(enDescRaw);
    const esTitleCsv = sanitizeCsvField(esTitleRaw);
    const esDescCsv = sanitizeCsvField(esDescRaw);

    const commaSanitizations = [];
    if (enTitleCsv !== String(enTitleRaw).trim()) {
      commaSanitizations.push({ field: 'enTitle', original: enTitleRaw, exported: enTitleCsv });
    }
    if (enDescCsv !== String(enDescRaw).trim()) {
      commaSanitizations.push({ field: 'enDesc', original: enDescRaw, exported: enDescCsv });
    }
    if (esTitleCsv !== String(esTitleRaw).trim()) {
      commaSanitizations.push({ field: 'esTitle', original: esTitleRaw, exported: esTitleCsv });
    }
    if (esDescCsv !== String(esDescRaw).trim()) {
      commaSanitizations.push({ field: 'esDesc', original: esDescRaw, exported: esDescCsv });
    }

    return {
      listOrder: index + 1,
      id,
      category,
      rarity,
      progressMode,
      icon,
      targetRaw,
      targetMoney,
      hidden: isSecret,
      initialState: isSecret ? 'Hidden' : 'Revealed',
      rewardCardId,
      playGamesEnvKey,
      xp,
      incremental: Boolean(incrementalSpec),
      gpgsType: incrementalSpec ? 'incremental' : 'standard',
      maxSteps: incrementalSpec ? incrementalSpec.steps : null,
      progressSource: incrementalSpec ? incrementalSpec.source : null,
      conversionFormula: incrementalSpec ? incrementalSpec.formula : null,
      classificationReason: incrementalSpec
        ? `Strictly monotonic integer counter (2 <= ${incrementalSpec.steps} <= 10,000); safe for setStepsImmediate().`
        : STANDARD_REASON_BY_MODE[progressMode] || 'Standard achievement milestone.',
      iconFileName: `${id}.png`,
      enTitleRaw,
      esTitleRaw,
      enDescRaw,
      esDescRaw,
      enTitleCsv,
      enDescCsv,
      esTitleCsv,
      esDescCsv,
      commaSanitizations,
    };
  });
}

function buildBulkImportCsvs(entries) {
  // Official Google Play Console bulk-import spec: NO header rows, UTF-8 without BOM, LF endings.
  // AchievementsMetadata.csv: Name,Description,Incremental value,Steps Needed,Initial State,Points,List Order
  const metadataLines = entries.map((e) =>
    [
      e.enTitleCsv,
      e.enDescCsv,
      e.incremental ? 'True' : 'False',
      e.incremental ? String(e.maxSteps) : '',
      e.initialState,
      String(e.xp),
      String(e.listOrder),
    ].join(','),
  );

  // AchievementsLocalizations.csv: Name,Localized name,Localized description,locale
  // Default locale (en-US) MUST be omitted here (already declared in AchievementsMetadata.csv).
  const localizationLines = entries.flatMap((e) =>
    SECONDARY_LOCALES.filter((locale) => locale !== DEFAULT_LOCALE).map((locale) => {
      if (locale === 'es-ES') {
        return [e.enTitleCsv, e.esTitleCsv, e.esDescCsv, locale].join(',');
      }
      throw new Error(`Unsupported secondary locale configured: ${locale}`);
    }),
  );

  // AchievementsIconsMappings.csv: Name,Icon file name
  const iconMappingLines = entries.map((e) => [e.enTitleCsv, e.iconFileName].join(','));

  return {
    metadataCsv: `${metadataLines.join('\n')}\n`,
    localizationsCsv: `${localizationLines.join('\n')}\n`,
    iconsMappingsCsv: `${iconMappingLines.join('\n')}\n`,
  };
}

function summarizeCatalog(entries) {
  const byRarity = {};
  const byCategory = {};
  let totalXp = 0;
  let standardCount = 0;
  let incrementalCount = 0;
  let hiddenCount = 0;
  let commaDiffCount = 0;

  for (const e of entries) {
    totalXp += e.xp;
    if (e.incremental) incrementalCount += 1;
    else standardCount += 1;
    if (e.hidden) hiddenCount += 1;
    if (e.commaSanitizations.length > 0) commaDiffCount += 1;

    if (!byRarity[e.rarity]) byRarity[e.rarity] = { count: 0, xpEach: e.xp, totalXp: 0 };
    byRarity[e.rarity].count += 1;
    byRarity[e.rarity].totalXp += e.xp;

    if (!byCategory[e.category]) byCategory[e.category] = { count: 0, totalXp: 0 };
    byCategory[e.category].count += 1;
    byCategory[e.category].totalXp += e.xp;
  }

  return {
    totalCount: entries.length,
    standardCount,
    incrementalCount,
    hiddenCount,
    commaDiffCount,
    totalXp,
    reservedXp: MAX_TOTAL_XP - totalXp,
    maxTotalXp: MAX_TOTAL_XP,
    remainingAchievementSlots: MAX_ACHIEVEMENTS_LIFETIME - entries.length,
    byRarity,
    byCategory,
  };
}

module.exports = {
  ROOT_DIR,
  DEFAULT_LOCALE,
  SECONDARY_LOCALES,
  MAX_ACHIEVEMENTS_LIFETIME,
  MAX_TOTAL_XP,
  MIN_XP_PER_ACHIEVEMENT,
  MAX_XP_PER_ACHIEVEMENT,
  XP_MULTIPLE,
  MAX_NAME_CHARS,
  MAX_DESC_CHARS,
  MIN_INCREMENTAL_STEPS,
  MAX_INCREMENTAL_STEPS,
  RARITY_XP_TABLE,
  INCREMENTAL_SPECS,
  sanitizeCsvField,
  parseAchievementsCatalog,
  buildBulkImportCsvs,
  summarizeCatalog,
};
