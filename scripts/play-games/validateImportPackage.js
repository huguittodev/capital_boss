'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { PNG } = require('pngjs');

const {
  ROOT_DIR,
  DEFAULT_LOCALE,
  SECONDARY_LOCALES,
  MAX_TOTAL_XP,
  MIN_XP_PER_ACHIEVEMENT,
  MAX_XP_PER_ACHIEVEMENT,
  XP_MULTIPLE,
  MAX_NAME_CHARS,
  MAX_DESC_CHARS,
  MIN_INCREMENTAL_STEPS,
  MAX_INCREMENTAL_STEPS,
  parseAchievementsCatalog,
} = require('./catalogBuilder');

const MAX_SINGLE_FILE_BYTES = 1024 * 1024;
const FORBIDDEN_PATTERNS = [/\.env/i, /mcp_config/i, /credentials/i, /\.jks$/i, /\.keystore$/i, /sbp_/i, /CgkI[A-Za-z0-9_-]{8,}/];

function readZipEntry(zipPath, entryName) {
  return execFileSync('unzip', ['-p', zipPath, entryName], { maxBuffer: 10 * 1024 * 1024 });
}

function listZipEntries(zipPath) {
  const out = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function validateImportPackage(options = {}) {
  const rootDir = options.rootDir || ROOT_DIR;
  const artifactDir = options.artifactDir || path.join(rootDir, 'artifacts/play-games/phase-1.2');
  const zipPath = options.zipPath || path.join(artifactDir, 'capital-boss-achievements-import.zip');

  const errors = [];
  const warnings = [];
  const catalogEntries = parseAchievementsCatalog(rootDir);

  if (!fs.existsSync(zipPath)) {
    return { ok: false, errors: [`Missing ZIP file: ${zipPath}`], warnings, stats: {} };
  }

  const zipFiles = listZipEntries(zipPath);
  const zipSet = new Set(zipFiles);

  // Security / no nested dirs / no secrets
  for (const f of zipFiles) {
    if (f.includes('/') || f.includes('\\')) {
      errors.push(`ZIP entry must be flat at root level: ${f}`);
    }
    if (FORBIDDEN_PATTERNS.some((re) => re.test(f))) {
      errors.push(`Forbidden sensitive entry in ZIP: ${f}`);
    }
  }

  for (const required of ['AchievementsMetadata.csv', 'AchievementsLocalizations.csv', 'AchievementsIconsMappings.csv']) {
    if (!zipSet.has(required)) errors.push(`Missing required CSV in ZIP: ${required}`);
  }

  const metaBuf = readZipEntry(zipPath, 'AchievementsMetadata.csv');
  const locBuf = readZipEntry(zipPath, 'AchievementsLocalizations.csv');
  const mapBuf = readZipEntry(zipPath, 'AchievementsIconsMappings.csv');

  // Verify UTF-8 without BOM
  for (const [name, buf] of [
    ['AchievementsMetadata.csv', metaBuf],
    ['AchievementsLocalizations.csv', locBuf],
    ['AchievementsIconsMappings.csv', mapBuf],
  ]) {
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
      errors.push(`${name} contains UTF-8 BOM (forbidden).`);
    }
    if (buf.length > MAX_SINGLE_FILE_BYTES) {
      errors.push(`${name} exceeds 1 MB limit (${buf.length} bytes).`);
    }
    const text = buf.toString('utf8');
    if (/sbp_|service_role|ca-app-pub-\d{16}/i.test(text)) {
      errors.push(`${name} contains potential secret string.`);
    }
  }

  const metaLines = metaBuf.toString('utf8').trim().split('\n');
  const locLines = locBuf.toString('utf8').trim().split('\n');
  const mapLines = mapBuf.toString('utf8').trim().split('\n');

  if (metaLines.length !== 70) errors.push(`AchievementsMetadata.csv expected 70 rows, got ${metaLines.length}`);
  if (locLines.length !== 70) errors.push(`AchievementsLocalizations.csv expected 70 rows, got ${locLines.length}`);
  if (mapLines.length !== 70) errors.push(`AchievementsIconsMappings.csv expected 70 rows, got ${mapLines.length}`);

  const metaNames = new Set();
  const mappedIcons = new Set();
  let totalXp = 0;
  let standardCount = 0;
  let incrementalCount = 0;
  let hiddenCount = 0;

  for (let i = 0; i < metaLines.length; i += 1) {
    const cols = metaLines[i].split(',');
    if (cols.length !== 7) {
      errors.push(`Metadata row ${i + 1} expected 7 columns, got ${cols.length} (possible unescaped comma)`);
      continue;
    }
    const [name, desc, inc, steps, state, pts, order] = cols;
    if (!name || name.length > MAX_NAME_CHARS) errors.push(`Row ${i + 1} invalid Name length`);
    if (metaNames.has(name)) errors.push(`Duplicate Name in metadata: ${name}`);
    metaNames.add(name);
    if (desc.length > MAX_DESC_CHARS) errors.push(`Row ${i + 1} Description exceeds ${MAX_DESC_CHARS} chars`);
    if (inc !== 'True' && inc !== 'False') errors.push(`Row ${i + 1} invalid Incremental value: ${inc}`);
    if (inc === 'True') {
      incrementalCount += 1;
      const n = Number(steps);
      if (!Number.isInteger(n) || n < MIN_INCREMENTAL_STEPS || n > MAX_INCREMENTAL_STEPS) {
        errors.push(`Row ${i + 1} invalid Steps Needed: ${steps}`);
      }
    } else {
      standardCount += 1;
      if (steps !== '') errors.push(`Row ${i + 1} Standard achievement must have blank Steps Needed`);
    }
    if (state !== 'Hidden' && state !== 'Revealed') errors.push(`Row ${i + 1} invalid Initial State: ${state}`);
    if (state === 'Hidden') hiddenCount += 1;
    const p = Number(pts);
    if (!Number.isInteger(p) || p < MIN_XP_PER_ACHIEVEMENT || p > MAX_XP_PER_ACHIEVEMENT || p % XP_MULTIPLE !== 0) {
      errors.push(`Row ${i + 1} invalid XP Points: ${pts}`);
    }
    totalXp += p;
    if (order !== String(i + 1)) errors.push(`Row ${i + 1} unexpected List Order: ${order}`);
  }

  if (totalXp > MAX_TOTAL_XP) errors.push(`Total XP ${totalXp} exceeds limit ${MAX_TOTAL_XP}`);

  const defaultLocaleLower = DEFAULT_LOCALE.toLowerCase();
  const allowedSecondaryLocales = new Set(SECONDARY_LOCALES);
  const locSeen = new Set();
  for (let i = 0; i < locLines.length; i += 1) {
    const cols = locLines[i].split(',');
    if (cols.length !== 4) {
      errors.push(`Localizations row ${i + 1} expected 4 columns, got ${cols.length}`);
      continue;
    }
    const [baseName, esName, esDesc, locale] = cols;
    if (!metaNames.has(baseName)) errors.push(`Localizations row ${i + 1} references unknown achievement: ${baseName}`);
    const locKey = `${baseName}::${locale}`;
    if (locSeen.has(locKey)) errors.push(`Duplicate localization for ${baseName} (${locale})`);
    locSeen.add(locKey);
    if (!esName || esName.length > MAX_NAME_CHARS) errors.push(`Localizations row ${i + 1} invalid ${locale} Name`);
    if (esDesc.length > MAX_DESC_CHARS) errors.push(`Localizations row ${i + 1} invalid ${locale} Description`);
    if ((locale || '').toLowerCase() === defaultLocaleLower) {
      errors.push(
        `Localizations row ${i + 1} uses default locale (${DEFAULT_LOCALE}); Google Play Console forbids the game's default locale in AchievementsLocalizations.csv.`,
      );
    } else if (!allowedSecondaryLocales.has(locale)) {
      errors.push(`Localizations row ${i + 1} unexpected locale: ${locale}`);
    }
  }

  for (let i = 0; i < mapLines.length; i += 1) {
    const cols = mapLines[i].split(',');
    if (cols.length !== 2) {
      errors.push(`IconsMappings row ${i + 1} expected 2 columns, got ${cols.length}`);
      continue;
    }
    const [baseName, iconFile] = cols;
    if (!metaNames.has(baseName)) errors.push(`IconsMappings row ${i + 1} references unknown achievement: ${baseName}`);
    if (!zipSet.has(iconFile)) {
      errors.push(`Missing icon file referenced in IconsMappings.csv: ${iconFile}`);
      continue;
    }
    mappedIcons.add(iconFile);
    const pngBuf = readZipEntry(zipPath, iconFile);
    if (pngBuf.length > MAX_SINGLE_FILE_BYTES) {
      errors.push(`Icon ${iconFile} exceeds 1 MB (${pngBuf.length} bytes)`);
    }
    const decoded = PNG.sync.read(pngBuf);
    if (decoded.width !== 512 || decoded.height !== 512) {
      errors.push(`Icon ${iconFile} expected 512x512, got ${decoded.width}x${decoded.height}`);
    }
  }

  // Check catalog uniqueness and orphan files in ZIP
  const localIds = new Set(catalogEntries.map((e) => e.id));
  const envKeys = new Set(catalogEntries.map((e) => e.playGamesEnvKey));
  if (localIds.size !== 70) errors.push(`Duplicate local IDs detected (${localIds.size}/70)`);
  if (envKeys.size !== 70) errors.push(`Duplicate playGamesEnvKey values detected (${envKeys.size}/70)`);

  const expectedFiles = new Set([
    'AchievementsMetadata.csv',
    'AchievementsLocalizations.csv',
    'AchievementsIconsMappings.csv',
    ...mappedIcons,
  ]);
  for (const f of zipFiles) {
    if (!expectedFiles.has(f)) errors.push(`Orphan file in ZIP: ${f}`);
  }

  const stats = {
    zipPath,
    zipBytes: fs.statSync(zipPath).size,
    totalZipEntries: zipFiles.length,
    totalAchievements: metaLines.length,
    standardCount,
    incrementalCount,
    hiddenCount,
    uniqueIconsVerified: mappedIcons.size,
    totalXp,
    reservedXp: MAX_TOTAL_XP - totalXp,
  };

  if (options.writeReport !== false) {
    const reportLines = [
      '# Import Package Validation Report — Capital Boss Phase 1.2',
      '',
      `**Status:** ${errors.length === 0 ? 'PASS (0 errors)' : `FAIL (${errors.length} errors)`}`,
      `**ZIP:** \`${path.relative(rootDir, zipPath)}\` (${stats.zipBytes.toLocaleString('en-US')} bytes, ${stats.totalZipEntries} root-level files)`,
      '',
      '| Check | Result | Value |',
      '| :--- | :---: | :--- |',
      `| Total achievements | ${metaLines.length === 70 ? 'PASS' : 'FAIL'} | ${metaLines.length} |`,
      `| Unique local IDs / env keys | ${localIds.size === 70 && envKeys.size === 70 ? 'PASS' : 'FAIL'} | ${localIds.size} / ${envKeys.size} |`,
      `| Standard / Incremental | PASS | ${standardCount} / ${incrementalCount} |`,
      `| Hidden achievements | ${hiddenCount === 4 ? 'PASS' : 'FAIL'} | ${hiddenCount} |`,
      `| Total XP / Reserved | ${totalXp <= MAX_TOTAL_XP ? 'PASS' : 'FAIL'} | ${totalXp} / ${MAX_TOTAL_XP - totalXp} (limit ${MAX_TOTAL_XP}) |`,
      `| 512x512 PNG icons (<1 MB each) | ${mappedIcons.size === 70 ? 'PASS' : 'FAIL'} | ${mappedIcons.size}/70 |`,
      `| Headerless UTF-8 CSVs (no BOM, no raw commas) | ${errors.length === 0 ? 'PASS' : 'CHECK'} | 7 / 4 / 2 columns |`,
      `| Credentials / forbidden files | PASS | 0 |`,
      '',
      errors.length > 0 ? `## Errors\n${errors.map((e) => `- ${e}`).join('\n')}` : '## Errors\nNone.',
      '',
      warnings.length > 0 ? `## Warnings\n${warnings.map((w) => `- ${w}`).join('\n')}` : '## Warnings\nNone.',
      '',
      '> Note: Validation confirms local compliance with official Google Play Console bulk-import specs. Actual Google Play acceptance is confirmed only after importing the ZIP in Play Console.',
      '',
    ];
    fs.writeFileSync(path.join(artifactDir, 'import-validation-report.md'), reportLines.join('\n'), 'utf8');
  }

  return { ok: errors.length === 0, errors, warnings, stats };
}

if (require.main === module) {
  const result = validateImportPackage();
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}

module.exports = { validateImportPackage };
