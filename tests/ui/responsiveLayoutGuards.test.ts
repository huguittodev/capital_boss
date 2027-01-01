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

describe('Phase 1.6.3.3.1 — Responsive Layout & Formatting Structural Guards', () => {
  it('MarketAssetRow keeps ticker off the name line and uses locale-aware formatters', () => {
    const src = readRepoFile('src/features/investing/components/MarketAssetRow.tsx');
    expect(src).toContain('formatPercent(');
    expect(src).toContain('formatRatePerHour(');
    expect(src).toContain('useWindowDimensions');
    expect(src).not.toContain('.toFixed(');
    expect(src).not.toContain('nameLine');
  });

  it('MarketAssetListView primary pills enforce equal-height centering and wrap-safe controls', () => {
    const src = readRepoFile('src/features/investing/components/MarketAssetListView.tsx');
    expect(src).toContain('investing.discovery.deepDeclinesShort');
    expect(src).toContain('investing.discovery.biggestGainsShort');
    expect(src).toContain("alignItems: 'stretch'");
    expect(src).toContain("justifyContent: 'center'");
    expect(src).toContain("textAlign: 'center'");
    expect(src).toContain('minHeight: 38');
    expect(src).toContain('minHeight: 40');
    expect(src).toContain("flexWrap: 'wrap'");
  });

  it('ObsidianPrimitives enforces centered labels and accessible touch heights', () => {
    const src = readRepoFile('src/components/ui/ObsidianPrimitives.tsx');
    expect(src).toContain("textAlign: 'center'");
    expect(src).toContain("alignItems: 'stretch'");
    expect(src).toContain('maxFontSizeMultiplier={1.35}');
    expect(src).toContain('maxFontSizeMultiplier={1.3}');
  });

  it('AdBannerSlot preserves compact 320x50 dp production banner invariants verbatim', () => {
    const src = readRepoFile('src/components/AdBannerSlot.tsx');
    expect(src).toContain('export const COMPACT_BANNER_CREATIVE_HEIGHT = 50;');
    expect(src).toContain('export const COMPACT_BANNER_PADDING_TOP = 4;');
    expect(src).toContain('export const COMPACT_BANNER_MIN_PADDING_BOTTOM = 4;');
    expect(src).toContain("return bannerAdSize?.BANNER ?? 'BANNER';");
  });

  it('EarningsScreen uses parameterized grammatical level label instead of raw concatenation', () => {
    const src = readRepoFile('src/features/earnings/EarningsScreen.tsx');
    expect(src).toContain("t('earnings.tapLevelLabel', { level: tapLevel })");
    expect(src).not.toContain("{tapLevel} {t('common.level')}");
  });

  it('eliminates raw .toFixed( in audited user-facing percentage/rate display files', () => {
    const guardedFiles = [
      'src/features/investing/components/MarketAssetRow.tsx',
      'src/features/economy/NewspaperScreen.tsx',
      'src/features/residence/VaultChamberScreen.tsx',
      'src/features/businesses/sectors/NeobankSectorView.tsx',
      'src/features/businesses/sectors/AiLabSectorView.tsx',
    ];
    for (const rel of guardedFiles) {
      const src = readRepoFile(rel);
      expect({ file: rel, hasRawToFixed: src.includes('.toFixed(') }).toEqual({
        file: rel,
        hasRawToFixed: false,
      });
    }
    const fmtSrc = readRepoFile('src/features/investing/marketFormatters.ts');
    expect(fmtSrc).toContain('formatPercent(');
    expect(fmtSrc).not.toContain('pct.toFixed(');
  });

  it('guards MultiplayerFoundationView and CoopContractsPanel against narrow-width overlap and copy regressions', () => {
    const mpHub = readRepoFile('src/features/multiplayer/components/MultiplayerFoundationView.tsx');
    expect(mpHub).toContain('heroBottomTopRow');
    expect(mpHub).toContain('heroExplainRow');
    expect(mpHub).toMatch(/stageSummaryRow:\s*\{[\s\S]*?minWidth:\s*0/);
    expect(mpHub).toMatch(/stageSummaryText:\s*\{[\s\S]*?flexShrink:\s*1/);

    const soloHub = readRepoFile('src/features/businesses/BusinessesScreen.tsx');
    expect(soloHub).toMatch(/stageSummaryRow:\s*\{[\s\S]*?minWidth:\s*0/);

    const contracts = readRepoFile('src/features/multiplayer/components/CoopContractsPanel.tsx');
    expect(contracts).toContain('multiplayer.contracts.targetUnitsTechLabel');
  });

  it('guards Phase 2.4 Mergers/Ecosystem hub, Auction benefits, Fashion House, and Game Studio themes against narrow-width clipping', () => {
    const mergers = readRepoFile('src/features/businesses/MergersScreen.tsx');
    expect(mergers).toMatch(/hubTabPill:\s*\{[\s\S]*?minHeight:\s*40/);
    expect(mergers).toContain('statusBadgeRow');
    expect(mergers).toMatch(/activePairBox:\s*\{[\s\S]*?flexWrap:\s*'wrap'/);
    expect(mergers).toMatch(/selectChip:\s*\{[\s\S]*?maxWidth:\s*'100%'/);

    const auction = readRepoFile('src/features/businesses/sectors/AuctionHouseSectorView.tsx');
    expect(auction).toMatch(/benefitsRowLabel:\s*\{[\s\S]*?minWidth:\s*120/);

    const fashion = readRepoFile('src/features/businesses/sectors/FashionHouseSectorView.tsx');
    expect(fashion).toContain('minimumFontScale={0.74}');

    const studio = readRepoFile('src/features/businesses/sectors/GameStudioSectorView.tsx');
    expect(studio).toMatch(/optionCard:\s*\{[\s\S]*?flexBasis:\s*'47%'[\s\S]*?minWidth:\s*132/);
    expect(studio).toContain('confirmScrollContent');
  });
});
