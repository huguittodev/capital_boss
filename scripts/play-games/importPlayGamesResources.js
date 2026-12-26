'use strict';

const fs = require('fs');
const path = require('path');

const { ROOT_DIR, parseAchievementsCatalog } = require('./catalogBuilder');

function normalizeKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Parses Google Play Console's exported Android `games-ids.xml`:
 *   <string name="achievement_first_business" translatable="false">CgkI...</string>
 * Matches entries against the 70 Capital Boss achievements by normalized name or local id.
 */
function parseGamesIdsXml(xmlContent, catalogEntries) {
  const rawMatches = [];
  const re = /<string\s+[^>]*name="([^"]+)"[^>]*>([^<]+)<\/string>/g;
  let m;
  while ((m = re.exec(xmlContent)) !== null) {
    const resName = m[1].trim();
    const resValue = m[2].trim();
    if (!resName.startsWith('achievement_')) continue;
    rawMatches.push({ resName, resValue });
  }

  const byLocalIdNorm = new Map(catalogEntries.map((e) => [normalizeKey(e.id), e]));
  const byTitleNorm = new Map(catalogEntries.map((e) => [normalizeKey(e.enTitleCsv), e]));
  const matched = {};
  const unmatchedXml = [];

  for (const item of rawMatches) {
    const suffix = item.resName.replace(/^achievement_/, '');
    const norm = normalizeKey(suffix);
    const hit = byTitleNorm.get(norm) || byLocalIdNorm.get(norm);
    if (!hit) {
      unmatchedXml.push(item);
      continue;
    }
    matched[hit.id] = item.resValue;
  }

  const missingLocalIds = catalogEntries
    .map((e) => e.id)
    .filter((id) => !matched[id]);

  return { matched, unmatchedXml, missingLocalIds, totalXmlEntries: rawMatches.length };
}

function renderPlayGamesMapTs(entries, matchedIds = {}) {
  const lines = [
    "import type { PlayGamesAchievementType } from '@/config/playGamesTypes';",
    '',
    'export interface PlayGamesAchievementMapEntry {',
    '  readonly localId: string;',
    '  readonly playGamesEnvKey: string;',
    '  readonly remoteId: string | null;',
    '  readonly type: PlayGamesAchievementType;',
    '  readonly maxSteps: number | null;',
    '  readonly hidden: boolean;',
    '  readonly xp: number;',
    '}',
    '',
    '/**',
    ' * Auto-generated public Play Games Services achievement mapping (Phase 1.2).',
    ' * Never fabricate `CgkI...` IDs here; populate strictly via Google Play Console export:',
    ' *   node scripts/play-games/importPlayGamesResources.js <path-to-games-ids.xml>',
    ' */',
    'export const PLAY_GAMES_ACHIEVEMENT_MAP: Readonly<Record<string, PlayGamesAchievementMapEntry>> = {',
  ];

  for (const e of entries) {
    const remote = matchedIds[e.id] ? `'${matchedIds[e.id]}'` : 'null';
    lines.push(
      `  ${e.id}: { localId: '${e.id}', playGamesEnvKey: '${e.playGamesEnvKey}', remoteId: ${remote}, type: '${e.gpgsType}', maxSteps: ${e.maxSteps === null ? 'null' : e.maxSteps}, hidden: ${e.hidden}, xp: ${e.xp} },`,
    );
  }
  lines.push('};', '');
  return lines.join('\n');
}

/**
 * Reads existing non-null `remoteId` values from an existing generated map file
 * so partial re-imports never silently erase real Google Play Console IDs.
 */
function readExistingRemoteIds(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }
  const src = fs.readFileSync(filePath, 'utf8');
  const existing = {};
  const re = /localId:\s*'([^']+)'[^}\n]*remoteId:\s*'([^']+)'/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    existing[m[1]] = m[2];
  }
  return existing;
}

function importFromXmlFile(xmlFilePath, options = {}) {
  const rootDir = options.rootDir || ROOT_DIR;
  const outPath = options.outPath || path.join(rootDir, 'src/config/playGamesAchievementMap.ts');
  const entries = parseAchievementsCatalog(rootDir);
  const xml = fs.readFileSync(xmlFilePath, 'utf8');
  const parsed = parseGamesIdsXml(xml, entries);
  if (parsed.missingLocalIds.length > 0 && !options.allowPartial) {
    throw new Error(
      `Missing ${parsed.missingLocalIds.length} achievement mappings: ${parsed.missingLocalIds.join(', ')}`,
    );
  }
  const existingIds = options.preserveExisting === false ? {} : readExistingRemoteIds(outPath);
  const mergedIds = { ...existingIds, ...parsed.matched };
  const ts = renderPlayGamesMapTs(entries, mergedIds);
  if (!options.dryRun) {
    fs.writeFileSync(outPath, ts, 'utf8');
  }
  return { ...parsed, preservedCount: Object.keys(existingIds).filter((id) => !parsed.matched[id]).length };
}

if (require.main === module) {
  const xmlPath = process.argv[2];
  if (!xmlPath) {
    console.error('Usage: node scripts/play-games/importPlayGamesResources.js <path-to-games-ids.xml>');
    process.exit(1);
  }
  const result = importFromXmlFile(xmlPath, { allowPartial: process.argv.includes('--partial') });
  console.log(JSON.stringify(result, null, 2));
}

module.exports = { parseGamesIdsXml, readExistingRemoteIds, renderPlayGamesMapTs, importFromXmlFile };
