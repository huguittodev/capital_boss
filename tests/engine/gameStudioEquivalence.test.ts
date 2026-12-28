import {
  advanceGameStudioSegment,
  advanceSimulationTo,
  buyBusiness,
  buyRealEstateProperty,
  buyStockShares,
  createInitialGameState,
  evaluateAchievements,
  evaluateGameRoyaltyAt,
  getBusinessEcosystemModifiers,
  getGameLifetimeRevenue,
  getNetWorth,
  migrateRawGameState,
  releaseGameDlc,
  releaseGameProject,
  startGameProject,
  toDecimal,
  toGameHistorySummary,
  type GameState,
  type PublishedGame,
} from '@/engine';

const T0 = 1_700_000_000_000;

function makeStudioState(seed = 7101, cash = '20000000.00'): { state: GameState; studioId: string } {
  let state = createInitialGameState(seed, T0, 'EqBoss');
  state = { ...state, profile: { ...state.profile, balance: cash } };
  const bought = buyBusiness(state, 'game_studio', 'Eq Studio', T0);
  if (!bought.ok) throw new Error(`buyBusiness failed: ${bought.reason}`);
  const id = bought.business.id;
  return {
    studioId: id,
    state: {
      ...bought.state,
      businesses: bought.state.businesses.map((b) =>
        b.id !== id
          ? b
          : {
              ...b,
              level: 3,
              employees: 6,
              gameStudioState: {
                ...b.gameStudioState!,
                engineLevel: 3,
                developers: 3,
                artists: 3,
                fanbase: 25000,
              },
            },
      ),
    },
  };
}

function shipGame(
  state: GameState,
  studioId: string,
  title: string,
  releasedOffsetMs = 0,
  overrides: Partial<PublishedGame> = {},
): PublishedGame {
  const started = startGameProject(state, studioId, title, 'rpg', 'indie', 'story', T0);
  if (!started.ok) throw new Error(`start failed: ${started.reason}`);
  const active = started.state.businesses.find((b) => b.id === studioId)!.gameStudioState!
    .activeProject!;
  const rel = releaseGameProject(started.state, studioId, active.endsAtMs);
  if (!rel.ok) throw new Error(`release failed: ${rel.reason}`);
  return {
    ...rel.game,
    releasedAtMs: T0 + releasedOffsetMs,
    reviews: rel.game.reviews.map((r, idx) => ({
      ...r,
      revealsAtMs: T0 + releasedOffsetMs + (idx + 1) * 15_000,
    })),
    ...overrides,
  };
}

function installGames(
  state: GameState,
  studioId: string,
  games: PublishedGame[],
  franchises: NonNullable<GameState['businesses'][number]['gameStudioState']>['franchises'] = [],
): GameState {
  return {
    ...state,
    lastTickAtMs: T0,
    market: { ...state.market, lastUpdatedAtMs: T0 },
    economy: { ...state.economy, lastUpdatedAtMs: T0 },
    businesses: state.businesses.map((b) =>
      b.id !== studioId
        ? b
        : {
            ...b,
            gameStudioState: {
              ...b.gameStudioState!,
              activeProject: null,
              publishedGames: games,
              archivedGames: [],
              compactHistory: games.map((g) => toGameHistorySummary(g)),
              franchises,
            },
          },
    ),
  };
}

function snapshotEconomy(state: GameState, studioId: string, nowMs: number) {
  const biz = state.businesses.find((b) => b.id === studioId)!;
  const st = biz.gameStudioState!;
  const ach = evaluateAchievements(state, nowMs);
  return {
    balance: state.profile.balance,
    accruedFraction: state.profile.accruedFraction,
    totalEarnedLifetime: state.profile.totalEarnedLifetime,
    netWorth: getNetWorth(state),
    lastTickAtMs: state.lastTickAtMs,
    rngStreams: state.rngStreams,
    fanbase: st.fanbase,
    lifetimeStats: st.lifetimeStats,
    franchises: st.franchises.map((f) => ({
      id: f.id,
      totalCopiesSold: f.totalCopiesSold,
      totalRevenueEarned: f.totalRevenueEarned,
    })),
    games: [...st.publishedGames, ...st.archivedGames]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((g) => ({
        id: g.id,
        phase: g.lifecyclePhase,
        copiesSold: g.copiesSold,
        totalRevenueEarned: g.totalRevenueEarned,
        revenueCarry: g.revenueCarry,
        dlcDemandMultApplied: g.dlcDemandMultApplied,
        dlcLaunchPayout: g.dlcLaunchPayout,
        lifetimeRevenue: getGameLifetimeRevenue(g),
      })),
    compactHistory: st.compactHistory.map((h) => ({
      id: h.id,
      copiesSold: h.copiesSold,
      totalRevenueEarned: h.totalRevenueEarned,
    })),
    achievements: ach.state.achievements,
    newlyUnlockedIds: ach.newlyUnlockedIds,
  };
}

describe('engine/gameStudioEquivalence (Phase 1.6.5.2.1)', () => {
  it('matches continuous vs 60x1m and 8x1h segmented settlement across full economic state', () => {
    const { state: base, studioId } = makeStudioState(7101);
    const g1 = shipGame(base, studioId, 'G4.1 Hit', 0, { id: 'eq-g1' });
    const g2 = shipGame(base, studioId, 'Franchise Entry', -1_200_000, {
      id: 'eq-g2',
      lifecyclePhase: 'maturity',
    });
    const state = installGames(base, studioId, [g1, g2]);

    const single1h = advanceSimulationTo(state, T0 + 3_600_000, {
      logOfflineTransaction: false,
    }).state;
    let seg1h = state;
    for (let i = 0; i < 60; i += 1) {
      seg1h = advanceSimulationTo(seg1h, seg1h.lastTickAtMs + 60_000, {
        logOfflineTransaction: false,
      }).state;
    }
    expect(snapshotEconomy(seg1h, studioId, T0 + 3_600_000)).toEqual(
      snapshotEconomy(single1h, studioId, T0 + 3_600_000),
    );

    const single8h = advanceSimulationTo(state, T0 + 8 * 3_600_000, {
      logOfflineTransaction: false,
    }).state;
    let seg8h = state;
    for (let i = 0; i < 8; i += 1) {
      seg8h = advanceSimulationTo(seg8h, seg8h.lastTickAtMs + 3_600_000, {
        logOfflineTransaction: false,
      }).state;
    }
    expect(snapshotEconomy(seg8h, studioId, T0 + 8 * 3_600_000)).toEqual(
      snapshotEconomy(single8h, studioId, T0 + 8 * 3_600_000),
    );
  });

  it('matches reference unbatched segment-by-segment advanceGameStudioSegment over a constant phase', () => {
    const { state: base, studioId } = makeStudioState(7102);
    const g = shipGame(base, studioId, 'Batch Proof', 0);
    const state = installGames(base, studioId, [g]);
    const biz = state.businesses.find((b) => b.id === studioId)!;
    const ecoMods = getBusinessEcosystemModifiers(biz.id, biz.sectorId, state.ecosystemLinks);

    // Batched 15m (900_000ms) inside peak phase
    const batched = advanceGameStudioSegment(
      biz.gameStudioState!,
      T0,
      T0 + 600_000,
      ecoMods.gameFanMult,
    );
    // Reference unbatched: 40 x 15_000ms segments (simulating market tick interruptions)
    let cur = biz.gameStudioState!;
    let revSum = toDecimal(0);
    let copiesSum = 0;
    let fansSum = 0;
    for (let i = 0; i < 40; i += 1) {
      const step = advanceGameStudioSegment(
        cur,
        T0 + i * 15_000,
        T0 + (i + 1) * 15_000,
        ecoMods.gameFanMult,
      );
      cur = step.studio;
      revSum = revSum.plus(step.catalogRevenueDec);
      copiesSum += step.copiesSoldDelta;
      fansSum += step.fansGainedDelta;
    }
    expect(batched.studio).toEqual(cur);
    expect(batched.copiesSoldDelta).toBe(copiesSum);
    expect(batched.fansGainedDelta).toBe(fansSum);
    expect(batched.catalogRevenueDec.toFixed(12)).toBe(revSum.toFixed(12));
  });

  it('preserves individual game revenue, franchise revenue, and sub-cent fractional accrual', () => {
    const { state: base, studioId } = makeStudioState(7103);
    const fr = {
      id: 'fr-eq',
      name: 'Eq Saga',
      genre: 'rpg' as const,
      installments: 2,
      reputationLevel: 2,
      totalCopiesSold: 5000,
      totalRevenueEarned: '50000.00',
      lastReleasedAtMs: T0 - 100_000,
    };
    const g1 = shipGame(base, studioId, 'Eq I', -600_000, {
      id: 'eq-fr-1',
      franchiseId: 'fr-eq',
      franchiseName: 'Eq Saga',
      installmentNumber: 1,
    });
    const g2 = shipGame(base, studioId, 'Eq II', 0, {
      id: 'eq-fr-2',
      franchiseId: 'fr-eq',
      franchiseName: 'Eq Saga',
      installmentNumber: 2,
    });
    const drip = shipGame(base, studioId, 'Sub-Cent Drip', 0, {
      id: 'eq-drip-1',
      peakHourlyRoyalty: '0.37',
      hourlyRoyalty: '0.37',
      revenueCarry: '12345.6789',
    });
    const state = installGames(base, studioId, [g1, g2, drip], [fr]);

    const single = advanceSimulationTo(state, T0 + 3_600_000, {
      logOfflineTransaction: false,
    }).state;
    const chunks = [1_020_000, 11_000, 769_000, 1_800_000];
    let cur = state;
    for (const dt of chunks) {
      cur = advanceSimulationTo(cur, cur.lastTickAtMs + dt, {
        logOfflineTransaction: false,
      }).state;
    }
    expect(snapshotEconomy(cur, studioId, T0 + 3_600_000)).toEqual(
      snapshotEconomy(single, studioId, T0 + 3_600_000),
    );
  });

  it('preserves marketing expiration and DLC revival (dlcDemandMultApplied) across partitions and reloads', () => {
    const { state: base, studioId } = makeStudioState(7104);
    const boosted = shipGame(base, studioId, 'Boost Expiry', 0, {
      id: 'eq-boost-1',
      boostStartedAtMs: T0,
      boostEndsAtMs: T0 + 900_000,
      marketingCampaignsUsed: 2,
    });
    const dlcGame = shipGame(base, studioId, 'DLC Revival', -1_800_000, {
      id: 'eq-dlc-1',
      score: 8.8,
      dlcReleasedAtMs: null,
    });
    const init = installGames(base, studioId, [boosted, dlcGame]);
    const dlcRes = releaseGameDlc(init, studioId, dlcGame.id, T0 + 60_000);
    expect(dlcRes.ok).toBe(true);
    if (!dlcRes.ok) return;
    expect(dlcRes.game.dlcDemandMultApplied).toBe('0.8500');

    const start = dlcRes.state;
    const endMs = start.lastTickAtMs + 4 * 3_600_000;
    const continuous = advanceSimulationTo(start, endMs, {
      logOfflineTransaction: false,
    }).state;

    // Interleave serialization + migration + reload across marketing expiry and DLC decay
    let reloaded = start;
    for (const dt of [839_000, 1_000, 1_000, 2_759_000, 3_600_000, 7_200_000]) {
      reloaded = advanceSimulationTo(reloaded, reloaded.lastTickAtMs + dt, {
        logOfflineTransaction: false,
      }).state;
      const mig = migrateRawGameState(JSON.parse(JSON.stringify(reloaded)), reloaded.lastTickAtMs);
      expect(mig.ok).toBe(true);
      if (!mig.ok) return;
      reloaded = mig.state;
    }
    // Compare all economic, studio, game, DLC, franchise, carry, and RNG fields identically
    const contSnap = snapshotEconomy(continuous, studioId, endMs);
    const relSnap = snapshotEconomy(reloaded, studioId, endMs);
    expect({ ...relSnap, achievements: undefined, newlyUnlockedIds: undefined }).toEqual({
      ...contSnap,
      achievements: undefined,
      newlyUnlockedIds: undefined,
    });
    expect(relSnap.achievements?.unlocked.map((a) => a.id).sort()).toEqual(
      contSnap.achievements?.unlocked.map((a) => a.id).sort(),
    );
    // Verify marketing expired cleanly (boost rate dropped back below peak boosted rate)
    const finalBoost = continuous.businesses
      .find((b) => b.id === studioId)!
      .gameStudioState!.publishedGames.find((x) => x.id === boosted.id)!;
    expect(
      evaluateGameRoyaltyAt(finalBoost, endMs).hourlyRoyalty.lt(
        toDecimal(boosted.peakHourlyRoyalty),
      ),
    ).toBe(true);
  });

  it('preserves mixed legacy + G4.1 catalogs and unrelated passive income (coffee, real estate, dividends)', () => {
    const { state: base, studioId } = makeStudioState(7105);
    const g41 = shipGame(base, studioId, 'G4.1 Entry', 0);
    const legacy: PublishedGame = {
      id: 'leg-mix-1',
      title: 'Legacy Entry',
      genre: 'shooter',
      scope: 'indie',
      focus: 'graphics',
      score: 8.2,
      copiesSold: 3000,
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
      totalRevenueEarned: '500.00',
      launchPayout: '20000.00',
      revenueCarry: '0',
      salesCurveHistory: ['5000.00'],
      releasedAtMs: T0,
      archivedAtMs: null,
      modelVersion: 'legacy',
    };
    let state = installGames(base, studioId, [g41, legacy]);
    const coffee = buyBusiness(state, 'coffee_chain', 'Brew', T0);
    expect(coffee.ok).toBe(true);
    if (!coffee.ok) return;
    state = coffee.state;
    const re = buyRealEstateProperty(state, 're_lisbon_studio', T0);
    expect(re.ok).toBe(true);
    if (!re.ok) return;
    state = re.state;
    const stock = buyStockShares(state, 'xoml', 25, T0);
    expect(stock.ok).toBe(true);
    if (!stock.ok) return;
    state = {
      ...stock.state,
      lastTickAtMs: T0,
      market: { ...stock.state.market, lastUpdatedAtMs: T0 },
      economy: { ...stock.state.economy, lastUpdatedAtMs: T0 },
    };

    const single = advanceSimulationTo(state, T0 + 4 * 3_600_000, {
      logOfflineTransaction: false,
    }).state;
    let cur = state;
    for (const dt of [15_000, 45_000, 1_800_000, 5_340_000, 7_200_000]) {
      cur = advanceSimulationTo(cur, cur.lastTickAtMs + dt, {
        logOfflineTransaction: false,
      }).state;
    }
    expect(snapshotEconomy(cur, studioId, T0 + 4 * 3_600_000)).toEqual(
      snapshotEconomy(single, studioId, T0 + 4 * 3_600_000),
    );
    expect(cur.financialStats?.totalDividendsEarned).toBe(
      single.financialStats?.totalDividendsEarned,
    );
    expect(cur.market).toEqual(single.market);
  });
});
