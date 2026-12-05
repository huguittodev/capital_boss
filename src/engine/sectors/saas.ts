import {
  SAAS_STARTUP_CONFIG,
  type SaasB2bContractSpec,
  type SaasModuleSpec,
} from '@/config/businesses';

import { getBusinessEcosystemModifiers } from '../corporateGroup';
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
} from '../money';
import { nextInt, type SeededRngState } from '../prng';
import {
  createSequencedTransaction,
  generateDeterministicId,
  getDomainRng,
  withDomainRng,
} from '../txHelpers';
import type {
  BusinessEntity,
  EngineResult,
  GameState,
  SaasActiveContract,
  SaasB2bContractId,
  SaasCeoStrategyId,
  SaasExecutiveRole,
  SaasExecutivesState,
  SaasModuleId,
  SaasPlanTier,
  SaasSprintTicket,
  SaasStartupState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

const MS_PER_HOUR = 3_600_000;

export interface SaasMetrics {
  readonly capacity: number;
  readonly serverLoadRatio: number;
  readonly isOverloaded: boolean;
  readonly conversionRatio: number;
  readonly moduleArpuMultiplier: number;
  readonly mrr: MoneyString;
  readonly hourlySubscriptionRevenue: MoneyString;
  readonly hourlyB2bRevenue: MoneyString;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyRacksAndEngineersCost: MoneyString;
  readonly hourlyExecutivesCost: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextRackCost: MoneyString | null;
  readonly nextFeatureCost: MoneyString | null;
  readonly nextGrowthCost: MoneyString;
}

export function createInitialSaasExecutivesState(nowMs: TimestampMs): SaasExecutivesState {
  return {
    ctoHired: false,
    salesDirectorHired: false,
    ceoHired: false,
    ceoStrategy: 'stability',
    ceoHourlyBudgetCap: SAAS_STARTUP_CONFIG.CEO_BUDGET_CAP_PRESETS[0]!,
    ceoSpentThisHour: ZERO_MONEY,
    ceoBudgetWindowStartMs: nowMs,
  };
}

export function findSaasModuleSpec(moduleId: SaasModuleId): SaasModuleSpec | undefined {
  return SAAS_STARTUP_CONFIG.MODULES.find((m) => m.id === moduleId);
}

export function findSaasB2bContractSpec(
  contractId: SaasB2bContractId,
): SaasB2bContractSpec | undefined {
  return SAAS_STARTUP_CONFIG.B2B_CONTRACTS.find((c) => c.id === contractId);
}

function getEffectiveRackCapacity(saas: SaasStartupState): number {
  const baseCapacity = saas.serverRacks * SAAS_STARTUP_CONFIG.USERS_PER_RACK;
  const multiRegionBonus = saas.unlockedModules.includes('multi_region') ? 1.25 : 1.0;
  return Math.round(baseCapacity * multiRegionBonus);
}

function getNextRackCost(serverRacks: number): MoneyString | null {
  if (serverRacks >= SAAS_STARTUP_CONFIG.MAX_RACKS) return null;
  return toMoneyString(
    toDecimal(SAAS_STARTUP_CONFIG.RACK_UPGRADE_BASE_COST).times(
      toDecimal(SAAS_STARTUP_CONFIG.RACK_UPGRADE_RATE).pow(serverRacks - 1),
    ),
  );
}

function getNextFeatureCost(productQuality: number): MoneyString | null {
  if (productQuality >= 100) return null;
  const qualityStepsDone = Math.max(
    0,
    Math.floor(
      (productQuality - SAAS_STARTUP_CONFIG.INITIAL_QUALITY) /
        SAAS_STARTUP_CONFIG.FEATURE_QUALITY_GAIN,
    ),
  );
  return toMoneyString(
    toDecimal(SAAS_STARTUP_CONFIG.FEATURE_BASE_COST).times(
      toDecimal('1.22').pow(qualityStepsDone),
    ),
  );
}

function getNextGrowthCost(serverRacks: number): MoneyString {
  return toMoneyString(
    toDecimal(SAAS_STARTUP_CONFIG.GROWTH_BASE_COST).times(
      toDecimal('1.18').pow(Math.max(0, serverRacks - 1)),
    ),
  );
}

export function getSaasMetrics(saas: SaasStartupState, atMs?: TimestampMs): SaasMetrics {
  const capacity = getEffectiveRackCapacity(saas);
  const serverLoadRatio = saas.subscribers / Math.max(1, capacity);
  const isOverloaded = serverLoadRatio > SAAS_STARTUP_CONFIG.OVERLOAD_LOAD_THRESHOLD;

  const plan = SAAS_STARTUP_CONFIG.PLANS[saas.planTier];
  let conversionRatio: number;
  if (saas.productQuality >= plan.minQuality) {
    conversionRatio = Math.min(1.15, 0.85 + (saas.productQuality - plan.minQuality) * 0.005);
  } else {
    const deficit = plan.minQuality - saas.productQuality;
    conversionRatio = Math.max(0.15, 0.85 - deficit * 0.025);
  }

  let moduleBonusDec = toDecimal(1);
  for (const modId of saas.unlockedModules) {
    const spec = findSaasModuleSpec(modId);
    if (spec) {
      moduleBonusDec = moduleBonusDec.plus(toDecimal(spec.arpuBonus));
    }
  }

  const overloadMult = isOverloaded
    ? toDecimal(SAAS_STARTUP_CONFIG.OVERLOAD_PENALTY_MULTIPLIER)
    : toDecimal(1);
  const uptimeMult = toDecimal(
    Math.max(SAAS_STARTUP_CONFIG.MIN_SAFE_UPTIME_PCT, Math.min(100, saas.uptimePct)) / 100,
  ).toDecimalPlaces(4);

  const mrrDec = toDecimal(saas.subscribers)
    .times(toDecimal(plan.arpu))
    .times(toDecimal(conversionRatio))
    .times(moduleBonusDec)
    .times(overloadMult)
    .times(uptimeMult);

  const subHourlyDec = mrrDec.dividedBy(SAAS_STARTUP_CONFIG.HOURS_PER_MONTH);

  let b2bHourlyDec = toDecimal(0);
  for (const contract of saas.b2bContracts) {
    if (typeof atMs !== 'number' || (atMs >= contract.startedAtMs && atMs < contract.endsAtMs)) {
      b2bHourlyDec = b2bHourlyDec.plus(toDecimal(contract.hourlyPayout));
    }
  }

  const revDec = subHourlyDec.plus(b2bHourlyDec);

  const racksEngCostDec = toDecimal(SAAS_STARTUP_CONFIG.RACK_HOURLY_COST)
    .times(saas.serverRacks)
    .plus(toDecimal(SAAS_STARTUP_CONFIG.ENGINEER_HOURLY_SALARY).times(saas.engineers));

  let execCostDec = toDecimal(0);
  if (saas.executives.ctoHired) {
    execCostDec = execCostDec.plus(toDecimal(SAAS_STARTUP_CONFIG.EXECUTIVES.cto.hourlySalary));
  }
  if (saas.executives.salesDirectorHired) {
    execCostDec = execCostDec.plus(
      toDecimal(SAAS_STARTUP_CONFIG.EXECUTIVES.salesDirector.hourlySalary),
    );
  }
  if (saas.executives.ceoHired) {
    execCostDec = execCostDec.plus(toDecimal(SAAS_STARTUP_CONFIG.EXECUTIVES.ceo.hourlySalary));
  }

  const expDec = racksEngCostDec.plus(execCostDec);

  return {
    capacity,
    serverLoadRatio,
    isOverloaded,
    conversionRatio,
    moduleArpuMultiplier: moduleBonusDec.toNumber(),
    mrr: toMoneyString(mrrDec),
    hourlySubscriptionRevenue: toMoneyString(subHourlyDec),
    hourlyB2bRevenue: toMoneyString(b2bHourlyDec),
    hourlyRevenue: toMoneyString(revDec),
    hourlyRacksAndEngineersCost: toMoneyString(racksEngCostDec),
    hourlyExecutivesCost: toMoneyString(execCostDec),
    hourlyExpense: toMoneyString(expDec),
    hourlyNetProfit: toMoneyString(revDec.minus(expDec)),
    nextRackCost: getNextRackCost(saas.serverRacks),
    nextFeatureCost: getNextFeatureCost(saas.productQuality),
    nextGrowthCost: getNextGrowthCost(saas.serverRacks),
  };
}

function pickEarlierMs(a: TimestampMs | null, b: TimestampMs | null): TimestampMs | null {
  if (a === null) return b;
  if (b === null) return a;
  return a <= b ? a : b;
}

export function getNextSaasBoundaryMs(
  saas: SaasStartupState,
  curMs: TimestampMs,
  endMs: TimestampMs,
): TimestampMs | null {
  let earliest: TimestampMs | null = null;

  const nextLiveOpsMs = saas.lastLiveOpsTickAtMs + SAAS_STARTUP_CONFIG.LIVEOPS_TICK_INTERVAL_MS;
  if (nextLiveOpsMs > curMs && nextLiveOpsMs <= endMs) {
    earliest = pickEarlierMs(earliest, nextLiveOpsMs);
  }

  const nextSprintSpawnMs = saas.lastSprintSpawnAtMs + SAAS_STARTUP_CONFIG.SPRINT_SPAWN_INTERVAL_MS;
  if (nextSprintSpawnMs > curMs && nextSprintSpawnMs <= endMs) {
    earliest = pickEarlierMs(earliest, nextSprintSpawnMs);
  }

  for (const sp of saas.activeSprints) {
    if (sp.expiresAtMs > curMs && sp.expiresAtMs <= endMs) {
      earliest = pickEarlierMs(earliest, sp.expiresAtMs);
    }
  }

  for (const contract of saas.b2bContracts) {
    if (contract.endsAtMs > curMs && contract.endsAtMs <= endMs) {
      earliest = pickEarlierMs(earliest, contract.endsAtMs);
    }
  }

  return earliest;
}

function applySprintPerk(saas: SaasStartupState, ticket: SaasSprintTicket): SaasStartupState {
  if (ticket.category === 'incident') {
    return {
      ...saas,
      uptimePct: Math.min(99.9, Math.round((saas.uptimePct + 2.5) * 10) / 10),
      churnPct: Math.max(0.8, Math.round((saas.churnPct - 0.3) * 10) / 10),
    };
  }
  if (ticket.kind === 'onboarding_ab_test') {
    const gain = Math.max(40, Math.round(saas.subscribers * 0.04));
    return {
      ...saas,
      subscribers: saas.subscribers + gain,
      churnPct: Math.max(0.8, Math.round((saas.churnPct - 0.2) * 10) / 10),
    };
  }
  // b2b_enterprise_demo
  return {
    ...saas,
    productQuality: Math.min(100, saas.productQuality + 1),
    subscribers: saas.subscribers + 35,
  };
}

function bestQualityPlanTier(productQuality: number): SaasPlanTier {
  if (productQuality >= SAAS_STARTUP_CONFIG.PLANS.enterprise.minQuality) return 'enterprise';
  if (productQuality >= SAAS_STARTUP_CONFIG.PLANS.pro.minQuality) return 'pro';
  return 'starter';
}

export interface SaasBoundaryStepInput {
  readonly business: BusinessEntity;
  readonly balance: MoneyString;
  readonly nextTxSeq: number;
  readonly gameplayRng: SeededRngState;
}

export interface SaasBoundaryStepOutput {
  readonly business: BusinessEntity;
  readonly balance: MoneyString;
  readonly nextTxSeq: number;
  readonly gameplayRng: SeededRngState;
  readonly changed: boolean;
}

export function stepSaasAtBoundary(
  input: SaasBoundaryStepInput,
  atMs: TimestampMs,
): SaasBoundaryStepOutput {
  const business = input.business;
  const saas = business.saasState;
  if (!saas) {
    return { ...input, changed: false };
  }

  let balance = input.balance;
  let nextTxSeq = input.nextTxSeq;
  let rng = input.gameplayRng;
  let changed = false;

  // 1. Prune expired B2B contracts and sprint tickets
  const activeContracts = saas.b2bContracts.filter((c) => c.endsAtMs > atMs);
  if (activeContracts.length !== saas.b2bContracts.length) {
    changed = true;
  }
  let activeSprints = saas.activeSprints.filter((s) => s.expiresAtMs > atMs);
  if (activeSprints.length !== saas.activeSprints.length) {
    changed = true;
  }

  let nextSaas: SaasStartupState = {
    ...saas,
    b2bContracts: activeContracts,
    activeSprints,
  };
  let nextBusiness: BusinessEntity = business;

  // 2. Deterministic Sprint Ticket Spawn
  if (atMs >= nextSaas.lastSprintSpawnAtMs + SAAS_STARTUP_CONFIG.SPRINT_SPAWN_INTERVAL_MS) {
    changed = true;
    let nextSprints = [...nextSaas.activeSprints];
    if (nextSprints.length < SAAS_STARTUP_CONFIG.MAX_ACTIVE_SPRINTS) {
      const templates = SAAS_STARTUP_CONFIG.SPRINT_TEMPLATES;
      const [idx, rngAfterIdx] = nextInt(rng, 0, templates.length - 1);
      const tpl = templates[idx]!;
      const [sprId, rngAfterId] = generateDeterministicId(rngAfterIdx, 'spr', atMs);
      rng = rngAfterId;
      nextSprints.push({
        id: sprId,
        kind: tpl.kind,
        category: tpl.category,
        createdAtMs: atMs,
        expiresAtMs: atMs + SAAS_STARTUP_CONFIG.SPRINT_EXPIRY_MS,
      });
    }
    nextSaas = {
      ...nextSaas,
      activeSprints: nextSprints,
      lastSprintSpawnAtMs: atMs,
    };
  }

  // 3. Live-Ops 5-minute tick + Safe Offline Floor + Executive Automation
  if (atMs >= nextSaas.lastLiveOpsTickAtMs + SAAS_STARTUP_CONFIG.LIVEOPS_TICK_INTERVAL_MS) {
    changed = true;

    // 3a. CTO auto-resolves technical incidents cleanly
    if (nextSaas.executives.ctoHired) {
      const incidents = nextSaas.activeSprints.filter((s) => s.category === 'incident');
      for (const inc of incidents) {
        nextSaas = applySprintPerk(nextSaas, inc);
      }
      if (incidents.length > 0) {
        nextSaas = {
          ...nextSaas,
          activeSprints: nextSaas.activeSprints.filter((s) => s.category !== 'incident'),
        };
      }
    }

    // 3b. Uptime & Churn with strict anti-destruction offline floor (uptime >= 75%, churn <= 6.0%, subs >= 500)
    const remainingIncidents = nextSaas.activeSprints.filter((s) => s.category === 'incident').length;
    const capacity = getEffectiveRackCapacity(nextSaas);
    const loadRatio = nextSaas.subscribers / Math.max(1, capacity);
    const isOverloaded = loadRatio > SAAS_STARTUP_CONFIG.OVERLOAD_LOAD_THRESHOLD;

    let nextUptime = nextSaas.uptimePct;
    let nextChurn = nextSaas.churnPct;

    if (remainingIncidents > 0 || isOverloaded) {
      const uptimeHit = remainingIncidents * 1.5 + (isOverloaded ? 1.0 : 0);
      nextUptime = Math.max(
        SAAS_STARTUP_CONFIG.MIN_SAFE_UPTIME_PCT,
        Math.round((nextUptime - uptimeHit) * 10) / 10,
      );
      const churnSpike = 0.35 * (remainingIncidents + (isOverloaded ? 1 : 0));
      nextChurn = Math.min(
        SAAS_STARTUP_CONFIG.MAX_SAFE_CHURN_PCT,
        Math.round((nextChurn + churnSpike) * 10) / 10,
      );
    } else {
      nextUptime = Math.min(99.8, Math.round((nextUptime + 0.5) * 10) / 10);
      nextChurn = Math.max(1.0, Math.round((nextChurn - 0.15) * 10) / 10);
    }

    let nextSubs = nextSaas.subscribers;
    if (nextChurn > 2.2) {
      const churnLoss = Math.floor(nextSubs * ((nextChurn - 2.0) / 100) * 0.08);
      nextSubs = Math.max(SAAS_STARTUP_CONFIG.MIN_SAFE_SUBSCRIBERS, nextSubs - churnLoss);
    } else if (nextUptime >= 96 && !isOverloaded && nextSubs < capacity * 0.8) {
      // Gentle healthy organic growth bounded by 80% capacity
      const organicGain = Math.min(
        Math.max(1, Math.floor(capacity * 0.8 - nextSubs)),
        Math.max(2, Math.floor(nextSaas.productQuality * 0.12)),
      );
      nextSubs += organicGain;
    }

    nextSaas = {
      ...nextSaas,
      uptimePct: nextUptime,
      churnPct: nextChurn,
      subscribers: nextSubs,
      lastLiveOpsTickAtMs: atMs,
    };

    // 3c. VP of Sales resolves commercial sprints & safely signs eligible B2B SLA contract
    if (nextSaas.executives.salesDirectorHired) {
      const commercialSprints = nextSaas.activeSprints.filter((s) => s.category !== 'incident');
      for (const sp of commercialSprints) {
        nextSaas = applySprintPerk(nextSaas, sp);
      }
      if (commercialSprints.length > 0) {
        nextSaas = {
          ...nextSaas,
          activeSprints: nextSaas.activeSprints.filter((s) => s.category === 'incident'),
        };
      }

      if (nextSaas.b2bContracts.length < SAAS_STARTUP_CONFIG.MAX_ACTIVE_B2B_CONTRACTS) {
        const eligible = SAAS_STARTUP_CONFIG.B2B_CONTRACTS.filter(
          (spec) =>
            !nextSaas.b2bContracts.some((c) => c.contractId === spec.id) &&
            nextSaas.productQuality >= spec.minQuality &&
            nextSaas.uptimePct >= spec.minUptimePct &&
            (!spec.requiredModule || nextSaas.unlockedModules.includes(spec.requiredModule)),
        );
        const bestSpec = eligible[eligible.length - 1];
        if (bestSpec) {
          const reserveMin = toMoneyString(toDecimal(bestSpec.signingFee).times(3));
          if (gteMoney(balance, reserveMin)) {
            const [cId, rngAfterC] = generateDeterministicId(rng, 'b2b', atMs);
            rng = rngAfterC;
            balance = subMoney(balance, bestSpec.signingFee);
            const [, nextSeq] = createSequencedTransaction(
              nextTxSeq,
              'saas_action',
              subMoney(ZERO_MONEY, bestSpec.signingFee),
              balance,
              atMs,
              `${business.id}-${bestSpec.id}`,
            );
            nextTxSeq = nextSeq;
            nextSaas = {
              ...nextSaas,
              b2bContracts: [
                ...nextSaas.b2bContracts,
                {
                  id: cId,
                  contractId: bestSpec.id,
                  hourlyPayout: bestSpec.hourlyPayout,
                  startedAtMs: atMs,
                  endsAtMs: atMs + bestSpec.durationMs,
                },
              ],
            };
          }
        }
      }
    }

    // 3d. Division CEO strategy-steered automation with strict hourly spending cap & cash reserve
    if (nextSaas.executives.ceoHired) {
      let execs = nextSaas.executives;
      if (atMs - execs.ceoBudgetWindowStartMs >= MS_PER_HOUR) {
        execs = {
          ...execs,
          ceoSpentThisHour: ZERO_MONEY,
          ceoBudgetWindowStartMs: atMs,
        };
      }

      const remainingHourlyCap = MoneyDecimal.max(
        0,
        toDecimal(execs.ceoHourlyBudgetCap).minus(toDecimal(execs.ceoSpentThisHour)),
      );
      const liquidityFloorBudget = toDecimal(balance).times('0.25');
      const maxAllowedSpend = MoneyDecimal.min(remainingHourlyCap, liquidityFloorBudget);
      const maxAllowedStr = toMoneyString(maxAllowedSpend);

      const postCap = getEffectiveRackCapacity(nextSaas);
      const postLoad = nextSaas.subscribers / Math.max(1, postCap);
      const rackCost = getNextRackCost(nextSaas.serverRacks);
      const featureCost = getNextFeatureCost(nextSaas.productQuality);
      const growthCost = getNextGrowthCost(nextSaas.serverRacks);

      let spentCost: MoneyString | null = null;
      const strat = execs.ceoStrategy;

      const tryBuyRack = (): boolean => {
        if (
          rackCost !== null &&
          gteMoney(maxAllowedStr, rackCost) &&
          gteMoney(balance, rackCost)
        ) {
          spentCost = rackCost;
          nextSaas = { ...nextSaas, serverRacks: nextSaas.serverRacks + 1 };
          nextBusiness = {
            ...nextBusiness,
            level: nextBusiness.level + 1,
            valuation: addMoney(
              nextBusiness.valuation,
              toMoneyString(toDecimal(rackCost).times('0.85')),
            ),
          };
          return true;
        }
        return false;
      };

      if (strat === 'profit_maximization') {
        const optTier = bestQualityPlanTier(nextSaas.productQuality);
        if (nextSaas.planTier !== optTier) {
          nextSaas = { ...nextSaas, planTier: optTier };
        }
        if (postLoad > 0.85) {
          tryBuyRack();
        }
      } else if (strat === 'cost_reduction') {
        if (postLoad > 0.9) {
          tryBuyRack();
        }
      } else if (strat === 'stability') {
        if (postLoad > 0.75) {
          tryBuyRack();
        }
        nextSaas = {
          ...nextSaas,
          uptimePct: Math.min(99.9, Math.round((nextSaas.uptimePct + 0.5) * 10) / 10),
        };
      } else if (strat === 'innovation') {
        if (
          nextSaas.productQuality < 100 &&
          featureCost !== null &&
          gteMoney(maxAllowedStr, featureCost) &&
          gteMoney(balance, featureCost)
        ) {
          spentCost = featureCost;
          const gain =
            SAAS_STARTUP_CONFIG.FEATURE_QUALITY_GAIN + Math.floor(nextSaas.engineers / 3);
          nextSaas = {
            ...nextSaas,
            productQuality: Math.min(100, nextSaas.productQuality + gain),
            subscribers: nextSaas.subscribers + 150 + nextSaas.engineers * 25,
          };
          nextBusiness = {
            ...nextBusiness,
            valuation: addMoney(
              nextBusiness.valuation,
              toMoneyString(toDecimal(featureCost).times('0.70')),
            ),
          };
        } else if (postLoad > 0.8) {
          tryBuyRack();
        }
      } else if (strat === 'aggressive_growth') {
        if (postLoad > 0.78) {
          tryBuyRack();
        } else if (gteMoney(maxAllowedStr, growthCost) && gteMoney(balance, growthCost)) {
          spentCost = growthCost;
          const added = Math.round(
            SAAS_STARTUP_CONFIG.GROWTH_BASE_USERS *
              (1 + nextSaas.engineers * 0.2) *
              (0.7 + nextSaas.productQuality / 100),
          );
          nextSaas = {
            ...nextSaas,
            subscribers: nextSaas.subscribers + added,
          };
          nextBusiness = {
            ...nextBusiness,
            valuation: addMoney(
              nextBusiness.valuation,
              toMoneyString(toDecimal(growthCost).times('0.50')),
            ),
          };
        }
      }

      if (spentCost !== null && gtMoney(spentCost, ZERO_MONEY)) {
        balance = subMoney(balance, spentCost);
        const [, nextSeq] = createSequencedTransaction(
          nextTxSeq,
          'saas_action',
          subMoney(ZERO_MONEY, spentCost),
          balance,
          atMs,
          `${business.id}-ceo-${strat}`,
        );
        nextTxSeq = nextSeq;
        execs = {
          ...execs,
          ceoSpentThisHour: addMoney(execs.ceoSpentThisHour, spentCost),
        };
      }

      nextSaas = { ...nextSaas, executives: execs };
    }
  }

  return {
    business: {
      ...nextBusiness,
      saasState: nextSaas,
    },
    balance,
    nextTxSeq,
    gameplayRng: rng,
    changed,
  };
}

export const saasSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = SAAS_STARTUP_CONFIG.OPENING_COST;
    return {
      cost,
      base: {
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
          uptimePct: SAAS_STARTUP_CONFIG.INITIAL_UPTIME_PCT,
          churnPct: SAAS_STARTUP_CONFIG.INITIAL_CHURN_PCT,
          unlockedModules: [],
          activeSprints: [],
          b2bContracts: [],
          executives: createInitialSaasExecutivesState(nowMs),
          lastLiveOpsTickAtMs: nowMs,
          lastSprintSpawnAtMs: nowMs,
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.saasState ? getSaasMetrics(business.saasState).nextRackCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.saasState) return business;
    const nextRacks = business.saasState.serverRacks + 1;
    return {
      ...business,
      level: nextRacks,
      saasState: {
        ...business.saasState,
        serverRacks: nextRacks,
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.saasState) return business;
    const valBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = saasSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, valBoost),
    };
  },
  resolveRawBaseline: (business, atMs) => {
    if (!business.saasState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getSaasMetrics(business.saasState, atMs);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  },
};

export function shipSaasFeature(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const metrics = getSaasMetrics(current.saasState, nowMs);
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
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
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
  const metrics = getSaasMetrics(saas, nowMs);
  if (!gteMoney(state.profile.balance, metrics.nextGrowthCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const ecoMods = getBusinessEcosystemModifiers(
    current.id,
    current.sectorId,
    state.ecosystemLinks,
  );
  const addedSubscribers = Math.round(
    SAAS_STARTUP_CONFIG.GROWTH_BASE_USERS *
      (1 + saas.engineers * 0.2) *
      (0.7 + saas.productQuality / 100) *
      ecoMods.saasGrowthMult,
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
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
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
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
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
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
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

export function unlockSaasModule(
  state: GameState,
  businessId: string,
  moduleId: SaasModuleId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const spec = findSaasModuleSpec(moduleId);
  if (!spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  const saas = current.saasState;
  if (saas.unlockedModules.includes(moduleId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  if (!gteMoney(state.profile.balance, spec.unlockCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, spec.unlockCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'saas_action',
    subMoney(ZERO_MONEY, spec.unlockCost),
    nextBalance,
    nowMs,
    `${businessId}-${moduleId}`,
  );

  const updated: BusinessEntity = {
    ...current,
    valuation: addMoney(
      current.valuation,
      toMoneyString(toDecimal(spec.unlockCost).times('0.80')),
    ),
    saasState: {
      ...saas,
      productQuality: Math.min(100, saas.productQuality + spec.qualityBonus),
      unlockedModules: [...saas.unlockedModules, moduleId],
    },
  };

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

export function resolveSaasSprint(
  state: GameState,
  businessId: string,
  sprintId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const saas = current.saasState;
  const ticket = saas.activeSprints.find((s) => s.id === sprintId);
  if (!ticket) {
    return { ok: false, reason: 'item_not_found', state };
  }
  if (nowMs >= ticket.expiresAtMs) {
    const cleaned: BusinessEntity = {
      ...current,
      saasState: {
        ...saas,
        activeSprints: saas.activeSprints.filter((s) => s.id !== sprintId),
      },
    };
    return {
      ok: false,
      reason: 'invalid_action',
      state: {
        ...state,
        businesses: state.businesses.map((b) => (b.id === businessId ? cleaned : b)),
      },
    };
  }

  const nextSaas = applySprintPerk(
    {
      ...saas,
      activeSprints: saas.activeSprints.filter((s) => s.id !== sprintId),
    },
    ticket,
  );
  const updated: BusinessEntity = {
    ...current,
    saasState: nextSaas,
  };

  return {
    ok: true,
    business: updated,
    state: {
      ...state,
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function signSaasB2bContract(
  state: GameState,
  businessId: string,
  contractId: SaasB2bContractId,
  nowMs: TimestampMs,
): EngineResult<{ readonly contract: SaasActiveContract; readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const spec = findSaasB2bContractSpec(contractId);
  if (!spec) {
    return { ok: false, reason: 'item_not_found', state };
  }
  const saas = current.saasState;
  const liveContracts = saas.b2bContracts.filter((c) => c.endsAtMs > nowMs);
  if (liveContracts.length >= SAAS_STARTUP_CONFIG.MAX_ACTIVE_B2B_CONTRACTS) {
    return { ok: false, reason: 'max_slots_reached', state };
  }
  if (liveContracts.some((c) => c.contractId === contractId)) {
    return { ok: false, reason: 'already_owned', state };
  }
  if (
    saas.productQuality < spec.minQuality ||
    saas.uptimePct < spec.minUptimePct ||
    (spec.requiredModule && !saas.unlockedModules.includes(spec.requiredModule))
  ) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (!gteMoney(state.profile.balance, spec.signingFee)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const [newContractId, nextGameplayRng] = generateDeterministicId(
    getDomainRng(state, 'gameplay'),
    'b2b',
    nowMs,
  );
  const contract: SaasActiveContract = {
    id: newContractId,
    contractId: spec.id,
    hourlyPayout: spec.hourlyPayout,
    startedAtMs: nowMs,
    endsAtMs: nowMs + spec.durationMs,
  };

  const nextBalance = subMoney(state.profile.balance, spec.signingFee);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'saas_action',
    subMoney(ZERO_MONEY, spec.signingFee),
    nextBalance,
    nowMs,
    `${businessId}-${contractId}`,
  );

  const updated: BusinessEntity = {
    ...current,
    saasState: {
      ...saas,
      b2bContracts: [...liveContracts, contract],
    },
  };

  return {
    ok: true,
    contract,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updated : b)),
      ...withDomainRng(state, 'gameplay', nextGameplayRng),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function hireSaasExecutive(
  state: GameState,
  businessId: string,
  role: SaasExecutiveRole,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const spec = SAAS_STARTUP_CONFIG.EXECUTIVES[role];
  const saas = current.saasState;

  if (
    (role === 'cto' && saas.executives.ctoHired) ||
    (role === 'salesDirector' && saas.executives.salesDirectorHired) ||
    (role === 'ceo' && saas.executives.ceoHired)
  ) {
    return { ok: false, reason: 'already_owned', state };
  }
  if (current.level < spec.minLevel) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (!gteMoney(state.profile.balance, spec.hireCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextExecs: SaasExecutivesState = {
    ...saas.executives,
    ctoHired: role === 'cto' ? true : saas.executives.ctoHired,
    salesDirectorHired: role === 'salesDirector' ? true : saas.executives.salesDirectorHired,
    ceoHired: role === 'ceo' ? true : saas.executives.ceoHired,
    ceoBudgetWindowStartMs: role === 'ceo' ? nowMs : saas.executives.ceoBudgetWindowStartMs,
  };

  const nextBalance = subMoney(state.profile.balance, spec.hireCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'saas_action',
    subMoney(ZERO_MONEY, spec.hireCost),
    nextBalance,
    nowMs,
    `${businessId}-exec-${role}`,
  );

  const updated: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    saasState: {
      ...saas,
      executives: nextExecs,
    },
  };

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

export function setSaasCeoStrategy(
  state: GameState,
  businessId: string,
  ceoStrategy: SaasCeoStrategyId,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const updated: BusinessEntity = {
    ...current,
    saasState: {
      ...current.saasState,
      executives: {
        ...current.saasState.executives,
        ceoStrategy,
      },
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

export function setSaasCeoBudgetCap(
  state: GameState,
  businessId: string,
  cap: MoneyString,
): EngineResult<{ readonly business: BusinessEntity }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'saas_startup' || !current.saasState) {
    return { ok: false, reason: 'business_not_found', state };
  }
  const capDec = toDecimal(cap);
  if (!capDec.isFinite() || capDec.isNegative()) {
    return { ok: false, reason: 'invalid_input', state };
  }
  const updated: BusinessEntity = {
    ...current,
    saasState: {
      ...current.saasState,
      executives: {
        ...current.saasState.executives,
        ceoHourlyBudgetCap: toMoneyString(capDec),
      },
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
