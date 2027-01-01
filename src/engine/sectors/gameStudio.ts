import {
  GAME_STUDIO_CONFIG,
  GAME_STUDIO_G4_CONFIG,
  GAME_STUDIO_THEMES,
  getGameThemeSynergyPreview,
  type GameStudioStaffRole,
} from '@/config/businesses';

import { getBusinessEcosystemModifiers } from '../corporateGroup';
import {
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from '../money';
import { nextFloat } from '../prng';
import { advanceSimulationTo } from '../simulation';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from '../txHelpers';
import type {
  ActiveGameDev,
  BusinessEntity,
  EngineResult,
  FranchiseRecord,
  GameAudienceInterestLevel,
  GameCommercialTier,
  GameCreativeFitTier,
  GameCriticReview,
  GameFocusId,
  GameGenreId,
  GamePlaytestChoiceId,
  GamePostLaunchAdviceTier,
  GameRecentReleaseEntry,
  GameReviewReasonCode,
  GameScopeId,
  GameState,
  GameStudioLifetimeStats,
  GameStudioState,
  GameThemeId,
  PublishedGame,
  TimestampMs,
  TransactionRecord,
} from '../types';
import {
  evaluateGameRoyaltyAt,
  gameStudioSectorAdapter,
  getG4GameScopeSpec,
  getGameLifetimeRevenue,
  getGamePostLaunchCosts,
  getGameScopeSpec,
  getGameStudioMetrics,
  getLegacyGameScopeSpec,
  getMaxActiveGameTitles,
  getNextGameStudioBoundaryMs,
  advanceGameStudioSegment,
  isG4PublishedGame,
  stepGameStudioAtBoundary,
  toGameHistorySummary,
  type EvaluatedGameRoyalty,
  type GameStudioBoundaryStepResult,
  type GameStudioMetrics,
  type GameStudioSegmentDelta,
} from './gameStudioLifecycle';

export {
  advanceGameStudioSegment,
  evaluateGameRoyaltyAt,
  gameStudioSectorAdapter,
  getG4GameScopeSpec,
  getGameLifetimeRevenue,
  getGamePostLaunchCosts,
  getGameScopeSpec,
  getGameStudioMetrics,
  getGameThemeSynergyPreview,
  getLegacyGameScopeSpec,
  getMaxActiveGameTitles,
  getNextGameStudioBoundaryMs,
  isG4PublishedGame,
  stepGameStudioAtBoundary,
  toGameHistorySummary,
  type EvaluatedGameRoyalty,
  type GameStudioBoundaryStepResult,
  type GameStudioMetrics,
  type GameStudioSegmentDelta,
};

const VALID_GENRES = new Set<string>(GAME_STUDIO_CONFIG.GENRES);
const VALID_THEMES = new Set<string>(GAME_STUDIO_THEMES.map((t) => t.id));
const VALID_FOCUSES = new Set<string>(GAME_STUDIO_CONFIG.FOCUSES);
const VALID_ROLES = new Set<string>(['developer', 'artist']);
const VALID_PLAYTEST_CHOICES = new Set<string>([
  'polish_craft',
  'launch_teaser',
  'stay_on_schedule',
]);
const MULBERRY32_INCREMENT = 0x6d2b79f5;

function isValidGenre(value: unknown): value is GameGenreId {
  return typeof value === 'string' && VALID_GENRES.has(value);
}

function isValidTheme(value: unknown): value is GameThemeId {
  return typeof value === 'string' && VALID_THEMES.has(value);
}

function isValidFocus(value: unknown): value is GameFocusId {
  return typeof value === 'string' && VALID_FOCUSES.has(value);
}

function isValidRole(value: unknown): value is GameStudioStaffRole {
  return typeof value === 'string' && VALID_ROLES.has(value);
}

function isValidPlaytestChoice(value: unknown): value is GamePlaytestChoiceId {
  return typeof value === 'string' && VALID_PLAYTEST_CHOICES.has(value);
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function splitmix32Mix(value: number): number {
  let z = (value + 0x9e3779b9) | 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return (z ^ (z >>> 16)) >>> 0;
}

function deriveProjectFloat(projectSeed: number, label: string): number {
  return splitmix32Mix(fnv1a32(`cb:gs:g4:v1:${projectSeed >>> 0}:${label}`)) / 4294967296;
}

function deriveSaveBaseSeed(state: GameState): number {
  const rng = state.rngStreams?.gameplay ?? state.rng;
  if (!rng || typeof rng.seed !== 'number' || !Number.isFinite(rng.seed)) {
    return 1;
  }
  const calls =
    typeof rng.calls === 'number' && Number.isFinite(rng.calls) && rng.calls >= 0
      ? Math.floor(rng.calls)
      : 0;
  return ((rng.seed >>> 0) - Math.imul(calls, MULBERRY32_INCREMENT)) >>> 0;
}

function deriveProjectSeed(
  state: GameState,
  businessId: string,
  projectOrdinal: number,
): number {
  const saveSeed = deriveSaveBaseSeed(state);
  return splitmix32Mix(fnv1a32(`cb:gs:proj:v1:${saveSeed}:${businessId}:${projectOrdinal}`));
}

/**
 * Atomic GS-001 helper: settles pending passive earnings (businesses, properties,
 * dividends, royalties) to nowMs before executing a Game Studio transaction.
 * Never mutates the original state when called on an invalid transaction (callers
 * validate structural prerequisites first and return original `state` on rejection).
 */
function settleBeforeStudioAction(state: GameState, nowMs: TimestampMs): GameState {
  if (!Number.isFinite(nowMs) || nowMs <= state.lastTickAtMs) {
    return state;
  }
  return advanceSimulationTo(state, nowMs, {
    logOfflineTransaction: false,
  }).state;
}

function pickReviewQuoteKey(
  outletSpec: (typeof GAME_STUDIO_CONFIG.REVIEW_OUTLETS)[number],
  score: number,
): string {
  if (score >= 8.2) return outletSpec.highScoreQuoteKey;
  if (score >= 6.5) return outletSpec.midScoreQuoteKey;
  return outletSpec.minScoreQuoteKey;
}

function sanitizeTitle(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 28);
}

// ---------------------------------------------------------------------------
// Pure G4 Player-Facing Selectors (No RNG mutation, no hidden future scores)
// ---------------------------------------------------------------------------

export interface CreativeCompatibilityPreview {
  readonly tier: GameCreativeFitTier;
  readonly qualityBonus: number;
  readonly commercialMult: number;
  readonly fanMult: number;
  readonly varianceUpside: number;
  readonly fatigueFactor: number;
}

export function getCreativeCompatibilityPreview(
  genre: GameGenreId,
  focus: GameFocusId,
): CreativeCompatibilityPreview {
  const genreMap =
    GAME_STUDIO_G4_CONFIG.CREATIVE_COMPATIBILITY[genre] ??
    GAME_STUDIO_G4_CONFIG.CREATIVE_COMPATIBILITY.rpg;
  return genreMap[focus] ?? genreMap.gameplay;
}

export interface GenreMasteryInfo {
  readonly count: number;
  readonly stars: 0 | 1 | 2 | 3;
  readonly qualityBonus: number;
  readonly floorLift: number;
}

export function getGenreMasteryInfo(
  studio: Pick<GameStudioState, 'genreMastery'>,
  genre: GameGenreId,
): GenreMasteryInfo {
  const rawCount = studio.genreMastery?.[genre] ?? 0;
  const count = Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 0;
  const [s1, s2, s3] = GAME_STUDIO_G4_CONFIG.MASTERY_STARS_THRESHOLDS;
  const stars: 0 | 1 | 2 | 3 = count >= s3! ? 3 : count >= s2! ? 2 : count >= s1! ? 1 : 0;
  return {
    count,
    stars,
    qualityBonus: Math.min(
      GAME_STUDIO_G4_CONFIG.MASTERY_MAX_BONUS,
      Number((count * GAME_STUDIO_G4_CONFIG.MASTERY_PER_GAME).toFixed(2)),
    ),
    floorLift: Math.min(
      GAME_STUDIO_G4_CONFIG.MASTERY_FLOOR_LIFT_MAX,
      Number((count * GAME_STUDIO_G4_CONFIG.MASTERY_FLOOR_LIFT_PER_GAME).toFixed(2)),
    ),
  };
}

export interface AudienceInterestPreview {
  readonly level: GameAudienceInterestLevel;
  readonly fatiguePenalty: number;
  readonly isCommercialSaturated: boolean;
  readonly identicalRecentCount: number;
  readonly sameGenreDifferentFocusCount: number;
}

export function getAudienceInterestPreview(
  studio: Pick<GameStudioState, 'recentReleases'>,
  genre: GameGenreId,
  focus: GameFocusId,
  nowMs: TimestampMs,
  scope?: GameScopeId,
): AudienceInterestPreview {
  const recent = studio.recentReleases ?? [];
  const windowMs = GAME_STUDIO_G4_CONFIG.FATIGUE_DECAY_WINDOW_MS;
  const fit = getCreativeCompatibilityPreview(genre, focus);

  let identicalRecentCount = 0;
  let sameGenreDifferentFocusCount = 0;
  let sameScopeCount = 0;
  let rawPenalty = 0;

  for (const entry of recent) {
    const ageMs = nowMs - entry.releasedAtMs;
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs >= windowMs) {
      continue;
    }
    const decay = 1 - ageMs / windowMs; // 1.0 right after release -> 0.0 at 90m
    if (entry.genre === genre && entry.focus === focus) {
      identicalRecentCount += 1;
      rawPenalty += GAME_STUDIO_G4_CONFIG.SAME_GENRE_FOCUS_FATIGUE * decay;
    } else if (entry.genre === genre) {
      sameGenreDifferentFocusCount += 1;
      rawPenalty += GAME_STUDIO_G4_CONFIG.SAME_GENRE_DIFF_FOCUS_FATIGUE * decay;
    }
    if (scope && entry.scope === scope) {
      sameScopeCount += 1;
    }
  }

  const genreFocusCap =
    identicalRecentCount > 0
      ? GAME_STUDIO_G4_CONFIG.SAME_GENRE_FOCUS_FATIGUE_CAP
      : GAME_STUDIO_G4_CONFIG.SAME_GENRE_DIFF_FOCUS_FATIGUE_CAP;
  const scopePenalty =
    sameScopeCount >= 3
      ? Math.min(
          GAME_STUDIO_G4_CONFIG.SAME_SCOPE_REPEAT_FATIGUE_CAP,
          (sameScopeCount - 2) * GAME_STUDIO_G4_CONFIG.SAME_SCOPE_REPEAT_FATIGUE,
        )
      : 0;
  const fatiguePenalty = Math.min(
    GAME_STUDIO_G4_CONFIG.SAME_GENRE_FOCUS_FATIGUE_CAP +
      GAME_STUDIO_G4_CONFIG.SAME_SCOPE_REPEAT_FATIGUE_CAP,
    (Math.min(genreFocusCap, rawPenalty) + scopePenalty) * fit.fatigueFactor,
  );
  const roundedPenalty = Number(fatiguePenalty.toFixed(2));
  const isCommercialSaturated = roundedPenalty >= GAME_STUDIO_G4_CONFIG.SATURATED_THRESHOLD;
  const level: GameAudienceInterestLevel =
    roundedPenalty >= GAME_STUDIO_G4_CONFIG.SATURATED_THRESHOLD
      ? 'saturated'
      : roundedPenalty >= 0.18
        ? 'strong'
        : 'fresh';

  return {
    level,
    fatiguePenalty: roundedPenalty,
    isCommercialSaturated,
    identicalRecentCount,
    sameGenreDifferentFocusCount,
  };
}

export function computeDlcCommercialMultiplier(
  game: PublishedGame,
  nowMs: TimestampMs,
): number {
  if (!isG4PublishedGame(game)) {
    return 1;
  }
  const evaluated = evaluateGameRoyaltyAt(game, nowMs);
  if (evaluated.phase === 'legacy_archived') {
    return 0;
  }
  if (evaluated.phase === 'peak') {
    return GAME_STUDIO_G4_CONFIG.DLC_DEMAND_PEAK_MULT;
  }
  if (evaluated.phase === 'maturity') {
    return GAME_STUDIO_G4_CONFIG.DLC_DEMAND_MATURITY_MULT;
  }
  const peakDec = toDecimal(game.peakHourlyRoyalty || game.hourlyRoyalty);
  if (peakDec.lte(0)) {
    return GAME_STUDIO_G4_CONFIG.DLC_DEMAND_CATALOG_MIN_MULT;
  }
  const ratio = evaluated.hourlyRoyalty.dividedBy(peakDec).toNumber();
  const scaled = ratio * GAME_STUDIO_G4_CONFIG.DLC_DEMAND_CATALOG_SCALE;
  return Math.max(
    GAME_STUDIO_G4_CONFIG.DLC_DEMAND_CATALOG_MIN_MULT,
    Math.min(GAME_STUDIO_G4_CONFIG.DLC_DEMAND_CATALOG_MAX_MULT, scaled),
  );
}

export type GamePlaytestWindowStatus = 'unavailable' | 'available' | 'resolved' | 'expired';

export function getGamePlaytestStatus(
  active: ActiveGameDev | null,
  nowMs: TimestampMs,
): {
  readonly status: GamePlaytestWindowStatus;
  readonly windowStartMs: TimestampMs | null;
  readonly polishCost: MoneyString;
  readonly teaserCost: MoneyString;
  readonly polishExtraMs: number;
} {
  if (!active || active.modelVersion !== 'g4') {
    return {
      status: 'unavailable',
      windowStartMs: null,
      polishCost: ZERO_MONEY,
      teaserCost: ZERO_MONEY,
      polishExtraMs: 0,
    };
  }
  const spec = getG4GameScopeSpec(active.scope);
  const polishCost = toMoneyString(
    toDecimal(spec.budgetCost).times(toDecimal(GAME_STUDIO_G4_CONFIG.PLAYTEST_POLISH_COST_RATIO)),
  );
  const teaserCost = toMoneyString(
    toDecimal(spec.budgetCost).times(toDecimal(GAME_STUDIO_G4_CONFIG.PLAYTEST_TEASER_COST_RATIO)),
  );
  const polishExtraMs = Math.round(
    (active.endsAtMs - active.startedAtMs) *
      GAME_STUDIO_G4_CONFIG.PLAYTEST_POLISH_EXTRA_DURATION_RATIO,
  );
  const windowStartMs =
    active.playtestWindowStartMs ??
    active.startedAtMs +
      Math.round(
        (active.endsAtMs - active.startedAtMs) * GAME_STUDIO_G4_CONFIG.PLAYTEST_WINDOW_START_RATIO,
      );

  if (active.playtestChoice) {
    return { status: 'resolved', windowStartMs, polishCost, teaserCost, polishExtraMs };
  }
  if (nowMs >= active.endsAtMs) {
    return { status: 'expired', windowStartMs, polishCost, teaserCost, polishExtraMs };
  }
  if (nowMs >= windowStartMs) {
    return { status: 'available', windowStartMs, polishCost, teaserCost, polishExtraMs };
  }
  return { status: 'unavailable', windowStartMs, polishCost, teaserCost, polishExtraMs };
}

export interface FranchiseSequelStatus {
  readonly canReleaseWithoutPenalty: boolean;
  readonly cooldownRemainingMs: number;
  readonly hypeBonusPct: number;
  readonly expectationPenalty: number;
}

export function getFranchiseSequelStatus(
  franchise: FranchiseRecord,
  nowMs: TimestampMs,
): FranchiseSequelStatus {
  const readyAtMs = franchise.lastReleasedAtMs + GAME_STUDIO_G4_CONFIG.SEQUEL_COOLDOWN_MS;
  const cooldownRemainingMs = Math.max(0, readyAtMs - nowMs);
  const hypeBonusPct = Math.round(
    Math.min(
      GAME_STUDIO_G4_CONFIG.FRANCHISE_HYPE_CAP,
      franchise.reputationLevel * GAME_STUDIO_G4_CONFIG.FRANCHISE_HYPE_PER_REP,
    ) * 100,
  );
  const expectationPenalty = Number(
    Math.min(
      GAME_STUDIO_G4_CONFIG.FRANCHISE_EXPECTATION_CAP,
      Math.max(0, franchise.reputationLevel - 1) *
        GAME_STUDIO_G4_CONFIG.FRANCHISE_EXPECTATION_PER_REP,
    ).toFixed(2),
  );
  return {
    canReleaseWithoutPenalty: cooldownRemainingMs === 0,
    cooldownRemainingMs,
    hypeBonusPct,
    expectationPenalty,
  };
}

export interface PostLaunchAdviceBundle {
  readonly patch: GamePostLaunchAdviceTier;
  readonly boost: GamePostLaunchAdviceTier;
  readonly dlc: GamePostLaunchAdviceTier;
  readonly marketingCooldownRemainingMs: number;
  readonly marketingCampaignsRemaining: number;
}

export function getPostLaunchAdvice(
  game: PublishedGame,
  nowMs: TimestampMs,
): PostLaunchAdviceBundle {
  const isG4 = isG4PublishedGame(game);
  const boostActive = game.boostEndsAtMs !== null && nowMs < game.boostEndsAtMs;
  const cooldownEnds = game.marketingCooldownEndsAtMs ?? 0;
  const marketingCooldownRemainingMs =
    isG4 && !boostActive && nowMs < cooldownEnds ? cooldownEnds - nowMs : 0;
  const campaignsUsed = game.marketingCampaignsUsed ?? 0;
  const maxCampaigns = isG4 ? GAME_STUDIO_G4_CONFIG.MARKETING_MAX_CAMPAIGNS : 99;
  const marketingCampaignsRemaining = Math.max(0, maxCampaigns - campaignsUsed);

  if (game.lifecyclePhase === 'legacy_archived') {
    return {
      patch: 'unavailable',
      boost: 'unavailable',
      dlc: 'unavailable',
      marketingCooldownRemainingMs: 0,
      marketingCampaignsRemaining: 0,
    };
  }

  let patch: GamePostLaunchAdviceTier = 'unavailable';
  if (game.patchedAtMs === null) {
    if (!isG4) {
      patch = 'low_benefit';
    } else if (game.lifecyclePhase === 'peak' && game.score < GAME_STUDIO_G4_CONFIG.PATCH_LOW_THRESHOLD) {
      patch = 'good_opportunity';
    } else if (
      game.lifecyclePhase !== 'catalog' &&
      game.score < GAME_STUDIO_G4_CONFIG.PATCH_MID_THRESHOLD
    ) {
      patch = game.lifecyclePhase === 'peak' ? 'good_opportunity' : 'limited_potential';
    } else {
      patch = 'low_benefit';
    }
  }

  let boost: GamePostLaunchAdviceTier = 'unavailable';
  if (!boostActive && marketingCooldownRemainingMs === 0 && marketingCampaignsRemaining > 0) {
    if (!isG4) {
      boost = 'low_benefit';
    } else if (game.lifecyclePhase === 'peak' && game.score >= 7.2) {
      boost = campaignsUsed === 0 ? 'good_opportunity' : 'limited_potential';
    } else if (game.lifecyclePhase === 'maturity' && game.score >= 7.8 && campaignsUsed === 0) {
      boost = 'limited_potential';
    } else {
      boost = 'low_benefit';
    }
  }

  const dlcMinScore = isG4 ? GAME_STUDIO_G4_CONFIG.DLC_MIN_SCORE : GAME_STUDIO_CONFIG.DLC_MIN_SCORE;
  let dlc: GamePostLaunchAdviceTier = 'unavailable';
  if (game.dlcReleasedAtMs === null && game.score >= dlcMinScore) {
    if (!isG4) {
      dlc = 'low_benefit';
    } else {
      const demandMult = computeDlcCommercialMultiplier(game, nowMs);
      if (demandMult >= 0.80 && game.score >= 8.0) {
        dlc = 'good_opportunity';
      } else if (
        (demandMult >= 0.80 && game.score >= 7.5) ||
        (demandMult >= 0.45 && game.score >= 8.5)
      ) {
        dlc = 'limited_potential';
      } else {
        dlc = 'low_benefit';
      }
    }
  }

  return {
    patch,
    boost,
    dlc,
    marketingCooldownRemainingMs,
    marketingCampaignsRemaining,
  };
}

export interface EngineUpgradeBenefits {
  readonly nextLevel: number | null;
  readonly qualityBonusDelta: number;
  readonly maxActiveTitlesAfter: number;
  readonly unlockedScope: GameScopeId | null;
}

export function getEngineUpgradeBenefits(engineLevel: number): EngineUpgradeBenefits {
  if (engineLevel >= GAME_STUDIO_CONFIG.MAX_ENGINE_LEVEL) {
    return {
      nextLevel: null,
      qualityBonusDelta: 0,
      maxActiveTitlesAfter: getMaxActiveGameTitles({ engineLevel }),
      unlockedScope: null,
    };
  }
  const nextLevel = engineLevel + 1;
  const unlocked = GAME_STUDIO_G4_CONFIG.SCOPES.find((s) => s.minEngineLevel === nextLevel)?.id ?? null;
  return {
    nextLevel,
    qualityBonusDelta: GAME_STUDIO_G4_CONFIG.ENGINE_SCORE_PER_LEVEL,
    maxActiveTitlesAfter: getMaxActiveGameTitles({ engineLevel: nextLevel }),
    unlockedScope: unlocked,
  };
}

// ---------------------------------------------------------------------------
// Authoritative Transactions (GS-001 settled, validated, Decimal-exact)
// ---------------------------------------------------------------------------

export function hireGameStudioStaff(
  state: GameState,
  businessId: string,
  role: GameStudioStaffRole,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (!isValidRole(role) || !Number.isFinite(nowMs)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const preCheck = state.businesses.find((b) => b.id === businessId);
  if (!preCheck || preCheck.sectorId !== 'game_studio' || !preCheck.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const settled = settleBeforeStudioAction(state, nowMs);
  const current = settled.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const staffSpec = GAME_STUDIO_CONFIG.STAFF[role];
  if (!gteMoney(settled.profile.balance, staffSpec.hireCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    gameStudioState: {
      ...current.gameStudioState,
      developers:
        role === 'developer'
          ? current.gameStudioState.developers + 1
          : current.gameStudioState.developers,
      artists:
        role === 'artist'
          ? current.gameStudioState.artists + 1
          : current.gameStudioState.artists,
    },
  };

  const nextBalance = subMoney(settled.profile.balance, staffSpec.hireCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'game_studio_dev',
    subMoney(ZERO_MONEY, staffSpec.hireCost),
    nextBalance,
    nowMs,
    `${businessId}-${role}`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      businesses: settled.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function fireGameStudioStaff(
  state: GameState,
  businessId: string,
  role: GameStudioStaffRole,
  nowMs?: TimestampMs,
): EngineResult<{ readonly business: BusinessEntity }> {
  if (!isValidRole(role)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const preCheck = state.businesses.find((b) => b.id === businessId);
  if (!preCheck || preCheck.sectorId !== 'game_studio' || !preCheck.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const preRoleCount =
    role === 'developer' ? preCheck.gameStudioState.developers : preCheck.gameStudioState.artists;
  if (preRoleCount <= 0) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const effectiveNow =
    typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : state.lastTickAtMs;
  const settled = settleBeforeStudioAction(state, effectiveNow);
  const current = settled.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const currentRoleCount =
    role === 'developer' ? current.gameStudioState.developers : current.gameStudioState.artists;
  if (currentRoleCount <= 0) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: Math.max(0, current.employees - 1),
    gameStudioState: {
      ...current.gameStudioState,
      developers:
        role === 'developer'
          ? current.gameStudioState.developers - 1
          : current.gameStudioState.developers,
      artists:
        role === 'artist'
          ? current.gameStudioState.artists - 1
          : current.gameStudioState.artists,
    },
  };

  return {
    ok: true,
    business: updated,
    state: {
      ...settled,
      businesses: settled.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(settled.lastTickAtMs, effectiveNow),
    },
  };
}

export function startGameProject(
  state: GameState,
  businessId: string,
  title: string,
  genre: GameGenreId,
  scope: GameScopeId,
  focus: GameFocusId,
  nowMs: TimestampMs,
  options?: { readonly franchiseId?: string | null; readonly themeId?: GameThemeId },
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (!Number.isFinite(nowMs) || !isValidGenre(genre) || !isValidFocus(focus)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (options?.themeId !== undefined && !isValidTheme(options.themeId)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const scopeSpec = GAME_STUDIO_G4_CONFIG.SCOPES.find((s) => s.id === scope);
  if (!scopeSpec) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const preCheck = state.businesses.find((b) => b.id === businessId);
  if (!preCheck || preCheck.sectorId !== 'game_studio' || !preCheck.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (preCheck.gameStudioState.activeProject !== null) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const settled = settleBeforeStudioAction(state, nowMs);
  const current = settled.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  if (studio.activeProject !== null) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const activeLiveCount = studio.publishedGames.filter(
    (g) => g.lifecyclePhase !== 'legacy_archived',
  ).length;
  if (activeLiveCount >= getMaxActiveGameTitles(studio)) {
    return { ok: false, reason: 'max_slots_reached', state };
  }

  if (
    studio.developers < scopeSpec.minDevs ||
    studio.artists < scopeSpec.minArtists ||
    studio.engineLevel < scopeSpec.minEngineLevel
  ) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  let matchedFranchise: FranchiseRecord | undefined;
  if (options?.franchiseId) {
    matchedFranchise = studio.franchises.find((f) => f.id === options.franchiseId);
    if (!matchedFranchise) {
      return { ok: false, reason: 'item_not_found', state };
    }
  }

  if (!gteMoney(settled.profile.balance, scopeSpec.budgetCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextOrdinal = (studio.totalProjectsStarted ?? studio.compactHistory.length) + 1;
  const installmentNumber = matchedFranchise ? matchedFranchise.installments + 1 : 1;
  const cleanInput = sanitizeTitle(title);
  const cleanTitle = matchedFranchise
    ? cleanInput || `${matchedFranchise.name} ${installmentNumber}`
    : cleanInput || `Project #${nextOrdinal}`;
  const durationMs = scopeSpec.durationSeconds * 1000;
  const projectSeed = deriveProjectSeed(settled, businessId, nextOrdinal);
  const committedTrend: GameGenreId = settled.economy.trendingGameGenre ?? 'rpg';
  const playtestWindowStartMs =
    nowMs + Math.round(durationMs * GAME_STUDIO_G4_CONFIG.PLAYTEST_WINDOW_START_RATIO);

  const resolvedThemeId: GameThemeId = options?.themeId ?? matchedFranchise?.themeId ?? 'classic';
  const activeProject: ActiveGameDev = {
    id: `proj-${businessId}-${nextOrdinal}`,
    title: cleanTitle,
    genre: matchedFranchise ? matchedFranchise.genre : genre,
    ...(resolvedThemeId !== 'classic' ? { themeId: resolvedThemeId } : {}),
    scope,
    focus,
    franchiseId: matchedFranchise?.id ?? null,
    installmentNumber,
    startedAtMs: nowMs,
    endsAtMs: nowMs + durationMs,
    modelVersion: 'g4',
    projectSeed,
    budgetPaid: scopeSpec.budgetCost,
    committedTrendingGenre: committedTrend,
    playtestWindowStartMs,
    playtestChoice: null,
    playtestResolvedAtMs: null,
  };

  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      activeProject,
      totalProjectsStarted: nextOrdinal,
    },
  };

  const nextBalance = subMoney(settled.profile.balance, scopeSpec.budgetCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'game_studio_dev',
    subMoney(ZERO_MONEY, scopeSpec.budgetCost),
    nextBalance,
    nowMs,
    activeProject.id!,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      businesses: settled.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function chooseGamePlaytest(
  state: GameState,
  businessId: string,
  choice: GamePlaytestChoiceId,
  nowMs: TimestampMs,
): EngineResult<{
  readonly project: ActiveGameDev;
  readonly transaction?: TransactionRecord;
}> {
  if (!isValidPlaytestChoice(choice) || !Number.isFinite(nowMs)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const preCheck = state.businesses.find((b) => b.id === businessId);
  if (!preCheck || preCheck.sectorId !== 'game_studio' || !preCheck.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const preActive = preCheck.gameStudioState.activeProject;
  if (!preActive || preActive.modelVersion !== 'g4') {
    return { ok: false, reason: 'invalid_action', state };
  }

  const settled = settleBeforeStudioAction(state, nowMs);
  const current = settled.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const active = studio.activeProject;
  if (!active || active.modelVersion !== 'g4') {
    return { ok: false, reason: 'invalid_action', state };
  }

  const status = getGamePlaytestStatus(active, nowMs);
  if (status.status === 'resolved') {
    return { ok: false, reason: 'already_owned', state };
  }
  if (status.status !== 'available') {
    return { ok: false, reason: 'invalid_action', state };
  }

  let nextBalance = settled.profile.balance;
  let nextTxSeq = settled.profile.nextTxSeq;
  let transaction: TransactionRecord | undefined;
  let nextEndsAtMs = active.endsAtMs;
  let nextBudgetPaid = active.budgetPaid ?? getG4GameScopeSpec(active.scope).budgetCost;

  if (choice === 'polish_craft') {
    if (!gteMoney(settled.profile.balance, status.polishCost)) {
      return { ok: false, reason: 'insufficient_funds', state };
    }
    nextBalance = subMoney(settled.profile.balance, status.polishCost);
    nextBudgetPaid = addMoney(nextBudgetPaid, status.polishCost);
    nextEndsAtMs = active.endsAtMs + status.polishExtraMs;
    const [tx, seq] = createSequencedTransaction(
      nextTxSeq,
      'game_studio_dev',
      subMoney(ZERO_MONEY, status.polishCost),
      nextBalance,
      nowMs,
      `${active.id ?? businessId}-polish`,
    );
    transaction = tx;
    nextTxSeq = seq;
  } else if (choice === 'launch_teaser') {
    if (!gteMoney(settled.profile.balance, status.teaserCost)) {
      return { ok: false, reason: 'insufficient_funds', state };
    }
    nextBalance = subMoney(settled.profile.balance, status.teaserCost);
    nextBudgetPaid = addMoney(nextBudgetPaid, status.teaserCost);
    const [tx, seq] = createSequencedTransaction(
      nextTxSeq,
      'game_studio_dev',
      subMoney(ZERO_MONEY, status.teaserCost),
      nextBalance,
      nowMs,
      `${active.id ?? businessId}-teaser`,
    );
    transaction = tx;
    nextTxSeq = seq;
  }

  const nextActive: ActiveGameDev = {
    ...active,
    endsAtMs: nextEndsAtMs,
    budgetPaid: nextBudgetPaid,
    playtestChoice: choice,
    playtestResolvedAtMs: nowMs,
  };

  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      activeProject: nextActive,
    },
  };

  return {
    ok: true,
    project: nextActive,
    ...(transaction ? { transaction } : {}),
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      businesses: settled.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

function deriveCommercialTier(launchPayout: MoneyString, budgetPaid: MoneyString): GameCommercialTier {
  const budgetDec = toDecimal(budgetPaid);
  if (budgetDec.lte(0)) return 'successful';
  const ratio = toDecimal(launchPayout).dividedBy(budgetDec).toNumber();
  if (ratio >= 1.35) return 'blockbuster';
  if (ratio >= 1.0) return 'major_hit';
  if (ratio >= 0.72) return 'successful';
  if (ratio >= 0.48) return 'modest';
  return 'disappointment';
}

function updateLifetimeStats(
  prev: GameStudioLifetimeStats | undefined,
  publishedGame: PublishedGame,
  totalPublishedBefore: number,
): GameStudioLifetimeStats {
  const baseTotal = prev?.totalGamesPublished ?? totalPublishedBefore;
  const gameGross = getGameLifetimeRevenue(publishedGame);
  const prevBestScore = prev?.bestScore ?? 0;
  const isNewBestScore = publishedGame.score > prevBestScore;
  const prevTopGross = prev?.topGrossRevenue ?? ZERO_MONEY;
  const isNewTopGross = toDecimal(gameGross).gt(toDecimal(prevTopGross));

  return {
    totalGamesPublished: baseTotal + 1,
    lifetimeRevenueGross: addMoney(prev?.lifetimeRevenueGross ?? ZERO_MONEY, gameGross),
    bestScore: isNewBestScore ? publishedGame.score : prevBestScore,
    bestGameTitle: isNewBestScore ? publishedGame.title : (prev?.bestGameTitle ?? publishedGame.title),
    topGrossTitle: isNewTopGross ? publishedGame.title : (prev?.topGrossTitle ?? publishedGame.title),
    topGrossRevenue: isNewTopGross ? gameGross : prevTopGross,
  };
}

function releaseLegacyGameProject(
  settled: GameState,
  current: BusinessEntity,
  studio: GameStudioState,
  active: ActiveGameDev,
  nowMs: TimestampMs,
): EngineResult<{
  readonly game: PublishedGame;
  readonly payout: MoneyString;
  readonly fansGained: number;
  readonly franchiseCreated: boolean;
  readonly transaction: TransactionRecord;
}> {
  const scopeSpec = getLegacyGameScopeSpec(active.scope);
  let rng = getDomainRng(settled, 'gameplay');
  const [roll, rngAfterRoll] = nextFloat(rng);
  rng = rngAfterRoll;
  const [gameId, rngAfterId] = generateDeterministicId(rng, 'game', nowMs);
  rng = rngAfterId;

  const existingFranchise = active.franchiseId
    ? studio.franchises.find((f) => f.id === active.franchiseId)
    : undefined;
  const ecoMods = getBusinessEcosystemModifiers(
    current.id,
    current.sectorId,
    settled.ecosystemLinks,
  );
  const synergyBonus =
    GAME_STUDIO_CONFIG.GENRE_PREFERRED_FOCUS[active.genre] === active.focus ? 1.3 : 0;
  const engineBonus = (studio.engineLevel - 1) * 0.35;
  const teamBonus = Math.min(1.0, (studio.developers + studio.artists) * 0.08);
  const franchiseScoreBonus = existingFranchise
    ? Math.min(0.6, existingFranchise.reputationLevel * 0.12)
    : 0;
  const rawScore =
    6.2 +
    synergyBonus +
    engineBonus +
    teamBonus +
    franchiseScoreBonus +
    ecoMods.gameScoreBonus +
    (roll - 0.2) * 1.4;
  const score = Math.round(Math.min(9.8, Math.max(4.5, rawScore)) * 10) / 10;

  const isTrendingGenre = active.genre === (settled.economy.trendingGameGenre ?? 'rpg');
  const trendRevDec = isTrendingGenre
    ? toDecimal(GAME_STUDIO_CONFIG.TRENDING_GENRE_BONUS_MULT)
    : toDecimal(1);
  const trendFanMult = isTrendingGenre ? GAME_STUDIO_CONFIG.TRENDING_GENRE_FAN_MULT : 1;

  const qualityFactor = Math.pow(score / 7.5, 1.35);
  const franchiseHypeMult = existingFranchise
    ? 1 + existingFranchise.reputationLevel * 0.12
    : 1;
  const fanMult = (1 + Math.min(1.5, studio.fanbase / 100_000)) * franchiseHypeMult;
  const payout = toMoneyString(
    toDecimal(scopeSpec.baseLaunchPayout)
      .times(toDecimal(qualityFactor.toFixed(4)))
      .times(toDecimal(fanMult.toFixed(4)))
      .times(trendRevDec),
  );
  const peakHourlyRoyalty = toMoneyString(
    toDecimal(scopeSpec.baseHourlyRoyalty)
      .times(toDecimal(qualityFactor.toFixed(4)))
      .times(trendRevDec),
  );
  const copiesSold = Math.max(
    1000,
    Math.round(
      scopeSpec.fanGain *
        qualityFactor *
        8 *
        fanMult *
        (isTrendingGenre ? 1.2 : 1) *
        ecoMods.gameCopiesMult,
    ),
  );
  const fansGained = Math.max(
    250,
    Math.round(scopeSpec.fanGain * qualityFactor * trendFanMult * ecoMods.gameFanMult),
  );

  const reviews: GameCriticReview[] = [];
  for (let idx = 0; idx < GAME_STUDIO_CONFIG.REVIEW_OUTLETS.length; idx += 1) {
    const outlet = GAME_STUDIO_CONFIG.REVIEW_OUTLETS[idx]!;
    const [rFloat, nextRng] = nextFloat(rng);
    rng = nextRng;
    const rScore = Math.round(Math.min(10, Math.max(3.5, score + (rFloat - 0.5) * 0.8)) * 10) / 10;
    const offsetMs = GAME_STUDIO_CONFIG.REVIEW_REVEAL_OFFSETS_MS[idx] ?? (idx + 1) * 15_000;
    reviews.push({
      id: `${gameId}-rev-${idx + 1}`,
      outletKey: outlet.outletKey,
      score: rScore,
      quoteKey: pickReviewQuoteKey(outlet, rScore),
      revealsAtMs: nowMs + offsetMs,
    });
  }

  let nextFranchises = [...studio.franchises];
  let resolvedFranchiseId: string | null = existingFranchise?.id ?? null;
  let resolvedFranchiseName: string | null = existingFranchise?.name ?? null;
  const installmentNumber = existingFranchise ? existingFranchise.installments + 1 : 1;

  if (existingFranchise) {
    const repDelta = score >= GAME_STUDIO_CONFIG.FRANCHISE_MIN_SCORE ? 1 : score < 6.0 ? -1 : 0;
    nextFranchises = nextFranchises.map((f) =>
      f.id === existingFranchise.id
        ? {
            ...f,
            installments: f.installments + 1,
            reputationLevel: Math.min(
              GAME_STUDIO_CONFIG.MAX_FRANCHISE_LEVEL,
              Math.max(1, f.reputationLevel + repDelta),
            ),
            totalCopiesSold: f.totalCopiesSold + copiesSold,
            totalRevenueEarned: addMoney(f.totalRevenueEarned, payout),
            lastReleasedAtMs: nowMs,
          }
        : f,
    );
  } else if (score >= GAME_STUDIO_CONFIG.FRANCHISE_MIN_SCORE) {
    const [franchiseId, rngAfterFr] = generateDeterministicId(rng, 'franchise', nowMs);
    rng = rngAfterFr;
    resolvedFranchiseId = franchiseId;
    resolvedFranchiseName = active.title;
    nextFranchises = [
      {
        id: franchiseId,
        name: active.title,
        genre: active.genre,
        ...(active.themeId && active.themeId !== 'classic' ? { themeId: active.themeId } : {}),
        installments: 1,
        reputationLevel: 1,
        totalCopiesSold: copiesSold,
        totalRevenueEarned: payout,
        lastReleasedAtMs: nowMs,
      },
      ...nextFranchises,
    ];
  }

  const publishedGame: PublishedGame = {
    id: gameId,
    title: active.title,
    genre: active.genre,
    ...(active.themeId && active.themeId !== 'classic' ? { themeId: active.themeId } : {}),
    scope: active.scope,
    focus: active.focus,
    score,
    originalScore: score,
    copiesSold,
    hourlyRoyalty: peakHourlyRoyalty,
    peakHourlyRoyalty,
    lifecyclePhase: 'peak',
    reviews,
    patchedAtMs: null,
    boostStartedAtMs: null,
    boostEndsAtMs: null,
    dlcReleasedAtMs: null,
    franchiseId: resolvedFranchiseId,
    franchiseName: resolvedFranchiseName,
    installmentNumber,
    totalRevenueEarned: ZERO_MONEY,
    launchPayout: payout,
    budgetPaid: active.budgetPaid ?? scopeSpec.budgetCost,
    revenueCarry: '0',
    salesCurveHistory: [peakHourlyRoyalty],
    releasedAtMs: nowMs,
    archivedAtMs: null,
    wasTrendingLaunch: isTrendingGenre,
    modelVersion: 'legacy',
    commercialTier: deriveCommercialTier(payout, active.budgetPaid ?? scopeSpec.budgetCost),
  };

  const nextPublished = [publishedGame, ...studio.publishedGames];
  const nextCompactHistory = [toGameHistorySummary(publishedGame), ...studio.compactHistory].slice(
    0,
    GAME_STUDIO_G4_CONFIG.MAX_COMPACT_HISTORY,
  );
  const nextLifetimeStats = updateLifetimeStats(
    studio.lifetimeStats,
    publishedGame,
    studio.compactHistory.length,
  );

  const updated: BusinessEntity = {
    ...current,
    reputation: Math.min(100, Math.round((current.reputation + score * 10) / 2)),
    valuation: addMoney(current.valuation, toMoneyString(toDecimal(payout).times('0.25'))),
    gameStudioState: {
      ...studio,
      activeProject: null,
      publishedGames: nextPublished,
      compactHistory: nextCompactHistory,
      franchises: nextFranchises,
      fanbase: studio.fanbase + fansGained,
      lifetimeStats: nextLifetimeStats,
    },
  };

  const nextBalance = addMoney(settled.profile.balance, payout);
  const nextLifetime = addMoney(settled.profile.totalEarnedLifetime, payout);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'game_studio_release',
    payout,
    nextBalance,
    nowMs,
    publishedGame.id,
  );

  return {
    ok: true,
    game: publishedGame,
    payout,
    fansGained,
    franchiseCreated: !existingFranchise && resolvedFranchiseId !== null,
    transaction,
    state: {
      ...settled,
      profile: {
        ...settled.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        nextTxSeq,
      },
      businesses: settled.businesses.map((b) => (b.id === current.id ? updated : b)),
      ...withDomainRng(settled, 'gameplay', rng),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function releaseGameProject(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly game: PublishedGame;
  readonly payout: MoneyString;
  readonly fansGained: number;
  readonly franchiseCreated: boolean;
  readonly transaction: TransactionRecord;
}> {
  if (!Number.isFinite(nowMs)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const preCheck = state.businesses.find((b) => b.id === businessId);
  if (!preCheck || preCheck.sectorId !== 'game_studio' || !preCheck.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const preActive = preCheck.gameStudioState.activeProject;
  if (!preActive) {
    return { ok: false, reason: 'invalid_action', state };
  }
  if (nowMs < preActive.endsAtMs) {
    return { ok: false, reason: 'project_not_ready', state };
  }

  const settled = settleBeforeStudioAction(state, nowMs);
  const current = settled.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const active = studio.activeProject;
  if (!active) {
    return { ok: false, reason: 'invalid_action', state };
  }
  if (nowMs < active.endsAtMs) {
    return { ok: false, reason: 'project_not_ready', state };
  }

  // Grandfather legacy active projects without altering expectations
  if (active.modelVersion !== 'g4') {
    return releaseLegacyGameProject(settled, current, studio, active, nowMs);
  }

  const scopeSpec = getG4GameScopeSpec(active.scope);
  const projectSeed =
    typeof active.projectSeed === 'number' && Number.isFinite(active.projectSeed)
      ? active.projectSeed >>> 0
      : deriveProjectSeed(settled, businessId, (studio.totalProjectsStarted ?? 0) + 1);
  const gameId = `game-g4-${businessId}-${projectSeed.toString(36)}`;

  const existingFranchise = active.franchiseId
    ? studio.franchises.find((f) => f.id === active.franchiseId)
    : undefined;
  const ecoMods = getBusinessEcosystemModifiers(
    current.id,
    current.sectorId,
    settled.ecosystemLinks,
  );
  const fit = getCreativeCompatibilityPreview(active.genre, active.focus);
  const mastery = getGenreMasteryInfo(studio, active.genre);
  const audience = getAudienceInterestPreview(
    studio,
    active.genre,
    active.focus,
    nowMs,
    active.scope,
  );

  // Isolated deterministic quality roll (completely decoupled from shared gameplayRng!)
  const roll = deriveProjectFloat(projectSeed, 'quality');
  const effectivePlaytest: GamePlaytestChoiceId = active.playtestChoice ?? 'stay_on_schedule';
  const playtestQuality =
    effectivePlaytest === 'polish_craft'
      ? GAME_STUDIO_G4_CONFIG.PLAYTEST_POLISH_SCORE_BONUS
      : effectivePlaytest === 'stay_on_schedule'
        ? GAME_STUDIO_G4_CONFIG.PLAYTEST_SCHEDULE_RELIABILITY_BONUS
        : 0;
  const engineBonus = (studio.engineLevel - 1) * GAME_STUDIO_G4_CONFIG.ENGINE_SCORE_PER_LEVEL;
  const teamBonus = Math.min(
    GAME_STUDIO_G4_CONFIG.TEAM_SCORE_CAP,
    (studio.developers + studio.artists) * GAME_STUDIO_G4_CONFIG.TEAM_SCORE_PER_MEMBER,
  );
  const franchiseCraftBonus = existingFranchise
    ? Math.min(
        GAME_STUDIO_G4_CONFIG.FRANCHISE_CRAFT_CAP,
        existingFranchise.reputationLevel * GAME_STUDIO_G4_CONFIG.FRANCHISE_CRAFT_PER_REP,
      )
    : 0;
  const sequelStatus = existingFranchise ? getFranchiseSequelStatus(existingFranchise, nowMs) : null;
  const franchiseExpectation = sequelStatus ? sequelStatus.expectationPenalty : 0;
  const sequelRushedPenalty =
    sequelStatus && !sequelStatus.canReleaseWithoutPenalty
      ? GAME_STUDIO_G4_CONFIG.SEQUEL_RUSHED_PENALTY
      : 0;

  const varianceCenter = roll + GAME_STUDIO_G4_CONFIG.NOISE_BIAS + fit.varianceUpside * roll;
  const rawNoise = varianceCenter * GAME_STUDIO_G4_CONFIG.NOISE_SPREAD;
  const floorLiftNoise = Math.max(rawNoise, -0.55 + mastery.floorLift);

  const themeSynergy = getGameThemeSynergyPreview(active.genre, active.themeId);
  const baseQuality =
    GAME_STUDIO_G4_CONFIG.BASE_QUALITY_SCORE +
    fit.qualityBonus +
    engineBonus +
    teamBonus +
    mastery.qualityBonus +
    franchiseCraftBonus +
    playtestQuality +
    ecoMods.gameScoreBonus +
    themeSynergy.qualityBonus -
    franchiseExpectation -
    sequelRushedPenalty -
    audience.fatiguePenalty +
    floorLiftNoise;

  // Fair committed trend evaluation (protects offline players if trend rotated away)
  const committedTrend = active.committedTrendingGenre ?? active.genre;
  const releaseTrend = settled.economy.trendingGameGenre ?? 'rpg';
  const matchedStart = active.genre === committedTrend;
  const matchedRelease = active.genre === releaseTrend;
  const isTrendingLaunch = matchedStart || matchedRelease;

  let trendRevDec = toDecimal(1);
  let trendFanMult = 1;
  let trendReason: GameReviewReasonCode | null = null;
  if (matchedStart && matchedRelease) {
    trendRevDec = toDecimal(GAME_STUDIO_G4_CONFIG.TREND_FULL_MATCH_REV_MULT);
    trendFanMult = GAME_STUDIO_G4_CONFIG.TREND_FULL_MATCH_FAN_MULT;
    trendReason = 'trend_momentum';
  } else if (matchedStart) {
    trendRevDec = toDecimal(GAME_STUDIO_G4_CONFIG.TREND_COMMITTED_REV_MULT);
    trendFanMult = GAME_STUDIO_G4_CONFIG.TREND_COMMITTED_FAN_MULT;
    trendReason = 'trend_protected';
  } else if (matchedRelease) {
    trendRevDec = toDecimal(GAME_STUDIO_G4_CONFIG.TREND_LUCKY_RELEASE_REV_MULT);
    trendFanMult = GAME_STUDIO_G4_CONFIG.TREND_LUCKY_RELEASE_FAN_MULT;
    trendReason = 'trend_momentum';
  }

  // Three genuinely differentiated fictional critics; final score is their exact rounded mean!
  const criticDeltas = [
    // CritiScore Daily — craft & polish focused
    (fit.tier === 'strong' ? 0.25 : fit.tier === 'experimental' ? -0.15 : 0.05) +
      (effectivePlaytest === 'polish_craft' ? 0.2 : 0) +
      (deriveProjectFloat(projectSeed, 'critic_1') - 0.5) * 0.5,
    // Pixel Pulse — audience, trend & hype focused
    (trendReason ? 0.2 : -0.05) +
      (effectivePlaytest === 'launch_teaser' ? 0.25 : 0) +
      (audience.isCommercialSaturated ? -0.25 : 0.05) +
      (deriveProjectFloat(projectSeed, 'critic_2') - 0.5) * 0.5,
    // Arcade Insider — gameplay feel, pacing & novelty focused
    (active.focus === 'gameplay' ? 0.2 : 0) +
      (sequelRushedPenalty > 0 ? -0.2 : 0.05) +
      (fit.tier === 'experimental' ? 0.15 : 0) +
      (deriveProjectFloat(projectSeed, 'critic_3') - 0.5) * 0.5,
  ];
  const facetKeys = ['craft', 'hype', 'gameplay'] as const;

  const reviews: GameCriticReview[] = [];
  let sumCriticScores = 0;
  for (let idx = 0; idx < GAME_STUDIO_CONFIG.REVIEW_OUTLETS.length; idx += 1) {
    const outlet = GAME_STUDIO_CONFIG.REVIEW_OUTLETS[idx]!;
    const rScore =
      Math.round(
        Math.min(
          GAME_STUDIO_G4_CONFIG.SCORE_MAX,
          Math.max(GAME_STUDIO_G4_CONFIG.SCORE_MIN, baseQuality + (criticDeltas[idx] ?? 0)),
        ) * 10,
      ) / 10;
    sumCriticScores += rScore;
    const offsetMs = GAME_STUDIO_CONFIG.REVIEW_REVEAL_OFFSETS_MS[idx] ?? (idx + 1) * 15_000;
    reviews.push({
      id: `${gameId}-rev-${idx + 1}`,
      outletKey: outlet.outletKey,
      score: rScore,
      quoteKey: pickReviewQuoteKey(outlet, rScore),
      revealsAtMs: nowMs + offsetMs,
      facetKey: facetKeys[idx] ?? 'craft',
    });
  }
  const score = Math.round((sumCriticScores / reviews.length) * 10) / 10;

  // Deterministic causal reason codes (top 2-3 factors that actually fired)
  const reasonCandidates: { code: GameReviewReasonCode; weight: number }[] = [];
  if (fit.tier === 'strong') reasonCandidates.push({ code: 'strong_fit', weight: 0.95 });
  else if (fit.tier === 'promising') reasonCandidates.push({ code: 'promising_fit', weight: 0.72 });
  else reasonCandidates.push({ code: 'experimental_bet', weight: 0.65 });
  if (trendReason) reasonCandidates.push({ code: trendReason, weight: 0.88 });
  if (effectivePlaytest === 'polish_craft')
    reasonCandidates.push({ code: 'playtest_polish', weight: 0.82 });
  if (effectivePlaytest === 'launch_teaser')
    reasonCandidates.push({ code: 'playtest_teaser', weight: 0.78 });
  if (sequelRushedPenalty > 0) reasonCandidates.push({ code: 'sequel_rushed', weight: 0.96 });
  if (audience.fatiguePenalty >= GAME_STUDIO_G4_CONFIG.SATURATED_THRESHOLD)
    reasonCandidates.push({ code: 'market_saturation', weight: 0.94 });
  if (mastery.qualityBonus >= 0.24) reasonCandidates.push({ code: 'genre_mastery', weight: 0.68 });
  if (existingFranchise && franchiseExpectation >= 0.14)
    reasonCandidates.push({ code: 'sequel_expectations', weight: 0.62 });
  else if (existingFranchise) reasonCandidates.push({ code: 'sequel_hype', weight: 0.7 });
  if (engineBonus >= 0.6) reasonCandidates.push({ code: 'engine_craft', weight: 0.58 });

  const reviewReasons = reasonCandidates
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((x) => x.code);

  // Commercial model (separated from critical score, bounded logarithmic fanbase!)
  const qualityFactor = Math.pow(score / 7.5, GAME_STUDIO_G4_CONFIG.QUALITY_EXPONENT);
  const logFanBonus = Math.min(
    GAME_STUDIO_G4_CONFIG.FAN_MULT_CAP,
    Math.log(1 + Math.max(0, studio.fanbase) / GAME_STUDIO_G4_CONFIG.FAN_MULT_LOG_DIVISOR) *
      GAME_STUDIO_G4_CONFIG.FAN_MULT_LOG_SCALE,
  );
  const franchiseHypeBonus = existingFranchise
    ? Math.min(
        GAME_STUDIO_G4_CONFIG.FRANCHISE_HYPE_CAP,
        existingFranchise.reputationLevel * GAME_STUDIO_G4_CONFIG.FRANCHISE_HYPE_PER_REP,
      )
    : 0;
  const satCommMult = audience.isCommercialSaturated
    ? GAME_STUDIO_G4_CONFIG.SATURATED_COMMERCIAL_MULT
    : 1;
  const teaserLaunchDec =
    effectivePlaytest === 'launch_teaser'
      ? toDecimal(GAME_STUDIO_G4_CONFIG.PLAYTEST_TEASER_LAUNCH_MULT)
      : toDecimal(1);
  const polishRoyaltyDec =
    effectivePlaytest === 'polish_craft'
      ? toDecimal(GAME_STUDIO_G4_CONFIG.PLAYTEST_POLISH_ROYALTY_MULT)
      : toDecimal(1);
  const fanMult = (1 + logFanBonus) * (1 + franchiseHypeBonus) * satCommMult * fit.commercialMult;

  const qualityDec = toDecimal(qualityFactor.toFixed(4));
  const fanDec = toDecimal(fanMult.toFixed(4));
  const payout = toMoneyString(
    toDecimal(scopeSpec.baseLaunchPayout)
      .times(qualityDec)
      .times(fanDec)
      .times(trendRevDec)
      .times(teaserLaunchDec),
  );
  const peakHourlyRoyalty = toMoneyString(
    toDecimal(scopeSpec.baseHourlyRoyalty)
      .times(qualityDec)
      .times(toDecimal(fit.commercialMult.toFixed(4)))
      .times(toDecimal(satCommMult.toFixed(4)))
      .times(trendRevDec)
      .times(polishRoyaltyDec),
  );

  const copiesSold = Math.max(
    500,
    Math.round(
      scopeSpec.fanGain *
        qualityFactor *
        6 *
        fanMult *
        (isTrendingLaunch ? 1.15 : 1) *
        ecoMods.gameCopiesMult,
    ),
  );
  const teaserFanMult =
    effectivePlaytest === 'launch_teaser' ? GAME_STUDIO_G4_CONFIG.PLAYTEST_TEASER_FAN_MULT : 1;
  const fansGained = Math.max(
    200,
    Math.round(
      scopeSpec.fanGain *
        qualityFactor *
        fit.fanMult *
        trendFanMult *
        teaserFanMult *
        themeSynergy.fanMult *
        ecoMods.gameFanMult,
    ),
  );

  const budgetPaid = active.budgetPaid ?? scopeSpec.budgetCost;
  const commercialTier = deriveCommercialTier(payout, budgetPaid);

  // Franchise accounting (GS-002 fixed: includes launchPayout immediately!)
  let nextFranchises = [...studio.franchises];
  let resolvedFranchiseId: string | null = existingFranchise?.id ?? null;
  let resolvedFranchiseName: string | null = existingFranchise?.name ?? null;
  const installmentNumber = existingFranchise ? existingFranchise.installments + 1 : 1;

  if (existingFranchise) {
    const repDelta = score >= GAME_STUDIO_G4_CONFIG.FRANCHISE_MIN_SCORE ? 1 : score < 6.0 ? -1 : 0;
    nextFranchises = nextFranchises.map((f) =>
      f.id === existingFranchise.id
        ? {
            ...f,
            installments: f.installments + 1,
            reputationLevel: Math.min(
              GAME_STUDIO_CONFIG.MAX_FRANCHISE_LEVEL,
              Math.max(1, f.reputationLevel + repDelta),
            ),
            totalCopiesSold: f.totalCopiesSold + copiesSold,
            totalRevenueEarned: addMoney(f.totalRevenueEarned, payout),
            lastReleasedAtMs: nowMs,
          }
        : f,
    );
  } else if (score >= GAME_STUDIO_G4_CONFIG.FRANCHISE_MIN_SCORE) {
    const franchiseId = `fr-g4-${businessId}-${projectSeed.toString(36)}`;
    resolvedFranchiseId = franchiseId;
    resolvedFranchiseName = active.title;
    nextFranchises = [
      {
        id: franchiseId,
        name: active.title,
        genre: active.genre,
        ...(active.themeId && active.themeId !== 'classic' ? { themeId: active.themeId } : {}),
        installments: 1,
        reputationLevel: 1,
        totalCopiesSold: copiesSold,
        totalRevenueEarned: payout,
        lastReleasedAtMs: nowMs,
      },
      ...nextFranchises,
    ];
  }

  const publishedGame: PublishedGame = {
    id: gameId,
    title: active.title,
    genre: active.genre,
    ...(active.themeId && active.themeId !== 'classic' ? { themeId: active.themeId } : {}),
    scope: active.scope,
    focus: active.focus,
    score,
    originalScore: score,
    copiesSold,
    hourlyRoyalty: peakHourlyRoyalty,
    peakHourlyRoyalty,
    lifecyclePhase: 'peak',
    reviews,
    patchedAtMs: null,
    boostStartedAtMs: null,
    boostEndsAtMs: null,
    dlcReleasedAtMs: null,
    franchiseId: resolvedFranchiseId,
    franchiseName: resolvedFranchiseName,
    installmentNumber,
    totalRevenueEarned: ZERO_MONEY, // realized ongoing royalties only
    launchPayout: payout,
    budgetPaid,
    revenueCarry: '0',
    salesCurveHistory: [peakHourlyRoyalty],
    releasedAtMs: nowMs,
    archivedAtMs: null,
    wasTrendingLaunch: isTrendingLaunch,
    modelVersion: 'g4',
    marketingCampaignsUsed: 0,
    marketingCooldownEndsAtMs: null,
    commercialTier,
    reviewReasons,
    playtestChoice: effectivePlaytest,
  };

  const nextGenreMastery = {
    ...(studio.genreMastery ?? {}),
    [active.genre]: (studio.genreMastery?.[active.genre] ?? 0) + 1,
  };
  const nextRecentReleases: GameRecentReleaseEntry[] = [
    { genre: active.genre, focus: active.focus, scope: active.scope, releasedAtMs: nowMs },
    ...(studio.recentReleases ?? []),
  ].slice(0, GAME_STUDIO_G4_CONFIG.MAX_RECENT_RELEASES);

  const nextPublished = [publishedGame, ...studio.publishedGames];
  const nextCompactHistory = [toGameHistorySummary(publishedGame), ...studio.compactHistory].slice(
    0,
    GAME_STUDIO_G4_CONFIG.MAX_COMPACT_HISTORY,
  );
  const nextLifetimeStats = updateLifetimeStats(
    studio.lifetimeStats,
    publishedGame,
    studio.compactHistory.length,
  );

  const updated: BusinessEntity = {
    ...current,
    reputation: Math.min(100, Math.round((current.reputation + score * 10) / 2)),
    valuation: addMoney(current.valuation, toMoneyString(toDecimal(payout).times('0.25'))),
    gameStudioState: {
      ...studio,
      activeProject: null,
      publishedGames: nextPublished,
      compactHistory: nextCompactHistory,
      franchises: nextFranchises,
      fanbase: studio.fanbase + fansGained,
      genreMastery: nextGenreMastery,
      recentReleases: nextRecentReleases,
      lifetimeStats: nextLifetimeStats,
    },
  };

  const nextBalance = addMoney(settled.profile.balance, payout);
  const nextLifetime = addMoney(settled.profile.totalEarnedLifetime, payout);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'game_studio_release',
    payout,
    nextBalance,
    nowMs,
    publishedGame.id,
  );

  return {
    ok: true,
    game: publishedGame,
    payout,
    fansGained,
    franchiseCreated: !existingFranchise && resolvedFranchiseId !== null,
    transaction,
    state: {
      ...settled,
      profile: {
        ...settled.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        nextTxSeq,
      },
      businesses: settled.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function patchPublishedGame(
  state: GameState,
  businessId: string,
  gameId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly game: PublishedGame; readonly transaction: TransactionRecord }> {
  if (!Number.isFinite(nowMs) || !gameId) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const preCheck = state.businesses.find((b) => b.id === businessId);
  if (!preCheck || preCheck.sectorId !== 'game_studio' || !preCheck.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const preGame = preCheck.gameStudioState.publishedGames.find((g) => g.id === gameId);
  if (!preGame || preGame.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (preGame.patchedAtMs !== null) {
    return { ok: false, reason: 'already_owned', state };
  }

  const settled = settleBeforeStudioAction(state, nowMs);
  const current = settled.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const game = studio.publishedGames.find((g) => g.id === gameId);
  if (!game || game.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (game.patchedAtMs !== null) {
    return { ok: false, reason: 'already_owned', state };
  }

  const { patchCost } = getGamePostLaunchCosts(game);
  if (!gteMoney(settled.profile.balance, patchCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const isG4 = isG4PublishedGame(game);
  const baseScore = game.originalScore ?? game.score;
  let scoreDelta: number = GAME_STUDIO_CONFIG.PATCH_SCORE_BONUS;
  let patchMultStr: string = GAME_STUDIO_CONFIG.PATCH_ROYALTY_MULT;
  if (isG4) {
    if (baseScore < GAME_STUDIO_G4_CONFIG.PATCH_LOW_THRESHOLD) {
      scoreDelta = GAME_STUDIO_G4_CONFIG.PATCH_LOW_SCORE_DELTA;
      patchMultStr = GAME_STUDIO_G4_CONFIG.PATCH_LOW_ROYALTY_MULT;
    } else if (baseScore < GAME_STUDIO_G4_CONFIG.PATCH_MID_THRESHOLD) {
      scoreDelta = GAME_STUDIO_G4_CONFIG.PATCH_MID_SCORE_DELTA;
      patchMultStr = GAME_STUDIO_G4_CONFIG.PATCH_MID_ROYALTY_MULT;
    } else {
      scoreDelta = GAME_STUDIO_G4_CONFIG.PATCH_HIGH_SCORE_DELTA;
      patchMultStr = GAME_STUDIO_G4_CONFIG.PATCH_HIGH_ROYALTY_MULT;
    }
  }

  const patchedDraft: PublishedGame = {
    ...game,
    originalScore: baseScore,
    postPatchScoreDelta: scoreDelta,
    score: isG4 ? baseScore : Math.min(9.9, Math.round((baseScore + scoreDelta) * 10) / 10),
    patchRoyaltyMultApplied: patchMultStr,
    patchedAtMs: nowMs,
  };
  const nextRateStr = toMoneyString(evaluateGameRoyaltyAt(patchedDraft, nowMs).hourlyRoyalty);
  const finalGame: PublishedGame = {
    ...patchedDraft,
    hourlyRoyalty: nextRateStr,
    salesCurveHistory: [...game.salesCurveHistory, nextRateStr].slice(
      -GAME_STUDIO_CONFIG.MAX_SALES_CURVE_POINTS,
    ),
  };

  const nextBalance = subMoney(settled.profile.balance, patchCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'game_studio_dev',
    subMoney(ZERO_MONEY, patchCost),
    nextBalance,
    nowMs,
    `${gameId}-patch`,
  );

  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      publishedGames: studio.publishedGames.map((g) => (g.id === gameId ? finalGame : g)),
      compactHistory: isG4
        ? studio.compactHistory
        : studio.compactHistory.map((h) => (h.id === gameId ? { ...h, score: finalGame.score } : h)),
    },
  };

  return {
    ok: true,
    game: finalGame,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      businesses: settled.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function boostPublishedGame(
  state: GameState,
  businessId: string,
  gameId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly game: PublishedGame; readonly transaction: TransactionRecord }> {
  if (!Number.isFinite(nowMs) || !gameId) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const preCheck = state.businesses.find((b) => b.id === businessId);
  if (!preCheck || preCheck.sectorId !== 'game_studio' || !preCheck.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const preGame = preCheck.gameStudioState.publishedGames.find((g) => g.id === gameId);
  if (!preGame || preGame.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }

  const settled = settleBeforeStudioAction(state, nowMs);
  const current = settled.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const game = studio.publishedGames.find((g) => g.id === gameId);
  if (!game || game.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (game.boostEndsAtMs !== null && nowMs < game.boostEndsAtMs) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const isG4 = isG4PublishedGame(game);
  const usedBefore = game.marketingCampaignsUsed ?? 0;
  if (isG4) {
    if (usedBefore >= GAME_STUDIO_G4_CONFIG.MARKETING_MAX_CAMPAIGNS) {
      return { ok: false, reason: 'already_owned', state };
    }
    if (game.marketingCooldownEndsAtMs !== null && game.marketingCooldownEndsAtMs !== undefined && nowMs < game.marketingCooldownEndsAtMs) {
      return { ok: false, reason: 'invalid_action', state };
    }
  }

  const { boostCost } = getGamePostLaunchCosts(game);
  if (!gteMoney(settled.profile.balance, boostCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const durationMs = isG4
    ? GAME_STUDIO_G4_CONFIG.MARKETING_DURATION_MS_BY_SCOPE[game.scope]
    : GAME_STUDIO_CONFIG.BOOST_DURATION_MS;
  const boostEndsAtMs = nowMs + durationMs;
  const nextCampaignCount = usedBefore + 1;

  const boostedDraft: PublishedGame = {
    ...game,
    boostStartedAtMs: nowMs,
    boostEndsAtMs,
    ...(isG4
      ? {
          marketingCampaignsUsed: nextCampaignCount,
          marketingCooldownEndsAtMs: boostEndsAtMs + GAME_STUDIO_G4_CONFIG.MARKETING_COOLDOWN_MS,
        }
      : {}),
  };
  const nextRateStr = toMoneyString(evaluateGameRoyaltyAt(boostedDraft, nowMs).hourlyRoyalty);
  const finalGame: PublishedGame = {
    ...boostedDraft,
    hourlyRoyalty: nextRateStr,
    salesCurveHistory: [...game.salesCurveHistory, nextRateStr].slice(
      -GAME_STUDIO_CONFIG.MAX_SALES_CURVE_POINTS,
    ),
  };

  const nextBalance = subMoney(settled.profile.balance, boostCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'game_studio_dev',
    subMoney(ZERO_MONEY, boostCost),
    nextBalance,
    nowMs,
    `${gameId}-boost-${nextCampaignCount}`,
  );

  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      publishedGames: studio.publishedGames.map((g) => (g.id === gameId ? finalGame : g)),
    },
  };

  return {
    ok: true,
    game: finalGame,
    transaction,
    state: {
      ...settled,
      profile: { ...settled.profile, balance: nextBalance, nextTxSeq },
      businesses: settled.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function releaseGameDlc(
  state: GameState,
  businessId: string,
  gameId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly game: PublishedGame;
  readonly launchPayout?: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  if (!Number.isFinite(nowMs) || !gameId) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const preCheck = state.businesses.find((b) => b.id === businessId);
  if (!preCheck || preCheck.sectorId !== 'game_studio' || !preCheck.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const preGame = preCheck.gameStudioState.publishedGames.find((g) => g.id === gameId);
  if (!preGame || preGame.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }

  const settled = settleBeforeStudioAction(state, nowMs);
  const current = settled.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const game = studio.publishedGames.find((g) => g.id === gameId);
  if (!game || game.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (game.dlcReleasedAtMs !== null) {
    return { ok: false, reason: 'already_owned', state };
  }
  const isG4 = isG4PublishedGame(game);
  const minScore = isG4 ? GAME_STUDIO_G4_CONFIG.DLC_MIN_SCORE : GAME_STUDIO_CONFIG.DLC_MIN_SCORE;
  if (game.score < minScore) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const { dlcCost } = getGamePostLaunchCosts(game);
  if (!gteMoney(settled.profile.balance, dlcCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const baseLaunch = game.launchPayout ?? ZERO_MONEY;
  const dlcDemandMult = isG4 ? computeDlcCommercialMultiplier(game, nowMs) : 1;
  const dlcDemandMultApplied = isG4 ? dlcDemandMult.toFixed(4) : undefined;
  const dlcLaunchPayout =
    isG4 && toDecimal(baseLaunch).gt(0)
      ? toMoneyString(
          toDecimal(baseLaunch)
            .times(toDecimal(GAME_STUDIO_G4_CONFIG.DLC_LAUNCH_PAYOUT_RATIO))
            .times(toDecimal(dlcDemandMultApplied!)),
        )
      : ZERO_MONEY;

  const dlcDraft: PublishedGame = {
    ...game,
    dlcReleasedAtMs: nowMs,
    ...(dlcDemandMultApplied !== undefined ? { dlcDemandMultApplied } : {}),
    ...(toDecimal(dlcLaunchPayout).gt(0) ? { dlcLaunchPayout } : {}),
  };
  const nextRateStr = toMoneyString(evaluateGameRoyaltyAt(dlcDraft, nowMs).hourlyRoyalty);
  const finalGame: PublishedGame = {
    ...dlcDraft,
    hourlyRoyalty: nextRateStr,
    salesCurveHistory: [...game.salesCurveHistory, nextRateStr].slice(
      -GAME_STUDIO_CONFIG.MAX_SALES_CURVE_POINTS,
    ),
  };

  // Net wallet change = -dlcCost + dlcLaunchPayout (recorded accurately as atomic ledger entry)
  const netDelta = subMoney(dlcLaunchPayout, dlcCost);
  const nextBalance = addMoney(settled.profile.balance, netDelta);
  const nextLifetime = toDecimal(dlcLaunchPayout).gt(0)
    ? addMoney(settled.profile.totalEarnedLifetime, dlcLaunchPayout)
    : settled.profile.totalEarnedLifetime;
  const [transaction, nextTxSeq] = createSequencedTransaction(
    settled.profile.nextTxSeq,
    'game_studio_dev',
    netDelta,
    nextBalance,
    nowMs,
    `${gameId}-dlc`,
  );

  const nextFranchises =
    game.franchiseId && toDecimal(dlcLaunchPayout).gt(0)
      ? studio.franchises.map((fr) =>
          fr.id === game.franchiseId
            ? { ...fr, totalRevenueEarned: addMoney(fr.totalRevenueEarned, dlcLaunchPayout) }
            : fr,
        )
      : studio.franchises;

  const nextCompactHistory = toDecimal(dlcLaunchPayout).gt(0)
    ? studio.compactHistory.map((h) =>
        h.id === gameId
          ? {
              ...h,
              dlcLaunchPayout,
              totalRevenueEarned: getGameLifetimeRevenue(finalGame),
            }
          : h,
      )
    : studio.compactHistory;

  const nextLifetimeStats =
    studio.lifetimeStats && toDecimal(dlcLaunchPayout).gt(0)
      ? {
          ...studio.lifetimeStats,
          lifetimeRevenueGross: addMoney(studio.lifetimeStats.lifetimeRevenueGross, dlcLaunchPayout),
          ...(toDecimal(getGameLifetimeRevenue(finalGame)).gt(
            toDecimal(studio.lifetimeStats.topGrossRevenue),
          )
            ? {
                topGrossTitle: finalGame.title,
                topGrossRevenue: getGameLifetimeRevenue(finalGame),
              }
            : {}),
        }
      : studio.lifetimeStats;

  const scopeSpec = getGameScopeSpec(game.scope, isG4 ? 'g4' : 'legacy');
  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      publishedGames: studio.publishedGames.map((g) => (g.id === gameId ? finalGame : g)),
      franchises: nextFranchises,
      compactHistory: nextCompactHistory,
      fanbase: studio.fanbase + Math.round(scopeSpec.fanGain * 0.25),
      ...(nextLifetimeStats ? { lifetimeStats: nextLifetimeStats } : {}),
    },
  };

  return {
    ok: true,
    game: finalGame,
    ...(toDecimal(dlcLaunchPayout).gt(0) ? { launchPayout: dlcLaunchPayout } : {}),
    transaction,
    state: {
      ...settled,
      profile: {
        ...settled.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        nextTxSeq,
      },
      businesses: settled.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function retirePublishedGame(
  state: GameState,
  businessId: string,
  gameId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly game: PublishedGame }> {
  if (!Number.isFinite(nowMs) || !gameId) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const preCheck = state.businesses.find((b) => b.id === businessId);
  if (!preCheck || preCheck.sectorId !== 'game_studio' || !preCheck.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const preGame = preCheck.gameStudioState.publishedGames.find((g) => g.id === gameId);
  if (!preGame || preGame.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }

  // GS-002 / Section 13: settle all pending royalties up to retirement timestamp FIRST
  const settled = settleBeforeStudioAction(state, nowMs);
  const current = settled.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  const game = studio.publishedGames.find((g) => g.id === gameId);
  if (!game || game.lifecyclePhase === 'legacy_archived') {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (game.lifecyclePhase !== 'catalog') {
    return { ok: false, reason: 'invalid_action', state };
  }

  const archived: PublishedGame = {
    ...game,
    hourlyRoyalty: ZERO_MONEY,
    lifecyclePhase: 'legacy_archived',
    archivedAtMs: nowMs,
  };

  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      publishedGames: studio.publishedGames.filter((g) => g.id !== gameId),
      archivedGames: [archived, ...studio.archivedGames].slice(
        0,
        GAME_STUDIO_CONFIG.MAX_ARCHIVED_GAMES_DETAILED,
      ),
    },
  };

  return {
    ok: true,
    game: archived,
    state: {
      ...settled,
      businesses: settled.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(settled.lastTickAtMs, nowMs),
    },
  };
}

export function dismissGameStudioDigest(
  state: GameState,
  businessId: string,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...current.gameStudioState,
      lastOfflineDigest: null,
    },
  };
  return {
    ok: true,
    business: updated,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
    },
  };
}
