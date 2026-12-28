import { GAME_STUDIO_CONFIG, GAME_STUDIO_G4_CONFIG } from '@/config/businesses';
import {
  SAVE_SCHEMA_VERSION,
  advanceSimulationTo,
  buyBusiness,
  createInitialGameState,
  evaluateGameRoyaltyAt,
  migrateRawGameState,
  releaseGameProject,
  startGameProject,
  type GameState,
} from '@/engine';

const T0 = 1_700_000_000_000;

describe('database/gameStudioSaveCompatibility (Phase 1.6.5.1)', () => {
  it('preserves SAVE_SCHEMA_VERSION = 17 and wasTrendingLaunch across save normalization (GS-006)', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(17);
    let state = createInitialGameState(123, T0, 'Boss');
    state = { ...state, profile: { ...state.profile, balance: '1000000.00' } };
    const bought = buyBusiness(state, 'game_studio', 'Legacy Proof Studio', T0);
    if (!bought.ok) throw new Error('buy failed');
    const studioId = bought.business.id;
    const trending = bought.state.economy.trendingGameGenre ?? 'rpg';
    const started = startGameProject(bought.state, studioId, 'Trend Hit', trending, 'indie', 'story', T0);
    if (!started.ok) throw new Error('start failed');
    const rel = releaseGameProject(started.state, studioId, T0 + 60_000);
    if (!rel.ok) throw new Error('release failed');
    expect(rel.game.wasTrendingLaunch).toBe(true);

    // Simulate JSON roundtrip through SQLite save/load
    const raw = JSON.parse(JSON.stringify(rel.state));
    const mig1 = migrateRawGameState(raw, T0 + 60_000);
    expect(mig1.ok).toBe(true);
    if (!mig1.ok) return;
    const game1 = mig1.state.businesses.find((b) => b.id === studioId)!.gameStudioState!
      .publishedGames[0]!;
    expect(game1.wasTrendingLaunch).toBe(true);
    expect(game1.modelVersion).toBe('g4');

    // Repeated normalization idempotency
    const mig2 = migrateRawGameState(JSON.parse(JSON.stringify(mig1.state)), T0 + 60_000);
    expect(mig2.ok).toBe(true);
    if (!mig2.ok) return;
    expect(mig2.state.businesses.find((b) => b.id === studioId)!.gameStudioState!).toEqual(
      mig1.state.businesses.find((b) => b.id === studioId)!.gameStudioState!,
    );
  });

  it('grandfathers legacy active projects and legacy published game curves without changing entitlements', () => {
    let state = createInitialGameState(77, T0, 'Legacy');
    state = { ...state, profile: { ...state.profile, balance: '500000.00' } };
    const bought = buyBusiness(state, 'game_studio', 'Old Studio', T0);
    if (!bought.ok) throw new Error('buy failed');
    const studioId = bought.business.id;

    // Craft a pre-G4 legacy active project & legacy published game (no modelVersion field)
    const legacyState: GameState = {
      ...bought.state,
      businesses: bought.state.businesses.map((b) =>
        b.id !== studioId
          ? b
          : {
              ...b,
              gameStudioState: {
                ...b.gameStudioState!,
                activeProject: {
                  title: 'Legacy WIP',
                  genre: 'rpg',
                  scope: 'indie',
                  focus: 'story',
                  startedAtMs: T0,
                  endsAtMs: T0 + 45_000,
                },
                publishedGames: [
                  {
                    id: 'legacy-game-1',
                    title: 'Grandfathered Classic',
                    genre: 'rpg',
                    scope: 'indie',
                    focus: 'story',
                    score: 8.1,
                    copiesSold: 12000,
                    hourlyRoyalty: '5000.00',
                    peakHourlyRoyalty: '5000.00',
                    lifecyclePhase: 'peak',
                    reviews: [],
                    patchedAtMs: null,
                    boostStartedAtMs: null,
                    boostEndsAtMs: null,
                    dlcReleasedAtMs: null,
                    franchiseId: null,
                    franchiseName: null,
                    installmentNumber: 1,
                    totalRevenueEarned: '150.00',
                    launchPayout: '72000.00',
                    revenueCarry: '0',
                    salesCurveHistory: ['5000.00'],
                    releasedAtMs: T0 - 30_000,
                    archivedAtMs: null,
                    wasTrendingLaunch: true,
                  },
                ],
              },
            },
      ),
    };

    const migrated = migrateRawGameState(JSON.parse(JSON.stringify(legacyState)), T0 + 50_000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;

    const studio = migrated.state.businesses.find((b) => b.id === studioId)!.gameStudioState!;
    const legacyGame = studio.publishedGames[0]!;
    expect(legacyGame.modelVersion).toBe('legacy');
    expect(legacyGame.wasTrendingLaunch).toBe(true);
    expect(legacyGame.launchPayout).toBe('72000.00');
    expect(legacyGame.totalRevenueEarned).toBe('150.00');

    // Legacy curve enters maturity right after legacy 120s peak (NOT G4 900s peak!)
    expect(evaluateGameRoyaltyAt(legacyGame, legacyGame.releasedAtMs + 130_000).phase).toBe(
      'maturity',
    );
    expect(
      evaluateGameRoyaltyAt(legacyGame, legacyGame.releasedAtMs + 130_000).hourlyRoyalty.lt(5000),
    ).toBe(true);

    // Legacy active project completes under legacy path without requiring playtest
    const rel = releaseGameProject(migrated.state, studioId, T0 + 50_000);
    expect(rel.ok).toBe(true);
    if (rel.ok) {
      expect(rel.game.modelVersion).toBe('legacy');
      expect(rel.game.title).toBe('Legacy WIP');
    }

    // Legacy game continues settling smoothly under advanceSimulationTo
    const adv = advanceSimulationTo(migrated.state, T0 + 90_000, { logOfflineTransaction: false });
    expect(adv.state.businesses.find((b) => b.id === studioId)!.gameStudioState!.publishedGames).toHaveLength(1);
    expect(GAME_STUDIO_CONFIG.SCOPES[0]!.peakSeconds).toBe(120);
  });

  it('caps compactHistory at MAX_COMPACT_HISTORY and sanitizes malformed optional fields', () => {
    let state = createInitialGameState(5, T0, 'Boss');
    const bought = buyBusiness(
      { ...state, profile: { ...state.profile, balance: '500000.00' } },
      'game_studio',
      'Cap Studio',
      T0,
    );
    if (!bought.ok) throw new Error('buy failed');
    const studioId = bought.business.id;

    const raw = JSON.parse(JSON.stringify(bought.state));
    const biz = raw.businesses.find((b: { id: string }) => b.id === studioId);
    biz.gameStudioState.compactHistory = Array.from({ length: 140 }, (_, idx) => ({
      id: `h-${idx}`,
      title: `Title ${idx}`,
      genre: 'rpg',
      scope: 'indie',
      releasedAtMs: T0 - idx * 1000,
      score: 7.5,
      copiesSold: 1000,
      totalRevenueEarned: '20000.00',
      franchiseName: null,
    }));
    biz.gameStudioState.genreMastery = { rpg: -5, shooter: Number.NaN, survival: 4.9 };

    const mig = migrateRawGameState(raw, T0 + 1000);
    expect(mig.ok).toBe(true);
    if (!mig.ok) return;
    const studio = mig.state.businesses.find((b) => b.id === studioId)!.gameStudioState!;
    expect(studio.compactHistory.length).toBe(GAME_STUDIO_G4_CONFIG.MAX_COMPACT_HISTORY);
    expect(studio.genreMastery?.rpg).toBeUndefined();
    expect(studio.genreMastery?.shooter).toBeUndefined();
    expect(studio.genreMastery?.survival).toBe(4);
  });

  it('preserves dlcDemandMultApplied for G4.1 saves and defaults legacy DLCs to 1.0', () => {
    let state = createInitialGameState(31, T0, 'Boss');
    state = { ...state, profile: { ...state.profile, balance: '1000000.00' } };
    const bought = buyBusiness(state, 'game_studio', 'DLC Compat Studio', T0);
    if (!bought.ok) throw new Error('buy failed');
    const studioId = bought.business.id;

    const raw = JSON.parse(JSON.stringify(bought.state));
    const biz = raw.businesses.find((b: { id: string }) => b.id === studioId);
    biz.gameStudioState.publishedGames = [
      {
        id: 'g4-dlc-game',
        title: 'G4 DLC Title',
        genre: 'rpg',
        scope: 'indie',
        focus: 'story',
        score: 8.5,
        copiesSold: 5000,
        hourlyRoyalty: '2000.00',
        peakHourlyRoyalty: '6400.00',
        lifecyclePhase: 'catalog',
        reviews: [],
        patchedAtMs: null,
        boostStartedAtMs: null,
        boostEndsAtMs: null,
        dlcReleasedAtMs: T0,
        dlcLaunchPayout: '2000.00',
        dlcDemandMultApplied: '0.2500',
        franchiseId: null,
        franchiseName: null,
        installmentNumber: 1,
        totalRevenueEarned: '500.00',
        launchPayout: '24500.00',
        revenueCarry: '0',
        salesCurveHistory: ['2000.00'],
        releasedAtMs: T0 - 36_000_000,
        archivedAtMs: null,
        modelVersion: 'g4',
      },
      {
        id: 'legacy-dlc-game',
        title: 'Legacy DLC Title',
        genre: 'rpg',
        scope: 'indie',
        focus: 'story',
        score: 8.5,
        copiesSold: 5000,
        hourlyRoyalty: '5000.00',
        peakHourlyRoyalty: '5000.00',
        lifecyclePhase: 'peak',
        reviews: [],
        patchedAtMs: null,
        boostStartedAtMs: null,
        boostEndsAtMs: null,
        dlcReleasedAtMs: T0,
        dlcLaunchPayout: '5000.00',
        franchiseId: null,
        franchiseName: null,
        installmentNumber: 1,
        totalRevenueEarned: '500.00',
        launchPayout: '20000.00',
        revenueCarry: '0',
        salesCurveHistory: ['5000.00'],
        releasedAtMs: T0 - 10_000,
        archivedAtMs: null,
      },
    ];

    const mig = migrateRawGameState(raw, T0 + 1000);
    expect(mig.ok).toBe(true);
    if (!mig.ok) return;
    const games = mig.state.businesses.find((b) => b.id === studioId)!.gameStudioState!
      .publishedGames;
    const g4Game = games.find((g) => g.id === 'g4-dlc-game')!;
    const legacyGame = games.find((g) => g.id === 'legacy-dlc-game')!;
    expect(g4Game.dlcDemandMultApplied).toBe('0.2500');
    expect(legacyGame.dlcDemandMultApplied).toBeUndefined();
    // Legacy DLC royalty at T0 uses full 1.0x multiplier (peak 5000 + 5000 * legacy DLC_PEAK_ROYALTY_RATIO)
    const expectedLegacyDlcPeak =
      5000 * (1 + Number(GAME_STUDIO_CONFIG.DLC_PEAK_ROYALTY_RATIO));
    expect(evaluateGameRoyaltyAt(legacyGame, T0 + 1000).hourlyRoyalty.toNumber()).toBeCloseTo(
      expectedLegacyDlcPeak,
      2,
    );
  });
});
