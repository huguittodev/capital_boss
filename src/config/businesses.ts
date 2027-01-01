import { AUCTION_HOUSE_CONFIG } from './auctionHouse';
import {
  AI_LAB_CONFIG,
  FASHION_HOUSE_CONFIG,
  PROPERTY_DEVELOPER_CONFIG,
} from './block3dSectors';
import { GLOBAL_AIRLINE_CONFIG } from './globalAirline';
import { NEOBANK_CONFIG } from './neobank';
import type { MoneyString } from '@/engine/money';
import type {
  CoffeeMenuItemId,
  EsportsPlayerTier,
  EsportsTournamentId,
  EvModelId,
  EvPricingModeId,
  GameFocusId,
  GameGenreId,
  GameScopeId,
  GameThemeId,
  SaasB2bContractId,
  SaasCeoStrategyId,
  SaasExecutiveRole,
  SaasModuleId,
  SaasPlanTier,
  SaasSprintCategory,
  SaasSprintKind,
  SectorId,
  StreetStandUpgradeId,
} from '@/engine/types';

export type ActiveBusinessSectorId = Extract<
  SectorId,
  | 'street_stand'
  | 'coffee_chain'
  | 'game_studio'
  | 'saas_startup'
  | 'ev_automaker'
  | 'esports_club'
  | 'auction_house'
  | 'global_airline'
  | 'neobank'
  | 'property_developer'
  | 'fashion_house'
  | 'ai_lab'
>;

export type MergedBusinessSectorId = Extract<
  SectorId,
  'entertainment_holding' | 'tech_holding' | 'mobility_holding'
>;

export type GameStudioStaffRole = 'developer' | 'artist';

export interface BusinessCategoryMeta {
  readonly sectorId: ActiveBusinessSectorId;
  readonly nameKey: string;
  readonly defaultBusinessNameKey: string;
  readonly descriptionKey: string;
  readonly fromCost: MoneyString;
  readonly accentColor: string;
}

export interface StreetStandUpgradeSpec {
  readonly id: StreetStandUpgradeId;
  readonly nameKey: string;
  readonly unlockCost: MoneyString;
  readonly revenueBonus: string;
}

export const STREET_STAND_CONFIG = {
  OPENING_COST: '350.00',
  MAX_STANDS: 6,
  CLERKS_PER_STAND: 1,
  BASE_HOURLY_REVENUE_PER_STAND: '140.00',
  BASE_HOURLY_EXPENSE_PER_STAND: '42.50',
  CLERK_HIRE_COST: '120.00',
  CLERK_HOURLY_WAGE: '20.00',
  STAND_UPGRADE_BASE_COST: '280.00',
  STAND_UPGRADE_RATE: '1.70',
  STAND_REP_GAIN: 6,
  UPGRADE_REP_GAIN: 8,
  INITIAL_REPUTATION: 25,
  UPGRADES: [
    {
      id: 'beverages',
      nameKey: 'businesses.detail.streetStandUpgrades.beverages',
      unlockCost: '220.00',
      revenueBonus: '0.20',
    },
    {
      id: 'artisan_menu',
      nameKey: 'businesses.detail.streetStandUpgrades.artisan_menu',
      unlockCost: '650.00',
      revenueBonus: '0.30',
    },
    {
      id: 'prime_corner',
      nameKey: 'businesses.detail.streetStandUpgrades.prime_corner',
      unlockCost: '1650.00',
      revenueBonus: '0.40',
    },
  ] as readonly StreetStandUpgradeSpec[],
} as const;

export interface CoffeeMenuItemSpec {
  readonly id: CoffeeMenuItemId;
  readonly nameKey: string;
  readonly unlockCost: MoneyString;
  readonly revenueBonus: string;
}

export const COFFEE_CHAIN_CONFIG = {
  OPENING_COST: '3500.00',
  MAX_BRANCHES: 12,
  BARISTAS_PER_BRANCH: 2,
  BASE_HOURLY_REVENUE_PER_BRANCH: '620.00',
  BASE_HOURLY_EXPENSE_PER_BRANCH: '180.00',
  BARISTA_HIRE_COST: '900.00',
  BARISTA_HOURLY_WAGE: '75.00',
  BRANCH_UPGRADE_BASE_COST: '2800.00',
  BRANCH_UPGRADE_RATE: '1.62',
  BRANCH_REP_GAIN: 5,
  MENU_REP_GAIN: 10,
  MAX_FRANCHISE_LEVEL: 5,
  FRANCHISE_UNLOCK_BRANCHES: 4,
  FRANCHISE_BASE_COST: '65000.00',
  FRANCHISE_COST_RATE: '2.25',
  FRANCHISE_BONUS_PER_LEVEL: '0.30',
  MENU_ITEMS: [
    {
      id: 'pastries',
      nameKey: 'businesses.detail.coffeeMenu.pastries',
      unlockCost: '2200.00',
      revenueBonus: '0.25',
    },
    {
      id: 'cold_brew',
      nameKey: 'businesses.detail.coffeeMenu.cold_brew',
      unlockCost: '7500.00',
      revenueBonus: '0.35',
    },
    {
      id: 'specialty_roast',
      nameKey: 'businesses.detail.coffeeMenu.specialty_roast',
      unlockCost: '24000.00',
      revenueBonus: '0.50',
    },
  ] as readonly CoffeeMenuItemSpec[],
} as const;

export interface GameScopeSpec {
  readonly id: GameScopeId;
  readonly nameKey: string;
  readonly minDevs: number;
  readonly minArtists: number;
  readonly minEngineLevel: number;
  readonly budgetCost: MoneyString;
  readonly durationSeconds: number;
  readonly peakSeconds: number;
  readonly maturitySeconds: number;
  readonly catalogHalfLifeSeconds: number;
  readonly baseLaunchPayout: MoneyString;
  readonly baseHourlyRoyalty: MoneyString;
  readonly unitSalePrice: MoneyString;
  readonly fanGain: number;
}

export interface GameCriticOutletSpec {
  readonly outletKey: string;
  readonly minScoreQuoteKey: string;
  readonly midScoreQuoteKey: string;
  readonly highScoreQuoteKey: string;
}

export const GAME_STUDIO_CONFIG = {
  OPENING_COST: '65000.00',
  MAX_ENGINE_LEVEL: 5,
  ENGINE_UPGRADE_BASE_COST: '85000.00',
  ENGINE_UPGRADE_RATE: '2.25',
  MAX_ROYALTY_GAMES: 4,
  BASE_ACTIVE_GAMES_LIMIT: 2,
  MAX_ARCHIVED_GAMES_DETAILED: 30,
  MAX_SALES_CURVE_POINTS: 32,
  CATALOG_RETIREMENT_THRESHOLD_HOURLY: '0.50',
  REVIEW_REVEAL_OFFSETS_MS: [10_000, 25_000, 45_000] as readonly number[],
  REVIEW_OUTLETS: [
    {
      outletKey: 'critiscore_daily',
      minScoreQuoteKey: 'businesses.detail.reviewQuotes.low_1',
      midScoreQuoteKey: 'businesses.detail.reviewQuotes.mid_1',
      highScoreQuoteKey: 'businesses.detail.reviewQuotes.high_1',
    },
    {
      outletKey: 'pixel_pulse',
      minScoreQuoteKey: 'businesses.detail.reviewQuotes.low_2',
      midScoreQuoteKey: 'businesses.detail.reviewQuotes.mid_2',
      highScoreQuoteKey: 'businesses.detail.reviewQuotes.high_2',
    },
    {
      outletKey: 'arcade_insider',
      minScoreQuoteKey: 'businesses.detail.reviewQuotes.low_3',
      midScoreQuoteKey: 'businesses.detail.reviewQuotes.mid_3',
      highScoreQuoteKey: 'businesses.detail.reviewQuotes.high_3',
    },
  ] as readonly GameCriticOutletSpec[],
  PATCH_COST_RATIO: '0.25',
  PATCH_ROYALTY_MULT: '1.18',
  PATCH_SCORE_BONUS: 0.3,
  BOOST_COST_RATIO: '0.30',
  BOOST_DURATION_MS: 180_000,
  BOOST_ROYALTY_MULT: '1.65',
  DLC_MIN_SCORE: 7.0,
  DLC_COST_RATIO: '0.45',
  DLC_PEAK_ROYALTY_RATIO: '0.45',
  DLC_DURATION_SCALE: 0.5,
  FRANCHISE_MIN_SCORE: 7.2,
  MAX_FRANCHISE_LEVEL: 5,
  TRENDING_GENRE_BONUS_MULT: '1.30',
  TRENDING_GENRE_FAN_MULT: 1.25,
  STAFF: {
    developer: { hireCost: '9500.00', hourlySalary: '350.00' },
    artist: { hireCost: '7500.00', hourlySalary: '290.00' },
  } as Readonly<
    Record<GameStudioStaffRole, { readonly hireCost: MoneyString; readonly hourlySalary: MoneyString }>
  >,
  GENRES: ['rpg', 'survival', 'shooter', 'city_builder', 'racing'] as readonly GameGenreId[],
  FOCUSES: ['gameplay', 'graphics', 'story'] as readonly GameFocusId[],
  GENRE_PREFERRED_FOCUS: {
    rpg: 'story',
    survival: 'gameplay',
    shooter: 'graphics',
    city_builder: 'gameplay',
    racing: 'graphics',
  } as Readonly<Record<GameGenreId, GameFocusId>>,
  SCOPES: [
    {
      id: 'indie',
      nameKey: 'businesses.detail.gameScopes.indie',
      minDevs: 1,
      minArtists: 1,
      minEngineLevel: 1,
      budgetCost: '22000.00',
      durationSeconds: 45,
      peakSeconds: 120,
      maturitySeconds: 600,
      catalogHalfLifeSeconds: 900,
      baseLaunchPayout: '72000.00',
      baseHourlyRoyalty: '5000.00',
      unitSalePrice: '15.00',
      fanGain: 1500,
    },
    {
      id: 'aa',
      nameKey: 'businesses.detail.gameScopes.aa',
      minDevs: 3,
      minArtists: 2,
      minEngineLevel: 2,
      budgetCost: '240000.00',
      durationSeconds: 120,
      peakSeconds: 300,
      maturitySeconds: 2700,
      catalogHalfLifeSeconds: 3600,
      baseLaunchPayout: '720000.00',
      baseHourlyRoyalty: '24000.00',
      unitSalePrice: '35.00',
      fanGain: 8000,
    },
    {
      id: 'aaa',
      nameKey: 'businesses.detail.gameScopes.aaa',
      minDevs: 6,
      minArtists: 4,
      minEngineLevel: 4,
      budgetCost: '1800000.00',
      durationSeconds: 240,
      peakSeconds: 600,
      maturitySeconds: 7200,
      catalogHalfLifeSeconds: 10800,
      baseLaunchPayout: '5800000.00',
      baseHourlyRoyalty: '115000.00',
      unitSalePrice: '60.00',
      fanGain: 35000,
    },
    {
      id: 'mega',
      nameKey: 'businesses.detail.gameScopes.mega',
      minDevs: 10,
      minArtists: 6,
      minEngineLevel: 5,
      budgetCost: '12000000.00',
      durationSeconds: 420,
      peakSeconds: 900,
      maturitySeconds: 21600,
      catalogHalfLifeSeconds: 28800,
      baseLaunchPayout: '42000000.00',
      baseHourlyRoyalty: '450000.00',
      unitSalePrice: '75.00',
      fanGain: 140000,
    },
  ] as readonly GameScopeSpec[],
} as const;

export interface GameFocusCompatibilitySpec {
  readonly tier: 'strong' | 'promising' | 'experimental';
  readonly qualityBonus: number;
  readonly commercialMult: number;
  readonly fanMult: number;
  readonly varianceUpside: number;
  readonly fatigueFactor: number;
}

export interface GameThemeSpec {
  readonly id: GameThemeId;
  readonly nameKey: string;
  readonly eraLabel: string;
  readonly nativeScript: string;
  readonly tagKey: string;
  readonly affinityGenres: readonly GameGenreId[];
  readonly qualityBonus: number;
  readonly fanMult: number;
}

export const GAME_STUDIO_THEMES: readonly GameThemeSpec[] = [
  {
    id: 'classic',
    nameKey: 'businesses.detail.gameThemes.classic.name',
    eraLabel: '',
    nativeScript: '',
    tagKey: 'businesses.detail.gameThemes.classic.tag',
    affinityGenres: [],
    qualityBonus: 0,
    fanMult: 1.0,
  },
  {
    id: 'three_kingdoms',
    nameKey: 'businesses.detail.gameThemes.three_kingdoms.name',
    eraLabel: '220–280',
    nativeScript: '三国',
    tagKey: 'businesses.detail.gameThemes.three_kingdoms.tag',
    affinityGenres: ['rpg', 'survival'],
    qualityBonus: 0.15,
    fanMult: 1.05,
  },
  {
    id: 'han_dynasty',
    nameKey: 'businesses.detail.gameThemes.han_dynasty.name',
    eraLabel: '206 BC–220 AD',
    nativeScript: '汉朝',
    tagKey: 'businesses.detail.gameThemes.han_dynasty.tag',
    affinityGenres: ['city_builder', 'rpg'],
    qualityBonus: 0.15,
    fanMult: 1.05,
  },
  {
    id: 'tang_dynasty',
    nameKey: 'businesses.detail.gameThemes.tang_dynasty.name',
    eraLabel: '618–907',
    nativeScript: '唐朝',
    tagKey: 'businesses.detail.gameThemes.tang_dynasty.tag',
    affinityGenres: ['rpg', 'racing'],
    qualityBonus: 0.15,
    fanMult: 1.05,
  },
  {
    id: 'song_dynasty',
    nameKey: 'businesses.detail.gameThemes.song_dynasty.name',
    eraLabel: '960–1279',
    nativeScript: '宋朝',
    tagKey: 'businesses.detail.gameThemes.song_dynasty.tag',
    affinityGenres: ['city_builder', 'survival'],
    qualityBonus: 0.15,
    fanMult: 1.05,
  },
  {
    id: 'ming_dynasty',
    nameKey: 'businesses.detail.gameThemes.ming_dynasty.name',
    eraLabel: '1368–1644',
    nativeScript: '明朝',
    tagKey: 'businesses.detail.gameThemes.ming_dynasty.tag',
    affinityGenres: ['survival', 'city_builder'],
    qualityBonus: 0.15,
    fanMult: 1.05,
  },
  {
    id: 'qing_dynasty',
    nameKey: 'businesses.detail.gameThemes.qing_dynasty.name',
    eraLabel: '1644–1912',
    nativeScript: '清朝',
    tagKey: 'businesses.detail.gameThemes.qing_dynasty.tag',
    affinityGenres: ['city_builder', 'rpg'],
    qualityBonus: 0.15,
    fanMult: 1.05,
  },
] as const;

export function findGameThemeSpec(themeId?: GameThemeId): GameThemeSpec {
  if (!themeId) return GAME_STUDIO_THEMES[0]!;
  return GAME_STUDIO_THEMES.find((t) => t.id === themeId) ?? GAME_STUDIO_THEMES[0]!;
}

export function getGameThemeSynergyPreview(
  genre: GameGenreId,
  themeId?: GameThemeId,
): { readonly hasSynergy: boolean; readonly qualityBonus: number; readonly fanMult: number } {
  const spec = findGameThemeSpec(themeId);
  if (spec.id === 'classic' || !spec.affinityGenres.includes(genre)) {
    return { hasSynergy: false, qualityBonus: 0, fanMult: 1.0 };
  }
  return {
    hasSynergy: true,
    qualityBonus: spec.qualityBonus,
    fanMult: spec.fanMult,
  };
}

/**
 * Provisional Phase 1.6.5.2 G4.1 — Focused Hybrid refined configuration.
 * Legacy games remain grandfathered under GAME_STUDIO_CONFIG above.
 * Final cross-system global economic calibration is deferred to Phase 1.6.6.
 */
export const GAME_STUDIO_G4_CONFIG = {
  MAX_COMPACT_HISTORY: 100,
  MAX_RECENT_RELEASES: 6,
  FATIGUE_DECAY_WINDOW_MS: 90 * 60_000, // 90 minutes
  SAME_GENRE_FOCUS_FATIGUE: 0.35,
  SAME_GENRE_FOCUS_FATIGUE_CAP: 0.85,
  SAME_GENRE_DIFF_FOCUS_FATIGUE: 0.08,
  SAME_GENRE_DIFF_FOCUS_FATIGUE_CAP: 0.20,
  SAME_SCOPE_REPEAT_FATIGUE: 0.06,
  SAME_SCOPE_REPEAT_FATIGUE_CAP: 0.12,
  SATURATED_COMMERCIAL_MULT: 0.85,
  SATURATED_THRESHOLD: 0.55,
  MASTERY_PER_GAME: 0.12,
  MASTERY_MAX_BONUS: 0.70,
  MASTERY_FLOOR_LIFT_PER_GAME: 0.03,
  MASTERY_FLOOR_LIFT_MAX: 0.20,
  MASTERY_STARS_THRESHOLDS: [2, 5, 9] as readonly number[],
  ENGINE_SCORE_PER_LEVEL: 0.30,
  TEAM_SCORE_PER_MEMBER: 0.06,
  TEAM_SCORE_CAP: 0.78,
  BASE_QUALITY_SCORE: 5.55,
  SCORE_MIN: 4.0,
  SCORE_MAX: 9.8,
  NOISE_SPREAD: 1.55,
  NOISE_BIAS: -0.40,
  QUALITY_EXPONENT: 2.05,
  FAN_MULT_CAP: 0.75,
  FAN_MULT_LOG_SCALE: 0.28,
  FAN_MULT_LOG_DIVISOR: 15_000,
  TREND_FULL_MATCH_REV_MULT: '1.22',
  TREND_FULL_MATCH_FAN_MULT: 1.22,
  TREND_COMMITTED_REV_MULT: '1.15',
  TREND_COMMITTED_FAN_MULT: 1.15,
  TREND_LUCKY_RELEASE_REV_MULT: '1.10',
  TREND_LUCKY_RELEASE_FAN_MULT: 1.10,
  PLAYTEST_WINDOW_START_RATIO: 0.4,
  PLAYTEST_POLISH_COST_RATIO: '0.03',
  PLAYTEST_POLISH_SCORE_BONUS: 0.40,
  PLAYTEST_POLISH_ROYALTY_MULT: '1.05',
  PLAYTEST_POLISH_EXTRA_DURATION_RATIO: 0.18,
  PLAYTEST_TEASER_COST_RATIO: '0.04',
  PLAYTEST_TEASER_LAUNCH_MULT: '1.20',
  PLAYTEST_TEASER_FAN_MULT: 1.25,
  PLAYTEST_SCHEDULE_RELIABILITY_BONUS: 0.08,
  PATCH_COST_RATIO: '0.10',
  PATCH_LOW_THRESHOLD: 6.8,
  PATCH_MID_THRESHOLD: 8.0,
  PATCH_LOW_SCORE_DELTA: 0.55,
  PATCH_MID_SCORE_DELTA: 0.35,
  PATCH_HIGH_SCORE_DELTA: 0.15,
  PATCH_LOW_ROYALTY_MULT: '1.42',
  PATCH_MID_ROYALTY_MULT: '1.22',
  PATCH_HIGH_ROYALTY_MULT: '1.08',
  MARKETING_COST_RATIO: '0.12',
  MARKETING_MAX_CAMPAIGNS: 2,
  MARKETING_COOLDOWN_MS: 30 * 60_000,
  MARKETING_FIRST_MULT: '1.95',
  MARKETING_SECOND_MULT: '1.45',
  MARKETING_DURATION_MS_BY_SCOPE: {
    indie: 45 * 60_000,
    aa: 90 * 60_000,
    aaa: 180 * 60_000,
    mega: 360 * 60_000,
  } as Readonly<Record<GameScopeId, number>>,
  DLC_MIN_SCORE: 7.2,
  DLC_COST_RATIO: '0.32',
  DLC_LAUNCH_PAYOUT_RATIO: '0.24',
  DLC_PEAK_ROYALTY_RATIO: '0.40',
  DLC_DURATION_SCALE: 0.5,
  DLC_DEMAND_PEAK_MULT: 1.0,
  DLC_DEMAND_MATURITY_MULT: 0.85,
  DLC_DEMAND_CATALOG_SCALE: 1.6,
  DLC_DEMAND_CATALOG_MIN_MULT: 0.10,
  DLC_DEMAND_CATALOG_MAX_MULT: 0.50,
  FRANCHISE_MIN_SCORE: 7.5,
  FRANCHISE_CRAFT_PER_REP: 0.10,
  FRANCHISE_CRAFT_CAP: 0.40,
  FRANCHISE_HYPE_PER_REP: 0.11,
  FRANCHISE_HYPE_CAP: 0.50,
  FRANCHISE_EXPECTATION_PER_REP: 0.14,
  FRANCHISE_EXPECTATION_CAP: 0.55,
  SEQUEL_COOLDOWN_MS: 15 * 60_000,
  SEQUEL_RUSHED_PENALTY: 0.50,
  CREATIVE_COMPATIBILITY: {
    rpg: {
      story: { tier: 'strong', qualityBonus: 0.95, commercialMult: 1.0, fanMult: 1.0, varianceUpside: 0, fatigueFactor: 1.0 },
      gameplay: { tier: 'promising', qualityBonus: 0.55, commercialMult: 1.16, fanMult: 1.18, varianceUpside: 0.08, fatigueFactor: 0.85 },
      graphics: { tier: 'experimental', qualityBonus: 0.10, commercialMult: 1.06, fanMult: 1.08, varianceUpside: 0.28, fatigueFactor: 0.5 },
    },
    survival: {
      gameplay: { tier: 'strong', qualityBonus: 0.95, commercialMult: 1.0, fanMult: 1.0, varianceUpside: 0, fatigueFactor: 1.0 },
      story: { tier: 'promising', qualityBonus: 0.55, commercialMult: 1.16, fanMult: 1.18, varianceUpside: 0.08, fatigueFactor: 0.85 },
      graphics: { tier: 'experimental', qualityBonus: 0.10, commercialMult: 1.06, fanMult: 1.08, varianceUpside: 0.28, fatigueFactor: 0.5 },
    },
    shooter: {
      graphics: { tier: 'strong', qualityBonus: 0.95, commercialMult: 1.0, fanMult: 1.0, varianceUpside: 0, fatigueFactor: 1.0 },
      gameplay: { tier: 'promising', qualityBonus: 0.55, commercialMult: 1.16, fanMult: 1.18, varianceUpside: 0.08, fatigueFactor: 0.85 },
      story: { tier: 'experimental', qualityBonus: 0.10, commercialMult: 1.06, fanMult: 1.08, varianceUpside: 0.28, fatigueFactor: 0.5 },
    },
    city_builder: {
      gameplay: { tier: 'strong', qualityBonus: 0.95, commercialMult: 1.0, fanMult: 1.0, varianceUpside: 0, fatigueFactor: 1.0 },
      graphics: { tier: 'promising', qualityBonus: 0.55, commercialMult: 1.16, fanMult: 1.18, varianceUpside: 0.08, fatigueFactor: 0.85 },
      story: { tier: 'experimental', qualityBonus: 0.10, commercialMult: 1.06, fanMult: 1.08, varianceUpside: 0.28, fatigueFactor: 0.5 },
    },
    racing: {
      graphics: { tier: 'strong', qualityBonus: 0.95, commercialMult: 1.0, fanMult: 1.0, varianceUpside: 0, fatigueFactor: 1.0 },
      gameplay: { tier: 'promising', qualityBonus: 0.55, commercialMult: 1.16, fanMult: 1.18, varianceUpside: 0.08, fatigueFactor: 0.85 },
      story: { tier: 'experimental', qualityBonus: 0.10, commercialMult: 1.06, fanMult: 1.08, varianceUpside: 0.28, fatigueFactor: 0.5 },
    },
  } as Readonly<Record<GameGenreId, Readonly<Record<GameFocusId, GameFocusCompatibilitySpec>>>>,
  SCOPES: [
    {
      id: 'indie',
      nameKey: 'businesses.detail.gameScopes.indie',
      minDevs: 1,
      minArtists: 1,
      minEngineLevel: 1,
      budgetCost: '28000.00',
      durationSeconds: 45,
      peakSeconds: 900,
      maturitySeconds: 7200,
      catalogHalfLifeSeconds: 14400,
      baseLaunchPayout: '24500.00',
      baseHourlyRoyalty: '6400.00',
      unitSalePrice: '15.00',
      fanGain: 1500,
    },
    {
      id: 'aa',
      nameKey: 'businesses.detail.gameScopes.aa',
      minDevs: 3,
      minArtists: 2,
      minEngineLevel: 2,
      budgetCost: '260000.00',
      durationSeconds: 120,
      peakSeconds: 2700,
      maturitySeconds: 21600,
      catalogHalfLifeSeconds: 36000,
      baseLaunchPayout: '210000.00',
      baseHourlyRoyalty: '21000.00',
      unitSalePrice: '35.00',
      fanGain: 8000,
    },
    {
      id: 'aaa',
      nameKey: 'businesses.detail.gameScopes.aaa',
      minDevs: 6,
      minArtists: 4,
      minEngineLevel: 4,
      budgetCost: '1900000.00',
      durationSeconds: 240,
      peakSeconds: 5400,
      maturitySeconds: 43200,
      catalogHalfLifeSeconds: 72000,
      baseLaunchPayout: '1350000.00',
      baseHourlyRoyalty: '82000.00',
      unitSalePrice: '60.00',
      fanGain: 35000,
    },
    {
      id: 'mega',
      nameKey: 'businesses.detail.gameScopes.mega',
      minDevs: 10,
      minArtists: 6,
      minEngineLevel: 5,
      budgetCost: '12500000.00',
      durationSeconds: 420,
      peakSeconds: 10800,
      maturitySeconds: 86400,
      catalogHalfLifeSeconds: 144000,
      baseLaunchPayout: '8800000.00',
      baseHourlyRoyalty: '270000.00',
      unitSalePrice: '75.00',
      fanGain: 140000,
    },
  ] as readonly GameScopeSpec[],
} as const;

export interface SaasPlanSpec {
  readonly id: SaasPlanTier;
  readonly nameKey: string;
  /** Monthly recurring revenue per organization seat (Gross/hr = MRR / 720). */
  readonly arpu: MoneyString;
  readonly minQuality: number;
}

export interface SaasModuleSpec {
  readonly id: SaasModuleId;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly unlockCost: MoneyString;
  readonly arpuBonus: string;
  readonly qualityBonus: number;
  readonly rackCapacityBonusPct?: number;
}

export interface SaasSprintTemplateSpec {
  readonly kind: SaasSprintKind;
  readonly category: SaasSprintCategory;
  readonly titleKey: string;
  readonly rewardKey: string;
}

export interface SaasB2bContractSpec {
  readonly id: SaasB2bContractId;
  readonly nameKey: string;
  readonly signingFee: MoneyString;
  readonly hourlyPayout: MoneyString;
  readonly durationMs: number;
  readonly minQuality: number;
  readonly minUptimePct: number;
  readonly requiredModule?: SaasModuleId;
}

export interface SaasExecutiveSpec {
  readonly role: SaasExecutiveRole;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly minLevel: number;
  readonly hireCost: MoneyString;
  readonly hourlySalary: MoneyString;
}

export const SAAS_STARTUP_CONFIG = {
  OPENING_COST: '300000.00',
  HOURS_PER_MONTH: 720,
  INITIAL_QUALITY: 35,
  INITIAL_SUBSCRIBERS: 900,
  INITIAL_UPTIME_PCT: 99.0,
  INITIAL_CHURN_PCT: 1.5,
  USERS_PER_RACK: 2500,
  MAX_RACKS: 25,
  RACK_UPGRADE_BASE_COST: '55000.00',
  RACK_UPGRADE_RATE: '1.32',
  RACK_HOURLY_COST: '1400.00',
  ENGINEER_HIRE_COST: '24000.00',
  ENGINEER_HOURLY_SALARY: '1000.00',
  MAX_ENGINEERS: 30,
  FEATURE_BASE_COST: '48000.00',
  FEATURE_QUALITY_GAIN: 7,
  GROWTH_BASE_COST: '60000.00',
  GROWTH_BASE_USERS: 450,
  OVERLOAD_LOAD_THRESHOLD: 0.85,
  OVERLOAD_PENALTY_MULTIPLIER: '0.50',
  LIVEOPS_TICK_INTERVAL_MS: 300_000,
  SPRINT_SPAWN_INTERVAL_MS: 180_000,
  MAX_ACTIVE_SPRINTS: 3,
  SPRINT_EXPIRY_MS: 900_000,
  MIN_SAFE_UPTIME_PCT: 75,
  MAX_SAFE_CHURN_PCT: 6.0,
  MIN_SAFE_SUBSCRIBERS: 500,
  MAX_ACTIVE_B2B_CONTRACTS: 3,
  CEO_BUDGET_CAP_PRESETS: ['50000.00', '250000.00', '1000000.00'] as readonly MoneyString[],
  CEO_STRATEGIES: [
    'aggressive_growth',
    'profit_maximization',
    'cost_reduction',
    'stability',
    'innovation',
  ] as readonly SaasCeoStrategyId[],
  PLANS: {
    starter: {
      id: 'starter',
      nameKey: 'businesses.detail.saasPlans.starter',
      arpu: '12960.00',
      minQuality: 25,
    },
    pro: {
      id: 'pro',
      nameKey: 'businesses.detail.saasPlans.pro',
      arpu: '39600.00',
      minQuality: 55,
    },
    enterprise: {
      id: 'enterprise',
      nameKey: 'businesses.detail.saasPlans.enterprise',
      arpu: '68400.00',
      minQuality: 80,
    },
  } as Readonly<Record<SaasPlanTier, SaasPlanSpec>>,
  MODULES: [
    {
      id: 'enterprise_sso',
      nameKey: 'businesses.detail.saasModules.enterprise_sso.name',
      descriptionKey: 'businesses.detail.saasModules.enterprise_sso.desc',
      unlockCost: '150000.00',
      arpuBonus: '0.08',
      qualityBonus: 3,
    },
    {
      id: 'public_api',
      nameKey: 'businesses.detail.saasModules.public_api.name',
      descriptionKey: 'businesses.detail.saasModules.public_api.desc',
      unlockCost: '320000.00',
      arpuBonus: '0.10',
      qualityBonus: 3,
    },
    {
      id: 'ai_copilot',
      nameKey: 'businesses.detail.saasModules.ai_copilot.name',
      descriptionKey: 'businesses.detail.saasModules.ai_copilot.desc',
      unlockCost: '750000.00',
      arpuBonus: '0.15',
      qualityBonus: 4,
    },
    {
      id: 'mobile_sdk',
      nameKey: 'businesses.detail.saasModules.mobile_sdk.name',
      descriptionKey: 'businesses.detail.saasModules.mobile_sdk.desc',
      unlockCost: '480000.00',
      arpuBonus: '0.09',
      qualityBonus: 2,
    },
    {
      id: 'iso_cloud_shield',
      nameKey: 'businesses.detail.saasModules.iso_cloud_shield.name',
      descriptionKey: 'businesses.detail.saasModules.iso_cloud_shield.desc',
      unlockCost: '1200000.00',
      arpuBonus: '0.12',
      qualityBonus: 5,
    },
    {
      id: 'multi_region',
      nameKey: 'businesses.detail.saasModules.multi_region.name',
      descriptionKey: 'businesses.detail.saasModules.multi_region.desc',
      unlockCost: '1800000.00',
      arpuBonus: '0.14',
      qualityBonus: 3,
      rackCapacityBonusPct: 0.25,
    },
  ] as readonly SaasModuleSpec[],
  SPRINT_TEMPLATES: [
    {
      kind: 'ram_cache_tuning',
      category: 'incident',
      titleKey: 'businesses.detail.saasSprints.ram_cache_tuning.title',
      rewardKey: 'businesses.detail.saasSprints.ram_cache_tuning.reward',
    },
    {
      kind: 'latency_spike',
      category: 'incident',
      titleKey: 'businesses.detail.saasSprints.latency_spike.title',
      rewardKey: 'businesses.detail.saasSprints.latency_spike.reward',
    },
    {
      kind: 'onboarding_ab_test',
      category: 'growth',
      titleKey: 'businesses.detail.saasSprints.onboarding_ab_test.title',
      rewardKey: 'businesses.detail.saasSprints.onboarding_ab_test.reward',
    },
    {
      kind: 'b2b_enterprise_demo',
      category: 'sales',
      titleKey: 'businesses.detail.saasSprints.b2b_enterprise_demo.title',
      rewardKey: 'businesses.detail.saasSprints.b2b_enterprise_demo.reward',
    },
  ] as readonly SaasSprintTemplateSpec[],
  B2B_CONTRACTS: [
    {
      id: 'mid_market_sla',
      nameKey: 'businesses.detail.saasContracts.mid_market_sla',
      signingFee: '120000.00',
      hourlyPayout: '32000.00',
      durationMs: 1_800_000,
      minQuality: 40,
      minUptimePct: 88,
    },
    {
      id: 'fintech_api_sla',
      nameKey: 'businesses.detail.saasContracts.fintech_api_sla',
      signingFee: '420000.00',
      hourlyPayout: '110000.00',
      durationMs: 2_700_000,
      minQuality: 65,
      minUptimePct: 94,
      requiredModule: 'public_api',
    },
    {
      id: 'global_enterprise_sla',
      nameKey: 'businesses.detail.saasContracts.global_enterprise_sla',
      signingFee: '1400000.00',
      hourlyPayout: '350000.00',
      durationMs: 3_600_000,
      minQuality: 80,
      minUptimePct: 96,
      requiredModule: 'iso_cloud_shield',
    },
  ] as readonly SaasB2bContractSpec[],
  EXECUTIVES: {
    cto: {
      role: 'cto',
      titleKey: 'businesses.detail.saasExecutives.cto.title',
      descriptionKey: 'businesses.detail.saasExecutives.cto.desc',
      minLevel: 3,
      hireCost: '180000.00',
      hourlySalary: '3200.00',
    },
    salesDirector: {
      role: 'salesDirector',
      titleKey: 'businesses.detail.saasExecutives.salesDirector.title',
      descriptionKey: 'businesses.detail.saasExecutives.salesDirector.desc',
      minLevel: 4,
      hireCost: '320000.00',
      hourlySalary: '4800.00',
    },
    ceo: {
      role: 'ceo',
      titleKey: 'businesses.detail.saasExecutives.ceo.title',
      descriptionKey: 'businesses.detail.saasExecutives.ceo.desc',
      minLevel: 6,
      hireCost: '850000.00',
      hourlySalary: '9500.00',
    },
  } as Readonly<Record<SaasExecutiveRole, SaasExecutiveSpec>>,
} as const;

export interface EvModelSpec {
  readonly id: EvModelId;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly unlockCost: MoneyString;
  readonly minRdLevel: number;
  readonly salePrice: MoneyString;
  readonly mfgCost: MoneyString;
  readonly unitsPerHourPerLine: number;
}

export const EV_AUTOMAKER_CONFIG = {
  OPENING_COST: '1400000.00',
  MAX_LINES: 12,
  LINE_UPGRADE_BASE_COST: '900000.00',
  LINE_UPGRADE_RATE: '1.58',
  LINE_HOURLY_OVERHEAD: '12000.00',
  MAX_BATTERY_RD: 10,
  RD_BASE_COST: '650000.00',
  RD_COST_RATE: '1.65',
  RD_COST_REDUCTION_PER_LEVEL: 0.025,
  RD_PRICE_BOOST_PER_LEVEL: 0.03,
  MAX_CHARGER_LEVEL: 5,
  CHARGER_BASE_COST: '1200000.00',
  CHARGER_COST_RATE: '2.05',
  CHARGER_PRICE_BONUS_PER_LEVEL: 0.12,
  PRICING_MODES: [
    {
      id: 'volume' as EvPricingModeId,
      shortKey: 'businesses.detail.evPricingModes.volume',
      unitsMult: 1.25,
      priceMult: 0.92,
      accentColor: '#0284C7',
    },
    {
      id: 'balanced' as EvPricingModeId,
      shortKey: 'businesses.detail.evPricingModes.balanced',
      unitsMult: 1.0,
      priceMult: 1.0,
      accentColor: '#059669',
    },
    {
      id: 'luxury' as EvPricingModeId,
      shortKey: 'businesses.detail.evPricingModes.luxury',
      unitsMult: 0.85,
      priceMult: 1.22,
      accentColor: '#7C3AED',
    },
  ] as const,
  MODELS: [
    {
      id: 'ev_compact',
      nameKey: 'businesses.detail.evModels.ev_compact.name',
      descriptionKey: 'businesses.detail.evModels.ev_compact.description',
      unlockCost: '0.00',
      minRdLevel: 1,
      salePrice: '62000.00',
      mfgCost: '48000.00',
      unitsPerHourPerLine: 4,
    },
    {
      id: 'ev_suv',
      nameKey: 'businesses.detail.evModels.ev_suv.name',
      descriptionKey: 'businesses.detail.evModels.ev_suv.description',
      unlockCost: '1200000.00',
      minRdLevel: 2,
      salePrice: '160000.00',
      mfgCost: '110000.00',
      unitsPerHourPerLine: 3,
    },
    {
      id: 'ev_gt',
      nameKey: 'businesses.detail.evModels.ev_gt.name',
      descriptionKey: 'businesses.detail.evModels.ev_gt.description',
      unlockCost: '4500000.00',
      minRdLevel: 4,
      salePrice: '520000.00',
      mfgCost: '320000.00',
      unitsPerHourPerLine: 2,
    },
    {
      id: 'ev_hyper',
      nameKey: 'businesses.detail.evModels.ev_hyper.name',
      descriptionKey: 'businesses.detail.evModels.ev_hyper.description',
      unlockCost: '18000000.00',
      minRdLevel: 7,
      salePrice: '2400000.00',
      mfgCost: '1400000.00',
      unitsPerHourPerLine: 1,
    },
  ] as readonly EvModelSpec[],
} as const;

export interface EsportsTierSpec {
  readonly id: EsportsPlayerTier;
  readonly nameKey: string;
  readonly signCost: MoneyString;
  readonly hourlySalary: MoneyString;
  readonly skill: number;
  readonly fansGain: number;
}

export interface EsportsTournamentSpec {
  readonly id: EsportsTournamentId;
  readonly nameKey: string;
  readonly minTeamPower: number;
  readonly entryFee: MoneyString;
  readonly durationSeconds: number;
  readonly firstPrize: MoneyString;
  readonly secondPrize: MoneyString;
  readonly thirdPrize: MoneyString;
  readonly fanReward: number;
}

export const ESPORTS_CLUB_CONFIG = {
  OPENING_COST: '5000000.00',
  MAX_ARENA_LEVEL: 12,
  ARENA_UPGRADE_BASE_COST: '2600000.00',
  ARENA_UPGRADE_RATE: '1.70',
  ARENA_HOURLY_OVERHEAD_PER_LEVEL: '45000.00',
  SPONSOR_HOURLY_PER_FAN: '35.00',
  TROPHY_HOURLY_BONUS: '180000.00',
  ARENA_HOURLY_REVENUE_PER_LEVEL: '120000.00',
  MAX_ROSTER_SIZE: 5,
  PLAYER_HANDLES: [
    'Vortex',
    'Kairo',
    'Spectre',
    'Nyx',
    'Zenith',
    'Hyperion',
    'Aegis',
    'Flux',
    'Chrono',
    'Solstice',
    'Rift',
    'Cobalt',
  ] as readonly string[],
  PLAYER_TIERS: {
    rookie: {
      id: 'rookie',
      nameKey: 'businesses.detail.esportsTiers.rookie',
      signCost: '450000.00',
      hourlySalary: '9000.00',
      skill: 11,
      fansGain: 1200,
    },
    star: {
      id: 'star',
      nameKey: 'businesses.detail.esportsTiers.star',
      signCost: '1800000.00',
      hourlySalary: '32000.00',
      skill: 16,
      fansGain: 5000,
    },
    champion: {
      id: 'champion',
      nameKey: 'businesses.detail.esportsTiers.champion',
      signCost: '6500000.00',
      hourlySalary: '95000.00',
      skill: 20,
      fansGain: 18000,
    },
  } as Readonly<Record<EsportsPlayerTier, EsportsTierSpec>>,
  TOURNAMENTS: [
    {
      id: 'city_open',
      nameKey: 'businesses.detail.esportsTournaments.city_open',
      minTeamPower: 20,
      entryFee: '200000.00',
      durationSeconds: 45,
      firstPrize: '850000.00',
      secondPrize: '480000.00',
      thirdPrize: '275000.00',
      fanReward: 3500,
    },
    {
      id: 'continental_split',
      nameKey: 'businesses.detail.esportsTournaments.continental_split',
      minTeamPower: 45,
      entryFee: '950000.00',
      durationSeconds: 120,
      firstPrize: '3800000.00',
      secondPrize: '2100000.00',
      thirdPrize: '1150000.00',
      fanReward: 12000,
    },
    {
      id: 'global_masters',
      nameKey: 'businesses.detail.esportsTournaments.global_masters',
      minTeamPower: 70,
      entryFee: '3500000.00',
      durationSeconds: 210,
      firstPrize: '15000000.00',
      secondPrize: '8200000.00',
      thirdPrize: '4500000.00',
      fanReward: 35000,
    },
    {
      id: 'world_championship',
      nameKey: 'businesses.detail.esportsTournaments.world_championship',
      minTeamPower: 90,
      entryFee: '12000000.00',
      durationSeconds: 360,
      firstPrize: '55000000.00',
      secondPrize: '28000000.00',
      thirdPrize: '15000000.00',
      fanReward: 90000,
    },
  ] as readonly EsportsTournamentSpec[],
} as const;

export interface HoldingSynergySpec {
  readonly id: string;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly sectors: readonly [ActiveBusinessSectorId, ActiveBusinessSectorId];
  readonly bonusMultiplier: string; // '0.15' => +15%
}

export const HOLDING_SYNERGIES: readonly HoldingSynergySpec[] = [
  {
    id: 'cloud_gaming',
    nameKey: 'businesses.synergies.cloud_gaming.name',
    descriptionKey: 'businesses.synergies.cloud_gaming.description',
    sectors: ['saas_startup', 'game_studio'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'arena_caffeine',
    nameKey: 'businesses.synergies.arena_caffeine.name',
    descriptionKey: 'businesses.synergies.arena_caffeine.description',
    sectors: ['coffee_chain', 'esports_club'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'smart_mobility',
    nameKey: 'businesses.synergies.smart_mobility.name',
    descriptionKey: 'businesses.synergies.smart_mobility.description',
    sectors: ['saas_startup', 'ev_automaker'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'auction_ev_auto',
    nameKey: 'businesses.synergies.auction_ev_auto.name',
    descriptionKey: 'businesses.synergies.auction_ev_auto.description',
    sectors: ['auction_house', 'ev_automaker'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'auction_coffee_auto',
    nameKey: 'businesses.synergies.auction_coffee_auto.name',
    descriptionKey: 'businesses.synergies.auction_coffee_auto.description',
    sectors: ['auction_house', 'coffee_chain'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'airline_coffee_catering',
    nameKey: 'businesses.synergies.airline_coffee_catering.name',
    descriptionKey: 'businesses.synergies.airline_coffee_catering.description',
    sectors: ['global_airline', 'coffee_chain'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'airline_ev_ground',
    nameKey: 'businesses.synergies.airline_ev_ground.name',
    descriptionKey: 'businesses.synergies.airline_ev_ground.description',
    sectors: ['global_airline', 'ev_automaker'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'neobank_saas_fintech',
    nameKey: 'businesses.synergies.neobank_saas_fintech.name',
    descriptionKey: 'businesses.synergies.neobank_saas_fintech.description',
    sectors: ['neobank', 'saas_startup'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'neobank_airline_miles',
    nameKey: 'businesses.synergies.neobank_airline_miles.name',
    descriptionKey: 'businesses.synergies.neobank_airline_miles.description',
    sectors: ['neobank', 'global_airline'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'developer_neobank_mortgages',
    nameKey: 'businesses.synergies.developer_neobank_mortgages.name',
    descriptionKey: 'businesses.synergies.developer_neobank_mortgages.description',
    sectors: ['property_developer', 'neobank'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'fashion_auction_luxury',
    nameKey: 'businesses.synergies.fashion_auction_luxury.name',
    descriptionKey: 'businesses.synergies.fashion_auction_luxury.description',
    sectors: ['fashion_house', 'auction_house'],
    bonusMultiplier: '0.15',
  },
  {
    id: 'ai_saas_cloud',
    nameKey: 'businesses.synergies.ai_saas_cloud.name',
    descriptionKey: 'businesses.synergies.ai_saas_cloud.description',
    sectors: ['ai_lab', 'saas_startup'],
    bonusMultiplier: '0.15',
  },
];

export const BUSINESS_CATEGORIES: readonly BusinessCategoryMeta[] = [
  {
    sectorId: 'street_stand',
    nameKey: 'businesses.sectors.street_stand.name',
    defaultBusinessNameKey: 'businesses.sectors.street_stand.defaultName',
    descriptionKey: 'businesses.sectors.street_stand.description',
    fromCost: STREET_STAND_CONFIG.OPENING_COST,
    accentColor: '#10B981',
  },
  {
    sectorId: 'coffee_chain',
    nameKey: 'businesses.sectors.coffee_chain.name',
    defaultBusinessNameKey: 'businesses.sectors.coffee_chain.defaultName',
    descriptionKey: 'businesses.sectors.coffee_chain.description',
    fromCost: COFFEE_CHAIN_CONFIG.OPENING_COST,
    accentColor: '#B45309',
  },
  {
    sectorId: 'auction_house',
    nameKey: 'businesses.sectors.auction_house.name',
    defaultBusinessNameKey: 'businesses.sectors.auction_house.defaultName',
    descriptionKey: 'businesses.sectors.auction_house.description',
    fromCost: AUCTION_HOUSE_CONFIG.OPENING_COST,
    accentColor: '#B45309',
  },
  {
    sectorId: 'game_studio',
    nameKey: 'businesses.sectors.game_studio.name',
    defaultBusinessNameKey: 'businesses.sectors.game_studio.defaultName',
    descriptionKey: 'businesses.sectors.game_studio.description',
    fromCost: GAME_STUDIO_CONFIG.OPENING_COST,
    accentColor: '#7C3AED',
  },
  {
    sectorId: 'saas_startup',
    nameKey: 'businesses.sectors.saas_startup.name',
    defaultBusinessNameKey: 'businesses.sectors.saas_startup.defaultName',
    descriptionKey: 'businesses.sectors.saas_startup.description',
    fromCost: SAAS_STARTUP_CONFIG.OPENING_COST,
    accentColor: '#2563EB',
  },
  {
    sectorId: 'ev_automaker',
    nameKey: 'businesses.sectors.ev_automaker.name',
    defaultBusinessNameKey: 'businesses.sectors.ev_automaker.defaultName',
    descriptionKey: 'businesses.sectors.ev_automaker.description',
    fromCost: EV_AUTOMAKER_CONFIG.OPENING_COST,
    accentColor: '#059669',
  },
  {
    sectorId: 'esports_club',
    nameKey: 'businesses.sectors.esports_club.name',
    defaultBusinessNameKey: 'businesses.sectors.esports_club.defaultName',
    descriptionKey: 'businesses.sectors.esports_club.description',
    fromCost: ESPORTS_CLUB_CONFIG.OPENING_COST,
    accentColor: '#E11D48',
  },
  {
    sectorId: 'property_developer',
    nameKey: 'businesses.sectors.property_developer.name',
    defaultBusinessNameKey: 'businesses.sectors.property_developer.defaultName',
    descriptionKey: 'businesses.sectors.property_developer.description',
    fromCost: PROPERTY_DEVELOPER_CONFIG.OPENING_COST,
    accentColor: '#D97706',
  },
  {
    sectorId: 'fashion_house',
    nameKey: 'businesses.sectors.fashion_house.name',
    defaultBusinessNameKey: 'businesses.sectors.fashion_house.defaultName',
    descriptionKey: 'businesses.sectors.fashion_house.description',
    fromCost: FASHION_HOUSE_CONFIG.OPENING_COST,
    accentColor: '#DB2777',
  },
  {
    sectorId: 'global_airline',
    nameKey: 'businesses.sectors.global_airline.name',
    defaultBusinessNameKey: 'businesses.sectors.global_airline.defaultName',
    descriptionKey: 'businesses.sectors.global_airline.description',
    fromCost: GLOBAL_AIRLINE_CONFIG.OPENING_COST,
    accentColor: '#0284C7',
  },
  {
    sectorId: 'neobank',
    nameKey: 'businesses.sectors.neobank.name',
    defaultBusinessNameKey: 'businesses.sectors.neobank.defaultName',
    descriptionKey: 'businesses.sectors.neobank.description',
    fromCost: NEOBANK_CONFIG.OPENING_COST,
    accentColor: '#0F766E',
  },
  {
    sectorId: 'ai_lab',
    nameKey: 'businesses.sectors.ai_lab.name',
    defaultBusinessNameKey: 'businesses.sectors.ai_lab.defaultName',
    descriptionKey: 'businesses.sectors.ai_lab.description',
    fromCost: AI_LAB_CONFIG.OPENING_COST,
    accentColor: '#4F46E5',
  },
];

export interface MergerOperationSpec {
  readonly id: string;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly minStage: number;
  readonly cost: MoneyString;
  readonly durationSeconds: number;
  readonly baseReward: MoneyString;
  readonly permanentBonusPct: number;
  readonly prestigeGain: number;
}

export const MERGER_OPERATIONS_CATALOG: Readonly<
  Record<MergedBusinessSectorId, readonly MergerOperationSpec[]>
> = {
  entertainment_holding: [
    {
      id: 'indie_festival',
      titleKey: 'businesses.detail.mergerOps.ops.indie_festival.title',
      descriptionKey: 'businesses.detail.mergerOps.ops.indie_festival.desc',
      minStage: 1,
      cost: '2700000.00',
      durationSeconds: 90,
      baseReward: '7500000.00',
      permanentBonusPct: 6,
      prestigeGain: 25,
    },
    {
      id: 'streaming_original',
      titleKey: 'businesses.detail.mergerOps.ops.streaming_original.title',
      descriptionKey: 'businesses.detail.mergerOps.ops.streaming_original.desc',
      minStage: 2,
      cost: '10800000.00',
      durationSeconds: 180,
      baseReward: '31200000.00',
      permanentBonusPct: 10,
      prestigeGain: 60,
    },
    {
      id: 'global_blockbuster',
      titleKey: 'businesses.detail.mergerOps.ops.global_blockbuster.title',
      descriptionKey: 'businesses.detail.mergerOps.ops.global_blockbuster.desc',
      minStage: 3,
      cost: '39000000.00',
      durationSeconds: 300,
      baseReward: '117000000.00',
      permanentBonusPct: 15,
      prestigeGain: 140,
    },
  ],
  tech_holding: [
    {
      id: 'neural_engine',
      titleKey: 'businesses.detail.mergerOps.ops.neural_engine.title',
      descriptionKey: 'businesses.detail.mergerOps.ops.neural_engine.desc',
      minStage: 1,
      cost: '22000000.00',
      durationSeconds: 90,
      baseReward: '61600000.00',
      permanentBonusPct: 6,
      prestigeGain: 30,
    },
    {
      id: 'global_supercluster',
      titleKey: 'businesses.detail.mergerOps.ops.global_supercluster.title',
      descriptionKey: 'businesses.detail.mergerOps.ops.global_supercluster.desc',
      minStage: 2,
      cost: '84000000.00',
      durationSeconds: 180,
      baseReward: '238000000.00',
      permanentBonusPct: 10,
      prestigeGain: 75,
    },
    {
      id: 'quantum_patent',
      titleKey: 'businesses.detail.mergerOps.ops.quantum_patent.title',
      descriptionKey: 'businesses.detail.mergerOps.ops.quantum_patent.desc',
      minStage: 3,
      cost: '294000000.00',
      durationSeconds: 300,
      baseReward: '875000000.00',
      permanentBonusPct: 15,
      prestigeGain: 180,
    },
  ],
  mobility_holding: [
    {
      id: 'urban_robotaxis',
      titleKey: 'businesses.detail.mergerOps.ops.urban_robotaxis.title',
      descriptionKey: 'businesses.detail.mergerOps.ops.urban_robotaxis.desc',
      minStage: 1,
      cost: '112000000.00',
      durationSeconds: 90,
      baseReward: '304000000.00',
      permanentBonusPct: 6,
      prestigeGain: 35,
    },
    {
      id: 'ev_grand_prix',
      titleKey: 'businesses.detail.mergerOps.ops.ev_grand_prix.title',
      descriptionKey: 'businesses.detail.mergerOps.ops.ev_grand_prix.desc',
      minStage: 2,
      cost: '384000000.00',
      durationSeconds: 180,
      baseReward: '1080000000.00',
      permanentBonusPct: 10,
      prestigeGain: 90,
    },
    {
      id: 'continental_corridor',
      titleKey: 'businesses.detail.mergerOps.ops.continental_corridor.title',
      descriptionKey: 'businesses.detail.mergerOps.ops.continental_corridor.desc',
      minStage: 3,
      cost: '1280000000.00',
      durationSeconds: 300,
      baseReward: '3680000000.00',
      permanentBonusPct: 15,
      prestigeGain: 220,
    },
  ],
};

export interface MergerBlueprint {
  readonly id: string;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly uniquePerkKey: string;
  readonly resultSectorId: MergedBusinessSectorId;
  readonly defaultMergedNameKey: string;
  readonly accentColor: string;
  readonly openingInvestment: MoneyString;
  readonly potentialHourlyIncome: MoneyString;
  readonly stageMultipliers: readonly string[];
  readonly stageUpgradeBaseCost: MoneyString;
  readonly requirements: readonly {
    readonly sectorId: ActiveBusinessSectorId;
    readonly count: number;
    readonly minLevel: number;
  }[];
}

export const MERGER_BLUEPRINTS: readonly MergerBlueprint[] = [
  {
    id: 'entertainment_holding',
    nameKey: 'businesses.mergers.entertainment_holding.name',
    descriptionKey: 'businesses.mergers.entertainment_holding.description',
    uniquePerkKey: 'businesses.mergers.entertainment_holding.uniquePerk',
    resultSectorId: 'entertainment_holding',
    defaultMergedNameKey: 'businesses.mergers.entertainment_holding.name',
    accentColor: '#8B5CF6',
    openingInvestment: '15000000.00',
    potentialHourlyIncome: '2800000.00',
    stageMultipliers: ['1.00', '2.00', '4.00', '8.00'],
    stageUpgradeBaseCost: '12000000.00',
    requirements: [
      { sectorId: 'coffee_chain', count: 2, minLevel: 4 },
      { sectorId: 'game_studio', count: 1, minLevel: 2 },
    ],
  },
  {
    id: 'tech_holding',
    nameKey: 'businesses.mergers.tech_holding.name',
    descriptionKey: 'businesses.mergers.tech_holding.description',
    uniquePerkKey: 'businesses.mergers.tech_holding.uniquePerk',
    resultSectorId: 'tech_holding',
    defaultMergedNameKey: 'businesses.mergers.tech_holding.name',
    accentColor: '#2563EB',
    openingInvestment: '120000000.00',
    potentialHourlyIncome: '22000000.00',
    stageMultipliers: ['1.00', '2.00', '4.00', '8.00'],
    stageUpgradeBaseCost: '85000000.00',
    requirements: [
      { sectorId: 'saas_startup', count: 2, minLevel: 4 },
      { sectorId: 'game_studio', count: 1, minLevel: 3 },
    ],
  },
  {
    id: 'mobility_holding',
    nameKey: 'businesses.mergers.mobility_holding.name',
    descriptionKey: 'businesses.mergers.mobility_holding.description',
    uniquePerkKey: 'businesses.mergers.mobility_holding.uniquePerk',
    resultSectorId: 'mobility_holding',
    defaultMergedNameKey: 'businesses.mergers.mobility_holding.name',
    accentColor: '#059669',
    openingInvestment: '650000000.00',
    potentialHourlyIncome: '115000000.00',
    stageMultipliers: ['1.00', '2.00', '4.00', '8.00'],
    stageUpgradeBaseCost: '450000000.00',
    requirements: [
      { sectorId: 'ev_automaker', count: 1, minLevel: 5 },
      { sectorId: 'esports_club', count: 1, minLevel: 3 },
    ],
  },
];

export function isActiveBusinessSectorId(sectorId: string): sectorId is ActiveBusinessSectorId {
  return (
    sectorId === 'street_stand' ||
    sectorId === 'coffee_chain' ||
    sectorId === 'game_studio' ||
    sectorId === 'saas_startup' ||
    sectorId === 'ev_automaker' ||
    sectorId === 'esports_club' ||
    sectorId === 'auction_house' ||
    sectorId === 'global_airline' ||
    sectorId === 'neobank' ||
    sectorId === 'property_developer' ||
    sectorId === 'fashion_house' ||
    sectorId === 'ai_lab'
  );
}

export interface SectorIconTheme {
  readonly gradient: readonly [string, string];
  readonly iconColor: string;
  readonly ringColor: string;
}

/**
 * Distinct, harmonious circular emblem palettes for every business sector and holding.
 * Mirrors tactile multi-color circular category identity while staying cohesive in Obsidian.
 */
export const SECTOR_ICON_THEMES: Readonly<Record<SectorId, SectorIconTheme>> = {
  street_stand: {
    gradient: ['#22C55E', '#15803D'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(34, 197, 94, 0.45)',
  },
  coffee_chain: {
    gradient: ['#F59E0B', '#B45309'],
    iconColor: '#181004',
    ringColor: 'rgba(245, 158, 11, 0.45)',
  },
  auction_house: {
    gradient: ['#EAB308', '#A16207'],
    iconColor: '#1A1304',
    ringColor: 'rgba(234, 179, 8, 0.45)',
  },
  game_studio: {
    gradient: ['#A855F7', '#6D28D9'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(168, 85, 247, 0.48)',
  },
  saas_startup: {
    gradient: ['#3B82F6', '#1D4ED8'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(59, 130, 246, 0.48)',
  },
  ev_automaker: {
    gradient: ['#14B8A6', '#0F766E'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(20, 184, 166, 0.48)',
  },
  esports_club: {
    gradient: ['#F43F5E', '#BE123C'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(244, 63, 94, 0.48)',
  },
  property_developer: {
    gradient: ['#FB923C', '#C2410C'],
    iconColor: '#1C0D04',
    ringColor: 'rgba(251, 146, 60, 0.48)',
  },
  fashion_house: {
    gradient: ['#EC4899', '#9D174D'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(236, 72, 153, 0.48)',
  },
  global_airline: {
    gradient: ['#38BDF8', '#0369A1'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(56, 189, 248, 0.48)',
  },
  neobank: {
    gradient: ['#94A3B8', '#475569'],
    iconColor: '#0F172A',
    ringColor: 'rgba(148, 163, 184, 0.48)',
  },
  ai_lab: {
    gradient: ['#6366F1', '#3730A3'],
    iconColor: '#FFFFFF',
    ringColor: 'rgba(99, 102, 241, 0.5)',
  },
  entertainment_holding: {
    gradient: ['#8B5CF6', '#4C1D95'],
    iconColor: '#FDE68A',
    ringColor: 'rgba(139, 92, 246, 0.5)',
  },
  tech_holding: {
    gradient: ['#2563EB', '#1E3A8A'],
    iconColor: '#E0F2FE',
    ringColor: 'rgba(59, 130, 246, 0.5)',
  },
  mobility_holding: {
    gradient: ['#10B981', '#065F46'],
    iconColor: '#ECFDF5',
    ringColor: 'rgba(16, 185, 129, 0.5)',
  },
};

export const SECTOR_GRADIENTS: Readonly<Record<SectorId, readonly [string, string]>> = {
  street_stand: ['#112820', '#131418'],
  coffee_chain: ['#261C14', '#141418'],
  game_studio: ['#24173B', '#13131A'],
  saas_startup: ['#142038', '#121319'],
  ev_automaker: ['#122820', '#121417'],
  esports_club: ['#2E1520', '#141216'],
  auction_house: ['#282012', '#141316'],
  global_airline: ['#112433', '#121318'],
  neobank: ['#102624', '#121317'],
  property_developer: ['#261E14', '#141317'],
  fashion_house: ['#2B1526', '#141217'],
  ai_lab: ['#1D1A3B', '#121218'],
  entertainment_holding: ['#26163E', '#121218'],
  tech_holding: ['#162140', '#121218'],
  mobility_holding: ['#122B22', '#121218'],
};

export function isSupportedBusinessSectorId(sectorId: string): sectorId is SectorId {
  return (
    isActiveBusinessSectorId(sectorId) ||
    sectorId === 'entertainment_holding' ||
    sectorId === 'tech_holding' ||
    sectorId === 'mobility_holding'
  );
}
