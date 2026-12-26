'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const {
  ROOT_DIR,
  MAX_ACHIEVEMENTS_LIFETIME,
  MAX_TOTAL_XP,
  parseAchievementsCatalog,
  buildBulkImportCsvs,
  summarizeCatalog,
} = require('./catalogBuilder');
const { generateAllAchievementIcons } = require('./renderAchievementIcons');
const { validateImportPackage } = require('./validateImportPackage');

const ARTIFACT_DIR = path.join(ROOT_DIR, 'artifacts/play-games/phase-1.2');
const ICONS_DIR = path.join(ARTIFACT_DIR, 'icons');
const ZIP_STAGE_DIR = path.join(ARTIFACT_DIR, '_stage_zip');
const ZIP_PATH = path.join(ARTIFACT_DIR, 'capital-boss-achievements-import.zip');

function escMd(s) {
  return String(s || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function writeReports(entries, summary, csvs) {
  // 1. JSON inventory (machine-readable for Phase 1.2/1.4 tooling)
  fs.writeFileSync(
    path.join(ARTIFACT_DIR, 'achievement-inventory.json'),
    JSON.stringify({ summary, achievements: entries }, null, 2),
    'utf8',
  );

  // 2. Markdown inventory
  const invRows = entries
    .map(
      (e) =>
        `| ${e.listOrder} | \`${e.id}\` | ${escMd(e.enTitleCsv)} | ${escMd(e.esTitleCsv)} | ${e.rarity} | ${e.xp} | ${e.gpgsType}${e.maxSteps ? ` (${e.maxSteps})` : ''} | ${e.hidden ? 'Hidden' : 'Revealed'} | \`${e.iconFileName}\` | \`${e.playGamesEnvKey}\` |`,
    )
    .join('\n');
  fs.writeFileSync(
    path.join(ARTIFACT_DIR, 'achievement-inventory.md'),
    [
      '# Capital Boss — Google Play Games Achievement Inventory (Phase 1.2)',
      '',
      `Total: **${summary.totalCount}** | Standard: **${summary.standardCount}** | Incremental: **${summary.incrementalCount}** | Hidden: **${summary.hiddenCount}** | Total XP: **${summary.totalXp} / ${MAX_TOTAL_XP}**`,
      '',
      '| # | Local ID | EN Name (CSV) | ES Name (CSV) | Rarity | XP | Type | State | Icon | Env Key |',
      '| :---: | :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- | :--- |',
      invRows,
      '',
    ].join('\n'),
    'utf8',
  );

  // 3. XP Distribution report
  const rarityOrder = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
  const xpRows = rarityOrder
    .map((r) => {
      const b = summary.byRarity[r] || { count: 0, xpEach: 0, totalXp: 0 };
      return `| ${r} | ${b.count} | ${b.xpEach} | ${b.totalXp} |`;
    })
    .join('\n');
  fs.writeFileSync(
    path.join(ARTIFACT_DIR, 'xp-distribution-report.md'),
    [
      '# XP Distribution Report — Capital Boss (Phase 1.2)',
      '',
      '| Rarity | Count | XP per Achievement | Total XP |',
      '| :--- | :---: | :---: | :---: |',
      xpRows,
      `| **Total** | **${summary.totalCount}** | — | **${summary.totalXp}** |`,
      '',
      `- Official Google Play Games XP limit: **${MAX_TOTAL_XP} XP** (multiples of 5, 5..200 XP per achievement).`,
      `- **Future reserve:** **${summary.reservedXp} XP** and **${MAX_ACHIEVEMENTS_LIFETIME - summary.totalCount} achievement slots** reserved for Phases 2–6 (Production Chains, Cooperative Businesses, Multiplayer, Marketplace, Virtual Stock Market).`,
      '- Google Play Games XP is completely separate from in-game rewards (the 6 exclusive cosmetic bank cards remain unchanged).',
      '',
    ].join('\n'),
    'utf8',
  );

  // 4. Standard vs Incremental & CSV comma sanitization report
  const incRows = entries
    .filter((e) => e.incremental)
    .map(
      (e) =>
        `| ${e.listOrder} | \`${e.id}\` | ${e.maxSteps} | \`${e.progressSource}\` | \`${e.conversionFormula}\` | ${e.hidden ? 'Hidden' : 'Revealed'} |`,
    )
    .join('\n');
  const commaRows = entries
    .flatMap((e) =>
      e.commaSanitizations.map(
        (d) => `| \`${e.id}\` | \`${d.field}\` | ${escMd(d.original)} | ${escMd(d.exported)} |`,
      ),
    )
    .join('\n');
  fs.writeFileSync(
    path.join(ARTIFACT_DIR, 'achievement-type-mapping.md'),
    [
      '# Achievement Type Mapping & CSV Sanitization Report (Phase 1.2)',
      '',
      `- **Standard:** ${summary.standardCount} (including all 11 \`decimal.js\` monetary milestones, \`one_time\`, \`current_state\`, \`composite\`, and \`target = 1\` counters).`,
      `- **Incremental:** ${summary.incrementalCount} (strictly monotonic integer counters with \`2 <= steps <= 10,000\`).`,
      '- **Overflow, rounding & monotonicity rule:** `clampInt(raw, 0, maxSteps) = Math.min(maxSteps, Math.max(0, Math.floor(raw)))`. Values exceeding `maxSteps` clamp safely; calls in Phase 1.4 use idempotent `setStepsImmediate()`.',
      '',
      '## Incremental Achievements (15)',
      '',
      '| # | Local ID | Max Steps | Local Progress Source | Formula | Initial State |',
      '| :---: | :--- | :---: | :--- | :--- | :---: |',
      incRows,
      '',
      '## CSV Comma Sanitization Diff (In-App `en.json` / `es.json` Unchanged)',
      '',
      'Google Play Console forbids raw commas inside bulk-import CSV fields. Only the exported CSV rows were sanitized:',
      '',
      '| Local ID | Field | Original (In-App) | Exported (Play Console CSV) |',
      '| :--- | :--- | :--- | :--- |',
      commaRows || '| — | — | None | None |',
      '',
    ].join('\n'),
    'utf8',
  );

  // 5. Spanish import instructions
  fs.writeFileSync(
    path.join(ARTIFACT_DIR, 'IMPORT_INSTRUCTIONS_ES.md'),
    [
      '# Instrucciones de importación masiva en Google Play Console — Capital Boss (Fase 1.2)',
      '',
      '## Archivos generados',
      '- ZIP para importar: `artifacts/play-games/phase-1.2/capital-boss-achievements-import.zip`',
      '- Hoja de contacto de los 70 iconos: `artifacts/play-games/phase-1.2/achievement-icons-contact-sheet.png`',
      '- Informe de validación: `artifacts/play-games/phase-1.2/import-validation-report.md`',
      '',
      '## Pasos exactos (NO publicar todavía)',
      '1. Revisa visualmente `achievement-icons-contact-sheet.png` para aprobar los 70 iconos.',
      '2. Entra en **Google Play Console → Capital Boss (`com.capitalboss.app`) → Aumentar usuarios → Play Games Services → Configuración y gestión → Propiedades** y **verifica que el idioma `es-ES` (Español - España) está añadido** junto a `en-US` (predeterminado). *Obligatorio antes de importar `AchievementsLocalizations.csv`.*',
      '3. Ve a **Play Games Services → Configuración y gestión → Logros**.',
      '4. Pulsa **Importar logros** (o *Cargar / Importar archivo ZIP*) y sube `capital-boss-achievements-import.zip`.',
      '5. Revisa cualquier advertencia o error del importador y verifica:',
      '   - **70 logros** importados.',
      '   - **55 estándar + 15 incrementales**.',
      '   - **4 ocultos** (`against_all_odds`, `exclusive_acquisition`, `ultimate_rival`, `obsidian_legend`).',
      '   - **1.305 XP totales** (695 XP reservados para Fases 2–6).',
      '   - Traducciones **en-US** y **es-ES** correctas.',
      '6. **NO pulses Publicar** todavía (deja el proyecto y los logros en borrador hasta probarlos en Fase 1.3–1.5).',
      '7. En la pantalla de Logros, pulsa **Obtener recursos** → pestaña **Android** → copia o descarga el archivo XML (`games-ids.xml`) y compártelo (son IDs públicos `CgkI...`, no secretos).',
      '8. Ejecutaremos `node scripts/play-games/importPlayGamesResources.js <ruta-games-ids.xml>` para rellenar automáticamente `src/config/playGamesAchievementMap.ts` sin copiar 70 IDs a mano.',
      '',
    ].join('\n'),
    'utf8',
  );

  // Also keep standalone copies of CSVs for easy human inspection (not inside ZIP)
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'AchievementsMetadata.csv'), csvs.metadataCsv, 'utf8');
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'AchievementsLocalizations.csv'), csvs.localizationsCsv, 'utf8');
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'AchievementsIconsMappings.csv'), csvs.iconsMappingsCsv, 'utf8');
}

function generateImportPackage() {
  fs.rmSync(ARTIFACT_DIR, { recursive: true, force: true });
  fs.mkdirSync(ZIP_STAGE_DIR, { recursive: true });

  const entries = parseAchievementsCatalog(ROOT_DIR);
  const summary = summarizeCatalog(entries);
  const csvs = buildBulkImportCsvs(entries);

  const { contactSheetBuf } = generateAllAchievementIcons(ROOT_DIR, entries, ICONS_DIR);
  fs.writeFileSync(path.join(ARTIFACT_DIR, 'achievement-icons-contact-sheet.png'), contactSheetBuf);

  // Stage flat ZIP root: 3 CSVs + 70 PNGs
  fs.writeFileSync(path.join(ZIP_STAGE_DIR, 'AchievementsMetadata.csv'), csvs.metadataCsv, 'utf8');
  fs.writeFileSync(path.join(ZIP_STAGE_DIR, 'AchievementsLocalizations.csv'), csvs.localizationsCsv, 'utf8');
  fs.writeFileSync(path.join(ZIP_STAGE_DIR, 'AchievementsIconsMappings.csv'), csvs.iconsMappingsCsv, 'utf8');
  for (const entry of entries) {
    fs.copyFileSync(path.join(ICONS_DIR, entry.iconFileName), path.join(ZIP_STAGE_DIR, entry.iconFileName));
  }

  const fileNames = fs.readdirSync(ZIP_STAGE_DIR).sort();
  execFileSync('zip', ['-q', '-X', ZIP_PATH, ...fileNames], { cwd: ZIP_STAGE_DIR });
  fs.rmSync(ZIP_STAGE_DIR, { recursive: true, force: true });

  writeReports(entries, summary, csvs);
  const validation = validateImportPackage({ rootDir: ROOT_DIR, artifactDir: ARTIFACT_DIR, zipPath: ZIP_PATH });
  if (!validation.ok) {
    throw new Error(`Import package validation failed:\n${validation.errors.join('\n')}`);
  }
  return { entries, summary, validation };
}

if (require.main === module) {
  const { summary, validation } = generateImportPackage();
  console.log('Generated Phase 1.2 import package successfully.');
  console.log(JSON.stringify({ summary, validation }, null, 2));
}

module.exports = { generateImportPackage, ARTIFACT_DIR, ZIP_PATH };
