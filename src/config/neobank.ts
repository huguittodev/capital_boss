import type { MoneyString } from '@/engine/money';
import type { NeobankCreditTierId, NeobankProductId } from '@/engine/types';

export interface NeobankCreditTierSpec {
  readonly id: NeobankCreditTierId;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly utilizationRatio: number;
  readonly annualDefaultRatePct: number;
  readonly demandScore: number;
  readonly accentColor: string;
}

export interface NeobankProductSpec {
  readonly id: NeobankProductId;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly minCharterLevel: number;
  readonly unlockCost: MoneyString;
  readonly feeRatePct: number;
  readonly depositCapBonusRatio: number;
  readonly repGain: number;
}

export const NEOBANK_CONFIG = {
  OPENING_COST: '300000000.00' as MoneyString,
  INITIAL_CUSTOMER_DEPOSITS: '950000000.00' as MoneyString,
  INITIAL_ACTIVE_LOANS: '1000000000.00' as MoneyString,
  MAX_CHARTER_LEVEL: 20,
  CHARTER_UPGRADE_BASE_COST: '210000000.00' as MoneyString,
  CHARTER_UPGRADE_COST_RATE: '1.46',
  BASE_DEPOSIT_CAP: '1800000000.00' as MoneyString,
  DEPOSIT_CAP_LEVEL_RATE: '1.36',
  MAX_EQUITY_LEVERAGE: 14,
  MIN_LIQUIDITY_RESERVE_RATIO: 0.18,
  DEPOSIT_RATE_OPTIONS: [4.0, 6.0, 7.5, 9.0] as const,
  LOAN_RATE_OPTIONS: [8.5, 10.5, 13.0, 16.0] as const,
  INJECTION_PRESETS: ['50000000.00', '250000000.00', '1000000000.00'] as const,
  BANK_TICK_INTERVAL_MS: 180_000, // 3 min (triggers within 5-min macro cycle windows)
  RISK_OFFICER_UNLOCK_LEVEL: 2,
  RISK_OFFICER_HIRE_COST: '180000000.00' as MoneyString,
  BASE_HOURLY_OVERHEAD: '350000.00' as MoneyString,
  OVERHEAD_LEVEL_RATE: '1.32',
  ANNUAL_HOURS_FACTOR: 12,
  CREDIT_TIERS: [
    {
      id: 'prime',
      nameKey: 'businesses.detail.neobankTiers.prime.name',
      descriptionKey: 'businesses.detail.neobankTiers.prime.desc',
      utilizationRatio: 0.72,
      annualDefaultRatePct: 0.8,
      demandScore: 0.9,
      accentColor: '#059669',
    },
    {
      id: 'balanced',
      nameKey: 'businesses.detail.neobankTiers.balanced.name',
      descriptionKey: 'businesses.detail.neobankTiers.balanced.desc',
      utilizationRatio: 0.8,
      annualDefaultRatePct: 2.1,
      demandScore: 1.0,
      accentColor: '#2563EB',
    },
    {
      id: 'subprime',
      nameKey: 'businesses.detail.neobankTiers.subprime.name',
      descriptionKey: 'businesses.detail.neobankTiers.subprime.desc',
      utilizationRatio: 0.88,
      annualDefaultRatePct: 5.2,
      demandScore: 1.08,
      accentColor: '#D97706',
    },
  ] as readonly NeobankCreditTierSpec[],
  PRODUCTS: [
    {
      id: 'debit_cards',
      nameKey: 'businesses.detail.neobankProducts.debit_cards.name',
      descriptionKey: 'businesses.detail.neobankProducts.debit_cards.desc',
      minCharterLevel: 1,
      unlockCost: '75000000.00',
      feeRatePct: 0.45,
      depositCapBonusRatio: 0.15,
      repGain: 4,
    },
    {
      id: 'business_accounts',
      nameKey: 'businesses.detail.neobankProducts.business_accounts.name',
      descriptionKey: 'businesses.detail.neobankProducts.business_accounts.desc',
      minCharterLevel: 2,
      unlockCost: '320000000.00',
      feeRatePct: 0.65,
      depositCapBonusRatio: 0.25,
      repGain: 6,
    },
    {
      id: 'wealth_cards',
      nameKey: 'businesses.detail.neobankProducts.wealth_cards.name',
      descriptionKey: 'businesses.detail.neobankProducts.wealth_cards.desc',
      minCharterLevel: 3,
      unlockCost: '1400000000.00',
      feeRatePct: 0.85,
      depositCapBonusRatio: 0.35,
      repGain: 8,
    },
    {
      id: 'institutional_desk',
      nameKey: 'businesses.detail.neobankProducts.institutional_desk.name',
      descriptionKey: 'businesses.detail.neobankProducts.institutional_desk.desc',
      minCharterLevel: 4,
      unlockCost: '6500000000.00',
      feeRatePct: 1.15,
      depositCapBonusRatio: 0.5,
      repGain: 10,
    },
  ] as readonly NeobankProductSpec[],
} as const;

export function findNeobankCreditTierSpec(tierId: NeobankCreditTierId): NeobankCreditTierSpec {
  return (
    NEOBANK_CONFIG.CREDIT_TIERS.find((t) => t.id === tierId) ??
    NEOBANK_CONFIG.CREDIT_TIERS[1]!
  );
}

export function findNeobankProductSpec(productId: NeobankProductId): NeobankProductSpec {
  return (
    NEOBANK_CONFIG.PRODUCTS.find((p) => p.id === productId) ??
    NEOBANK_CONFIG.PRODUCTS[0]!
  );
}
