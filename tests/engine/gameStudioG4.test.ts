import { GAME_STUDIO_CONFIG, GAME_STUDIO_G4_CONFIG } from '@/config/businesses';
import {
  addMoney,
  advanceSimulationTo,
  boostPublishedGame,
  buyBusiness,
  buyRealEstateProperty,
  chooseGamePlaytest,
  computeDlcCommercialMultiplier,
  createInitialGameState,
  evaluateGameRoyaltyAt,
  fireGameStudioStaff,
  getAudienceInterestPreview,
  getCreativeCompatibilityPreview,
  getGameLifetimeRevenue,
  getGamePlaytestStatus,
  getGenreMasteryInfo,
  getPostLaunchAdvice,
  hireGameStudioStaff,
  patchPublishedGame,
  releaseGameDlc,
  releaseGameProject,
  retirePublishedGame,
  settleTimeElapsed,
  startGameProject,
  subMoney,
  toDecimal,
  upgradeBusiness,
  type GameState,
} from '@/engine';

const T0 = 1_700_000_000_000;

function makeStudioState(seed = 42, cash = '2000000.00'): { state: GameState; studioId: string } {
  let state = createInitialGameState(seed, T0, 'Boss');
  state = {
    ...state,
    profile: { ...state.profile, balance: cash },
  };
  const bought = buyBusiness(state, 'game_studio', 'Wildmind Studio', T0);
  if (!bought.ok) throw new Error(`buyBusiness failed: ${bought.reason}`);
  return { state: bought.state, studioId: bought.business.id };
}

function shipG4Indie(
  state: GameState,
  studioId: string,
  title: string,
  genre: 'rpg' | 'survival' | 'shooter' | 'city_builder' | 'racing',
  focus: 'gameplay' | 'graphics' | 'story',
  startMs: number,
  options?: { franchiseId?: string | null; playtest?: 'polish_craft' | 'launch_teaser' | 'stay_on_schedule' },
) {
  const s = startGameProject(state, studioId, title, genre, 'indie', focus, startMs, {
    franchiseId: options?.franchiseId ?? null,
  });
  if (!s.ok) throw new Error(`startGameProject failed: ${s.reason}`);
  let cur = s.state;
  const active = cur.businesses.find((b) => b.id === studioId)!.gameStudioState!.activeProject!;
  if (options?.playtest) {
    const ptMs = active.playtestWindowStartMs ?? startMs + 20_000;
    const pt = chooseGamePlaytest(cur, studioId, options.playtest, ptMs);
    if (!pt.ok) throw new Error(`chooseGamePlaytest failed: ${pt.reason}`);
    cur = pt.state;
  }
  const finalActive = cur.businesses.find((b) => b.id === studioId)!.gameStudioState!.activeProject!;
  const rel = releaseGameProject(cur, studioId, finalActive.endsAtMs);
  if (!rel.ok) throw new Error(`releaseGameProject failed: ${rel.reason}`);
  return rel;
}

describe('engine/gameStudioG4 (Phase 1.6.5.1)', () => {
  it('GS-001: settles pending business, property, and royalty income identically to advanceSimulationTo before every mutating action', () => {
    const { state: base, studioId } = makeStudioState(101, '5000000.00');
    const prop = buyRealEstateProperty(base, 'apt_studio_madrid', T0);
    const sWithBiz = buyBusiness(prop.ok ? prop.state : base, 'street_stand', 'Hotdog Stand', T0);
    expect(sWithBiz.ok).toBe(true);
    if (!sWithBiz.ok) return;

    const gapMs = T0 + 120_000;
    // Reference: advance first, then startGameProject
    const refSettled = advanceSimulationTo(sWithBiz.state, gapMs, { logOfflineTransaction: false }).state;
    const refAction = startGameProject(refSettled, studioId, 'Ref Game', 'rpg', 'indie', 'story', gapMs);
    // Implementation: call startGameProject directly across unsettled gap
    const directAction = startGameProject(sWithBiz.state, studioId, 'Ref Game', 'rpg', 'indie', 'story', gapMs);

    expect(refAction.ok).toBe(true);
    expect(directAction.ok).toBe(true);
    if (!refAction.ok || !directAction.ok) return;
    expect(directAction.state.profile.balance).toBe(refAction.state.profile.balance);
    expect(directAction.state.lastTickAtMs).toBe(gapMs);

    // Verify rejected action leaves original state untouched (zero income/RNG corruption)
    const invalidGenre = startGameProject(
      sWithBiz.state,
      studioId,
      'Bad',
      'invalid_genre' as never,
      'indie',
      'story',
      gapMs,
    );
    expect(invalidGenre.ok).toBe(false);
    if (!invalidGenre.ok) {
      expect(invalidGenre.reason).toBe('invalid_input');
      expect(invalidGenre.state).toBe(sWithBiz.state);
    }

    // Verify hire & fire also match settled reference
    const refHire = hireGameStudioStaff(refAction.state, studioId, 'developer', gapMs + 60_000);
    const directHire = hireGameStudioStaff(directAction.state, studioId, 'developer', gapMs + 60_000);
    expect(refHire.ok && directHire.ok).toBe(true);
    if (refHire.ok && directHire.ok) {
      expect(directHire.state.profile.balance).toBe(refHire.state.profile.balance);
    }

    // Verify fire settles pending income too
    const refFire = fireGameStudioStaff(
      advanceSimulationTo(directHire.state, gapMs + 120_000, { logOfflineTransaction: false }).state,
      studioId,
      'developer',
      gapMs + 120_000,
    );
    const directFire = fireGameStudioStaff(directHire.state, studioId, 'developer', gapMs + 120_000);
    expect(refFire.ok && directFire.ok).toBe(true);
    if (refFire.ok && directFire.ok) {
      expect(directFire.state.profile.balance).toBe(refFire.state.profile.balance);
    }
  });

  it('GS-002: includes launchPayout and dlcLaunchPayout in franchise, history, and lifetimeStats without double-counting', () => {
    const { state: base, studioId } = makeStudioState(7, '5000000.00');
    const rel = shipG4Indie(base, studioId, 'Saga Origin', 'rpg', 'story', T0, {
      playtest: 'polish_craft',
    });
    const studio = rel.state.businesses.find((b) => b.id === studioId)!.gameStudioState!;
    expect(rel.game.launchPayout).toBe(rel.payout);
    expect(rel.game.totalRevenueEarned).toBe('0.00');
    expect(getGameLifetimeRevenue(rel.game)).toBe(rel.payout);
    expect(studio.compactHistory[0]!.totalRevenueEarned).toBe(rel.payout);
    expect(studio.lifetimeStats?.lifetimeRevenueGross).toBe(rel.payout);

    if (rel.franchiseCreated) {
      expect(studio.franchises[0]!.totalRevenueEarned).toBe(rel.payout);
    }

    // Advance 30 min -> ongoing royalties accrue accurately without duplicating launchPayout
    const settled = settleTimeElapsed(rel.state, rel.game.releasedAtMs + 1_800_000).state;
    const sAfter = settled.businesses.find((b) => b.id === studioId)!.gameStudioState!;
    const gAfter = sAfter.publishedGames[0]!;
    expect(toDecimal(gAfter.totalRevenueEarned).gt(0)).toBe(true);
    const expectedLifetime = addMoney(gAfter.launchPayout!, gAfter.totalRevenueEarned);
    expect(getGameLifetimeRevenue(gAfter)).toBe(expectedLifetime);
    expect(sAfter.compactHistory[0]!.totalRevenueEarned).toBe(expectedLifetime);
    if (rel.franchiseCreated) {
      expect(sAfter.franchises[0]!.totalRevenueEarned).toBe(expectedLifetime);
    }

    // DLC launch payout is credited once and added cleanly to lifetime totals
    if (gAfter.score >= GAME_STUDIO_G4_CONFIG.DLC_MIN_SCORE) {
      const balBefore = settled.profile.balance;
      const dlc = releaseGameDlc(settled, studioId, gAfter.id, gAfter.releasedAtMs + 1_800_000);
      expect(dlc.ok).toBe(true);
      if (dlc.ok) {
        expect(dlc.launchPayout).toBeDefined();
        const dlcCost = toDecimal(GAME_STUDIO_G4_CONFIG.SCOPES[0]!.budgetCost)
          .times(GAME_STUDIO_G4_CONFIG.DLC_COST_RATIO)
          .toFixed(2);
        const expectedBal = addMoney(subMoney(balBefore, dlcCost), dlc.launchPayout!);
        expect(dlc.state.profile.balance).toBe(expectedBal);
        expect(getGameLifetimeRevenue(dlc.game)).toBe(
          addMoney(expectedLifetime, dlc.launchPayout!),
        );
      }
    }
  });

  it('GS-006: isolates project outcomes from unrelated gameplay RNG calls', () => {
    const { state: base, studioId } = makeStudioState(99, '5000000.00');
    const started = startGameProject(base, studioId, 'Seed Locked', 'rpg', 'indie', 'story', T0);
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const active = started.state.businesses.find((b) => b.id === studioId)!.gameStudioState!
      .activeProject!;
    expect(active.projectSeed).toBeDefined();

    // Mutate shared gameplayRng on a branched state
    const perturbed: GameState = {
      ...started.state,
      rngStreams: {
        ...started.state.rngStreams!,
        gameplay: { seed: 987654321, calls: 42 },
      },
    };

    const r1 = releaseGameProject(started.state, studioId, active.endsAtMs);
    const r2 = releaseGameProject(perturbed, studioId, active.endsAtMs);
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;
    expect(r1.game.score).toBe(r2.game.score);
    expect(r1.payout).toBe(r2.payout);
    expect(r1.game.reviews.map((x) => x.score)).toEqual(r2.game.reviews.map((x) => x.score));
  });

  it('supports multiple viable creative approaches per genre (no universally dominated single focus)', () => {
    for (const genre of GAME_STUDIO_CONFIG.GENRES) {
      const strong = GAME_STUDIO_CONFIG.FOCUSES.find(
        (f) => getCreativeCompatibilityPreview(genre, f).tier === 'strong',
      );
      const promising = GAME_STUDIO_CONFIG.FOCUSES.find(
        (f) => getCreativeCompatibilityPreview(genre, f).tier === 'promising',
      );
      const exp = GAME_STUDIO_CONFIG.FOCUSES.find(
        (f) => getCreativeCompatibilityPreview(genre, f).tier === 'experimental',
      );
      expect(strong).toBeDefined();
      expect(promising).toBeDefined();
      expect(exp).toBeDefined();
      // Promising beats strong on commercial appeal / fans; strong beats promising on quality
      const sSpec = getCreativeCompatibilityPreview(genre, strong!);
      const pSpec = getCreativeCompatibilityPreview(genre, promising!);
      const eSpec = getCreativeCompatibilityPreview(genre, exp!);
      expect(sSpec.qualityBonus).toBeGreaterThan(pSpec.qualityBonus);
      expect(pSpec.commercialMult).toBeGreaterThan(sSpec.commercialMult);
      expect(pSpec.fanMult).toBeGreaterThan(sSpec.fanMult);
      expect(eSpec.fatigueFactor).toBeLessThan(sSpec.fatigueFactor);
    }
  });

  it('rewards thoughtful genre specialization while penalizing rapid identical repetition', () => {
    const { state: base, studioId } = makeStudioState(55, '5000000.00');
    // Upgrade engine to Lv.2 so 4 active titles fit simultaneously
    const upg = upgradeBusiness(base, studioId, T0);
    expect(upg.ok).toBe(true);
    let cur = upg.ok ? upg.state : base;
    let t = T0;

    // 4 rapid identical RPG + story releases
    for (let i = 0; i < 4; i += 1) {
      const rel = shipG4Indie(cur, studioId, `Identical ${i}`, 'rpg', 'story', t);
      cur = rel.state;
      t = rel.game.releasedAtMs + 60_000;
    }
    const studio = cur.businesses.find((b) => b.id === studioId)!.gameStudioState!;
    const mastery = getGenreMasteryInfo(studio, 'rpg');
    expect(mastery.count).toBe(4);
    expect(mastery.qualityBonus).toBeGreaterThan(0);

    const identicalFatigue = getAudienceInterestPreview(studio, 'rpg', 'story', t, 'indie');
    const variedFocusFatigue = getAudienceInterestPreview(studio, 'rpg', 'gameplay', t, 'indie');
    expect(identicalFatigue.fatiguePenalty).toBeGreaterThan(variedFocusFatigue.fatiguePenalty * 2);

    // Fatigue recovers cleanly after decay window
    const recovered = getAudienceInterestPreview(
      studio,
      'rpg',
      'story',
      t + GAME_STUDIO_G4_CONFIG.FATIGUE_DECAY_WINDOW_MS + 1000,
      'indie',
    );
    expect(recovered.fatiguePenalty).toBe(0);
    expect(recovered.level).toBe('fresh');
  });

  it('enforces optional playtest window, polish extension, teaser cost, duplicate rejection, and offline default', () => {
    const { state: base, studioId } = makeStudioState(33, '5000000.00');
    const started = startGameProject(base, studioId, 'Playtest Hero', 'rpg', 'indie', 'story', T0);
    if (!started.ok) throw new Error('start failed');
    const active = started.state.businesses.find((b) => b.id === studioId)!.gameStudioState!
      .activeProject!;

    // Too early -> unavailable
    expect(getGamePlaytestStatus(active, T0 + 1000).status).toBe('unavailable');
    const earlyPt = chooseGamePlaytest(started.state, studioId, 'polish_craft', T0 + 1000);
    expect(earlyPt.ok).toBe(false);

    // Mid-window -> polish extends completion timestamp
    const midMs = active.playtestWindowStartMs!;
    const polishRes = chooseGamePlaytest(started.state, studioId, 'polish_craft', midMs);
    expect(polishRes.ok).toBe(true);
    if (!polishRes.ok) return;
    expect(polishRes.project.endsAtMs).toBeGreaterThan(active.endsAtMs);

    // Cannot publish before extended completion timestamp
    const premRel = releaseGameProject(polishRes.state, studioId, active.endsAtMs);
    expect(premRel.ok).toBe(false);
    if (!premRel.ok) expect(premRel.reason).toBe('project_not_ready');

    // Duplicate playtest rejected
    const dupPt = chooseGamePlaytest(polishRes.state, studioId, 'launch_teaser', midMs + 1000);
    expect(dupPt.ok).toBe(false);
    if (!dupPt.ok) expect(dupPt.reason).toBe('already_owned');

    // Ignored playtest does not block completion
    const ignored = startGameProject(
      releaseGameProject(polishRes.state, studioId, polishRes.project.endsAtMs).state,
      studioId,
      'Offline Safe',
      'survival',
      'indie',
      'gameplay',
      polishRes.project.endsAtMs + 1000,
    );
    if (!ignored.ok) throw new Error('second start failed');
    const iActive = ignored.state.businesses.find((b) => b.id === studioId)!.gameStudioState!
      .activeProject!;
    const expiredPt = chooseGamePlaytest(ignored.state, studioId, 'polish_craft', iActive.endsAtMs);
    expect(expiredPt.ok).toBe(false);
    const iRel = releaseGameProject(ignored.state, studioId, iActive.endsAtMs);
    expect(iRel.ok).toBe(true);
    if (iRel.ok) expect(iRel.game.playtestChoice).toBe('stay_on_schedule');
  });

  it('computes final score as exact rounded mean of 3 critics and produces real causal reviewReasons', () => {
    const { state: base, studioId } = makeStudioState(19, '5000000.00');
    const rel = shipG4Indie(base, studioId, 'Critic Proof', 'rpg', 'story', T0, {
      playtest: 'polish_craft',
    });
    expect(rel.game.reviews).toHaveLength(3);
    const mean =
      Math.round(
        (rel.game.reviews.reduce((sum, r) => sum + r.score, 0) / rel.game.reviews.length) * 10,
      ) / 10;
    expect(rel.game.score).toBe(mean);
    expect(rel.game.reviewReasons?.length).toBeGreaterThanOrEqual(2);
    expect(rel.game.reviewReasons).toContain('strong_fit');
    expect(rel.game.reviewReasons).toContain('playtest_polish');
  });

  it('enforces post-launch guardrails (max 1 patch preserving originalScore, max 2 marketing with cooldown, retirement settles pending royalties)', () => {
    const { state: base, studioId } = makeStudioState(88, '5000000.00');
    const rel = shipG4Indie(base, studioId, 'LiveOps G4', 'survival', 'gameplay', T0);
    const game = rel.game;
    const advicePeak = getPostLaunchAdvice(game, game.releasedAtMs + 1000);
    expect(['good_opportunity', 'limited_potential', 'low_benefit']).toContain(advicePeak.patch);

    // Patch preserves originalScore
    const p1 = patchPublishedGame(rel.state, studioId, game.id, game.releasedAtMs + 1000);
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    expect(p1.game.originalScore).toBe(game.score);
    expect(p1.game.score).toBe(game.score);
    expect(p1.game.postPatchScoreDelta).toBeGreaterThan(0);
    expect(patchPublishedGame(p1.state, studioId, game.id, game.releasedAtMs + 2000).ok).toBe(
      false,
    );

    // Marketing campaign 1 -> active blocks stacking -> cooldown blocks early 2nd -> 2nd succeeds after cooldown -> 3rd blocked
    const m1 = boostPublishedGame(p1.state, studioId, game.id, game.releasedAtMs + 5000);
    expect(m1.ok).toBe(true);
    if (!m1.ok) return;
    expect(
      boostPublishedGame(m1.state, studioId, game.id, game.releasedAtMs + 10_000).ok,
    ).toBe(false);
    expect(
      boostPublishedGame(m1.state, studioId, game.id, m1.game.boostEndsAtMs! + 1000).ok,
    ).toBe(false);
    const m2 = boostPublishedGame(
      m1.state,
      studioId,
      game.id,
      m1.game.marketingCooldownEndsAtMs! + 1000,
    );
    expect(m2.ok).toBe(true);
    if (!m2.ok) return;
    expect(
      boostPublishedGame(
        m2.state,
        studioId,
        game.id,
        m2.game.marketingCooldownEndsAtMs! + 1000,
      ).ok,
    ).toBe(false);

    // Move into catalog phase and retire -> pending royalties settled identically to advanceSimulationTo
    const catTime = game.releasedAtMs + 9 * 3_600_000;
    const settledBeforeRetire = advanceSimulationTo(m2.state, catTime, {
      logOfflineTransaction: false,
    }).state;
    const directRetire = retirePublishedGame(m2.state, studioId, game.id, catTime);
    const evalCat = evaluateGameRoyaltyAt(m2.game, catTime);
    if (evalCat.phase === 'catalog' && !evalCat.isRetired) {
      expect(directRetire.ok).toBe(true);
      if (directRetire.ok) {
        expect(directRetire.state.profile.balance).toBe(settledBeforeRetire.profile.balance);
      }
    }
  });

  it('Phase 1.6.5.2 (G4.1): charges polish_craft cost with insufficient_funds guard and tracks budgetPaid', () => {
    const { state: base, studioId } = makeStudioState(41, '500000.00');
    const started = startGameProject(base, studioId, 'Polish Paid', 'rpg', 'indie', 'story', T0);
    if (!started.ok) throw new Error('start failed');
    const active = started.state.businesses.find((b) => b.id === studioId)!.gameStudioState!
      .activeProject!;
    const midMs = active.playtestWindowStartMs!;
    const status = getGamePlaytestStatus(active, midMs);
    expect(status.polishCost).toBe('840.00');
    expect(status.polishExtraMs).toBe(Math.round(45_000 * 0.18));

    // Insufficient funds rejects cleanly without mutating state
    const brokeState: GameState = {
      ...started.state,
      profile: { ...started.state.profile, balance: '100.00' },
    };
    const rejected = chooseGamePlaytest(brokeState, studioId, 'polish_craft', midMs);
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.reason).toBe('insufficient_funds');
      expect(rejected.state).toBe(brokeState);
    }

    // Funded polish_craft deducts exact cost and adds to budgetPaid + transaction
    const balBefore = started.state.profile.balance;
    const paid = chooseGamePlaytest(started.state, studioId, 'polish_craft', midMs);
    expect(paid.ok).toBe(true);
    if (!paid.ok) return;
    expect(paid.transaction?.amount).toBe('-840.00');
    expect(paid.project.budgetPaid).toBe(addMoney('28000.00', '840.00'));
    // Balance may include passive settlement from studio salary over ~18s, so check delta vs settled baseline
    const settledRef = advanceSimulationTo(started.state, midMs, { logOfflineTransaction: false }).state;
    expect(paid.state.profile.balance).toBe(subMoney(settledRef.profile.balance, '840.00'));
    expect(toDecimal(balBefore).gt(0)).toBe(true);
  });

  it('Phase 1.6.5.2 (G4.1): scales DLC demand smoothly by lifecycle phase and synchronizes advice', () => {
    const { state: base, studioId } = makeStudioState(61, '5000000.00');
    const rel = shipG4Indie(base, studioId, 'DLC Decay Hit', 'rpg', 'story', T0, {
      playtest: 'polish_craft',
    });
    const game = rel.game;
    expect(GAME_STUDIO_G4_CONFIG.SCOPES[0]!.baseLaunchPayout).toBe('24500.00');
    expect(GAME_STUDIO_G4_CONFIG.SCOPES[0]!.baseHourlyRoyalty).toBe('6400.00');

    // Peak -> 1.00, Maturity -> 0.85, Late catalog -> bounded [0.10, 0.50]
    const peakMult = computeDlcCommercialMultiplier(game, game.releasedAtMs + 60_000);
    const matMult = computeDlcCommercialMultiplier(game, game.releasedAtMs + 1_800_000);
    const lateCatalogTime = game.releasedAtMs + 10 * 3_600_000;
    const catMult = computeDlcCommercialMultiplier(game, lateCatalogTime);

    expect(peakMult).toBe(1.0);
    expect(matMult).toBe(0.85);
    expect(catMult).toBeGreaterThanOrEqual(GAME_STUDIO_G4_CONFIG.DLC_DEMAND_CATALOG_MIN_MULT);
    expect(catMult).toBeLessThanOrEqual(GAME_STUDIO_G4_CONFIG.DLC_DEMAND_CATALOG_MAX_MULT);

    // Synchronize advice at peak vs late catalog
    if (game.score >= 8.0) {
      expect(getPostLaunchAdvice(game, game.releasedAtMs + 60_000).dlc).toBe('good_opportunity');
    }
    const lateAdvice = getPostLaunchAdvice(game, lateCatalogTime);
    expect(lateAdvice.dlc).toBe(game.score >= GAME_STUDIO_G4_CONFIG.DLC_MIN_SCORE ? 'low_benefit' : 'unavailable');

    // Releasing DLC in late catalog persists dlcDemandMultApplied and yields lower payout than cost
    if (game.score >= GAME_STUDIO_G4_CONFIG.DLC_MIN_SCORE) {
      const dlcLate = releaseGameDlc(rel.state, studioId, game.id, lateCatalogTime);
      expect(dlcLate.ok).toBe(true);
      if (dlcLate.ok) {
        expect(Number(dlcLate.game.dlcDemandMultApplied)).toBeCloseTo(catMult, 3);
        const dlcCost = toDecimal(GAME_STUDIO_G4_CONFIG.SCOPES[0]!.budgetCost).times(
          GAME_STUDIO_G4_CONFIG.DLC_COST_RATIO,
        );
        expect(toDecimal(dlcLate.launchPayout ?? '0.00').lt(dlcCost)).toBe(true);
      }
    }
  });
});
