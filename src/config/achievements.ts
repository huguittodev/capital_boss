import type { AchievementCategoryId, BankCardId } from '@/engine/types';

export interface AchievementSpec {
  readonly id: string;
  readonly category: AchievementCategoryId;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly target: number;
  readonly rewardCardId?: BankCardId;
  readonly playGamesEnvKey: string;
}

export const ACHIEVEMENTS_CATALOG: readonly AchievementSpec[] = [
  // Empire progression
  {
    id: 'first_business',
    category: 'empire',
    titleKey: 'achievements.items.first_business.title',
    descriptionKey: 'achievements.items.first_business.description',
    target: 1,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_FIRST_BUSINESS',
  },
  {
    id: 'rank_investor',
    category: 'empire',
    titleKey: 'achievements.items.rank_investor.title',
    descriptionKey: 'achievements.items.rank_investor.description',
    target: 1,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_RANK_INVESTOR',
  },
  {
    id: 'rank_tycoon',
    category: 'empire',
    titleKey: 'achievements.items.rank_tycoon.title',
    descriptionKey: 'achievements.items.rank_tycoon.description',
    target: 1,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_RANK_TYCOON',
  },
  {
    id: 'rank_capital_boss',
    category: 'empire',
    titleKey: 'achievements.items.rank_capital_boss.title',
    descriptionKey: 'achievements.items.rank_capital_boss.description',
    target: 1,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_RANK_CAPITAL_BOSS',
  },

  // Businesses & Conglomerates
  {
    id: 'diversified_portfolio',
    category: 'businesses',
    titleKey: 'achievements.items.diversified_portfolio.title',
    descriptionKey: 'achievements.items.diversified_portfolio.description',
    target: 5,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_DIVERSIFIED_PORTFOLIO',
  },
  {
    id: 'holding_architect',
    category: 'businesses',
    titleKey: 'achievements.items.holding_architect.title',
    descriptionKey: 'achievements.items.holding_architect.description',
    target: 1,
    rewardCardId: 'royal_amethyst',
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_HOLDING_ARCHITECT',
  },
  {
    id: 'ecosystem_builder',
    category: 'businesses',
    titleKey: 'achievements.items.ecosystem_builder.title',
    descriptionKey: 'achievements.items.ecosystem_builder.description',
    target: 2,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_ECOSYSTEM_BUILDER',
  },
  {
    id: 'auction_master',
    category: 'businesses',
    titleKey: 'achievements.items.auction_master.title',
    descriptionKey: 'achievements.items.auction_master.description',
    target: 3,
    rewardCardId: 'gilded_gavel',
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_AUCTION_MASTER',
  },
  {
    id: 'esports_champion',
    category: 'businesses',
    titleKey: 'achievements.items.esports_champion.title',
    descriptionKey: 'achievements.items.esports_champion.description',
    target: 1,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_ESPORTS_CHAMPION',
  },

  // Financial Markets
  {
    id: 'first_investor',
    category: 'markets',
    titleKey: 'achievements.items.first_investor.title',
    descriptionKey: 'achievements.items.first_investor.description',
    target: 1,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_FIRST_INVESTOR',
  },
  {
    id: 'stock_monopolist',
    category: 'markets',
    titleKey: 'achievements.items.stock_monopolist.title',
    descriptionKey: 'achievements.items.stock_monopolist.description',
    target: 1,
    rewardCardId: 'obsidian_apex',
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_STOCK_MONOPOLIST',
  },
  {
    id: 'real_estate_mogul',
    category: 'markets',
    titleKey: 'achievements.items.real_estate_mogul.title',
    descriptionKey: 'achievements.items.real_estate_mogul.description',
    target: 3,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_REAL_ESTATE_MOGUL',
  },

  // Residence, Vault & Collections
  {
    id: 'first_estate',
    category: 'luxury',
    titleKey: 'achievements.items.first_estate.title',
    descriptionKey: 'achievements.items.first_estate.description',
    target: 1,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_FIRST_ESTATE',
  },
  {
    id: 'vault_titan',
    category: 'luxury',
    titleKey: 'achievements.items.vault_titan.title',
    descriptionKey: 'achievements.items.vault_titan.description',
    target: 30,
    rewardCardId: 'bullion_noir',
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_VAULT_TITAN',
  },
  {
    id: 'collector_elite',
    category: 'luxury',
    titleKey: 'achievements.items.collector_elite.title',
    descriptionKey: 'achievements.items.collector_elite.description',
    target: 4,
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_COLLECTOR_ELITE',
  },

  // Executive Mastery
  {
    id: 'crisis_proof',
    category: 'mastery',
    titleKey: 'achievements.items.crisis_proof.title',
    descriptionKey: 'achievements.items.crisis_proof.description',
    target: 3,
    rewardCardId: 'crimson_executive',
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_CRISIS_PROOF',
  },
  {
    id: 'daily_streak_7',
    category: 'mastery',
    titleKey: 'achievements.items.daily_streak_7.title',
    descriptionKey: 'achievements.items.daily_streak_7.description',
    target: 7,
    rewardCardId: 'aurora_obsidian',
    playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_DAILY_STREAK_7',
  },
];

export function findAchievementSpec(id: string): AchievementSpec | undefined {
  return ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
}
