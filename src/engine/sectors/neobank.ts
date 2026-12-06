import {
  NEOBANK_CONFIG,
  findNeobankCreditTierSpec,
  findNeobankProductSpec,
} from '@/config/neobank';

import {
  ZERO_MONEY,
  addMoney,
  gteMoney,
  subMoney,
  toDecimal,
  toMoneyString,
  type MoneyString,
} from '../money';
import { createSequencedTransaction } from '../txHelpers';
import type {
  BusinessEntity,
  EconomicCyclePhase,
  EngineResult,
  GameState,
  NeobankCreditTierId,
  NeobankProductId,
  NeobankState,
  TimestampMs,
  TransactionRecord,
} from '../types';
import type { SectorEngineAdapter } from './types';

export interface NeobankMetrics {
  readonly maxDepositCap: MoneyString;
  readonly customerDeposits: MoneyString;
  readonly bankEquity: MoneyString;
  readonly totalLiabilities: MoneyString;
  readonly activeLoans: MoneyString;
  readonly liquidityReserve: MoneyString;
  readonly reserveRatioPct: number;
  readonly effectiveDefaultRatePct: number;
  readonly productFeeRatePct: number;
  readonly netSpreadPct: number;
  readonly hourlyLoanInterestRevenue: MoneyString;
  readonly hourlyFeeRevenue: MoneyString;
  readonly hourlyDepositInterestExpense: MoneyString;
  readonly hourlyCreditLossProvision: MoneyString;
  readonly hourlyOverhead: MoneyString;
  readonly hourlyRevenue: MoneyString;
  readonly hourlyExpense: MoneyString;
  readonly hourlyNetProfit: MoneyString;
  readonly nextCharterUpgradeCost: MoneyString | null;
}

export function getEffectiveDefaultRatePct(
  neobank: Pick<NeobankState, 'creditRiskTier' | 'loanRatePct'>,
  cyclePhase: EconomicCyclePhase = 'recovery',
): number {
  const tierSpec = findNeobankCreditTierSpec(neobank.creditRiskTier);
  // Higher loan interest rates trigger mild adverse-selection risk above 10.5%
  const rateRiskSurcharge = Math.max(0, neobank.loanRatePct - 10.5) * 0.45;
  const cycleRisk =
    cyclePhase === 'contraction' ? 2.0 : cyclePhase === 'peak' ? -0.2 : 0;
  return Math.max(0.3, Math.round((tierSpec.annualDefaultRatePct + rateRiskSurcharge + cycleRisk) * 100) / 100);
}

export function computeMaxDepositCap(neobank: Pick<NeobankState, 'charterLevel' | 'bankEquity' | 'unlockedProducts'>): MoneyString {
  let productCapBonus = 0;
  for (const prodId of neobank.unlockedProducts) {
    productCapBonus += findNeobankProductSpec(prodId).depositCapBonusRatio;
  }

  const charterCapDec = toDecimal(NEOBANK_CONFIG.BASE_DEPOSIT_CAP)
    .times(toDecimal(NEOBANK_CONFIG.DEPOSIT_CAP_LEVEL_RATE).pow(Math.max(0, neobank.charterLevel - 1)))
    .times(toDecimal(1 + productCapBonus));
  const equityCapDec = toDecimal(neobank.bankEquity).times(NEOBANK_CONFIG.MAX_EQUITY_LEVERAGE);

  return toMoneyString(charterCapDec.lessThan(equityCapDec) ? charterCapDec : equityCapDec);
}

export function rebalanceLoansForLiquidity(
  customerDeposits: MoneyString,
  bankEquity: MoneyString,
  creditRiskTier: NeobankCreditTierId,
): MoneyString {
  const tierSpec = findNeobankCreditTierSpec(creditRiskTier);
  const depositsDec = toDecimal(customerDeposits);
  const poolDec = depositsDec.plus(toDecimal(bankEquity));
  const minReserveDec = depositsDec.times(toDecimal(NEOBANK_CONFIG.MIN_LIQUIDITY_RESERVE_RATIO));
  const maxLoanableDec = poolDec.minus(minReserveDec);
  if (maxLoanableDec.lte(0)) {
    return ZERO_MONEY;
  }
  const desiredLoansDec = poolDec.times(toDecimal(tierSpec.utilizationRatio));
  return toMoneyString(
    desiredLoansDec.lessThan(maxLoanableDec) ? desiredLoansDec : maxLoanableDec,
  );
}

export function getNeobankMetrics(
  neobank: NeobankState,
  cyclePhase: EconomicCyclePhase = 'recovery',
): NeobankMetrics {
  const depositsDec = toDecimal(neobank.customerDeposits);
  const equityDec = toDecimal(neobank.bankEquity);
  const totalPoolDec = depositsDec.plus(equityDec);
  const loansDec = toDecimal(neobank.activeLoans);
  const clampedLoansDec = loansDec.greaterThan(totalPoolDec) ? totalPoolDec : loansDec;
  const reserveDec = totalPoolDec.minus(clampedLoansDec);

  const reserveRatioPct = depositsDec.greaterThan(0)
    ? Math.round(reserveDec.dividedBy(depositsDec).times(1000).toNumber()) / 10
    : 100;

  let productFeeRatePct = 0;
  for (const prodId of neobank.unlockedProducts) {
    productFeeRatePct += findNeobankProductSpec(prodId).feeRatePct;
  }

  const effectiveDefaultRatePct = getEffectiveDefaultRatePct(neobank, cyclePhase);
  const netSpreadPct =
    Math.round((neobank.loanRatePct - neobank.depositRatePct - effectiveDefaultRatePct) * 100) / 100;

  const annualHours = toDecimal(NEOBANK_CONFIG.ANNUAL_HOURS_FACTOR);
  const loanRevDec = clampedLoansDec
    .times(toDecimal(neobank.loanRatePct).dividedBy(100))
    .dividedBy(annualHours);
  const feeRevDec = depositsDec
    .times(toDecimal(productFeeRatePct).dividedBy(100))
    .dividedBy(annualHours);
  const depositExpDec = depositsDec
    .times(toDecimal(neobank.depositRatePct).dividedBy(100))
    .dividedBy(annualHours);
  const creditLossDec = clampedLoansDec
    .times(toDecimal(effectiveDefaultRatePct).dividedBy(100))
    .dividedBy(annualHours);
  const overheadDec = toDecimal(NEOBANK_CONFIG.BASE_HOURLY_OVERHEAD).times(
    toDecimal(NEOBANK_CONFIG.OVERHEAD_LEVEL_RATE).pow(Math.max(0, neobank.charterLevel - 1)),
  );

  const totalRevDec = loanRevDec.plus(feeRevDec);
  const totalExpDec = depositExpDec.plus(creditLossDec).plus(overheadDec);

  const nextCharterUpgradeCost =
    neobank.charterLevel >= NEOBANK_CONFIG.MAX_CHARTER_LEVEL
      ? null
      : toMoneyString(
          toDecimal(NEOBANK_CONFIG.CHARTER_UPGRADE_BASE_COST).times(
            toDecimal(NEOBANK_CONFIG.CHARTER_UPGRADE_COST_RATE).pow(neobank.charterLevel - 1),
          ),
        );

  return {
    maxDepositCap: computeMaxDepositCap(neobank),
    customerDeposits: neobank.customerDeposits,
    bankEquity: neobank.bankEquity,
    totalLiabilities: neobank.customerDeposits,
    activeLoans: toMoneyString(clampedLoansDec),
    liquidityReserve: toMoneyString(reserveDec),
    reserveRatioPct,
    effectiveDefaultRatePct,
    productFeeRatePct: Math.round(productFeeRatePct * 100) / 100,
    netSpreadPct,
    hourlyLoanInterestRevenue: toMoneyString(loanRevDec),
    hourlyFeeRevenue: toMoneyString(feeRevDec),
    hourlyDepositInterestExpense: toMoneyString(depositExpDec),
    hourlyCreditLossProvision: toMoneyString(creditLossDec),
    hourlyOverhead: toMoneyString(overheadDec),
    hourlyRevenue: toMoneyString(totalRevDec),
    hourlyExpense: toMoneyString(totalExpDec),
    hourlyNetProfit: toMoneyString(totalRevDec.minus(totalExpDec)),
    nextCharterUpgradeCost,
  };
}

export const neobankSectorAdapter: SectorEngineAdapter = {
  buildInitialEntityBase: (businessName, nowMs) => {
    const cost = NEOBANK_CONFIG.OPENING_COST;
    const initialLoans = rebalanceLoansForLiquidity(
      NEOBANK_CONFIG.INITIAL_CUSTOMER_DEPOSITS,
      cost,
      'balanced',
    );
    return {
      cost,
      base: {
        name: businessName,
        sectorId: 'neobank',
        level: 1,
        employees: 32,
        initialCapital: cost,
        baseHourlyRevenue: ZERO_MONEY,
        baseHourlyExpense: NEOBANK_CONFIG.BASE_HOURLY_OVERHEAD,
        reputation: 58,
        marketShare: 0.03,
        debt: ZERO_MONEY,
        valuation: cost, // Strictly bank equity — never includes customer deposit liabilities!
        strategy: 'balanced',
        neobankState: {
          charterLevel: 1,
          reputation: 58,
          bankEquity: cost,
          customerDeposits: NEOBANK_CONFIG.INITIAL_CUSTOMER_DEPOSITS,
          activeLoans: initialLoans,
          depositRatePct: 6.0,
          loanRatePct: 10.5,
          creditRiskTier: 'balanced',
          unlockedProducts: [],
          riskOfficerHired: false,
          riskOfficerAutoShield: true,
          lastBankTickAtMs: nowMs,
        },
        createdAtMs: nowMs,
      },
    };
  },
  getUpgradeCost: (business) =>
    business.neobankState ? getNeobankMetrics(business.neobankState).nextCharterUpgradeCost : null,
  simulateNextUpgrade: (business) => {
    if (!business.neobankState) return business;
    const nextCharter = Math.min(
      NEOBANK_CONFIG.MAX_CHARTER_LEVEL,
      business.neobankState.charterLevel + 1,
    );
    return {
      ...business,
      level: nextCharter,
      employees: business.employees + 22,
      reputation: Math.min(100, business.reputation + 3),
      neobankState: {
        ...business.neobankState,
        charterLevel: nextCharter,
        reputation: Math.min(100, business.neobankState.reputation + 3),
      },
    };
  },
  applyUpgrade: (business, upgradeCost) => {
    if (!business.neobankState) return business;
    const eqBoost = toMoneyString(toDecimal(upgradeCost).times('0.85'));
    const next = neobankSectorAdapter.simulateNextUpgrade(business);
    return {
      ...next,
      valuation: addMoney(business.valuation, eqBoost),
      neobankState: {
        ...next.neobankState!,
        bankEquity: addMoney(business.neobankState.bankEquity, eqBoost),
      },
    };
  },
  resolveRawBaseline: (business) => {
    if (!business.neobankState) {
      return {
        rawRevenue: toDecimal(business.baseHourlyRevenue),
        rawExpense: toDecimal(business.baseHourlyExpense),
      };
    }
    const metrics = getNeobankMetrics(business.neobankState);
    return {
      rawRevenue: toDecimal(metrics.hourlyRevenue),
      rawExpense: toDecimal(metrics.hourlyExpense),
    };
  },
};

export function setNeobankRates(
  state: GameState,
  businessId: string,
  depositRatePct: number,
  loanRatePct: number,
): EngineResult<{ readonly neobankState: NeobankState }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'neobank' || !current.neobankState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const allowedDeposits: readonly number[] = NEOBANK_CONFIG.DEPOSIT_RATE_OPTIONS;
  const allowedLoans: readonly number[] = NEOBANK_CONFIG.LOAN_RATE_OPTIONS;
  if (!allowedDeposits.includes(depositRatePct) || !allowedLoans.includes(loanRatePct)) {
    return { ok: false, reason: 'invalid_input', state };
  }

  const nextBank: NeobankState = {
    ...current.neobankState,
    depositRatePct,
    loanRatePct,
  };

  return {
    ok: true,
    neobankState: nextBank,
    state: {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId ? { ...b, neobankState: nextBank } : b,
      ),
    },
  };
}

export function setNeobankCreditTier(
  state: GameState,
  businessId: string,
  creditRiskTier: NeobankCreditTierId,
): EngineResult<{ readonly neobankState: NeobankState }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'neobank' || !current.neobankState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const nb = current.neobankState;
  const nextLoans = rebalanceLoansForLiquidity(
    nb.customerDeposits,
    nb.bankEquity,
    creditRiskTier,
  );
  const nextBank: NeobankState = {
    ...nb,
    creditRiskTier,
    activeLoans: nextLoans,
  };

  return {
    ok: true,
    neobankState: nextBank,
    state: {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId ? { ...b, neobankState: nextBank } : b,
      ),
    },
  };
}

export function unlockNeobankProduct(
  state: GameState,
  businessId: string,
  productId: NeobankProductId,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'neobank' || !current.neobankState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const nb = current.neobankState;
  if (nb.unlockedProducts.includes(productId)) {
    return { ok: false, reason: 'already_owned', state };
  }

  const spec = findNeobankProductSpec(productId);
  if (nb.charterLevel < spec.minCharterLevel) {
    return { ok: false, reason: 'requirement_not_met', state };
  }
  if (!gteMoney(state.profile.balance, spec.unlockCost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, spec.unlockCost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'neobank_action',
    subMoney(ZERO_MONEY, spec.unlockCost),
    nextBalance,
    nowMs,
    `${businessId}-prod-${productId}`,
  );

  const valBoost = toMoneyString(toDecimal(spec.unlockCost).times('0.75'));
  const nextRep = Math.min(100, nb.reputation + spec.repGain);
  const updatedBusiness: BusinessEntity = {
    ...current,
    reputation: nextRep,
    valuation: addMoney(current.valuation, valBoost),
    neobankState: {
      ...nb,
      reputation: nextRep,
      unlockedProducts: [...nb.unlockedProducts, productId],
    },
  };

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function injectNeobankCapital(
  state: GameState,
  businessId: string,
  amount: MoneyString,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'neobank' || !current.neobankState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const amtDec = toDecimal(amount);
  if (!amtDec.isFinite() || amtDec.lte(0)) {
    return { ok: false, reason: 'invalid_input', state };
  }
  if (!gteMoney(state.profile.balance, amount)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const cleanAmount = toMoneyString(amtDec);
  const nextBalance = subMoney(state.profile.balance, cleanAmount);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'neobank_action',
    subMoney(ZERO_MONEY, cleanAmount),
    nextBalance,
    nowMs,
    `${businessId}-equity`,
  );

  const nb = current.neobankState;
  const nextEquity = addMoney(nb.bankEquity, cleanAmount);
  // Zero net-worth inflation exploit: business valuation grows by 0.85 of injected capital
  const valGain = toMoneyString(amtDec.times('0.85'));
  const nextLoans = rebalanceLoansForLiquidity(
    nb.customerDeposits,
    nextEquity,
    nb.creditRiskTier,
  );

  const updatedBusiness: BusinessEntity = {
    ...current,
    valuation: addMoney(current.valuation, valGain),
    reputation: Math.min(100, nb.reputation + 2),
    neobankState: {
      ...nb,
      bankEquity: nextEquity,
      activeLoans: nextLoans,
      reputation: Math.min(100, nb.reputation + 2),
    },
  };

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function hireNeobankRiskOfficer(
  state: GameState,
  businessId: string,
  nowMs: TimestampMs,
): EngineResult<{ readonly transaction: TransactionRecord }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'neobank' || !current.neobankState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const nb = current.neobankState;
  if (nb.riskOfficerHired) {
    return { ok: false, reason: 'already_owned', state };
  }
  if (nb.charterLevel < NEOBANK_CONFIG.RISK_OFFICER_UNLOCK_LEVEL) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const cost = NEOBANK_CONFIG.RISK_OFFICER_HIRE_COST;
  if (!gteMoney(state.profile.balance, cost)) {
    return { ok: false, reason: 'insufficient_funds', state };
  }

  const nextBalance = subMoney(state.profile.balance, cost);
  const [transaction, nextTxSeq] = createSequencedTransaction(
    state.profile.nextTxSeq,
    'neobank_action',
    subMoney(ZERO_MONEY, cost),
    nextBalance,
    nowMs,
    `${businessId}-cro`,
  );

  const updatedBusiness: BusinessEntity = {
    ...current,
    employees: current.employees + 1,
    neobankState: {
      ...nb,
      riskOfficerHired: true,
      riskOfficerAutoShield: true,
    },
  };

  return {
    ok: true,
    transaction,
    state: {
      ...state,
      profile: { ...state.profile, balance: nextBalance, nextTxSeq },
      businesses: state.businesses.map((b) => (b.id === businessId ? updatedBusiness : b)),
      lastTickAtMs: Math.max(state.lastTickAtMs, nowMs),
    },
  };
}

export function toggleNeobankRiskShield(
  state: GameState,
  businessId: string,
  enabled: boolean,
): EngineResult<{ readonly neobankState: NeobankState }> {
  const current = state.businesses.find((b) => b.id === businessId);
  if (!current || current.sectorId !== 'neobank' || !current.neobankState) {
    return { ok: false, reason: 'business_not_found', state };
  }

  const nb = current.neobankState;
  if (!nb.riskOfficerHired) {
    return { ok: false, reason: 'requirement_not_met', state };
  }

  const nextBank: NeobankState = {
    ...nb,
    riskOfficerAutoShield: enabled,
  };

  return {
    ok: true,
    neobankState: nextBank,
    state: {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId ? { ...b, neobankState: nextBank } : b,
      ),
    },
  };
}

export function getNextNeobankBoundaryMs(
  neobank: NeobankState,
  curMs: TimestampMs,
  endMs: TimestampMs,
): TimestampMs | null {
  const nextTick = neobank.lastBankTickAtMs + NEOBANK_CONFIG.BANK_TICK_INTERVAL_MS;
  if (nextTick <= endMs) {
    return Math.max(curMs, nextTick);
  }
  return null;
}

export function stepNeobankAtBoundary(
  ctx: {
    readonly business: BusinessEntity;
    readonly cyclePhase: EconomicCyclePhase;
  },
  atMs: TimestampMs,
): {
  readonly business: BusinessEntity;
  readonly changed: boolean;
} {
  const { business, cyclePhase } = ctx;
  const nb = business.neobankState;
  if (!nb || atMs < nb.lastBankTickAtMs + NEOBANK_CONFIG.BANK_TICK_INTERVAL_MS) {
    return { business, changed: false };
  }

  let nextTier = nb.creditRiskTier;
  if (
    nb.riskOfficerHired &&
    nb.riskOfficerAutoShield &&
    cyclePhase === 'contraction' &&
    nextTier === 'subprime'
  ) {
    nextTier = 'balanced';
  }

  const maxCapDec = toDecimal(computeMaxDepositCap(nb));
  const rateFactor = 0.55 + Math.max(0, (nb.depositRatePct - 4.0) / 5.0) * 0.35; // 0.55..0.90
  const repFactor = 0.8 + (Math.max(0, Math.min(100, nb.reputation)) / 100) * 0.2;
  const cycleMult =
    cyclePhase === 'expansion' || cyclePhase === 'peak'
      ? 1.0
      : cyclePhase === 'contraction'
        ? 0.82
        : 0.92;

  const targetFactor = Math.min(1.0, rateFactor * repFactor * cycleMult);
  const targetDepositsDec = maxCapDec.times(toDecimal(targetFactor));
  const currentDepositsDec = toDecimal(nb.customerDeposits);
  const nextDepositsDec = currentDepositsDec.plus(
    targetDepositsDec.minus(currentDepositsDec).times('0.05'),
  );
  const nextDeposits = toMoneyString(nextDepositsDec.greaterThan(0) ? nextDepositsDec : toDecimal(0));

  const nextLoans = rebalanceLoansForLiquidity(nextDeposits, nb.bankEquity, nextTier);

  const nextBank: NeobankState = {
    ...nb,
    creditRiskTier: nextTier,
    customerDeposits: nextDeposits,
    activeLoans: nextLoans,
    lastBankTickAtMs: atMs,
  };

  return {
    business: {
      ...business,
      neobankState: nextBank,
    },
    changed: true,
  };
}
