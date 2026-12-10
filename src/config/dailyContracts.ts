import type { MoneyString } from '@/engine/money';
import type { DailyContractDifficulty, DailyContractMetricId } from '@/engine/types';

export type DailyContractEligibility =
  | 'always'
  | 'can_open_or_upgrade_business'
  | 'can_invest'
  | 'has_available_sector_project'
  | 'has_active_auction_house'
  | 'has_pending_crisis';

export interface DailyContractTemplateSpec {
  readonly id: string;
  readonly difficulty: DailyContractDifficulty;
  readonly metric: DailyContractMetricId;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly targetValue: number;
  readonly minStageNetWorth?: MoneyString;
  readonly fallbackOnlyAtOrAboveNetWorth?: MoneyString;
  readonly eligibility: DailyContractEligibility;
}

export const DAILY_CONTRACTS_CONFIG = {
  CONTRACTS_PER_DAY: 3,
  STREAK_CAP_DAYS: 7,
  DIFFICULTY_ORDER: ['easy', 'medium', 'hard'] as readonly DailyContractDifficulty[],
  /**
   * Candidate net-worth scaling multipliers (validated via full-ladder simulation):
   * EASY = 0.10%, MEDIUM = 0.20%, HARD = 0.30% -> 0.60% combined before streak bonus.
   */
  DIFFICULTY_NET_WORTH_MULTIPLIERS: {
    easy: '0.0010',
    medium: '0.0020',
    hard: '0.0030',
  } as Readonly<Record<DailyContractDifficulty, string>>,
  /**
   * Minimum cash floors keeping Day 1 contracts meaningful (~24% of $3,500 Coffee Shop)
   * without letting contracts skip early clicker/business progression.
   */
  DIFFICULTY_MIN_REWARDS: {
    easy: '150.00',
    medium: '250.00',
    hard: '400.00',
  } as Readonly<Record<DailyContractDifficulty, MoneyString>>,
  /**
   * Incremental streak bonus applied to the sum of the 3 daily contracts:
   * Day 1 (+5.0%) -> Day 7 (+20.0%, bringing total daily cap to 0.72% of net worth).
   */
  STREAK_BONUS_RATIOS: [
    '0.05',
    '0.075',
    '0.10',
    '0.125',
    '0.15',
    '0.175',
    '0.20',
  ] as readonly string[],
  /** Dynamic cash_earned target multipliers against reference hourly net profit. */
  CASH_TARGET_HOURLY_MULTIPLIERS: {
    easy: '0.25',
    medium: '0.75',
    hard: '1.50',
  } as Readonly<Record<DailyContractDifficulty, string>>,
  /** Fallback cash_earned target multipliers vs base tap reward when hourly profit is $0. */
  CASH_TARGET_TAP_MULTIPLIERS: {
    easy: 100,
    medium: 220,
    hard: 400,
  } as Readonly<Record<DailyContractDifficulty, number>>,
  /** Minimum dollar goal for cash_earned contracts. */
  CASH_TARGET_MIN_DOLLARS: {
    easy: '120.00',
    medium: '350.00',
    hard: '750.00',
  } as Readonly<Record<DailyContractDifficulty, MoneyString>>,
  /** Minimum qualifying investment spend to prevent $0.01 dust exploit trades. */
  MIN_INVESTMENT_TRADE_USD: '10.00' as MoneyString,
  MIN_LIQUIDITY_FOR_INVESTMENT_CONTRACT: '100.00' as MoneyString,
  MIN_NET_WORTH_FOR_INVESTMENT_CONTRACT: '1000.00' as MoneyString,
} as const;

export const DAILY_CONTRACT_TEMPLATES: readonly DailyContractTemplateSpec[] = [
  // EASY TIER (0.10% NW, min $150)
  {
    id: 'tap_sprint',
    difficulty: 'easy',
    metric: 'taps_performed',
    titleKey: 'contracts.templates.tap_sprint.title',
    descriptionKey: 'contracts.templates.tap_sprint.description',
    targetValue: 60,
    eligibility: 'always',
  },
  {
    id: 'cash_surge_early',
    difficulty: 'easy',
    metric: 'cash_earned',
    titleKey: 'contracts.templates.cash_surge_early.title',
    descriptionKey: 'contracts.templates.cash_surge_early.description',
    targetValue: 120,
    eligibility: 'always',
  },
  {
    id: 'market_accumulation',
    difficulty: 'easy',
    metric: 'investments_bought',
    titleKey: 'contracts.templates.market_accumulation.title',
    descriptionKey: 'contracts.templates.market_accumulation.description',
    targetValue: 1,
    minStageNetWorth: '1000.00',
    eligibility: 'can_invest',
  },

  // MEDIUM TIER (0.20% NW, min $250)
  {
    id: 'tap_endurance',
    difficulty: 'medium',
    metric: 'taps_performed',
    titleKey: 'contracts.templates.tap_endurance.title',
    descriptionKey: 'contracts.templates.tap_endurance.description',
    targetValue: 160,
    fallbackOnlyAtOrAboveNetWorth: '1000000.00',
    eligibility: 'always',
  },
  {
    id: 'cash_flow_medium',
    difficulty: 'medium',
    metric: 'cash_earned',
    titleKey: 'contracts.templates.cash_flow_medium.title',
    descriptionKey: 'contracts.templates.cash_flow_medium.description',
    targetValue: 350,
    eligibility: 'always',
  },
  {
    id: 'portfolio_expansion',
    difficulty: 'medium',
    metric: 'business_opened_or_upgraded',
    titleKey: 'contracts.templates.portfolio_expansion.title',
    descriptionKey: 'contracts.templates.portfolio_expansion.description',
    targetValue: 1,
    eligibility: 'can_open_or_upgrade_business',
  },
  {
    id: 'sector_innovation',
    difficulty: 'medium',
    metric: 'sector_projects_launched',
    titleKey: 'contracts.templates.sector_innovation.title',
    descriptionKey: 'contracts.templates.sector_innovation.description',
    targetValue: 1,
    minStageNetWorth: '50000.00',
    eligibility: 'has_available_sector_project',
  },

  // HARD TIER (0.30% NW, min $400)
  {
    id: 'tap_focus_hard',
    difficulty: 'hard',
    metric: 'taps_performed',
    titleKey: 'contracts.templates.tap_focus_hard.title',
    descriptionKey: 'contracts.templates.tap_focus_hard.description',
    targetValue: 320,
    fallbackOnlyAtOrAboveNetWorth: '1000000.00',
    eligibility: 'always',
  },
  {
    id: 'cash_flow_hard',
    difficulty: 'hard',
    metric: 'cash_earned',
    titleKey: 'contracts.templates.cash_flow_hard.title',
    descriptionKey: 'contracts.templates.cash_flow_hard.description',
    targetValue: 750,
    eligibility: 'always',
  },
  {
    id: 'market_portfolio_hard',
    difficulty: 'hard',
    metric: 'investments_bought',
    titleKey: 'contracts.templates.market_portfolio_hard.title',
    descriptionKey: 'contracts.templates.market_portfolio_hard.description',
    targetValue: 3,
    minStageNetWorth: '100000.00',
    eligibility: 'can_invest',
  },
  {
    id: 'portfolio_expansion_hard',
    difficulty: 'hard',
    metric: 'business_opened_or_upgraded',
    titleKey: 'contracts.templates.portfolio_expansion_hard.title',
    descriptionKey: 'contracts.templates.portfolio_expansion_hard.description',
    targetValue: 2,
    minStageNetWorth: '250000.00',
    eligibility: 'can_open_or_upgrade_business',
  },
  {
    id: 'auction_flip',
    difficulty: 'hard',
    metric: 'auctions_sold',
    titleKey: 'contracts.templates.auction_flip.title',
    descriptionKey: 'contracts.templates.auction_flip.description',
    targetValue: 1,
    minStageNetWorth: '15000.00',
    eligibility: 'has_active_auction_house',
  },
  {
    id: 'boardroom_crisis',
    difficulty: 'hard',
    metric: 'crisis_resolved',
    titleKey: 'contracts.templates.boardroom_crisis.title',
    descriptionKey: 'contracts.templates.boardroom_crisis.description',
    targetValue: 1,
    minStageNetWorth: '10000.00',
    eligibility: 'has_pending_crisis',
  },
];
