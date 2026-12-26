import { ACHIEVEMENTS_CATALOG } from '@/config/achievements';
import { PLAY_GAMES_ACHIEVEMENT_MAP } from '@/config/playGamesAchievementMap';
import { resolvePlayGamesAchievementId } from '@/services/playGames';

const { execFileSync } = require('child_process') as {
  execFileSync: (
    command: string,
    args: readonly string[],
    options?: { readonly encoding?: string; readonly cwd?: string },
  ) => string;
};
const fs = require('fs') as {
  mkdtempSync: (prefix: string) => string;
  copyFileSync: (src: string, dest: string) => void;
  writeFileSync: (filePath: string, content: string, encoding: string) => void;
  readFileSync: (filePath: string, encoding: string) => string;
  rmSync: (targetPath: string, options?: { readonly recursive?: boolean; readonly force?: boolean }) => void;
};
const os = require('os') as { tmpdir: () => string };
const path = require('path') as {
  join: (...parts: string[]) => string;
  resolve: (...parts: string[]) => string;
};

const {
  DEFAULT_LOCALE,
  SECONDARY_LOCALES,
  MAX_TOTAL_XP,
  MIN_INCREMENTAL_STEPS,
  MAX_INCREMENTAL_STEPS,
  parseAchievementsCatalog,
  buildBulkImportCsvs,
  summarizeCatalog,
} = require('../../scripts/play-games/catalogBuilder') as {
  DEFAULT_LOCALE: string;
  SECONDARY_LOCALES: readonly string[];
  MAX_TOTAL_XP: number;
  MIN_INCREMENTAL_STEPS: number;
  MAX_INCREMENTAL_STEPS: number;
  parseAchievementsCatalog: () => Array<{
    readonly id: string;
    readonly rarity: string;
    readonly xp: number;
    readonly incremental: boolean;
    readonly maxSteps: number | null;
    readonly hidden: boolean;
    readonly enTitleCsv: string;
    readonly enDescCsv: string;
    readonly esTitleCsv: string;
    readonly esDescCsv: string;
    readonly playGamesEnvKey: string;
  }>;
  buildBulkImportCsvs: (entries: unknown[]) => {
    readonly metadataCsv: string;
    readonly localizationsCsv: string;
    readonly iconsMappingsCsv: string;
  };
  summarizeCatalog: (entries: unknown[]) => {
    readonly totalCount: number;
    readonly standardCount: number;
    readonly incrementalCount: number;
    readonly hiddenCount: number;
    readonly totalXp: number;
    readonly reservedXp: number;
  };
};

const { validateImportPackage } = require('../../scripts/play-games/validateImportPackage') as {
  validateImportPackage: (opts: {
    readonly writeReport?: boolean;
    readonly zipPath?: string;
    readonly artifactDir?: string;
  }) => {
    readonly ok: boolean;
    readonly errors: readonly string[];
    readonly stats: {
      readonly totalAchievements: number;
      readonly standardCount: number;
      readonly incrementalCount: number;
      readonly hiddenCount: number;
      readonly uniqueIconsVerified: number;
      readonly totalXp: number;
    };
  };
};

const { parseGamesIdsXml, readExistingRemoteIds, importFromXmlFile } = require('../../scripts/play-games/importPlayGamesResources') as {
  parseGamesIdsXml: (
    xml: string,
    entries: unknown[],
  ) => {
    readonly matched: Record<string, string>;
    readonly unmatchedXml: readonly unknown[];
    readonly missingLocalIds: readonly string[];
  };
  readExistingRemoteIds: (filePath: string) => Record<string, string>;
  importFromXmlFile: (
    xmlFilePath: string,
    options?: {
      readonly outPath?: string;
      readonly allowPartial?: boolean;
      readonly preserveExisting?: boolean;
      readonly dryRun?: boolean;
    },
  ) => {
    readonly matched: Record<string, string>;
    readonly preservedCount: number;
  };
};

describe('playGames Phase 1.2 catalog, bulk import ZIP & mapping', () => {
  it('builds exact 70-achievement CSV catalog with 1,305 XP, 55 standard / 15 incremental, 4 hidden, and zero raw commas', () => {
    const entries = parseAchievementsCatalog();
    const summary = summarizeCatalog(entries);
    const csvs = buildBulkImportCsvs(entries);

    expect(summary.totalCount).toBe(70);
    expect(summary.standardCount).toBe(55);
    expect(summary.incrementalCount).toBe(15);
    expect(summary.hiddenCount).toBe(4);
    expect(summary.totalXp).toBe(1305);
    expect(summary.reservedXp).toBe(MAX_TOTAL_XP - 1305);

    for (const e of entries) {
      expect(e.xp % 5).toBe(0);
      expect(e.xp).toBeGreaterThanOrEqual(5);
      expect(e.xp).toBeLessThanOrEqual(200);
      if (e.incremental) {
        expect(e.maxSteps).not.toBeNull();
        expect(e.maxSteps!).toBeGreaterThanOrEqual(MIN_INCREMENTAL_STEPS);
        expect(e.maxSteps!).toBeLessThanOrEqual(MAX_INCREMENTAL_STEPS);
      } else {
        expect(e.maxSteps).toBeNull();
      }
      expect(e.enTitleCsv).not.toContain(',');
      expect(e.enDescCsv).not.toContain(',');
      expect(e.esTitleCsv).not.toContain(',');
      expect(e.esDescCsv).not.toContain(',');
    }

    const metaRows = csvs.metadataCsv.trim().split('\n');
    const locRows = csvs.localizationsCsv.trim().split('\n');
    const mapRows = csvs.iconsMappingsCsv.trim().split('\n');
    expect(metaRows).toHaveLength(70);
    expect(locRows).toHaveLength(70);
    expect(mapRows).toHaveLength(70);
    metaRows.forEach((r) => expect(r.split(',')).toHaveLength(7));
    expect(DEFAULT_LOCALE).toBe('en-US');
    expect(SECONDARY_LOCALES).toEqual(['es-ES']);
    locRows.forEach((r) => {
      const cols = r.split(',');
      expect(cols).toHaveLength(4);
      expect(cols[3]).toBe('es-ES');
      expect(cols[3]).not.toBe(DEFAULT_LOCALE);
    });
    mapRows.forEach((r) => expect(r.split(',')).toHaveLength(2));
  });

  it('passes full independent validation on the generated bulk-import ZIP', () => {
    const result = validateImportPackage({ writeReport: false });
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.stats.totalAchievements).toBe(70);
    expect(result.stats.standardCount).toBe(55);
    expect(result.stats.incrementalCount).toBe(15);
    expect(result.stats.hiddenCount).toBe(4);
    expect(result.stats.uniqueIconsVerified).toBe(70);
    expect(result.stats.totalXp).toBe(1305);
  });

  it('parses Google Play Console games-ids.xml cleanly against catalog entries', () => {
    const entries = parseAchievementsCatalog();
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="app_id" translatable="false">145149838632</string>
  <string name="achievement_first_business" translatable="false">TEST_REMOTE_1</string>
  <string name="achievement_obsidian_legend" translatable="false">TEST_REMOTE_2</string>
</resources>`;
    const parsed = parseGamesIdsXml(xml, entries);
    expect(parsed.unmatchedXml).toEqual([]);
    expect(parsed.matched.first_business).toBe('TEST_REMOTE_1');
    expect(parsed.matched.obsidian_legend).toBe('TEST_REMOTE_2');
    expect(parsed.missingLocalIds).toHaveLength(68);
  });

  it('rejects AchievementsLocalizations.csv rows that use the game default locale (en-US)', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-pg-locale-test-'));
    try {
      const sourceZip = path.resolve(
        process.cwd(),
        'artifacts/play-games/phase-1.2/capital-boss-achievements-import.zip',
      );
      const badZip = path.join(tmpDir, 'bad-locale.zip');
      fs.copyFileSync(sourceZip, badZip);

      const badLocContent = execFileSync('unzip', ['-p', sourceZip, 'AchievementsLocalizations.csv'], {
        encoding: 'utf8',
      }).replace(/,es-ES\n/, `,${DEFAULT_LOCALE}\n`);
      const badLocPath = path.join(tmpDir, 'AchievementsLocalizations.csv');
      fs.writeFileSync(badLocPath, badLocContent, 'utf8');
      execFileSync('zip', ['-q', '-u', badZip, 'AchievementsLocalizations.csv'], { cwd: tmpDir });

      const result = validateImportPackage({
        writeReport: false,
        artifactDir: tmpDir,
        zipPath: badZip,
      });
      expect(result.ok).toBe(false);
      expect(result.errors.some((e) => e.includes('default locale (en-US)'))).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('keeps PLAY_GAMES_ACHIEVEMENT_MAP synchronized with 70/70 real CgkI IDs from games-ids.xml', () => {
    const entries = parseAchievementsCatalog();
    const xml = fs.readFileSync(
      path.resolve(process.cwd(), 'artifacts/play-games/phase-1.2/games-ids.xml'),
      'utf8',
    );
    const parsed = parseGamesIdsXml(xml, entries);
    expect(parsed.unmatchedXml).toEqual([]);
    expect(parsed.missingLocalIds).toEqual([]);

    const keys = Object.keys(PLAY_GAMES_ACHIEVEMENT_MAP);
    expect(keys).toHaveLength(70);
    const seenRemoteIds = new Set<string>();
    for (const spec of ACHIEVEMENTS_CATALOG) {
      const mapped = PLAY_GAMES_ACHIEVEMENT_MAP[spec.id];
      expect(mapped).toBeDefined();
      expect(mapped!.localId).toBe(spec.id);
      expect(mapped!.playGamesEnvKey).toBe(spec.playGamesEnvKey);
      expect(mapped!.remoteId).toMatch(/^CgkI[A-Za-z0-9_-]{8,}$/);
      expect(mapped!.remoteId).toBe(parsed.matched[spec.id]);
      expect(seenRemoteIds.has(mapped!.remoteId!)).toBe(false);
      seenRemoteIds.add(mapped!.remoteId!);
      expect(resolvePlayGamesAchievementId(spec.id, {})).toBe(mapped!.remoteId);
    }
    expect(seenRemoteIds.size).toBe(70);
  });

  it('preserves existing real remote IDs when running partial importFromXmlFile', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-pg-preserve-test-'));
    try {
      const mapCopy = path.join(tmpDir, 'playGamesAchievementMap.ts');
      fs.copyFileSync(
        path.resolve(process.cwd(), 'src/config/playGamesAchievementMap.ts'),
        mapCopy,
      );
      const partialXml = path.join(tmpDir, 'partial.xml');
      fs.writeFileSync(
        partialXml,
        `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="achievement_from_nothing" translatable="false">CgkIqIrr3JwEEAIQQw</string>
</resources>`,
        'utf8',
      );
      const result = importFromXmlFile(partialXml, { outPath: mapCopy, allowPartial: true });
      expect(result.preservedCount).toBe(69);
      const after = readExistingRemoteIds(mapCopy);
      expect(Object.keys(after)).toHaveLength(70);
      expect(after.net_worth_1k).toBe('CgkIqIrr3JwEEAIQQw');
      expect(after.obsidian_legend).toBe(PLAY_GAMES_ACHIEVEMENT_MAP.obsidian_legend?.remoteId);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
