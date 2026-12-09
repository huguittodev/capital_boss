import { ESPORTS_CLUB_CONFIG } from '@/config/businesses';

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
import { nextFloat, nextInt } from '../prng';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from '../txHelpers';
import type {
  BusinessEntity,
  EngineResult,
  EsportsClubState,
  EsportsPlayerTier,
  EsportsTournamentId,
  GameState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface EsportsMetrics {
  readonly teamPower: number;
  readonly arenaCapacity: number;
  readonly hourlySponsorRevenue: MoneyString;
  readonly hourlyArenaRevenue: MoneyString;
  readonly hourlySalaries: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextArenaCost: MoneyString | null;
}

export function getEsportsMetrics(esports: EsportsClubState): EsportsMetrics {
  let rawSkill = 0;
  let salaryDec = toDecimal(0);
  for (const player of esports.roster) {
    rawSkill += player.skill;
    salaryDec = salaryDec.plus(toDecimal(player.hourlySalary));
  }
  const teamPower = Math.min(100, rawSkill);
  const arenaCapacity = esports.arenaLevel * 2500;

  const powerBoost = toDecimal(1).plus(toDecimal(teamPower).times('0.015'));
  const sponsorDec = toDecimal(esports.fans)
    .times(ESPORTS_CLUB_CONFIG.SPONSOR_HOURLY_PER_FAN)
    .plus(toDecimal(esports.trophies).times(ESPORTS_CLUB_CONFIG.TROPHY_HOURLY_BONUS))
    .times(powerBoost);

  const attendanceFactor = Math.min(1.5, 0.4 + esports.fans / 40_000);
  const arenaRevDec = toDecimal(esports.arenaLevel)
    .times(ESPORTS_CLUB_CONFIG.ARENA_HOURLY_REVENUE_PER_LEVEL)
    .times(toDecimal(attendanceFactor));

  const overheadDec = toDecimal(ESPORTS_CLUB_CONFIG.ARENA_HOURLY_OVERHEAD_PER_LEVEL).times(
    esports.arenaLevel,
  );
  const totalExpDec = salaryDec.plus(overheadDec);
  const netDec = sponsorDec.plus(arenaRevDec).minus(totalExpDec);

  const nextArenaCost =
    esports.arenaLevel >= ESPORTS_CLUB_CONFIG.MAX_ARENA_LEVEL
      ? null
      : toMoneyString(
          toDecimal(ESPORTS_CLUB_CONFIG.ARENA_UPGRADE_BASE_COST).times(
            toDecimal(ESPORTS_CLUB_CONFIG.ARENA_UPGRADE_RATE).pow(esports.arenaLevel - 1),
          ),
        );

  return {
    teamPower,
    arenaCapacity,
    hourlySponsorRevenue: toMoneyString(sponsorDec),
    hourlyArenaRevenue: toMoneyString(arenaRevDec),
    hourlySalaries: toMoneyString(totalExpDec),
    hourlyNetProfit: toMoneyString(netDec),
    nextArenaCost,
  };
}

export const esportsSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = ESPORTS_CLUB_CONFIG.OPENING_COST;
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'esports_club',
        level: 1,
        employees: 0,
        initialCapital: cost,
        baseHourlyRevenue: ZERO_MONEY,
        baseHourlyExpense: ESPORTS_CLUB_CONFIG.ARENA_HOURLY_OVERHEAD_PER_LEVEL,
        reputation: 50,
        marketShare: 0.02,
        debt: ZERO_MONEY,
        valuation: cost,
        strategy: 'balanced',
        esportsState: {
          arenaLevel: 1,
          roster: [],
          fans: 2500,
          trophies: 0,
          activeTournament: null,
          lastResult: null,
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.esportsState ? getEsportsMetrics(business.esportsState).nextArenaCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.esportsState) return business;
    const nextArena = business.esportsState.arenaLevel + 1;
    return {
      ...business,
      level: nextArena,
      esportsState: {
        ...business.esportsState,
        arenaLevel: nextArena,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.esportsState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = esportsSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.esportsState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getEsportsMetrics(business.esportsState);
    return {
      rawRevenue: toDecimal(metrics.hourlySponsorRevenue).plus(
        toDecimal(metrics.hourlyArenaRevenue),
      ),
      rawExpense: toDecimal(metrics.hourlySalaries),
    };
  },
};

export function signEsportsPlayer(
  state: GameState,
  businessId: string,
  tier: EsportsPlayerTier,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'esports_club' || !current.esportsState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const esports = current.esportsState;
  if (esports.roster.length >= ESPORTS_CLUB_CONFIG.MAX_ROSTER_SIZE) {
    return { ok: false, reason: 'slots_full', state };
  }

  const tierSpec = ESPORTS_CLUB_CONFIG.PLAYER_TIERS[tier];
  if (!gteMoney(state.profile.balance, tierSpec.signCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [handleIdx, rngAfterIdx] = nextInt(
    getDomainRng(state, 'gameplay'),
    0,
    ESPORTS_CLUB_CONFIG.PLAYER_HANDLES.length - 1,
  );
  const [playerId, rngAfterId] = generateDeterministicId(rngAfterIdx, 'pro', nowMs);
  const rawHandle = ESPORTS_CLUB_CONFIG.PLAYER_HANDLES[handleIdx] ?? 'Vortex';
  const duplicateCount = esports.roster.filter((p) => p.handle.startsWith(rawHandle)).length;
  const handle = duplicateCount > 0 ? `${rawHandle} ${duplicateCount + 1}` : rawHandle;

  const updated: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    valuation: addMoney(
      current.valuation,
      toMoneyString(toDecimal(tierSpec.signCost).times('0.50')),
    ),
    esportsState: {
      ...esports,
      fans: esports.fans + tierSpec.fansGain,
      roster: [
        ...esports.roster,
        {
          id: playerId,
          handle,
          tier,
          skill: tierSpec.skill,
          hourlySalary: tierSpec.hourlySalary,
        },
      ],
    },
  };

  const nextBalance = subMoney(state.profile.balance, tierSpec.signCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'esports_action',
    subMoney(ZERO_MONEY, tierSpec.signCost),
    nextBalance,
    nowMs,
    playerId,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      ...withDomainRng(state, 'gameplay', rngAfterId),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function releaseEsportsPlayer(
  state: GameState,
  businessId: string,
  playerId: string,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'esports_club' || !current.esportsState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const exists = current.esportsState.roster.some((p) => p.id === playerId);
  if (!exists) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: Math.max(0, current.employees - 1),
    esportsState: {
      ...current.esportsState,
      roster: current.esportsState.roster.filter((p) => p.id !== playerId),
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

export function startEsportsTournament(
  state: GameState,
  businessId: string,
  tournamentId: EsportsTournamentId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'esports_club' || !current.esportsState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const esports = current.esportsState;
  if (esports.activeTournament !== null) {
    return { ok: false, reason: 'project_already_active', state };
  }

  const spec = ESPORTS_CLUB_CONFIG.TOURNAMENTS.find((t) => t.id === tournamentId);
  if (!spec) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const metrics = getEsportsMetrics(esports);
  if (metrics.teamPower < spec.minTeamPower) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  if (!gteMoney(state.profile.balance, spec.entryFee)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    esportsState: {
      ...esports,
      activeTournament: {
        tournamentId,
        startedAtMs: nowMs,
        endsAtMs: nowMs + spec.durationSeconds * 1000,
      },
    },
  };

  const nextBalance = subMoney(state.profile.balance, spec.entryFee);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'esports_action',
    subMoney(ZERO_MONEY, spec.entryFee),
    nextBalance,
    nowMs,
    `${businessId}-${tournamentId}`,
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

export function claimEsportsTournament(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly placement: 1 | 2 | 3;
  readonly prizeMoney: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'esports_club' || !current.esportsState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const esports = current.esportsState;
  const active = esports.activeTournament;
  if (!active) {
    return { ok: false, reason: 'invalid_action', state };
  }
  if (nowMs < active.endsAtMs) {
    return { ok: false, reason: 'project_not_ready', state };
  }

  const spec = ESPORTS_CLUB_CONFIG.TOURNAMENTS.find((t) => t.id === active.tournamentId);
  if (!spec) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const metrics = getEsportsMetrics(esports);
  const [roll, rngAfterRoll] = nextFloat(getDomainRng(state, 'gameplay'));
  const edge = Math.max(0, metrics.teamPower - spec.minTeamPower);
  const effectiveRoll = roll + edge * 0.008;

  let placement: 1 | 2 | 3;
  let prizeMoney: MoneyString;
  let trophiesWon = 0;
  let fansGained: number;

  if (effectiveRoll >= 0.62) {
    placement = 1;
    prizeMoney = spec.firstPrize;
    trophiesWon = 1;
    fansGained = spec.fanReward;
  } else if (effectiveRoll >= 0.3) {
    placement = 2;
    prizeMoney = spec.secondPrize;
    fansGained = Math.round(spec.fanReward * 0.6);
  } else {
    placement = 3;
    prizeMoney = spec.thirdPrize;
    fansGained = Math.round(spec.fanReward * 0.3);
  }

  const ecoMods = getBusinessEcosystemModifiers(
    current.id,
    current.sectorId,
    state.ecosystemLinks,
  );
  fansGained = Math.round(fansGained * ecoMods.esportsTournamentFanMult);

  const nextValuation =
    placement === 1
      ? addMoney(current.valuation, toMoneyString(toDecimal(prizeMoney).times('0.20')))
      : current.valuation;

  const updated: BusinessEntity = {
    ...current,
    valuation: nextValuation,
    esportsState: {
      ...esports,
      fans: esports.fans + fansGained,
      trophies: esports.trophies + trophiesWon,
      activeTournament: null,
      lastResult: {
        tournamentId: active.tournamentId,
        placement,
        prizeMoney,
        fansGained,
        completedAtMs: nowMs,
      },
    },
  };

  const nextBalance = addMoney(state.profile.balance, prizeMoney);
  const nextLifetime = addMoney(state.profile.totalEarnedLifetime, prizeMoney);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'esports_prize',
    prizeMoney,
    nextBalance,
    nowMs,
    `${businessId}-${active.tournamentId}`,
  );

  return {
    ok: true,
    placement,
    prizeMoney,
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
      ...withDomainRng(state, 'gameplay', rngAfterRoll),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}
