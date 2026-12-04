import {
  COFFEE_CHAIN_CONFIG,
  ESPORTS_CLUB_CONFIG,
  EV_AUTOMAKER_CONFIG,
  GAME_STUDIO_CONFIG,
  MERGER_BLUEPRINTS,
  SAAS_STARTUP_CONFIG,
  type ActiveBusinessSectorId,
  type GameStudioStaffRole,
} from '@/config/businesses';
import { findBankCardSpec } from '@/config/cards';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  FACILITIES_CATALOG,
  findCollectionItemSpec,
  findVehicleSpec,
} from '@/config/items';

import {
  MoneyDecimal,
  ZERO_MONEY,
  addMoney,
  gtMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from './money';
import { createInitialResidenceState } from './livingEconomy';
import { createInitialMarketState } from './markets';
import { createRngState, nextFloat, nextInt } from './prng';
import {
  computeBusinessHourlyExact,
  computeRealEstateHourlyRentExact,
  computeStockHourlyDividendsExact,
  getBusinessResaleValue,
  getBusinessUpgradeCost,
  getEsportsMetrics,
  getEvAutomakerMetrics,
  getNetWorth,
  getSaasMetrics,
  getTapReward,
  getTapUpgradeCost,
} from './selectors';
import { createTransaction, generateDeterministicId } from './txHelpers';
import {
  SAVE_SCHEMA_VERSION,
  type BankCardId,
  type BusinessEntity,
  type CoffeeMenuItemId,
  type EngineResult,
  type EsportsPlayerTier,
  type EsportsTournamentId,
  type EvModelId,
  type FacilityId,
  type GameFocusId,
  type GameGenreId,
  type GameScopeId,
  type GameState,
  type OfflineSettlementSummary,
  type OwnedItemRecord,
  type PublishedGame,
  type SaasPlanTier,
  type TimestampMs,
  type TransactionRecord,
} from './types';

const MS_PER_HOUR = 3_600_000;

export function createInitialGameState(
  seed: number,
  nowMs: TimestampMs,
  bossName: string = 'Boss',
): GameState {
  const cleanName = bossName.trim() || 'Boss';
  const tapLevel = 1;
  const initialRng = createRngState(seed);
  const [initialMarket, nextRng] = createInitialMarketState(initialRng, nowMs);

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    profile: {
      id: 'player-1',
      bossName: cleanName,
      balance: ECONOMY_CONFIG.STARTING_BALANCE,
      totalEarnedLifetime: ECONOMY_CONFIG.STARTING_BALANCE,
      totalTaps: 0,
      tapLevel,
      baseTapReward: getTapReward(tapLevel),
      accruedFraction: '0',
      claimedRewardIds: [],
    },
    businesses: [],
    ownedFacilities: [],
    ownedItems: [],
    ownedCollectionIds: [],
    selectedCardId: 'base',
    market: initialMarket,
    stockHoldings: [],
    ownedProperties: [],
    cryptoHoldings: [],
    economy: {
      cyclePhase: 'recovery',
      inflationRateAnnual: 0.02,
      interestRateAnnual: 0.04,
      laborCostIndex: 1.0,
      sectorMultipliers: {},
      activeEvents: [],
      lastUpdatedAtMs: nowMs,
    },
    newsFeed: [],
    pendingCrisis: null,
    lastEventSpawnAtMs: nowMs,
    lastCrisisAtMs: nowMs,
    residence: createInitialResidenceState(),
    rng: nextRng,
    lastTickAtMs: nowMs,
    lastSavedAtMs: nowMs,
  };
}

export function performTap(
  state: GameState,
  nowMs: TimestampMs,
): { readonly state: GameState; readonly earned: MoneyString } {
  const earned = getTapReward(state.profile.tapLevel);
  const nextBalance = addMoney(state.profile.balance, earned);
  const nextLifetime = addMoney(state.profile.totalEarnedLifetime, earned);

  return {
    earned,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        totalEarnedLifetime: nextLifetime,
        totalTaps: state.profile.totalTaps + 1,
        baseTapReward: earned,
      },
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function upgradeTapLevel(
  state: GameState,
  nowMs: TimestampMs,
): EngineResult<{
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
  readonly newLevel: number;
  readonly newTapReward: MoneyString;
}> {
  if (state.profile.tapLevel >= ECONOMY_CONFIG.MAX_TAP_LEVEL) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  const cost = getTapUpgradeCost(state.profile.tapLevel);
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const newLevel = state.profile.tapLevel + 1;
  const newTapReward = getTapReward(newLevel);
  const nextBalance = subMoney(state.profile.balance, cost);
  const negativeAmount = subMoney(ZERO_MONEY, cost);

  const [transaction, nextRng] = createTransaction(
    state.rng,
    'tap_upgrade',
    negativeAmount,
    nextBalance,
    nowMs,
    `tap-lv-${newLevel}`,
  );

  return {
    ok: true,
    cost,
    newLevel,
    newTapReward,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
        tapLevel: newLevel,
        baseTapReward: newTapReward,
      },
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyBusiness(
  state: GameState,
  sectorId: ActiveBusinessSectorId,
  customName: string | undefined,
  nowMs: TimestampMs,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
}> {
  if (state.businesses.length >= ECONOMY_CONFIG.MAX_BUSINESS_SLOTS) {
    return { ok: false, reason: 'max_slots_reached', state };
  }

  const trimmedName = customName?.trim();
  const businessName = trimmedName && trimmedName.length > 0 ? trimmedName : sectorId;

  let cost: MoneyString;
  let businessBase: Omit<BusinessEntity, 'id'>;

  if (sectorId === 'coffee_chain') {
    cost = COFFEE_CHAIN_CONFIG.OPENING_COST;
    businessBase = {
      name: businessName,
      sectorId: 'coffee_chain',
      level: 1,
      employees: COFFEE_CHAIN_CONFIG.BARISTAS_PER_BRANCH,
      initialCapital: cost,
      baseHourlyRevenue: COFFEE_CHAIN_CONFIG.BASE_HOURLY_REVENUE_PER_BRANCH,
      baseHourlyExpense: COFFEE_CHAIN_CONFIG.BASE_HOURLY_EXPENSE_PER_BRANCH,
      reputation: 35,
      marketShare: 0.01,
      debt: ZERO_MONEY,
      valuation: cost,
      strategy: 'balanced',
      coffeeState: {
        branches: 1,
        baristas: COFFEE_CHAIN_CONFIG.BARISTAS_PER_BRANCH,
        unlockedMenuItems: [],
        reputation: 35,
      },
      createdAtMs: nowMs,
    };
  } else if (sectorId === 'game_studio') {
    cost = GAME_STUDIO_CONFIG.OPENING_COST;
    businessBase = {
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
    };
  } else if (sectorId === 'saas_startup') {
    cost = SAAS_STARTUP_CONFIG.OPENING_COST;
    businessBase = {
      name: businessName,
      sectorId: 'saas_startup',
      level: 1,
      employees: 1,
      initialCapital: cost,
      baseHourlyRevenue: ZERO_MONEY,
      baseHourlyExpense: SAAS_STARTUP_CONFIG.RACK_HOURLY_COST,
      reputation: 45,
      marketShare: 0.02,
      debt: ZERO_MONEY,
      valuation: cost,
      strategy: 'balanced',
      saasState: {
        productQuality: SAAS_STARTUP_CONFIG.INITIAL_QUALITY,
        serverRacks: 1,
        engineers: 1,
        subscribers: SAAS_STARTUP_CONFIG.INITIAL_SUBSCRIBERS,
        planTier: 'starter',
      },
      createdAtMs: nowMs,
    };
  } else if (sectorId === 'ev_automaker') {
    cost = EV_AUTOMAKER_CONFIG.OPENING_COST;
    businessBase = {
      name: businessName,
      sectorId: 'ev_automaker',
      level: 1,
      employees: 15,
      initialCapital: cost,
      baseHourlyRevenue: ZERO_MONEY,
      baseHourlyExpense: EV_AUTOMAKER_CONFIG.LINE_HOURLY_OVERHEAD,
      reputation: 50,
      marketShare: 0.02,
      debt: ZERO_MONEY,
      valuation: cost,
      strategy: 'balanced',
      evState: {
        factoryLines: 1,
        batteryRdLevel: 1,
        unlockedModels: ['ev_compact'],
        activeModelId: 'ev_compact',
        totalUnitsProduced: 0,
      },
      createdAtMs: nowMs,
    };
  } else {
    cost = ESPORTS_CLUB_CONFIG.OPENING_COST;
    businessBase = {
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
    };
  }

  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [bizId, rngAfterId] = generateDeterministicId(state.rng, 'biz', nowMs);
  const newBusiness: BusinessEntity = { id: bizId, ...businessBase };

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextRng] = createTransaction(
    rngAfterId,
    'business_purchase',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    newBusiness.id,
  );

  return {
    ok: true,
    business: newBusiness,
    transaction,
    cost,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
      },
      businesses: [...state.businesses, newBusiness],
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function upgradeBusiness(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
  readonly cost: MoneyString;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const cost = getBusinessUpgradeCost(current);
  if (cost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }

  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  let updated: BusinessEntity = current;
  const valBoost = toMoneyString(toDecimal(cost).times('0.85'));
  const nextValuation = addMoney(current.valuation, valBoost);

  if (current.mergerId) {
    const nextStage = (current.mergerStage ?? 1) + 1;
    updated = {
      ...current,
      level: nextStage,
      mergerStage: nextStage,
      employees: current.employees + 25,
      valuation: nextValuation,
    };
  } else if (current.sectorId === 'coffee_chain' && current.coffeeState) {
    const nextBranches = current.coffeeState.branches + 1;
    const nextRep = Math.min(
      100,
      current.coffeeState.reputation + COFFEE_CHAIN_CONFIG.BRANCH_REP_GAIN,
    );
    updated = {
      ...current,
      level: nextBranches,
      reputation: nextRep,
      valuation: nextValuation,
      coffeeState: {
        ...current.coffeeState,
        branches: nextBranches,
        reputation: nextRep,
      },
    };
  } else if (current.sectorId === 'game_studio' && current.gameStudioState) {
    const nextEngine = current.gameStudioState.engineLevel + 1;
    updated = {
      ...current,
      level: nextEngine,
      valuation: nextValuation,
      gameStudioState: {
        ...current.gameStudioState,
        engineLevel: nextEngine,
      },
    };
  } else if (current.sectorId === 'saas_startup' && current.saasState) {
    const nextRacks = current.saasState.serverRacks + 1;
    updated = {
      ...current,
      level: nextRacks,
      valuation: nextValuation,
      saasState: {
        ...current.saasState,
        serverRacks: nextRacks,
      },
    };
  } else if (current.sectorId === 'ev_automaker' && current.evState) {
    const nextLines = current.evState.factoryLines + 1;
    updated = {
      ...current,
      level: nextLines,
      employees: current.employees + 12,
      valuation: nextValuation,
      evState: {
        ...current.evState,
        factoryLines: nextLines,
      },
    };
  } else if (current.sectorId === 'esports_club' && current.esportsState) {
    const nextArena = current.esportsState.arenaLevel + 1;
    updated = {
      ...current,
      level: nextArena,
      valuation: nextValuation,
      esportsState: {
        ...current.esportsState,
        arenaLevel: nextArena,
      },
    };
  }

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'business_upgrade',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    current.id,
  );

  return {
    ok: true,
    business: updated,
    cost,
    transaction,
    state: {
      ...state,
      profile: {
        ...state.profile,
        balance: nextBalance,
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

// ---------- 1. Coffee Chain Actions ----------

export function hireCoffeeBarista(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'coffee_chain' || !current.coffeeState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const cost = COFFEE_CHAIN_CONFIG.BARISTA_HIRE_COST;
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    valuation: addMoney(current.valuation, toMoneyString(toDecimal(cost).times('0.50'))),
    coffeeState: {
      ...current.coffeeState,
      baristas: current.coffeeState.baristas + 1,
    },
  };

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'coffee_action',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    businessId,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function fireCoffeeBarista(
  state: GameState,
  businessId: string,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'coffee_chain' || !current.coffeeState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (current.coffeeState.baristas <= 0) {
    return { ok: false, reason: 'invalid_action', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: Math.max(0, current.employees - 1),
    coffeeState: {
      ...current.coffeeState,
      baristas: current.coffeeState.baristas - 1,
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

export function unlockCoffeeMenuItem(
  state: GameState,
  businessId: string,
  itemId: CoffeeMenuItemId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'coffee_chain' || !current.coffeeState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (current.coffeeState.unlockedMenuItems.includes(itemId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = COFFEE_CHAIN_CONFIG.MENU_ITEMS.find((m) => m.id === itemId);
  if (!spec) {
    return { ok: false, reason: 'invalid_action', state };
  }
  if (!gteMoney(state.profile.balance, spec.unlockCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextRep = Math.min(
    100,
    current.coffeeState.reputation + COFFEE_CHAIN_CONFIG.MENU_REP_GAIN,
  );
  const updated: BusinessEntity = {
    ...current,
    reputation: nextRep,
    valuation: addMoney(current.valuation, spec.unlockCost),
    coffeeState: {
      ...current.coffeeState,
      reputation: nextRep,
      unlockedMenuItems: [...current.coffeeState.unlockedMenuItems, itemId],
    },
  };

  const nextBalance = subMoney(state.profile.balance, spec.unlockCost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'coffee_action',
    subMoney(ZERO_MONEY, spec.unlockCost),
    nextBalance,
    nowMs,
    `${businessId}-${itemId}`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

// ---------- 2. Game Studio Actions ----------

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
  const [transaction, nextRng] = createTransaction(
    state.rng,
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
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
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
  const [transaction, nextRng] = createTransaction(
    state.rng,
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
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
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

  const [roll, rngAfterRoll] = nextFloat(state.rng);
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
  const [transaction, nextRng] = createTransaction(
    rngAfterId,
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
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

// ---------- 3. Cloud SaaS Actions ----------

export function shipSaasFeature(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const metrics = getSaasMetrics(current.saasState);
  if (metrics.nextFeatureCost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (!gteMoney(state.profile.balance, metrics.nextFeatureCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const saas = current.saasState;
  const gain = SAAS_STARTUP_CONFIG.FEATURE_QUALITY_GAIN + Math.floor(saas.engineers / 3);
  const nextQuality = Math.min(100, saas.productQuality + gain);
  const addedSubs = 150 + saas.engineers * 25;

  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(
      current.valuation,
      toMoneyString(toDecimal(metrics.nextFeatureCost).times('0.70')),
    ),
    saasState: {
      ...saas,
      productQuality: nextQuality,
      subscribers: saas.subscribers + addedSubs,
    },
  };

  const nextBalance = subMoney(state.profile.balance, metrics.nextFeatureCost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'saas_action',
    subMoney(ZERO_MONEY, metrics.nextFeatureCost),
    nextBalance,
    nowMs,
    `${businessId}-feature`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function runSaasGrowthCampaign(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly addedSubscribers: number; readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const saas = current.saasState;
  const metrics = getSaasMetrics(saas);
  if (!gteMoney(state.profile.balance, metrics.nextGrowthCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const addedSubscribers = Math.round(
    SAAS_STARTUP_CONFIG.GROWTH_BASE_USERS *
      (1 + saas.engineers * 0.2) *
      (0.7 + saas.productQuality / 100),
  );

  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(
      current.valuation,
      toMoneyString(toDecimal(metrics.nextGrowthCost).times('0.50')),
    ),
    saasState: {
      ...saas,
      subscribers: saas.subscribers + addedSubscribers,
    },
  };

  const nextBalance = subMoney(state.profile.balance, metrics.nextGrowthCost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'saas_action',
    subMoney(ZERO_MONEY, metrics.nextGrowthCost),
    nextBalance,
    nowMs,
    `${businessId}-growth`,
  );

  return {
    ok: true,
    addedSubscribers,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function hireSaasEngineer(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (current.saasState.engineers >= SAAS_STARTUP_CONFIG.MAX_ENGINEERS) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  const cost = SAAS_STARTUP_CONFIG.ENGINEER_HIRE_COST;
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    saasState: {
      ...current.saasState,
      engineers: current.saasState.engineers + 1,
    },
  };

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'saas_action',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    `${businessId}-eng`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function setSaasPlanTier(
  state: GameState,
  businessId: string,
  planTier: SaasPlanTier,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const updated: BusinessEntity = {
    ...current,
    saasState: {
      ...current.saasState,
      planTier,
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

// ---------- 4. EV & Supercar Automaker Actions ----------

export function upgradeEvBatteryRd(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ev_automaker' || !current.evState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const metrics = getEvAutomakerMetrics(current.evState);
  if (metrics.nextRdCost === null) {
    return { ok: false, reason: 'max_level_reached', state };
  }
  if (!gteMoney(state.profile.balance, metrics.nextRdCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(
      current.valuation,
      toMoneyString(toDecimal(metrics.nextRdCost).times('0.80')),
    ),
    evState: {
      ...current.evState,
      batteryRdLevel: current.evState.batteryRdLevel + 1,
    },
  };

  const nextBalance = subMoney(state.profile.balance, metrics.nextRdCost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'ev_action',
    subMoney(ZERO_MONEY, metrics.nextRdCost),
    nextBalance,
    nowMs,
    `${businessId}-rd`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function unlockEvModel(
  state: GameState,
  businessId: string,
  modelId: EvModelId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ev_automaker' || !current.evState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const ev = current.evState;
  if (ev.unlockedModels.includes(modelId)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const modelSpec = EV_AUTOMAKER_CONFIG.MODELS.find((m) => m.id === modelId);
  if (!modelSpec) {
    return { ok: false, reason: 'invalid_action', state };
  }
  if (ev.batteryRdLevel < modelSpec.minRdLevel) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (!gteMoney(state.profile.balance, modelSpec.unlockCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(current.valuation, modelSpec.unlockCost),
    evState: {
      ...ev,
      unlockedModels: [...ev.unlockedModels, modelId],
      activeModelId: modelId,
    },
  };

  const nextBalance = subMoney(state.profile.balance, modelSpec.unlockCost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'ev_action',
    subMoney(ZERO_MONEY, modelSpec.unlockCost),
    nextBalance,
    nowMs,
    `${businessId}-${modelId}`,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function selectEvModel(
  state: GameState,
  businessId: string,
  modelId: EvModelId,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'ev_automaker' || !current.evState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  if (!current.evState.unlockedModels.includes(modelId)) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const updated: BusinessEntity = {
    ...current,
    evState: {
      ...current.evState,
      activeModelId: modelId,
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

// ---------- 5. Global Esports Club Actions ----------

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
    state.rng,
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
  const [transaction, nextRng] = createTransaction(
    rngAfterId,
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
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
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
  const [transaction, nextRng] = createTransaction(
    state.rng,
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
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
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
  const [roll, rngAfterRoll] = nextFloat(state.rng);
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
  const [transaction, nextRng] = createTransaction(
    rngAfterRoll,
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
      },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

// ---------- Shared Mergers & Company Resale ----------

export function executeBusinessMerger(
  state: GameState,
  blueprintId: string,
  customName: string | undefined,
  nowMs: TimestampMs,
): EngineResult<{
  readonly business: BusinessEntity;
  readonly transaction: TransactionRecord;
}> {
  const blueprint = MERGER_BLUEPRINTS.find((b) => b.id === blueprintId);
  if (!blueprint) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const consumedIds = new Set<string>();
  let consumedEmployees = 0;
  let consumedValuation = ZERO_MONEY;

  for (const req of blueprint.requirements) {
    const matches = state.businesses.filter(
      (b) =>
        !consumedIds.has(b.id) &&
        !b.mergerId &&
        b.sectorId === req.sectorId &&
        b.level >= req.minLevel,
    );
    if (matches.length < req.count) {
      return { ok: false, reason: 'requirements_not_met', state };
    }
    for (let i = 0; i < req.count; i += 1) {
      const picked = matches[i];
      if (!picked) {
        return { ok: false, reason: 'requirements_not_met', state };
      }
      consumedIds.add(picked.id);
      consumedEmployees += picked.employees;
      consumedValuation = addMoney(consumedValuation, picked.valuation);
    }
  }

  if (!gteMoney(state.profile.balance, blueprint.openingInvestment)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const trimName = customName?.trim();
  const cleanName = trimName && trimName.length > 0 ? trimName : blueprint.id;

  const [mergedId, rngAfterId] = generateDeterministicId(
    state.rng,
    `merger-${blueprint.id}`,
    nowMs,
  );
  const hourlyExpense = toMoneyString(toDecimal(blueprint.potentialHourlyIncome).times('0.18'));
  const totalValuation = addMoney(blueprint.openingInvestment, consumedValuation);

  const mergedBusiness: BusinessEntity = {
    id: mergedId,
    name: cleanName,
    sectorId: blueprint.resultSectorId,
    level: 1,
    employees: Math.max(40, consumedEmployees),
    initialCapital: blueprint.openingInvestment,
    baseHourlyRevenue: blueprint.potentialHourlyIncome,
    baseHourlyExpense: hourlyExpense,
    reputation: 75,
    marketShare: 0.08,
    debt: ZERO_MONEY,
    valuation: totalValuation,
    strategy: 'balanced',
    mergerId: blueprint.id,
    mergerStage: 1,
    createdAtMs: nowMs,
  };

  const remainingBusinesses = state.businesses.filter((b) => !consumedIds.has(b.id));
  const nextBalance = subMoney(state.profile.balance, blueprint.openingInvestment);
  const [transaction, nextRng] = createTransaction(
    rngAfterId,
    'business_merger',
    subMoney(ZERO_MONEY, blueprint.openingInvestment),
    nextBalance,
    nowMs,
    mergedBusiness.id,
  );

  return {
    ok: true,
    business: mergedBusiness,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: [...remainingBusinesses, mergedBusiness],
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellBusiness(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{
  readonly resaleValue: MoneyString;
  readonly transaction: TransactionRecord;
}> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const resaleValue = getBusinessResaleValue(current);
  const nextBalance = addMoney(state.profile.balance, resaleValue);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'business_sale',
    resaleValue,
    nextBalance,
    nowMs,
    businessId,
  );

  return {
    ok: true,
    resaleValue,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      businesses: state.businesses.filter((b) => b.id !== businessId),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyFacility(
  state: GameState,
  facilityId: FacilityId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (state.ownedFacilities.includes(facilityId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = FACILITIES_CATALOG[facilityId];
  if (!gteMoney(state.profile.balance, spec.cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, spec.cost);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'facility_purchase',
    subMoney(ZERO_MONEY, spec.cost),
    nextBalance,
    nowMs,
    facilityId,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      ownedFacilities: [...state.ownedFacilities, facilityId],
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyVehicleItem(
  state: GameState,
  itemId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly item: OwnedItemRecord; readonly transaction: TransactionRecord }> {
  const spec = findVehicleSpec(itemId);
  if (!spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  const requiredFacility: FacilityId =
    spec.category === 'car' ? 'garage' : spec.category === 'aircraft' ? 'hangar' : 'harbor';
  if (!state.ownedFacilities.includes(requiredFacility)) {
    return { ok: false, reason: 'facility_required', state };
  }
  if (!gteMoney(state.profile.balance, spec.price)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [ownedId, rngAfterItem] = generateDeterministicId(state.rng, 'item', nowMs);
  const owned: OwnedItemRecord = {
    id: ownedId,
    itemId: spec.id,
    category: spec.category,
    purchasePrice: spec.price,
    purchasedAtMs: nowMs,
  };

  const nextBalance = subMoney(state.profile.balance, spec.price);
  const [transaction, nextRng] = createTransaction(
    rngAfterItem,
    'item_purchase',
    subMoney(ZERO_MONEY, spec.price),
    nextBalance,
    nowMs,
    spec.id,
  );

  return {
    ok: true,
    item: owned,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      ownedItems: [...state.ownedItems, owned],
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function sellVehicleItem(
  state: GameState,
  ownedItemId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly resalePrice: MoneyString; readonly transaction: TransactionRecord }> {
  const owned = state.ownedItems.find((i) => i.id === ownedItemId);
  if (!owned) {
    return { ok: false, reason: 'item_not_found', state };
  }

  const resalePrice = toMoneyString(
    toDecimal(owned.purchasePrice).times(toDecimal(ECONOMY_CONFIG.ITEM_RESALE_FACTOR)),
  );
  const nextBalance = addMoney(state.profile.balance, resalePrice);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'item_sale',
    resalePrice,
    nextBalance,
    nowMs,
    owned.itemId,
  );

  return {
    ok: true,
    resalePrice,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      ownedItems: state.ownedItems.filter((i) => i.id !== ownedItemId),
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function buyCollectionItem(
  state: GameState,
  collectionItemId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  if (state.ownedCollectionIds.includes(collectionItemId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  const spec = findCollectionItemSpec(collectionItemId);
  if (!spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (!gteMoney(state.profile.balance, spec.price)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, spec.price);
  const [transaction, nextRng] = createTransaction(
    state.rng,
    'collection_purchase',
    subMoney(ZERO_MONEY, spec.price),
    nextBalance,
    nowMs,
    spec.id,
  );

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance },
      ownedCollectionIds: [...state.ownedCollectionIds, spec.id],
      rng: nextRng,
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function selectBankCard(
  state: GameState,
  cardId: BankCardId,
): EngineResult<{ readonly selectedCardId: BankCardId }> {
  const card = findBankCardSpec(cardId);
  const fortune = getNetWorth(state);
  if (!gteMoney(fortune, card.requiredFortune)) {
    return { ok: false, reason: 'requirements_not_met', state };
  }
  return {
    ok: true,
    selectedCardId: card.id,
    state: {
      ...state,
      selectedCardId: card.id,
    },
  };
}

/**
 * Integrates passive business net profit analytically across [lastTickAtMs, nowMs],
 * splitting at active MarketEvent / promo boundaries and carrying sub-cent fractions so
 * 3600 x 1-second ticks equal 1 x 3600-second settlement to the exact cent.
 */
export function settleTimeElapsed(
  state: GameState,
  nowMs: TimestampMs,
): {
  readonly state: GameState;
  readonly summary: OfflineSettlementSummary;
  readonly transaction?: TransactionRecord;
} {
  const startMs = state.lastTickAtMs;
  const rawElapsedMs = Math.max(0, nowMs - startMs);
  const maxOfflineMs = ECONOMY_CONFIG.MAX_OFFLINE_HOURS * MS_PER_HOUR;
  const cappedElapsedMs = Math.min(rawElapsedMs, maxOfflineMs);
  const wasCapped = rawElapsedMs > maxOfflineMs;

  const hasPassiveStreams =
    state.businesses.length > 0 ||
    state.stockHoldings.length > 0 ||
    state.ownedProperties.length > 0;

  if (cappedElapsedMs <= 0 || !hasPassiveStreams) {
    const nextTickAtMs = Math.max(startMs, nowMs);
    return {
      state: {
        ...state,
        lastTickAtMs: nextTickAtMs,
      },
      summary: {
        elapsedMs: rawElapsedMs,
        cappedElapsedMs: 0,
        wasCapped: false,
        earned: ZERO_MONEY,
        settledAtMs: nowMs,
      },
    };
  }

  const endMs = startMs + cappedElapsedMs;

  const boundarySet = new Set<number>([startMs, endMs]);
  for (const ev of state.economy.activeEvents) {
    if (ev.startsAtMs > startMs && ev.startsAtMs < endMs) {
      boundarySet.add(ev.startsAtMs);
    }
    if (ev.endsAtMs > startMs && ev.endsAtMs < endMs) {
      boundarySet.add(ev.endsAtMs);
    }
  }
  const boundaries = Array.from(boundarySet).sort((a, b) => a - b);

  const passiveInvestmentHourly = computeStockHourlyDividendsExact(state).plus(
    computeRealEstateHourlyRentExact(state),
  );

  let exactDelta = toDecimal(0);

  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const segStart = boundaries[i];
    const segEnd = boundaries[i + 1];
    if (segStart === undefined || segEnd === undefined || segEnd <= segStart) {
      continue;
    }

    const elapsedMs = segEnd - segStart;
    let segmentHourlyNet = passiveInvestmentHourly;
    for (const business of state.businesses) {
      const hourly = computeBusinessHourlyExact(
        business,
        state.economy,
        segStart,
        state.businesses,
      );
      segmentHourlyNet = segmentHourlyNet.plus(hourly.net);
    }
    exactDelta = exactDelta.plus(segmentHourlyNet.times(elapsedMs).dividedBy(MS_PER_HOUR));
  }

  const carry = toDecimal(state.profile.accruedFraction || '0');
  const totalWithCarry = exactDelta.plus(carry);

  const snappedForCents = totalWithCarry.toDecimalPlaces(18, MoneyDecimal.ROUND_HALF_EVEN);
  const wholeCentsDecimal = snappedForCents.toDecimalPlaces(2, MoneyDecimal.ROUND_DOWN);
  const nextFractionDecimal = totalWithCarry.minus(wholeCentsDecimal);

  const earned = toMoneyString(wholeCentsDecimal);
  const nextBalanceRaw = addMoney(state.profile.balance, earned);
  const nextBalance = gtMoney(nextBalanceRaw, ZERO_MONEY) ? nextBalanceRaw : ZERO_MONEY;
  const nextLifetime = gtMoney(earned, ZERO_MONEY)
    ? addMoney(state.profile.totalEarnedLifetime, earned)
    : state.profile.totalEarnedLifetime;

  const shouldLogOfflineTx =
    cappedElapsedMs >= ECONOMY_CONFIG.MIN_OFFLINE_MODAL_SECONDS * 1000 &&
    gtMoney(earned, ZERO_MONEY);

  let nextRng = state.rng;
  let transaction: TransactionRecord | undefined;

  if (shouldLogOfflineTx) {
    const [tx, updatedRng] = createTransaction(
      state.rng,
      'offline_income',
      earned,
      nextBalance,
      nowMs,
      `offline-${Math.round(cappedElapsedMs / 1000)}s`,
    );
    transaction = tx;
    nextRng = updatedRng;
  }

  const nextState: GameState = {
    ...state,
    profile: {
      ...state.profile,
      balance: nextBalance,
      totalEarnedLifetime: nextLifetime,
      accruedFraction: nextFractionDecimal.toString(),
    },
    rng: nextRng,
    lastTickAtMs: Math.max(startMs, nowMs),
  };

  return {
    state: nextState,
    transaction,
    summary: {
      elapsedMs: rawElapsedMs,
      cappedElapsedMs,
      wasCapped,
      earned,
      settledAtMs: nowMs,
    },
  };
}
