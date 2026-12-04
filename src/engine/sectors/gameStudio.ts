import { GAME_STUDIO_CONFIG, type GameStudioStaffRole } from '@/config/businesses';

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
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from '../txHelpers';
import type {
  BusinessEntity,
  EngineResult,
  GameFocusId,
  GameGenreId,
  GameScopeId,
  GameState,
  GameStudioState,
  PublishedGame,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface GameStudioMetrics {
  readonly hourlyRoyalties: MoneyString;
  readonly hourlySalaries: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextEngineCost: MoneyString | null;
}

export function getGameStudioMetrics(studio: GameStudioState): GameStudioMetrics {
  let royaltyDec = toDecimal(0);
  const activeTitles = studio.publishedGames.slice(0, GAME_STUDIO_CONFIG.MAX_ROYALTY_GAMES);
  for (const game of activeTitles) {
    royaltyDec = royaltyDec.plus(toDecimal(game.hourlyRoyalty));
  }

  const salaryDec = toDecimal(GAME_STUDIO_CONFIG.STAFF.developer.hourlySalary)
    .times(studio.developers)
    .plus(toDecimal(GAME_STUDIO_CONFIG.STAFF.artist.hourlySalary).times(studio.artists));

  const nextEngineCost =
    studio.engineLevel >= GAME_STUDIO_CONFIG.MAX_ENGINE_LEVEL
      ? null
      : toMoneyString(
          toDecimal(GAME_STUDIO_CONFIG.ENGINE_UPGRADE_BASE_COST).times(
            toDecimal(GAME_STUDIO_CONFIG.ENGINE_UPGRADE_RATE).pow(studio.engineLevel - 1),
          ),
        );

  return {
    hourlyRoyalties: toMoneyString(royaltyDec),
    hourlySalaries: toMoneyString(salaryDec),
    hourlyNetProfit: toMoneyString(royaltyDec.minus(salaryDec)),
    nextEngineCost,
  };
}

export const gameStudioSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = GAME_STUDIO_CONFIG.OPENING_COST;
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'game_studio',
        level: 1,
        employees: 2,
        initialCapital: cost,
        baseHourlyRevenue: ZERO_MONEY,
        baseHourlyExpense: addMoney(
          GAME_STUDIO_CONFIG.STAFF.developer.hourlySalary,
          GAME_STUDIO_CONFIG.STAFF.artist.hourlySalary,
        ),
        reputation: 40,
        marketShare: 0.01,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        gameStudioState: {
          developers: 1,
          artists: 1,
          engineLevel: 1,
          activeProject: null,
          publishedGames: [],
          fanbase: 500,
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.gameStudioState
      ? getGameStudioMetrics(business.gameStudioState).nextEngineCost
      : null,
  simulateNextUpgrade: (business) => {
    if (!business.gameStudioState) return business;
    const nextEngine = business.gameStudioState.engineLevel + 1;
    return {
      ...business,
      level: nextEngine,
      gameStudioState: {
        ...business.gameStudioState,
        engineLevel: nextEngine,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.gameStudioState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = gameStudioSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.gameStudioState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getGameStudioMetrics(business.gameStudioState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRoyalties),
      rawExpense: toDecimal(metrics.hourlySalaries),
    };
  },
};

export function hireGameStudioStaff(
  state: GameState,
  businessId: string,
  role: GameStudioStaffRole,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const staffSpec = GAME_STUDIO_CONFIG.STAFF[role];
  if (!gteMoney(state.profile.balance, staffSpec.hireCost)) {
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

  const nextBalance = subMoney(state.profile.balance, staffSpec.hireCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function fireGameStudioStaff(
  state: GameState,
  businessId: string,
  role: GameStudioStaffRole,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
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
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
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
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'game_studio' || !current.gameStudioState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const studio = current.gameStudioState;
  if (studio.activeProject !== null) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const scopeSpec = GAME_STUDIO_CONFIG.SCOPES.find((s) => s.id === scope);
  if (!scopeSpec) {
    return { ok: false, reason: 'invalid_action', state };
  }

  if (
    studio.developers < scopeSpec.minDevs ||
    studio.artists < scopeSpec.minArtists ||
    studio.engineLevel < scopeSpec.minEngineLevel
  ) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  if (!gteMoney(state.profile.balance, scopeSpec.budgetCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const cleanTitle = title.trim() || `Project #${studio.publishedGames.length + 1}`;
  const updated: BusinessEntity = {
    ...current,
    gameStudioState: {
      ...studio,
      activeProject: {
        title: cleanTitle,
        genre,
        scope,
        focus,
        startedAtMs: nowMs,
        endsAtMs: nowMs + scopeSpec.durationSeconds * 1000,
      },
    },
  };

  const nextBalance = subMoney(state.profile.balance, scopeSpec.budgetCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'game_studio_dev',
    subMoney(ZERO_MONEY, scopeSpec.budgetCost),
    nextBalance,
    nowMs,
    `${businessId}-${scope}`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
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
  readonly transaction: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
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

  const scopeSpec = GAME_STUDIO_CONFIG.SCOPES.find((s) => s.id === active.scope);
  if (!scopeSpec) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const [roll, rngAfterRoll] = nextFloat(getDomainRng(state, 'gameplay'));
  const [gameId, rngAfterId] = generateDeterministicId(rngAfterRoll, 'game', nowMs);

  const synergyBonus =
    GAME_STUDIO_CONFIG.GENRE_PREFERRED_FOCUS[active.genre] === active.focus ? 1.3 : 0;
  const engineBonus = (studio.engineLevel - 1) * 0.35;
  const teamBonus = Math.min(1.0, (studio.developers + studio.artists) * 0.08);
  const rawScore = 6.2 + synergyBonus + engineBonus + teamBonus + (roll - 0.2) * 1.4;
  const score = Math.round(Math.min(9.8, Math.max(4.5, rawScore)) * 10) / 10;

  const qualityFactor = Math.pow(score / 7.5, 1.35);
  const fanMult = 1 + Math.min(1.5, studio.fanbase / 100_000);
  const qualityDec = toDecimal(qualityFactor.toFixed(4));
  const fanDec = toDecimal(fanMult.toFixed(4));

  const payout = toMoneyString(
    toDecimal(scopeSpec.baseLaunchPayout).times(qualityDec).times(fanDec),
  );
  const hourlyRoyalty = toMoneyString(toDecimal(scopeSpec.baseHourlyRoyalty).times(qualityDec));
  const copiesSold = Math.max(1000, Math.round(scopeSpec.fanGain * qualityFactor * 8 * fanMult));
  const fansGained = Math.max(250, Math.round(scopeSpec.fanGain * qualityFactor));

  const publishedGame: PublishedGame = {
    id: gameId,
    title: active.title,
    genre: active.genre,
    scope: active.scope,
    score,
    copiesSold,
    hourlyRoyalty,
    releasedAtMs: nowMs,
  };

  const nextPublished = [publishedGame, ...studio.publishedGames].slice(0, 12);
  const nextValuation = addMoney(
    current.valuation,
    toMoneyString(toDecimal(payout).times('0.25')),
  );

  const updated: BusinessEntity = {
    ...current,
    reputation: Math.min(100, Math.round((current.reputation + score * 10) / 2)),
    valuation: nextValuation,
    gameStudioState: {
      ...studio,
      activeProject: null,
      publishedGames: nextPublished,
      fanbase: studio.fanbase + fansGained,
    },
  };

  const nextBalance = addMoney(state.profile.balance, payout);
  const nextLifetime = addMoney(state.profile.totalEarnedLifetime, payout);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        nextTxSeq,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      ...withDomainRng(state, 'gameplay', rngAfterId),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}
