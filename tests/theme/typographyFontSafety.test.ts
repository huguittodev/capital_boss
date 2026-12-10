import { fontFamilies, typography } from '@/theme/tokens';

interface FsModule {
  readdirSync: (
    dir: string,
    opts: { withFileTypes: true },
  ) => Array<{ name: string; isDirectory: () => boolean; isFile: () => boolean }>;
  readFileSync: (filePath: string, encoding: 'utf8') => string;
  existsSync: (filePath: string) => boolean;
}

interface PathModule {
  resolve: (...segments: string[]) => string;
  join: (...segments: string[]) => string;
  relative: (from: string, to: string) => string;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as FsModule;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as PathModule;

declare const __dirname: string;

const ROOT_DIR = path.resolve(__dirname, '../..');
const SRC_DIR = path.join(ROOT_DIR, 'src');

function collectSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
    } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

describe('theme/typographyFontSafety (Android font & clipping regression guards)', () => {
  it('registers all four static Inter faces natively in app.json via expo-font', () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'app.json'), 'utf8')) as {
      expo: {
        plugins: unknown[];
      };
    };

    const pluginEntry = appJson.expo.plugins.find(
      (
        entry,
      ): entry is [
        string,
        {
          ios: { fonts: string[] };
          android: {
            fonts: Array<{
              fontFamily: string;
              fontDefinitions: Array<{ path: string; weight: number }>;
            }>;
          };
        },
      ] => Array.isArray(entry) && entry[0] === 'expo-font',
    );
    expect(pluginEntry).toBeDefined();

    const config = pluginEntry![1];
    const expectedFamilies = new Map<string, number>([
      [fontFamilies.regular, 400],
      [fontFamilies.medium, 500],
      [fontFamilies.semibold, 600],
      [fontFamilies.bold, 700],
    ]);

    expect(config.android.fonts).toHaveLength(4);
    for (const def of config.android.fonts) {
      const expectedWeight = expectedFamilies.get(def.fontFamily);
      expect(expectedWeight).toBeDefined();
      expect(def.fontDefinitions).toHaveLength(1);
      expect(def.fontDefinitions[0]!.weight).toBe(expectedWeight);
      expect(fs.existsSync(path.join(ROOT_DIR, def.fontDefinitions[0]!.path))).toBe(true);
    }

    expect(config.ios.fonts).toHaveLength(4);
    for (const iosPath of config.ios.fonts) {
      expect(fs.existsSync(path.join(ROOT_DIR, iosPath))).toBe(true);
    }
  });

  it('defines every typography preset with a static Inter fontFamily and omits fontWeight', () => {
    const validFamilies = new Set<string>(Object.values(fontFamilies));
    for (const [presetName, preset] of Object.entries(typography)) {
      expect(validFamilies.has(preset.fontFamily)).toBe(true);
      expect((preset as Record<string, unknown>).fontWeight).toBeUndefined();
      expect(presetName.length).toBeGreaterThan(0);
    }
  });

  it('prevents React Native fontWeight style overrides and unstyled fontSize blocks across src/', () => {
    const files = collectSourceFiles(SRC_DIR);
    expect(files.length).toBeGreaterThan(0);

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const relPath = path.relative(ROOT_DIR, filePath);

      // RN styles use `fontWeight: ...`; SVG JSX attributes use `fontWeight="..."`.
      const styleWeightMatches = content.match(/\bfontWeight\s*:/g);
      expect({ file: relPath, styleWeightMatches }).toEqual({
        file: relPath,
        styleWeightMatches: null,
      });

      if (relPath === 'src/theme/tokens.ts') {
        continue;
      }

      const fontSizeBlocks = content.match(/\{[^{}]*\bfontSize\s*:[^{}]*\}/g) ?? [];
      for (const block of fontSizeBlocks) {
        const hasTypographyOrFamily =
          block.includes('...typography.') || /\bfontFamily\s*:/.test(block);
        expect({ file: relPath, block, hasTypographyOrFamily }).toEqual({
          file: relPath,
          block,
          hasTypographyOrFamily: true,
        });
      }
    }
  });

  it('gates <Stack> mounting on fontsReady in src/app/_layout.tsx', () => {
    const layoutSource = fs.readFileSync(path.join(SRC_DIR, 'app', '_layout.tsx'), 'utf8');
    expect(layoutSource).toMatch(/const\s+fontsReady\s*=/);
    expect(layoutSource).toMatch(/\{fontsReady\s*\?\s*\(/);
    expect(layoutSource).toContain('<Stack');
  });
});
