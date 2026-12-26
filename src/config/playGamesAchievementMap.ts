import type { PlayGamesAchievementType } from '@/config/playGamesTypes';

export interface PlayGamesAchievementMapEntry {
  readonly localId: string;
  readonly playGamesEnvKey: string;
  readonly remoteId: string | null;
  readonly type: PlayGamesAchievementType;
  readonly maxSteps: number | null;
  readonly hidden: boolean;
  readonly xp: number;
}

/**
 * Auto-generated public Play Games Services achievement mapping (Phase 1.2).
 * Never fabricate `CgkI...` IDs here; populate strictly via Google Play Console export:
 *   node scripts/play-games/importPlayGamesResources.js <path-to-games-ids.xml>
 */
export const PLAY_GAMES_ACHIEVEMENT_MAP: Readonly<Record<string, PlayGamesAchievementMapEntry>> = {
  net_worth_1k: { localId: 'net_worth_1k', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_NET_WORTH_1K', remoteId: 'CgkIqIrr3JwEEAIQQw', type: 'standard', maxSteps: null, hidden: false, xp: 5 },
  net_worth_10k: { localId: 'net_worth_10k', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_NET_WORTH_10K', remoteId: 'CgkIqIrr3JwEEAIQBA', type: 'standard', maxSteps: null, hidden: false, xp: 5 },
  net_worth_100k: { localId: 'net_worth_100k', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_NET_WORTH_100K', remoteId: 'CgkIqIrr3JwEEAIQGQ', type: 'standard', maxSteps: null, hidden: false, xp: 10 },
  net_worth_1m: { localId: 'net_worth_1m', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_NET_WORTH_1M', remoteId: 'CgkIqIrr3JwEEAIQOA', type: 'standard', maxSteps: null, hidden: false, xp: 10 },
  rank_investor: { localId: 'rank_investor', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_RANK_INVESTOR', remoteId: 'CgkIqIrr3JwEEAIQLA', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  net_worth_100m: { localId: 'net_worth_100m', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_NET_WORTH_100M', remoteId: 'CgkIqIrr3JwEEAIQQg', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  net_worth_1b: { localId: 'net_worth_1b', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_NET_WORTH_1B', remoteId: 'CgkIqIrr3JwEEAIQLw', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  rank_tycoon: { localId: 'rank_tycoon', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_RANK_TYCOON', remoteId: 'CgkIqIrr3JwEEAIQHg', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  net_worth_10b: { localId: 'net_worth_10b', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_NET_WORTH_10B', remoteId: 'CgkIqIrr3JwEEAIQJg', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  net_worth_100b: { localId: 'net_worth_100b', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_NET_WORTH_100B', remoteId: 'CgkIqIrr3JwEEAIQGw', type: 'standard', maxSteps: null, hidden: false, xp: 40 },
  rank_capital_boss: { localId: 'rank_capital_boss', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_RANK_CAPITAL_BOSS', remoteId: 'CgkIqIrr3JwEEAIQHA', type: 'standard', maxSteps: null, hidden: false, xp: 40 },
  net_worth_1t: { localId: 'net_worth_1t', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_NET_WORTH_1T', remoteId: 'CgkIqIrr3JwEEAIQAw', type: 'standard', maxSteps: null, hidden: false, xp: 50 },
  first_business: { localId: 'first_business', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_FIRST_BUSINESS', remoteId: 'CgkIqIrr3JwEEAIQJA', type: 'standard', maxSteps: null, hidden: false, xp: 5 },
  business_portfolio_5: { localId: 'business_portfolio_5', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_BUSINESS_PORTFOLIO_5', remoteId: 'CgkIqIrr3JwEEAIQFA', type: 'standard', maxSteps: null, hidden: false, xp: 10 },
  corporate_emperor_15: { localId: 'corporate_emperor_15', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_CORPORATE_EMPEROR_15', remoteId: 'CgkIqIrr3JwEEAIQJw', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  diversified_portfolio: { localId: 'diversified_portfolio', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_DIVERSIFIED_PORTFOLIO', remoteId: 'CgkIqIrr3JwEEAIQKw', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  diversified_empire_all: { localId: 'diversified_empire_all', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_DIVERSIFIED_EMPIRE_ALL', remoteId: 'CgkIqIrr3JwEEAIQEQ', type: 'standard', maxSteps: null, hidden: false, xp: 40 },
  business_perfection: { localId: 'business_perfection', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_BUSINESS_PERFECTION', remoteId: 'CgkIqIrr3JwEEAIQAQ', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  holding_architect: { localId: 'holding_architect', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_HOLDING_ARCHITECT', remoteId: 'CgkIqIrr3JwEEAIQMQ', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  ecosystem_builder: { localId: 'ecosystem_builder', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_ECOSYSTEM_BUILDER', remoteId: 'CgkIqIrr3JwEEAIQFg', type: 'standard', maxSteps: null, hidden: false, xp: 10 },
  everything_connected: { localId: 'everything_connected', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_EVERYTHING_CONNECTED', remoteId: 'CgkIqIrr3JwEEAIQBw', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  first_investor: { localId: 'first_investor', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_FIRST_INVESTOR', remoteId: 'CgkIqIrr3JwEEAIQNA', type: 'standard', maxSteps: null, hidden: false, xp: 5 },
  shareholder_5: { localId: 'shareholder_5', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_SHAREHOLDER_5', remoteId: 'CgkIqIrr3JwEEAIQOw', type: 'standard', maxSteps: null, hidden: false, xp: 10 },
  stock_monopolist: { localId: 'stock_monopolist', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_STOCK_MONOPOLIST', remoteId: 'CgkIqIrr3JwEEAIQCA', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  intelligent_investor: { localId: 'intelligent_investor', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_INTELLIGENT_INVESTOR', remoteId: 'CgkIqIrr3JwEEAIQDQ', type: 'standard', maxSteps: null, hidden: false, xp: 10 },
  market_wolf_1m: { localId: 'market_wolf_1m', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_MARKET_WOLF_1M', remoteId: 'CgkIqIrr3JwEEAIQMw', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  wall_street_master_100m: { localId: 'wall_street_master_100m', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_WALL_STREET_MASTER_100M', remoteId: 'CgkIqIrr3JwEEAIQIg', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  digital_revolution: { localId: 'digital_revolution', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_DIGITAL_REVOLUTION', remoteId: 'CgkIqIrr3JwEEAIQLQ', type: 'standard', maxSteps: null, hidden: false, xp: 5 },
  real_estate_mogul: { localId: 'real_estate_mogul', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_REAL_ESTATE_MOGUL', remoteId: 'CgkIqIrr3JwEEAIQKA', type: 'standard', maxSteps: null, hidden: false, xp: 10 },
  real_estate_king_10: { localId: 'real_estate_king_10', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_REAL_ESTATE_KING_10', remoteId: 'CgkIqIrr3JwEEAIQLg', type: 'standard', maxSteps: null, hidden: false, xp: 40 },
  diversified_investor: { localId: 'diversified_investor', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_DIVERSIFIED_INVESTOR', remoteId: 'CgkIqIrr3JwEEAIQDw', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  coffee_empire: { localId: 'coffee_empire', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_COFFEE_EMPIRE', remoteId: 'CgkIqIrr3JwEEAIQGg', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  gaming_legend: { localId: 'gaming_legend', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_GAMING_LEGEND', remoteId: 'CgkIqIrr3JwEEAIQJQ', type: 'incremental', maxSteps: 10, hidden: false, xp: 20 },
  software_giant: { localId: 'software_giant', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_SOFTWARE_GIANT', remoteId: 'CgkIqIrr3JwEEAIQCg', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  future_mobility: { localId: 'future_mobility', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_FUTURE_MOBILITY', remoteId: 'CgkIqIrr3JwEEAIQOg', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  esports_champion: { localId: 'esports_champion', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_ESPORTS_CHAMPION', remoteId: 'CgkIqIrr3JwEEAIQIQ', type: 'standard', maxSteps: null, hidden: false, xp: 10 },
  esports_king_10: { localId: 'esports_king_10', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_ESPORTS_KING_10', remoteId: 'CgkIqIrr3JwEEAIQRQ', type: 'incremental', maxSteps: 10, hidden: false, xp: 20 },
  auction_master: { localId: 'auction_master', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_AUCTION_MASTER', remoteId: 'CgkIqIrr3JwEEAIQCQ', type: 'incremental', maxSteps: 3, hidden: false, xp: 15 },
  collectors_eye_10: { localId: 'collectors_eye_10', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_COLLECTORS_EYE_10', remoteId: 'CgkIqIrr3JwEEAIQKg', type: 'incremental', maxSteps: 10, hidden: false, xp: 20 },
  master_of_skies: { localId: 'master_of_skies', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_MASTER_OF_SKIES', remoteId: 'CgkIqIrr3JwEEAIQNQ', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  elite_banker: { localId: 'elite_banker', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_ELITE_BANKER', remoteId: 'CgkIqIrr3JwEEAIQDA', type: 'standard', maxSteps: null, hidden: false, xp: 40 },
  city_builder_10: { localId: 'city_builder_10', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_CITY_BUILDER_10', remoteId: 'CgkIqIrr3JwEEAIQPA', type: 'incremental', maxSteps: 10, hidden: false, xp: 20 },
  fashion_icon_10: { localId: 'fashion_icon_10', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_FASHION_ICON_10', remoteId: 'CgkIqIrr3JwEEAIQPQ', type: 'incremental', maxSteps: 10, hidden: false, xp: 20 },
  ai_pioneer: { localId: 'ai_pioneer', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_AI_PIONEER', remoteId: 'CgkIqIrr3JwEEAIQEg', type: 'standard', maxSteps: null, hidden: false, xp: 40 },
  crisis_proof: { localId: 'crisis_proof', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_CRISIS_PROOF', remoteId: 'CgkIqIrr3JwEEAIQBQ', type: 'incremental', maxSteps: 3, hidden: false, xp: 15 },
  first_car: { localId: 'first_car', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_FIRST_CAR', remoteId: 'CgkIqIrr3JwEEAIQNw', type: 'standard', maxSteps: null, hidden: false, xp: 5 },
  dream_garage_10: { localId: 'dream_garage_10', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_DREAM_GARAGE_10', remoteId: 'CgkIqIrr3JwEEAIQPw', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  master_of_seas: { localId: 'master_of_seas', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_MASTER_OF_SEAS', remoteId: 'CgkIqIrr3JwEEAIQQQ', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  executive_class: { localId: 'executive_class', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_EXECUTIVE_CLASS', remoteId: 'CgkIqIrr3JwEEAIQRg', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  first_estate: { localId: 'first_estate', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_FIRST_ESTATE', remoteId: 'CgkIqIrr3JwEEAIQNg', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  wealth_sanctuary: { localId: 'wealth_sanctuary', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_WEALTH_SANCTUARY', remoteId: 'CgkIqIrr3JwEEAIQQA', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  vault_titan: { localId: 'vault_titan', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_VAULT_TITAN', remoteId: 'CgkIqIrr3JwEEAIQBg', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  collector_elite: { localId: 'collector_elite', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_COLLECTOR_ELITE', remoteId: 'CgkIqIrr3JwEEAIQFQ', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  legendary_collector: { localId: 'legendary_collector', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_LEGENDARY_COLLECTOR', remoteId: 'CgkIqIrr3JwEEAIQEA', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  taps_100: { localId: 'taps_100', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_TAPS_100', remoteId: 'CgkIqIrr3JwEEAIQIA', type: 'incremental', maxSteps: 100, hidden: false, xp: 5 },
  taps_1000: { localId: 'taps_1000', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_TAPS_1000', remoteId: 'CgkIqIrr3JwEEAIQCw', type: 'incremental', maxSteps: 1000, hidden: false, xp: 10 },
  taps_10000: { localId: 'taps_10000', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_TAPS_10000', remoteId: 'CgkIqIrr3JwEEAIQFw', type: 'incremental', maxSteps: 10000, hidden: false, xp: 15 },
  tap_level_5: { localId: 'tap_level_5', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_TAP_LEVEL_5', remoteId: 'CgkIqIrr3JwEEAIQHQ', type: 'standard', maxSteps: null, hidden: false, xp: 10 },
  tap_level_10: { localId: 'tap_level_10', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_TAP_LEVEL_10', remoteId: 'CgkIqIrr3JwEEAIQEw', type: 'standard', maxSteps: null, hidden: false, xp: 15 },
  tap_level_max: { localId: 'tap_level_max', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_TAP_LEVEL_MAX', remoteId: 'CgkIqIrr3JwEEAIQAg', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  contracts_claimed_1: { localId: 'contracts_claimed_1', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_CONTRACTS_CLAIMED_1', remoteId: 'CgkIqIrr3JwEEAIQPg', type: 'standard', maxSteps: null, hidden: false, xp: 5 },
  contracts_full_day_1: { localId: 'contracts_full_day_1', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_CONTRACTS_FULL_DAY_1', remoteId: 'CgkIqIrr3JwEEAIQRA', type: 'standard', maxSteps: null, hidden: false, xp: 10 },
  contracts_claimed_10: { localId: 'contracts_claimed_10', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_CONTRACTS_CLAIMED_10', remoteId: 'CgkIqIrr3JwEEAIQOQ', type: 'incremental', maxSteps: 10, hidden: false, xp: 10 },
  daily_streak_7: { localId: 'daily_streak_7', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_DAILY_STREAK_7', remoteId: 'CgkIqIrr3JwEEAIQDg', type: 'standard', maxSteps: null, hidden: false, xp: 20 },
  contracts_claimed_50: { localId: 'contracts_claimed_50', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_CONTRACTS_CLAIMED_50', remoteId: 'CgkIqIrr3JwEEAIQHw', type: 'incremental', maxSteps: 50, hidden: false, xp: 15 },
  contracts_claimed_100: { localId: 'contracts_claimed_100', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_CONTRACTS_CLAIMED_100', remoteId: 'CgkIqIrr3JwEEAIQGA', type: 'incremental', maxSteps: 100, hidden: false, xp: 40 },
  against_all_odds: { localId: 'against_all_odds', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_AGAINST_ALL_ODDS', remoteId: 'CgkIqIrr3JwEEAIQMg', type: 'incremental', maxSteps: 5, hidden: true, xp: 20 },
  exclusive_acquisition: { localId: 'exclusive_acquisition', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_EXCLUSIVE_ACQUISITION', remoteId: 'CgkIqIrr3JwEEAIQKQ', type: 'standard', maxSteps: null, hidden: true, xp: 40 },
  ultimate_rival: { localId: 'ultimate_rival', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_ULTIMATE_RIVAL', remoteId: 'CgkIqIrr3JwEEAIQMA', type: 'standard', maxSteps: null, hidden: true, xp: 40 },
  obsidian_legend: { localId: 'obsidian_legend', playGamesEnvKey: 'EXPO_PUBLIC_PG_ACH_OBSIDIAN_LEGEND', remoteId: 'CgkIqIrr3JwEEAIQIw', type: 'incremental', maxSteps: 69, hidden: true, xp: 50 },
};
