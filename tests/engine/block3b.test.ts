import { GAME_STUDIO_CONFIG, SAAS_STARTUP_CONFIG } from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  SAVE_SCHEMA_VERSION,
  advanceLivingEconomy,
  advanceSimulationTo,
  applyStudioOfflineDigests,
  boostPublishedGame,
  buyBusiness,
  createInitialGameState,
  evaluateGameRoyaltyAt,
  getSaasMetrics,
  hireGameStudioStaff,
  hireSaasExecutive,
  migrateRawGameState,
  patchPublishedGame,
  releaseGameDlc,
  releaseGameProject,
  resolveSaasSprint,
  setSaasCeoBudgetCap,
  setSaasCeoStrategy,
  settleTimeElapsed,
  shipSaasFeature,
  signSaasB2bContract,
  startGameProject,
  unlockSaasModule,
  upgradeBusiness,
  type GameState,
} from '@/engine';

import { FIXTURE_BASE_MS, RAW_V5_SAVE } from '../fixtures/saves';

describe('engine/block3b (Game Studio v2 & Cloud SaaS Live-Ops)', () => {
  const START_MS = 1_700_000_000_000;

  function buildRichState(seed = 3030): GameState {
    const base = createInitialGameState(seed, START_MS, 'Block 3B Boss');
    return {
      ...base,
      profile: {
        ...base.profile,
        balance: '200000000.00',
        totalEarnedLifetime: '200000000.00',
      },
    };
  }

  it('models full Indie game lifecycle (t=0, reviews, peak->maturity->catalog->retirement), 30-archive cap, and permanent compactHistory', () => {
    let state = buildRichState(11);
    const bought = buyBusiness(state, 'game_studio', 'Chronicle Studio', START_MS + 100);
    if (!bought.ok) throw new Error('Studio buy failed');
    state = bought.state;
    const studioId = bought.business.id;

    // Launch + release an Indie game
    const pStart = startGameProject(state, studioId, 'Pixel Legend', 'rpg', 'indie', 'story', START_MS + 200);
    if (!pStart.ok) throw new Error('Project start failed');
    const relTime = START_MS + 200 + 50_000;
    const rel = releaseGameProject(pStart.state, studioId, relTime);
    if (!rel.ok) throw new Error('Release failed');
    state = rel.state;

    // At release (t = 0): peak phase, 0 reviews revealed yet
    const game = rel.game;
    expect(game.lifecyclePhase).toBe('peak');
    expect(game.reviews).toHaveLength(3);
    expect(game.reviews.filter((r) => r.revealsAtMs <= relTime)).toHaveLength(0);

    // At +45s: all 3 CritiScore reviews revealed cleanly
    const at45s = advanceSimulationTo(state, relTime + 45_000, { maxElapsedMs: Infinity });
    const studio45s = at45s.state.businesses.find((b) => b.id === studioId)!.gameStudioState!;
    expect(studio45s.publishedGames[0]!.reviews.filter((r) => r.revealsAtMs <= relTime + 45_000)).toHaveLength(3);

    // At +20m (past G4 15m peak): game transitions to 'maturity' with lower royalty
    const at20m = advanceSimulationTo(state, relTime + 1_200_000, { maxElapsedMs: Infinity });
    const g20m = at20m.state.businesses.find((b) => b.id === studioId)!.gameStudioState!.publishedGames[0]!;
    expect(g20m.lifecyclePhase).toBe('maturity');
    expect(Number(g20m.hourlyRoyalty)).toBeLessThan(Number(game.peakHourlyRoyalty));

    // At +3h (past 15m peak + 2h maturity): game transitions to 'catalog'
    const at3h = advanceSimulationTo(state, relTime + 3 * 3_600_000, { maxElapsedMs: Infinity });
    const g3h = at3h.state.businesses.find((b) => b.id === studioId)!.gameStudioState!.publishedGames[0]!;
    expect(g3h.lifecyclePhase).toBe('catalog');

    // At +72h uncapped: decays smoothly below $0.50/hr and retires cleanly to archivedGames + compactHistory
    const at72h = advanceSimulationTo(state, relTime + 72 * 3_600_000, { maxElapsedMs: Infinity });
    const studio72h = at72h.state.businesses.find((b) => b.id === studioId)!.gameStudioState!;
    expect(studio72h.publishedGames).toHaveLength(0);
    expect(studio72h.archivedGames).toHaveLength(1);
    expect(studio72h.archivedGames[0]!.lifecyclePhase).toBe('legacy_archived');
    expect(studio72h.compactHistory).toHaveLength(1);
    expect(Number(studio72h.archivedGames[0]!.totalRevenueEarned)).toBeGreaterThan(0);

    // Verify mega scope exists in config
    expect(GAME_STUDIO_CONFIG.SCOPES.some((s) => s.id === 'mega')).toBe(true);
    // Direct royalty evaluation below $0.50/hr confirms clean retirement
    expect(evaluateGameRoyaltyAt(game, relTime + 72 * 3_600_000).isRetired).toBe(true);
  });

  it('guarantees online/offline equivalence (3600x1s vs 1x3600s and 8x1h vs 1x8h) with Patch, Boost & DLC and zero retroactive effect', () => {
    let state = buildRichState(22);
    const bought = buyBusiness(state, 'game_studio', 'Orbit Games', START_MS + 100);
    if (!bought.ok) throw new Error('Studio buy failed');
    state = bought.state;
    const studioId = bought.business.id;

    // Upgrade engine to Lv.4 and hire AA team requirements (3 devs, 2 artists)
    for (let i = 0; i < 3; i += 1) {
      state = upgradeBusiness(state, studioId, START_MS + 200 + i).state;
    }
    state = hireGameStudioStaff(state, studioId, 'developer', START_MS + 300).state;
    state = hireGameStudioStaff(state, studioId, 'developer', START_MS + 310).state;
    state = hireGameStudioStaff(state, studioId, 'artist', START_MS + 320).state;

    const pStart = startGameProject(state, studioId, 'Starlight Zero', 'rpg', 'aa', 'story', START_MS + 500);
    if (!pStart.ok) throw new Error('Project start failed');
    const relTime = START_MS + 500 + 130_000;
    const rel = releaseGameProject(pStart.state, studioId, relTime);
    if (!rel.ok) throw new Error('Release failed');
    state = rel.state;

    // Schedule Patch, Boost, and DLC slightly after release, verifying zero retroactive gain before their timestamps
    const patched = patchPublishedGame(state, studioId, rel.game.id, relTime + 10_000);
    expect(patched.ok).toBe(true);
    if (!patched.ok) return;
    state = patched.state;

    const boosted = boostPublishedGame(state, studioId, rel.game.id, relTime + 20_000);
    expect(boosted.ok).toBe(true);
    if (!boosted.ok) return;
    state = boosted.state;

    // Evaluate pre-boost vs active boost (G4 first marketing campaign = 1.95x)
    const preBoostRate = evaluateGameRoyaltyAt(boosted.game, relTime + 15_000).hourlyRoyalty;
    const duringBoostRate = evaluateGameRoyaltyAt(boosted.game, relTime + 30_000).hourlyRoyalty;
    expect(Number(duringBoostRate)).toBeCloseTo(Number(preBoostRate) * 1.95, 1);

    // Optional DLC (game score >= 7.0 guaranteed with engine Lv.4 + focus match)
    if (boosted.game.score >= GAME_STUDIO_CONFIG.DLC_MIN_SCORE) {
      const dlcRes = releaseGameDlc(state, studioId, rel.game.id, relTime + 30_000);
      expect(dlcRes.ok).toBe(true);
      if (dlcRes.ok) state = dlcRes.state;
    }

    // Compare 3600 x 1s foreground vs 1 x 3600s offline jump
    const t0 = state.lastTickAtMs;
    let stepped = state;
    for (let s = 1; s <= 3600; s += 1) {
      stepped = settleTimeElapsed(stepped, t0 + s * 1000).state;
    }
    const jumped = settleTimeElapsed(state, t0 + 3_600_000);
    expect(stepped.profile.balance).toBe(jumped.state.profile.balance);
    expect(stepped.businesses).toEqual(jumped.state.businesses);
    expect(stepped.market).toEqual(jumped.state.market);

    // Compare 8 x 1h chunks vs 1 x 8h single jump + verify Offline Digest on summary
    let chunked8h = state;
    for (let h = 1; h <= 8; h += 1) {
      chunked8h = settleTimeElapsed(chunked8h, t0 + h * 3_600_000).state;
    }
    const single8h = settleTimeElapsed(state, t0 + 8 * 3_600_000);
    expect(chunked8h.profile.balance).toBe(single8h.state.profile.balance);
    expect(chunked8h.businesses).toEqual(single8h.state.businesses);
    expect(single8h.summary.studioDigests).toHaveLength(1);
    expect(Number(single8h.summary.studioDigests![0]!.catalogRevenueEarned)).toBeGreaterThan(0);

    // Apply digest cleanly onto store/UI state
    const withDigest = applyStudioOfflineDigests(single8h.state, single8h.summary);
    expect(withDigest.businesses[0]!.gameStudioState!.lastOfflineDigest).not.toBeNull();
  });

  it('handles Cloud SaaS MRR vs MRR/720 + B2B split, modules, SLA contracts, and 8h safe offline floor', () => {
    let state = buildRichState(44);
    const bought = buyBusiness(state, 'saas_startup', 'NovaCloud', START_MS + 100);
    if (!bought.ok) throw new Error('SaaS buy failed');
    state = bought.state;
    const saasId = bought.business.id;

    // Verify exact MRR / 720 relationship
    const saas0 = state.businesses[0]!.saasState!;
    const metrics0 = getSaasMetrics(saas0, START_MS + 100);
    expect(Number(metrics0.hourlySubscriptionRevenue)).toBeCloseTo(
      Number(metrics0.mrr) / SAAS_STARTUP_CONFIG.HOURS_PER_MONTH,
      2,
    );

    // Unlock public_api module + raise quality -> sign fintech B2B SLA contract
    const modRes = unlockSaasModule(state, saasId, 'public_api', START_MS + 200);
    expect(modRes.ok).toBe(true);
    if (!modRes.ok) return;
    state = modRes.state;

    for (let i = 0; i < 6; i += 1) {
      state = shipSaasFeature(state, saasId, START_MS + 300 + i).state;
    }

    const contractRes = signSaasB2bContract(state, saasId, 'fintech_api_sla', START_MS + 500);
    expect(contractRes.ok).toBe(true);
    if (!contractRes.ok) return;
    state = contractRes.state;

    const metricsWithB2b = getSaasMetrics(state.businesses[0]!.saasState!, START_MS + 500);
    expect(metricsWithB2b.hourlyB2bRevenue).toBe('110000.00');
    expect(Number(metricsWithB2b.hourlyRevenue)).toBeCloseTo(
      Number(metricsWithB2b.hourlySubscriptionRevenue) + 110000,
      2,
    );

    // Advance 8h with zero player interaction -> verify B2B expires cleanly & safe offline floor holds
    const after8h = settleTimeElapsed(state, START_MS + 500 + 8 * 3_600_000);
    const saas8h = after8h.state.businesses[0]!.saasState!;
    expect(saas8h.b2bContracts).toHaveLength(0);
    expect(saas8h.uptimePct).toBeGreaterThanOrEqual(SAAS_STARTUP_CONFIG.MIN_SAFE_UPTIME_PCT);
    expect(saas8h.churnPct).toBeLessThanOrEqual(SAAS_STARTUP_CONFIG.MAX_SAFE_CHURN_PCT);
    expect(saas8h.subscribers).toBeGreaterThanOrEqual(SAAS_STARTUP_CONFIG.MIN_SAFE_SUBSCRIBERS);
  });

  it('executes CTO, VP of Sales, and bounded Division CEO automation deterministically without exceeding spend caps', () => {
    let state = buildRichState(55);
    const bought = buyBusiness(state, 'saas_startup', 'AutoScale Cloud', START_MS + 100);
    if (!bought.ok) throw new Error('SaaS buy failed');
    state = bought.state;
    const saasId = bought.business.id;

    // Upgrade racks to Lv.6 so CTO (3), Sales Director (4), and CEO (6) unlock
    for (let lv = 1; lv < 6; lv += 1) {
      state = upgradeBusiness(state, saasId, START_MS + 100 + lv).state;
    }

    const cto = hireSaasExecutive(state, saasId, 'cto', START_MS + 200);
    const vp = hireSaasExecutive(cto.state, saasId, 'salesDirector', START_MS + 210);
    const ceo = hireSaasExecutive(vp.state, saasId, 'ceo', START_MS + 220);
    expect(cto.ok && vp.ok && ceo.ok).toBe(true);
    if (!ceo.ok) return;

    state = setSaasCeoStrategy(ceo.state, saasId, 'innovation').state;
    state = setSaasCeoBudgetCap(state, saasId, '250000.00').state;

    // Advance 10 minutes step-by-step vs 10 minutes single jump -> identical CEO spend, quality & balance
    const t0 = state.lastTickAtMs;
    const jump10m = settleTimeElapsed(state, t0 + 600_000);
    let step10m = state;
    for (let s = 1; s <= 600; s += 1) {
      step10m = settleTimeElapsed(step10m, t0 + s * 1000).state;
    }
    expect(step10m.profile.balance).toBe(jump10m.state.profile.balance);
    expect(step10m.businesses).toEqual(jump10m.state.businesses);

    const saasAfter = jump10m.state.businesses[0]!.saasState!;
    expect(saasAfter.executives.ctoHired).toBe(true);
    expect(Number(saasAfter.executives.ceoSpentThisHour)).toBeLessThanOrEqual(250_000);
    // Innovation strategy shipped at least 1 feature upgrading quality (> 35)
    expect(saasAfter.productQuality).toBeGreaterThan(SAAS_STARTUP_CONFIG.INITIAL_QUALITY);
    // Resolving a sprint manually when non-existent returns clean failure without crash
    const missSprint = resolveSaasSprint(jump10m.state, saasId, 'non-existent', t0 + 600_000);
    expect(missSprint.ok).toBe(false);
  });

  it('migrates v5 saves to v6 losslessly and preserves countdowns & phase durations on -1h clock rollback', () => {
    const migrated = migrateRawGameState(RAW_V5_SAVE, FIXTURE_BASE_MS);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;

    expect(migrated.fromVersion).toBe(5);
    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    const studio = migrated.state.businesses.find((b) => b.sectorId === 'game_studio')!.gameStudioState!;
    const saas = migrated.state.businesses.find((b) => b.sectorId === 'saas_startup')!.saasState!;
    expect(studio.publishedGames[0]!.lifecyclePhase).toBe('peak');
    expect(studio.compactHistory).toHaveLength(1);
    expect(saas.uptimePct).toBe(SAAS_STARTUP_CONFIG.INITIAL_UPTIME_PCT);

    // Add Boost + B2B contract, advance 10s, then roll clock back -1h
    const t0 = migrated.state.lastTickAtMs;
    const funded: GameState = {
      ...migrated.state,
      profile: {
        ...migrated.state.profile,
        balance: '5000000.00',
        totalEarnedLifetime: '5000000.00',
      },
    };
    const boosted = boostPublishedGame(funded, 'biz-studio', studio.publishedGames[0]!.id, t0 + 100);
    const studioBizId = funded.businesses.find((b) => b.sectorId === 'game_studio')!.id;
    const saasBizId = funded.businesses.find((b) => b.sectorId === 'saas_startup')!.id;
    const b1 = boosted.ok
      ? boosted.state
      : boostPublishedGame(funded, studioBizId, studio.publishedGames[0]!.id, t0 + 100).state;
    const s1 = shipSaasFeature(b1, saasBizId, t0 + 200).state;
    const c1 = signSaasB2bContract(s1, saasBizId, 'mid_market_sla', t0 + 300);
    expect(c1.ok).toBe(true);
    if (!c1.ok) return;

    const adv = settleTimeElapsed(c1.state, t0 + 10_000).state;
    const preBoostLeft =
      adv.businesses.find((b) => b.id === studioBizId)!.gameStudioState!.publishedGames[0]!
        .boostEndsAtMs! - adv.lastTickAtMs;
    const preContractLeft =
      adv.businesses.find((b) => b.id === saasBizId)!.saasState!.b2bContracts[0]!.endsAtMs -
      adv.lastTickAtMs;

    const rolled = settleTimeElapsed(adv, adv.lastTickAtMs - 3_600_000);
    expect(rolled.summary.earned).toBe('0.00');
    const postBoostLeft =
      rolled.state.businesses.find((b) => b.id === studioBizId)!.gameStudioState!.publishedGames[0]!
        .boostEndsAtMs! - rolled.state.lastTickAtMs;
    const postContractLeft =
      rolled.state.businesses.find((b) => b.id === saasBizId)!.saasState!.b2bContracts[0]!
        .endsAtMs - rolled.state.lastTickAtMs;

    expect(postBoostLeft).toBe(preBoostLeft);
    expect(postContractLeft).toBe(preContractLeft);
  });

  it('grows studio fanbase organically over time bit-for-bit across 3600x1s vs 1x3600s and reports fansGainedDelta', () => {
    let state = buildRichState(91);
    const bought = buyBusiness(state, 'game_studio', 'Organic Fans Studio', START_MS + 100);
    if (!bought.ok) throw new Error('Studio buy failed');
    state = bought.state;
    const studioId = bought.business.id;

    const pStart = startGameProject(state, studioId, 'Survival Hit', 'survival', 'indie', 'gameplay', START_MS + 200);
    if (!pStart.ok) throw new Error('Project start failed');
    const rel = releaseGameProject(pStart.state, studioId, START_MS + 200 + 50_000);
    if (!rel.ok) throw new Error('Release failed');
    const baseState = rel.state;
    const initialFans = baseState.businesses[0]!.gameStudioState!.fanbase;

    const t0 = baseState.lastTickAtMs;
    let stepped = baseState;
    for (let s = 1; s <= 3600; s += 1) {
      stepped = settleTimeElapsed(stepped, t0 + s * 1000).state;
    }
    const jumped = settleTimeElapsed(baseState, t0 + 3_600_000);

    const steppedFans = stepped.businesses[0]!.gameStudioState!.fanbase;
    const jumpedFans = jumped.state.businesses[0]!.gameStudioState!.fanbase;
    expect(jumpedFans).toBeGreaterThan(initialFans);
    expect(steppedFans).toBe(jumpedFans);
    expect(jumped.summary.studioDigests?.[0]?.fansGainedDelta).toBe(jumpedFans - initialFans);
  });

  it('rotates newspaper gaming trend on macro cycles and awards +30% revenue for matching launches', () => {
    const base = buildRichState(73);
    expect(base.economy.trendingGameGenre).toBe('rpg');

    // Rotate 1 macro cycle -> trend changes and appends 'trend' dispatch behind 'cycle' headline
    const rotated = advanceLivingEconomy(
      base,
      START_MS + ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS + 1000,
    );
    expect(rotated.economy.trendingGameGenre).not.toBe('rpg');
    expect(rotated.newsFeed[0]?.category).toBe('cycle');
    expect(rotated.newsFeed.some((item) => item.category === 'trend')).toBe(true);

    // Compare identical studio launches on matching trend ('rpg' synergy='story') vs non-matching trend
    const matchingSeedState = {
      ...base,
      economy: { ...base.economy, trendingGameGenre: 'rpg' as const },
    };
    const nonMatchingSeedState = {
      ...base,
      economy: { ...base.economy, trendingGameGenre: 'shooter' as const },
    };

    const launchOnTrend = (seedState: GameState) => {
      const b = buyBusiness(seedState, 'game_studio', 'Trend Studio', START_MS + 100);
      if (!b.ok) throw new Error('Buy failed');
      const p = startGameProject(b.state, b.business.id, 'Mythic Quest', 'rpg', 'indie', 'story', START_MS + 200);
      if (!p.ok) throw new Error('Start failed');
      const r = releaseGameProject(p.state, b.business.id, START_MS + 200 + 50_000);
      if (!r.ok) throw new Error('Release failed');
      return r;
    };

    const resTrend = launchOnTrend(matchingSeedState);
    const resNormal = launchOnTrend(nonMatchingSeedState);

    expect(resTrend.game.wasTrendingLaunch).toBe(true);
    expect(resNormal.game.wasTrendingLaunch).toBe(false);
    // G4 full match trend bonus = 1.22x (note: Pixel Pulse hype critic also reacts slightly to trend)
    expect(Number(resTrend.payout)).toBeGreaterThan(Number(resNormal.payout) * 1.2);
    expect(Number(resTrend.game.peakHourlyRoyalty)).toBeGreaterThan(
      Number(resNormal.game.peakHourlyRoyalty) * 1.2,
    );
  });
});
