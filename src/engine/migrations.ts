import { ACHIEVEMENTS_CATALOG } from '@/config/achievements';
import { AUCTION_HOUSE_CONFIG } from '@/config/auctionHouse';
import {
  AI_LAB_CONFIG,
  FASHION_HOUSE_CONFIG,
  PROPERTY_DEVELOPER_CONFIG,
} from '@/config/block3dSectors';
import { BANK_CARDS } from '@/config/cards';
import { GLOBAL_AIRLINE_CONFIG, createZeroFleetCounts } from '@/config/globalAirline';
import { NEOBANK_CONFIG } from '@/config/neobank';
import {
  GAME_STUDIO_CONFIG,
  GAME_STUDIO_G4_CONFIG,
  GAME_STUDIO_THEMES,
  SAAS_STARTUP_CONFIG,
  isSupportedBusinessSectorId,
} from '@/config/businesses';
import {
  findEcosystemLinkBlueprint,
  findNonDestructiveHoldingBlueprint,
} from '@/config/holdings';
import { ESTATE_CATALOG } from '@/config/livingEconomy';
import { EMPIRE_RANKS_CATALOG } from '@/config/ranks';

import {
  DEFAULT_ACHIEVEMENTS_COUNTERS,
  createInitialAchievementsState,
  evaluateAchievements,
} from './achievements';
import {
  isEstablishedLegacySave,
  normalizeAdMonetizationState,
} from './adMonetization';
import { normalizePlayGamesSyncMetadata } from './playGamesSync';
import { createInitialClockMeta } from './clockGuard';
import { createInitialDailyContractsState, ensureDailyContractsCurrent } from './dailyContracts';
import { createInitialResidenceState } from './livingEconomy';
import { createInitialMarketState } from './markets';
import { normalizeMarketStateForSchemaV17 } from './marketRegimes';
import { appendUniquePropertyHistory, appendUniqueSectorHistory } from './ownershipHistory';
import {
  deriveImmutableRealEstateSeedFromRng,
  normalizeOwnedProperties,
} from './realEstate';
import { ZERO_MONEY, addMoney, toDecimal, toMoneyString, type MoneyString } from './money';
import {
  deriveDomainRngStreamsFromLegacy,
  type DomainRngStreams,
  type SeededRngState,
} from './prng';
import {
  buildNextEmpireProgression,
  createInitialEmpireProgression,
  getDefaultPreV7PreservedSlots,
} from './progression';
import { evaluateGameRoyaltyAt, toGameHistorySummary } from './sectors/gameStudioLifecycle';
import { createInitialMergerOpsState } from './sectors/holdings';
import { createInitialSaasExecutivesState } from './sectors/saas';
import { getNetWorth, getTapReward } from './selectors';
import {
  SAVE_SCHEMA_VERSION,
  type AchievementsState,
  type AiLabState,
  type AuctionHouseState,
  type BankCardId,
  type BusinessEntity,
  type DailyContractDifficulty,
  type DailyContractItem,
  type DailyContractMetricId,
  type DailyContractsState,
  type EconomicCyclePhase,
  type EcosystemLinkInstance,
  type EmpireProgressionState,
  type EmpireRankId,
  type EstateId,
  type FashionHouseState,
  type FinancialPortfolioStats,
  type GameGenreId,
  type GameState,
  type GameStudioState,
  type GlobalAirlineState,
  type HoldingEntity,
  type LegacyVaultAssetId,
  type MarketState,
  type NeobankState,
  type OwnedProperty,
  type PropertyDeveloperState,
  type PublishedGame,
  type ResidenceState,
  type SaasStartupState,
  type TimestampMs,
  type UnlockedAchievementRecord,
  type VaultAssetId,
  type VaultChamberState,
} from './types';

export type RawMigrationFailureReason =
  | 'corrupted'
  | 'incompatible_version'
  | 'migration_error';

export type RawMigrationResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly fromVersion: number;
      readonly migrated: boolean;
      readonly retroactiveUnlockedIds?: readonly string[];
    }
  | {
      readonly ok: false;
      readonly reason: RawMigrationFailureReason;
      readonly detectedVersion?: number;
      readonly message: string;
    };

const VALID_CYCLE_PHASES = new Set<EconomicCyclePhase>([
  'expansion',
  'peak',
  'contraction',
  'recovery',
]);

function isFiniteDecimalString(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return false;
  }
  try {
    return toDecimal(value).isFinite();
  } catch {
    return false;
  }
}

function isValidRngState(candidate: unknown): candidate is SeededRngState {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return false;
  }
  const obj = candidate as Partial<SeededRngState>;
  return (
    typeof obj.seed === 'number' &&
    Number.isFinite(obj.seed) &&
    typeof obj.calls === 'number' &&
    Number.isFinite(obj.calls) &&
    obj.calls >= 0
  );
}

function normalizeRngState(candidate: unknown): SeededRngState | null {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return null;
  }
  const obj = candidate as Partial<SeededRngState>;
  if (typeof obj.seed !== 'number' || !Number.isFinite(obj.seed)) {
    return null;
  }
  const calls =
    typeof obj.calls === 'number' && Number.isFinite(obj.calls) && obj.calls >= 0
      ? Math.floor(obj.calls)
      : 0;
  return {
    seed: obj.seed >>> 0,
    calls,
  };
}

function isValidDomainStreams(candidate: unknown): candidate is DomainRngStreams {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return false;
  }
  const obj = candidate as Partial<DomainRngStreams>;
  return (
    isValidRngState(obj.market) &&
    isValidRngState(obj.economy) &&
    isValidRngState(obj.gameplay)
  );
}

interface LegacyResidenceShape {
  readonly estateId?: EstateId | null;
  readonly securityLevel?: number;
  readonly vaultAssets?: Partial<Record<LegacyVaultAssetId, number>>;
  readonly chambers?: Partial<Record<VaultAssetId, Partial<VaultChamberState>>>;
}

/**
 * Losslessly upgrades legacy v1-v4 ResidenceState (`vaultAssets`) or normalizes v5 `chambers`:
 * - gold_bar ($50k) -> gold ($50k), 1:1
 * - platinum_ingot ($250k) -> silver ($12.5k), 1:20 (exact net worth & cost basis preserved)
 * - diamond_case ($2.5M) -> diamond ($2.5M), 1:1
 */
function migrateResidenceState(rawResidence: unknown): ResidenceState {
  if (!rawResidence || typeof rawResidence !== 'object' || Array.isArray(rawResidence)) {
    return createInitialResidenceState();
  }

  const raw = rawResidence as LegacyResidenceShape;
  const estateId = raw.estateId ?? null;
  const estateSpec = estateId ? ESTATE_CATALOG.find((e) => e.id === estateId) : undefined;
  const securityLevel =
    typeof raw.securityLevel === 'number' && Number.isFinite(raw.securityLevel)
      ? Math.max(estateSpec ? 1 : 0, Math.floor(raw.securityLevel))
      : estateSpec
        ? 1
        : 0;

  if (raw.chambers && typeof raw.chambers === 'object') {
    const normalizeChamber = (assetId: VaultAssetId): VaultChamberState => {
      const ch = raw.chambers?.[assetId];
      const ownedUnits =
        typeof ch?.ownedUnits === 'number' && Number.isFinite(ch.ownedUnits) && ch.ownedUnits >= 0
          ? Math.floor(ch.ownedUnits)
          : 0;
      const baseCap = estateSpec ? estateSpec.baseChamberCapacity[assetId] : 0;
      const rawCap =
        typeof ch?.capacityUnits === 'number' &&
        Number.isFinite(ch.capacityUnits) &&
        ch.capacityUnits >= 0
          ? Math.floor(ch.capacityUnits)
          : baseCap;
      const expansionTier =
        typeof ch?.expansionTier === 'number' &&
        Number.isFinite(ch.expansionTier) &&
        ch.expansionTier >= 0
          ? Math.floor(ch.expansionTier)
          : 0;
      const totalCostBasis = isFiniteDecimalString(ch?.totalCostBasis)
        ? ch!.totalCostBasis
        : ZERO_MONEY;

      return {
        ownedUnits,
        capacityUnits: Math.max(baseCap, rawCap, ownedUnits),
        expansionTier,
        totalCostBasis,
      };
    };

    return {
      estateId,
      securityLevel,
      chambers: {
        gold: normalizeChamber('gold'),
        silver: normalizeChamber('silver'),
        diamond: normalizeChamber('diamond'),
      },
    };
  }

  const legacyAssets = raw.vaultAssets ?? {};
  const goldUnits = Math.max(0, Math.floor(legacyAssets.gold_bar ?? 0));
  const platinumUnits = Math.max(0, Math.floor(legacyAssets.platinum_ingot ?? 0));
  const silverUnits = platinumUnits * 20;
  const diamondUnits = Math.max(0, Math.floor(legacyAssets.diamond_case ?? 0));

  const goldBaseCap = estateSpec ? estateSpec.baseChamberCapacity.gold : 0;
  const silverBaseCap = estateSpec ? estateSpec.baseChamberCapacity.silver : 0;
  const diamondBaseCap = estateSpec ? estateSpec.baseChamberCapacity.diamond : 0;

  return {
    estateId,
    securityLevel,
    chambers: {
      gold: {
        ownedUnits: goldUnits,
        capacityUnits: Math.max(goldBaseCap, goldUnits),
        expansionTier: 0,
        totalCostBasis:
          goldUnits > 0 ? toMoneyString(toDecimal('50000.00').times(goldUnits)) : ZERO_MONEY,
      },
      silver: {
        ownedUnits: silverUnits,
        capacityUnits: Math.max(silverBaseCap, silverUnits),
        expansionTier: 0,
        totalCostBasis:
          platinumUnits > 0
            ? toMoneyString(toDecimal('250000.00').times(platinumUnits))
            : ZERO_MONEY,
      },
      diamond: {
        ownedUnits: diamondUnits,
        capacityUnits: Math.max(diamondBaseCap, diamondUnits),
        expansionTier: 0,
        totalCostBasis:
          diamondUnits > 0
            ? toMoneyString(toDecimal('2500000.00').times(diamondUnits))
            : ZERO_MONEY,
      },
    },
  };
}

function normalizePublishedGame(
  rawGame: Partial<PublishedGame>,
  safeNowMs: TimestampMs,
): PublishedGame | null {
  if (!rawGame || typeof rawGame.id !== 'string' || typeof rawGame.title !== 'string') {
    return null;
  }
  const baseRoyalty = isFiniteDecimalString(rawGame.hourlyRoyalty)
    ? rawGame.hourlyRoyalty
    : ZERO_MONEY;
  const peakHourlyRoyalty = isFiniteDecimalString(rawGame.peakHourlyRoyalty)
    ? rawGame.peakHourlyRoyalty
    : baseRoyalty;
  const releasedAtMs =
    typeof rawGame.releasedAtMs === 'number' && Number.isFinite(rawGame.releasedAtMs)
      ? rawGame.releasedAtMs
      : safeNowMs;

  const modelVersion =
    rawGame.modelVersion === 'g4' || rawGame.modelVersion === 'legacy'
      ? rawGame.modelVersion
      : 'legacy';

  const validThemeId =
    typeof rawGame.themeId === 'string' && GAME_STUDIO_THEMES.some((t) => t.id === rawGame.themeId)
      ? rawGame.themeId
      : undefined;

  const draft: PublishedGame = {
    id: rawGame.id,
    title: rawGame.title,
    genre: rawGame.genre ?? 'rpg',
    ...(validThemeId && validThemeId !== 'classic' ? { themeId: validThemeId } : {}),
    scope: rawGame.scope ?? 'indie',
    focus: rawGame.focus ?? 'gameplay',
    score:
      typeof rawGame.score === 'number' && Number.isFinite(rawGame.score) ? rawGame.score : 7.0,
    copiesSold:
      typeof rawGame.copiesSold === 'number' && Number.isFinite(rawGame.copiesSold)
        ? Math.max(0, Math.floor(rawGame.copiesSold))
        : 0,
    hourlyRoyalty: baseRoyalty,
    peakHourlyRoyalty,
    lifecyclePhase: rawGame.lifecyclePhase ?? 'peak',
    reviews: Array.isArray(rawGame.reviews) ? rawGame.reviews : [],
    patchedAtMs:
      typeof rawGame.patchedAtMs === 'number' && Number.isFinite(rawGame.patchedAtMs)
        ? rawGame.patchedAtMs
        : null,
    boostStartedAtMs:
      typeof rawGame.boostStartedAtMs === 'number' && Number.isFinite(rawGame.boostStartedAtMs)
        ? rawGame.boostStartedAtMs
        : null,
    boostEndsAtMs:
      typeof rawGame.boostEndsAtMs === 'number' && Number.isFinite(rawGame.boostEndsAtMs)
        ? rawGame.boostEndsAtMs
        : null,
    dlcReleasedAtMs:
      typeof rawGame.dlcReleasedAtMs === 'number' && Number.isFinite(rawGame.dlcReleasedAtMs)
        ? rawGame.dlcReleasedAtMs
        : null,
    franchiseId: typeof rawGame.franchiseId === 'string' ? rawGame.franchiseId : null,
    franchiseName: typeof rawGame.franchiseName === 'string' ? rawGame.franchiseName : null,
    installmentNumber:
      typeof rawGame.installmentNumber === 'number' &&
      Number.isFinite(rawGame.installmentNumber) &&
      rawGame.installmentNumber >= 1
        ? Math.floor(rawGame.installmentNumber)
        : 1,
    totalRevenueEarned: isFiniteDecimalString(rawGame.totalRevenueEarned)
      ? rawGame.totalRevenueEarned
      : ZERO_MONEY,
    ...(isFiniteDecimalString(rawGame.launchPayout)
      ? { launchPayout: rawGame.launchPayout }
      : {}),
    ...(isFiniteDecimalString(rawGame.dlcLaunchPayout)
      ? { dlcLaunchPayout: rawGame.dlcLaunchPayout }
      : {}),
    ...(isFiniteDecimalString(rawGame.dlcDemandMultApplied)
      ? { dlcDemandMultApplied: rawGame.dlcDemandMultApplied }
      : {}),
    ...(isFiniteDecimalString(rawGame.budgetPaid) ? { budgetPaid: rawGame.budgetPaid } : {}),
    revenueCarry: isFiniteDecimalString(rawGame.revenueCarry) ? rawGame.revenueCarry : '0',
    salesCurveHistory:
      Array.isArray(rawGame.salesCurveHistory) && rawGame.salesCurveHistory.length > 0
        ? rawGame.salesCurveHistory
        : [baseRoyalty],
    releasedAtMs,
    archivedAtMs:
      typeof rawGame.archivedAtMs === 'number' && Number.isFinite(rawGame.archivedAtMs)
        ? rawGame.archivedAtMs
        : null,
    ...(typeof rawGame.wasTrendingLaunch === 'boolean'
      ? { wasTrendingLaunch: rawGame.wasTrendingLaunch }
      : {}),
    modelVersion,
    ...(typeof rawGame.originalScore === 'number' && Number.isFinite(rawGame.originalScore)
      ? { originalScore: rawGame.originalScore }
      : {}),
    ...(typeof rawGame.postPatchScoreDelta === 'number' &&
    Number.isFinite(rawGame.postPatchScoreDelta)
      ? { postPatchScoreDelta: rawGame.postPatchScoreDelta }
      : {}),
    ...(isFiniteDecimalString(rawGame.patchRoyaltyMultApplied)
      ? { patchRoyaltyMultApplied: rawGame.patchRoyaltyMultApplied }
      : {}),
    ...(typeof rawGame.marketingCampaignsUsed === 'number' &&
    Number.isFinite(rawGame.marketingCampaignsUsed) &&
    rawGame.marketingCampaignsUsed >= 0
      ? { marketingCampaignsUsed: Math.floor(rawGame.marketingCampaignsUsed) }
      : {}),
    ...(typeof rawGame.marketingCooldownEndsAtMs === 'number' &&
    Number.isFinite(rawGame.marketingCooldownEndsAtMs)
      ? { marketingCooldownEndsAtMs: rawGame.marketingCooldownEndsAtMs }
      : rawGame.marketingCooldownEndsAtMs === null
        ? { marketingCooldownEndsAtMs: null }
        : {}),
    ...(typeof rawGame.commercialTier === 'string'
      ? { commercialTier: rawGame.commercialTier }
      : {}),
    ...(Array.isArray(rawGame.reviewReasons) ? { reviewReasons: rawGame.reviewReasons } : {}),
    ...(rawGame.playtestChoice === 'polish_craft' ||
    rawGame.playtestChoice === 'launch_teaser' ||
    rawGame.playtestChoice === 'stay_on_schedule'
      ? { playtestChoice: rawGame.playtestChoice }
      : {}),
  };

  if (rawGame.lifecyclePhase !== undefined) {
    return draft;
  }

  const evaluated = evaluateGameRoyaltyAt(draft, safeNowMs);
  const currentRate = toMoneyString(evaluated.hourlyRoyalty);
  return {
    ...draft,
    hourlyRoyalty: currentRate,
    lifecyclePhase: evaluated.phase,
    archivedAtMs: evaluated.isRetired ? safeNowMs : null,
  };
}

function normalizeActiveGameProject(rawActive: unknown): GameStudioState['activeProject'] {
  if (!rawActive || typeof rawActive !== 'object') return null;
  const p = rawActive as Partial<NonNullable<GameStudioState['activeProject']>>;
  if (
    typeof p.title !== 'string' ||
    typeof p.startedAtMs !== 'number' ||
    !Number.isFinite(p.startedAtMs) ||
    typeof p.endsAtMs !== 'number' ||
    !Number.isFinite(p.endsAtMs)
  ) {
    return null;
  }
  const modelVersion =
    p.modelVersion === 'g4' || p.modelVersion === 'legacy' ? p.modelVersion : 'legacy';
  const validThemeId =
    typeof p.themeId === 'string' && GAME_STUDIO_THEMES.some((t) => t.id === p.themeId)
      ? p.themeId
      : undefined;
  return {
    ...(typeof p.id === 'string' ? { id: p.id } : {}),
    title: p.title,
    genre: p.genre ?? 'rpg',
    ...(validThemeId && validThemeId !== 'classic' ? { themeId: validThemeId } : {}),
    scope: p.scope ?? 'indie',
    focus: p.focus ?? 'gameplay',
    ...(typeof p.franchiseId === 'string'
      ? { franchiseId: p.franchiseId }
      : p.franchiseId === null
        ? { franchiseId: null }
        : {}),
    ...(typeof p.installmentNumber === 'number' &&
    Number.isFinite(p.installmentNumber) &&
    p.installmentNumber >= 1
      ? { installmentNumber: Math.floor(p.installmentNumber) }
      : {}),
    startedAtMs: p.startedAtMs,
    endsAtMs: p.endsAtMs,
    modelVersion,
    ...(typeof p.projectSeed === 'number' && Number.isFinite(p.projectSeed)
      ? { projectSeed: p.projectSeed >>> 0 }
      : {}),
    ...(isFiniteDecimalString(p.budgetPaid) ? { budgetPaid: p.budgetPaid } : {}),
    ...(typeof p.committedTrendingGenre === 'string'
      ? { committedTrendingGenre: p.committedTrendingGenre }
      : {}),
    ...(typeof p.playtestWindowStartMs === 'number' && Number.isFinite(p.playtestWindowStartMs)
      ? { playtestWindowStartMs: p.playtestWindowStartMs }
      : {}),
    ...(p.playtestChoice === 'polish_craft' ||
    p.playtestChoice === 'launch_teaser' ||
    p.playtestChoice === 'stay_on_schedule'
      ? { playtestChoice: p.playtestChoice }
      : p.playtestChoice === null
        ? { playtestChoice: null }
        : {}),
    ...(typeof p.playtestResolvedAtMs === 'number' && Number.isFinite(p.playtestResolvedAtMs)
      ? { playtestResolvedAtMs: p.playtestResolvedAtMs }
      : p.playtestResolvedAtMs === null
        ? { playtestResolvedAtMs: null }
        : {}),
  };
}

function migrateGameStudioState(
  rawStudio: Partial<GameStudioState>,
  safeNowMs: TimestampMs,
): GameStudioState {
  const normalizedIncomingPublished = Array.isArray(rawStudio.publishedGames)
    ? rawStudio.publishedGames
        .map((g) => normalizePublishedGame(g as Partial<PublishedGame>, safeNowMs))
        .filter((g): g is PublishedGame => g !== null)
    : [];

  const activeGames = normalizedIncomingPublished.filter(
    (g) => g.lifecyclePhase !== 'legacy_archived',
  );
  const retiredFromPublished = normalizedIncomingPublished.filter(
    (g) => g.lifecyclePhase === 'legacy_archived',
  );

  const normalizedExistingArchived = Array.isArray(rawStudio.archivedGames)
    ? rawStudio.archivedGames
        .map((g) => normalizePublishedGame(g as Partial<PublishedGame>, safeNowMs))
        .filter((g): g is PublishedGame => g !== null)
    : [];

  const archivedGames = [...retiredFromPublished, ...normalizedExistingArchived].slice(
    0,
    GAME_STUDIO_CONFIG.MAX_ARCHIVED_GAMES_DETAILED,
  );

  const compactHistory = Array.isArray(rawStudio.compactHistory)
    ? rawStudio.compactHistory.slice(0, GAME_STUDIO_G4_CONFIG.MAX_COMPACT_HISTORY)
    : [...activeGames, ...archivedGames]
        .map(toGameHistorySummary)
        .slice(0, GAME_STUDIO_G4_CONFIG.MAX_COMPACT_HISTORY);

  const recentReleases = Array.isArray(rawStudio.recentReleases)
    ? rawStudio.recentReleases
        .filter(
          (r) =>
            r &&
            typeof r.genre === 'string' &&
            typeof r.focus === 'string' &&
            typeof r.scope === 'string' &&
            typeof r.releasedAtMs === 'number' &&
            Number.isFinite(r.releasedAtMs),
        )
        .slice(0, GAME_STUDIO_G4_CONFIG.MAX_RECENT_RELEASES)
    : [];

  const genreMastery: Partial<Record<GameGenreId, number>> = {};
  if (rawStudio.genreMastery && typeof rawStudio.genreMastery === 'object') {
    for (const g of GAME_STUDIO_CONFIG.GENRES) {
      const val = rawStudio.genreMastery[g];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        genreMastery[g] = Math.floor(val);
      }
    }
  }

  return {
    developers:
      typeof rawStudio.developers === 'number' && Number.isFinite(rawStudio.developers)
        ? Math.max(0, Math.floor(rawStudio.developers))
        : 1,
    artists:
      typeof rawStudio.artists === 'number' && Number.isFinite(rawStudio.artists)
        ? Math.max(0, Math.floor(rawStudio.artists))
        : 1,
    engineLevel:
      typeof rawStudio.engineLevel === 'number' && Number.isFinite(rawStudio.engineLevel)
        ? Math.max(1, Math.floor(rawStudio.engineLevel))
        : 1,
    activeProject: normalizeActiveGameProject(rawStudio.activeProject),
    publishedGames: activeGames,
    archivedGames,
    compactHistory,
    franchises: Array.isArray(rawStudio.franchises) ? rawStudio.franchises : [],
    lastOfflineDigest: rawStudio.lastOfflineDigest ?? null,
    fanbase:
      typeof rawStudio.fanbase === 'number' && Number.isFinite(rawStudio.fanbase)
        ? Math.max(0, Math.floor(rawStudio.fanbase))
        : 500,
    genreMastery,
    recentReleases,
    ...(typeof rawStudio.totalProjectsStarted === 'number' &&
    Number.isFinite(rawStudio.totalProjectsStarted) &&
    rawStudio.totalProjectsStarted >= 0
      ? { totalProjectsStarted: Math.floor(rawStudio.totalProjectsStarted) }
      : {}),
    ...(rawStudio.lifetimeStats &&
    typeof rawStudio.lifetimeStats === 'object' &&
    typeof rawStudio.lifetimeStats.totalGamesPublished === 'number' &&
    Number.isFinite(rawStudio.lifetimeStats.totalGamesPublished) &&
    isFiniteDecimalString(rawStudio.lifetimeStats.lifetimeRevenueGross)
      ? {
          lifetimeStats: {
            totalGamesPublished: Math.max(0, Math.floor(rawStudio.lifetimeStats.totalGamesPublished)),
            lifetimeRevenueGross: rawStudio.lifetimeStats.lifetimeRevenueGross,
            bestScore:
              typeof rawStudio.lifetimeStats.bestScore === 'number' &&
              Number.isFinite(rawStudio.lifetimeStats.bestScore)
                ? rawStudio.lifetimeStats.bestScore
                : 0,
            bestGameTitle:
              typeof rawStudio.lifetimeStats.bestGameTitle === 'string'
                ? rawStudio.lifetimeStats.bestGameTitle
                : null,
            topGrossTitle:
              typeof rawStudio.lifetimeStats.topGrossTitle === 'string'
                ? rawStudio.lifetimeStats.topGrossTitle
                : null,
            topGrossRevenue: isFiniteDecimalString(rawStudio.lifetimeStats.topGrossRevenue)
              ? rawStudio.lifetimeStats.topGrossRevenue
              : ZERO_MONEY,
          },
        }
      : {}),
  };
}

function migrateSaasState(
  rawSaas: Partial<SaasStartupState>,
  safeNowMs: TimestampMs,
): SaasStartupState {
  const defaultExecs = createInitialSaasExecutivesState(safeNowMs);
  const rawExecs = rawSaas.executives;
  return {
    productQuality:
      typeof rawSaas.productQuality === 'number' && Number.isFinite(rawSaas.productQuality)
        ? Math.max(0, Math.min(100, rawSaas.productQuality))
        : SAAS_STARTUP_CONFIG.INITIAL_QUALITY,
    serverRacks:
      typeof rawSaas.serverRacks === 'number' && Number.isFinite(rawSaas.serverRacks)
        ? Math.max(1, Math.floor(rawSaas.serverRacks))
        : 1,
    engineers:
      typeof rawSaas.engineers === 'number' && Number.isFinite(rawSaas.engineers)
        ? Math.max(0, Math.floor(rawSaas.engineers))
        : 1,
    subscribers:
      typeof rawSaas.subscribers === 'number' && Number.isFinite(rawSaas.subscribers)
        ? Math.max(0, Math.floor(rawSaas.subscribers))
        : SAAS_STARTUP_CONFIG.INITIAL_SUBSCRIBERS,
    planTier: rawSaas.planTier ?? 'starter',
    uptimePct:
      typeof rawSaas.uptimePct === 'number' && Number.isFinite(rawSaas.uptimePct)
        ? Math.max(
            SAAS_STARTUP_CONFIG.MIN_SAFE_UPTIME_PCT,
            Math.min(100, rawSaas.uptimePct),
          )
        : SAAS_STARTUP_CONFIG.INITIAL_UPTIME_PCT,
    churnPct:
      typeof rawSaas.churnPct === 'number' && Number.isFinite(rawSaas.churnPct)
        ? Math.max(0.5, Math.min(SAAS_STARTUP_CONFIG.MAX_SAFE_CHURN_PCT, rawSaas.churnPct))
        : SAAS_STARTUP_CONFIG.INITIAL_CHURN_PCT,
    unlockedModules: Array.isArray(rawSaas.unlockedModules) ? rawSaas.unlockedModules : [],
    activeSprints: Array.isArray(rawSaas.activeSprints) ? rawSaas.activeSprints : [],
    b2bContracts: Array.isArray(rawSaas.b2bContracts) ? rawSaas.b2bContracts : [],
    executives:
      rawExecs && typeof rawExecs === 'object'
        ? {
            ctoHired: Boolean(rawExecs.ctoHired),
            salesDirectorHired: Boolean(rawExecs.salesDirectorHired),
            ceoHired: Boolean(rawExecs.ceoHired),
            ceoStrategy: rawExecs.ceoStrategy ?? defaultExecs.ceoStrategy,
            ceoHourlyBudgetCap: isFiniteDecimalString(rawExecs.ceoHourlyBudgetCap)
              ? rawExecs.ceoHourlyBudgetCap
              : defaultExecs.ceoHourlyBudgetCap,
            ceoSpentThisHour: isFiniteDecimalString(rawExecs.ceoSpentThisHour)
              ? rawExecs.ceoSpentThisHour
              : ZERO_MONEY,
            ceoBudgetWindowStartMs:
              typeof rawExecs.ceoBudgetWindowStartMs === 'number' &&
              Number.isFinite(rawExecs.ceoBudgetWindowStartMs)
                ? rawExecs.ceoBudgetWindowStartMs
                : safeNowMs,
          }
        : defaultExecs,
    lastLiveOpsTickAtMs:
      typeof rawSaas.lastLiveOpsTickAtMs === 'number' &&
      Number.isFinite(rawSaas.lastLiveOpsTickAtMs)
        ? rawSaas.lastLiveOpsTickAtMs
        : safeNowMs,
    lastSprintSpawnAtMs:
      typeof rawSaas.lastSprintSpawnAtMs === 'number' &&
      Number.isFinite(rawSaas.lastSprintSpawnAtMs)
        ? rawSaas.lastSprintSpawnAtMs
        : safeNowMs,
  };
}

function migrateAuctionHouseState(
  rawAuction: AuctionHouseState,
  safeNowMs: TimestampMs,
): AuctionHouseState {
  const showroomLevel =
    typeof rawAuction.showroomLevel === 'number' && Number.isFinite(rawAuction.showroomLevel)
      ? Math.max(1, Math.min(AUCTION_HOUSE_CONFIG.MAX_SHOWROOM_LEVEL, Math.floor(rawAuction.showroomLevel)))
      : 1;
  const reputation =
    typeof rawAuction.reputation === 'number' && Number.isFinite(rawAuction.reputation)
      ? Math.max(0, Math.min(100, Math.round(rawAuction.reputation)))
      : 50;
  const allowedMargins: readonly number[] = AUCTION_HOUSE_CONFIG.AUTO_SELLER_MARGIN_OPTIONS;
  const minMargin = allowedMargins.includes(rawAuction.autoSellerMinMarginPct)
    ? rawAuction.autoSellerMinMarginPct
    : 15;

  return {
    showroomLevel,
    reputation,
    marketLots: Array.isArray(rawAuction.marketLots) ? rawAuction.marketLots : [],
    lastMarketRefreshAtMs:
      typeof rawAuction.lastMarketRefreshAtMs === 'number' &&
      Number.isFinite(rawAuction.lastMarketRefreshAtMs)
        ? rawAuction.lastMarketRefreshAtMs
        : safeNowMs,
    inventory: Array.isArray(rawAuction.inventory) ? rawAuction.inventory : [],
    collectedCount:
      typeof rawAuction.collectedCount === 'number' && Number.isFinite(rawAuction.collectedCount)
        ? Math.max(0, Math.floor(rawAuction.collectedCount))
        : 0,
    curatedGalleryValue: isFiniteDecimalString(rawAuction.curatedGalleryValue)
      ? rawAuction.curatedGalleryValue
      : ZERO_MONEY,
    autoSellerEnabled: Boolean(rawAuction.autoSellerEnabled) && showroomLevel >= 2,
    autoSellerMinMarginPct: minMargin,
    lotsSold:
      typeof rawAuction.lotsSold === 'number' && Number.isFinite(rawAuction.lotsSold)
        ? Math.max(0, Math.floor(rawAuction.lotsSold))
        : 0,
    profitableRestoredLotsSold:
      typeof rawAuction.profitableRestoredLotsSold === 'number' &&
      Number.isFinite(rawAuction.profitableRestoredLotsSold)
        ? Math.max(0, Math.floor(rawAuction.profitableRestoredLotsSold))
        : 0,
    totalRealizedProfit: isFiniteDecimalString(rawAuction.totalRealizedProfit)
      ? rawAuction.totalRealizedProfit
      : ZERO_MONEY,
    recentHistory: Array.isArray(rawAuction.recentHistory)
      ? rawAuction.recentHistory.slice(0, AUCTION_HOUSE_CONFIG.MAX_RECENT_HISTORY)
      : [],
  };
}

function migrateGlobalAirlineState(
  rawAirline: GlobalAirlineState,
  safeNowMs: TimestampMs,
): GlobalAirlineState {
  const hubLevel =
    typeof rawAirline.hubLevel === 'number' && Number.isFinite(rawAirline.hubLevel)
      ? Math.max(1, Math.min(GLOBAL_AIRLINE_CONFIG.MAX_HUB_LEVEL, Math.floor(rawAirline.hubLevel)))
      : 1;
  const reputation =
    typeof rawAirline.reputation === 'number' && Number.isFinite(rawAirline.reputation)
      ? Math.max(0, Math.min(100, Math.round(rawAirline.reputation)))
      : 55;
  const fleetHealthPct =
    typeof rawAirline.fleetHealthPct === 'number' && Number.isFinite(rawAirline.fleetHealthPct)
      ? Math.max(
          GLOBAL_AIRLINE_CONFIG.MIN_SAFE_FLEET_HEALTH_PCT,
          Math.min(100, rawAirline.fleetHealthPct),
        )
      : 100;
  const zeroFleet = createZeroFleetCounts();
  const owned = rawAirline.ownedFleet ?? zeroFleet;

  return {
    hubLevel,
    reputation,
    fleetHealthPct,
    unlockedRegions:
      Array.isArray(rawAirline.unlockedRegions) && rawAirline.unlockedRegions.length > 0
        ? rawAirline.unlockedRegions
        : ['europe'],
    ownedFleet: {
      regional: Math.max(0, Math.floor(owned.regional ?? 0)),
      narrowbody: Math.max(0, Math.floor(owned.narrowbody ?? 0)),
      widebody: Math.max(0, Math.floor(owned.widebody ?? 0)),
      freighter: Math.max(0, Math.floor(owned.freighter ?? 0)),
    },
    activeRoutes: Array.isArray(rawAirline.activeRoutes) ? rawAirline.activeRoutes : [],
    opsDirectorHired: Boolean(rawAirline.opsDirectorHired),
    opsDirectorAutoMaintain: Boolean(rawAirline.opsDirectorAutoMaintain),
    lastOpsTickAtMs:
      typeof rawAirline.lastOpsTickAtMs === 'number' && Number.isFinite(rawAirline.lastOpsTickAtMs)
        ? rawAirline.lastOpsTickAtMs
        : safeNowMs,
  };
}

function migrateNeobankState(
  rawBank: NeobankState,
  fallbackEquity: MoneyString,
  safeNowMs: TimestampMs,
): NeobankState {
  const charterLevel =
    typeof rawBank.charterLevel === 'number' && Number.isFinite(rawBank.charterLevel)
      ? Math.max(1, Math.min(NEOBANK_CONFIG.MAX_CHARTER_LEVEL, Math.floor(rawBank.charterLevel)))
      : 1;
  const reputation =
    typeof rawBank.reputation === 'number' && Number.isFinite(rawBank.reputation)
      ? Math.max(0, Math.min(100, Math.round(rawBank.reputation)))
      : 58;
  return {
    charterLevel,
    reputation,
    bankEquity: isFiniteDecimalString(rawBank.bankEquity) ? rawBank.bankEquity : fallbackEquity,
    customerDeposits: isFiniteDecimalString(rawBank.customerDeposits)
      ? rawBank.customerDeposits
      : ZERO_MONEY,
    activeLoans: isFiniteDecimalString(rawBank.activeLoans) ? rawBank.activeLoans : ZERO_MONEY,
    depositRatePct:
      typeof rawBank.depositRatePct === 'number' && Number.isFinite(rawBank.depositRatePct)
        ? rawBank.depositRatePct
        : 6.0,
    loanRatePct:
      typeof rawBank.loanRatePct === 'number' && Number.isFinite(rawBank.loanRatePct)
        ? rawBank.loanRatePct
        : 10.5,
    creditRiskTier: rawBank.creditRiskTier ?? 'balanced',
    unlockedProducts: Array.isArray(rawBank.unlockedProducts) ? rawBank.unlockedProducts : [],
    riskOfficerHired: Boolean(rawBank.riskOfficerHired),
    riskOfficerAutoShield: Boolean(rawBank.riskOfficerAutoShield),
    lastBankTickAtMs:
      typeof rawBank.lastBankTickAtMs === 'number' && Number.isFinite(rawBank.lastBankTickAtMs)
        ? rawBank.lastBankTickAtMs
        : safeNowMs,
  };
}

function migratePropertyDeveloperState(
  raw: PropertyDeveloperState,
): PropertyDeveloperState {
  const developerLevel =
    typeof raw.developerLevel === 'number' && Number.isFinite(raw.developerLevel)
      ? Math.max(1, Math.min(PROPERTY_DEVELOPER_CONFIG.MAX_LEVEL, Math.floor(raw.developerLevel)))
      : 1;
  return {
    developerLevel,
    heldUnitsCount:
      typeof raw.heldUnitsCount === 'number' && Number.isFinite(raw.heldUnitsCount)
        ? Math.max(0, Math.floor(raw.heldUnitsCount))
        : 0,
    heldHourlyRent: isFiniteDecimalString(raw.heldHourlyRent) ? raw.heldHourlyRent : ZERO_MONEY,
    completedProjects:
      typeof raw.completedProjects === 'number' && Number.isFinite(raw.completedProjects)
        ? Math.max(0, Math.floor(raw.completedProjects))
        : 0,
    activeProject: raw.activeProject ?? null,
    reputation:
      typeof raw.reputation === 'number' && Number.isFinite(raw.reputation)
        ? Math.max(0, Math.min(100, Math.round(raw.reputation)))
        : 45,
  };
}

function migrateFashionHouseState(raw: FashionHouseState): FashionHouseState {
  const boutiquesLevel =
    typeof raw.boutiquesLevel === 'number' && Number.isFinite(raw.boutiquesLevel)
      ? Math.max(1, Math.min(FASHION_HOUSE_CONFIG.MAX_LEVEL, Math.floor(raw.boutiquesLevel)))
      : 1;
  const activeDropId = raw.activeDropId ?? null;
  const activeDropEndsAtMs =
    typeof raw.activeDropEndsAtMs === 'number' && Number.isFinite(raw.activeDropEndsAtMs)
      ? Math.max(0, raw.activeDropEndsAtMs)
      : 0;
  const rawCooldown =
    typeof raw.dropCooldownEndsAtMs === 'number' && Number.isFinite(raw.dropCooldownEndsAtMs)
      ? Math.max(0, raw.dropCooldownEndsAtMs)
      : 0;
  const dropCooldownEndsAtMs =
    activeDropId !== null && activeDropEndsAtMs > 0
      ? Math.max(rawCooldown, activeDropEndsAtMs)
      : rawCooldown;
  return {
    boutiquesLevel,
    positioning: raw.positioning ?? 'pret_a_porter',
    prestige:
      typeof raw.prestige === 'number' && Number.isFinite(raw.prestige)
        ? Math.max(0, Math.min(100, Math.round(raw.prestige)))
        : 42,
    collectionsLaunched:
      typeof raw.collectionsLaunched === 'number' && Number.isFinite(raw.collectionsLaunched)
        ? Math.max(0, Math.floor(raw.collectionsLaunched))
        : 0,
    activeDropId,
    activeDropEndsAtMs,
    dropCooldownEndsAtMs,
  };
}

function migrateAiLabState(raw: AiLabState): AiLabState {
  const clusterLevel =
    typeof raw.clusterLevel === 'number' && Number.isFinite(raw.clusterLevel)
      ? Math.max(1, Math.min(AI_LAB_CONFIG.MAX_LEVEL, Math.floor(raw.clusterLevel)))
      : 1;
  const unlockedModels = Array.isArray(raw.unlockedModels) && raw.unlockedModels.length > 0
    ? raw.unlockedModels
    : ['v1_assistant' as const];
  return {
    clusterLevel,
    computeMode: raw.computeMode ?? 'balanced',
    activeModelId: raw.activeModelId ?? 'v1_assistant',
    unlockedModels,
    researchBonusPct:
      typeof raw.researchBonusPct === 'number' && Number.isFinite(raw.researchBonusPct)
        ? Math.max(0, Math.min(40, Math.round(raw.researchBonusPct)))
        : 0,
    activeTraining: raw.activeTraining ?? null,
    reputation:
      typeof raw.reputation === 'number' && Number.isFinite(raw.reputation)
        ? Math.max(0, Math.min(100, Math.round(raw.reputation)))
        : 60,
  };
}

function normalizeBusinessForCurrentSchema(
  biz: BusinessEntity,
  safeNowMs: TimestampMs,
): BusinessEntity {
  if (biz.sectorId === 'coffee_chain' && biz.coffeeState && biz.coffeeState.franchiseLevel !== undefined) {
    return {
      ...biz,
      coffeeState: {
        ...biz.coffeeState,
        franchiseLevel: Number.isFinite(biz.coffeeState.franchiseLevel)
          ? Math.max(0, Math.min(5, Math.floor(biz.coffeeState.franchiseLevel)))
          : 0,
      },
    };
  }
  if (
    biz.sectorId === 'ev_automaker' &&
    biz.evState &&
    (biz.evState.pricingMode !== undefined || biz.evState.chargerNetworkLevel !== undefined)
  ) {
    return {
      ...biz,
      evState: {
        ...biz.evState,
        ...(biz.evState.pricingMode !== undefined ? { pricingMode: biz.evState.pricingMode } : {}),
        ...(biz.evState.chargerNetworkLevel !== undefined
          ? {
              chargerNetworkLevel: Number.isFinite(biz.evState.chargerNetworkLevel)
                ? Math.max(0, Math.min(5, Math.floor(biz.evState.chargerNetworkLevel)))
                : 0,
            }
          : {}),
      },
    };
  }
  if (biz.sectorId === 'game_studio' && biz.gameStudioState) {
    return {
      ...biz,
      gameStudioState: migrateGameStudioState(biz.gameStudioState, safeNowMs),
    };
  }
  if (biz.sectorId === 'saas_startup' && biz.saasState) {
    return {
      ...biz,
      saasState: migrateSaasState(biz.saasState, safeNowMs),
    };
  }
  if (biz.sectorId === 'auction_house' && biz.auctionState) {
    return {
      ...biz,
      auctionState: migrateAuctionHouseState(biz.auctionState, safeNowMs),
    };
  }
  if (biz.sectorId === 'global_airline' && biz.airlineState) {
    return {
      ...biz,
      airlineState: migrateGlobalAirlineState(biz.airlineState, safeNowMs),
    };
  }
  if (biz.sectorId === 'neobank' && biz.neobankState) {
    return {
      ...biz,
      neobankState: migrateNeobankState(biz.neobankState, biz.valuation, safeNowMs),
    };
  }
  if (biz.sectorId === 'property_developer' && biz.propertyDeveloperState) {
    return {
      ...biz,
      propertyDeveloperState: migratePropertyDeveloperState(biz.propertyDeveloperState),
    };
  }
  if (biz.sectorId === 'fashion_house' && biz.fashionState) {
    return {
      ...biz,
      fashionState: migrateFashionHouseState(biz.fashionState),
    };
  }
  if (biz.sectorId === 'ai_lab' && biz.aiLabState) {
    return {
      ...biz,
      aiLabState: migrateAiLabState(biz.aiLabState),
    };
  }
  if (biz.mergerId && !biz.mergerOps) {
    return {
      ...biz,
      mergerOps: createInitialMergerOpsState(),
    };
  }
  return biz;
}

function normalizeBusinessPendingUpgrade(biz: BusinessEntity): BusinessEntity {
  if (biz.pendingUpgrade === undefined) {
    return biz;
  }
  if (
    biz.pendingUpgrade === null ||
    typeof biz.pendingUpgrade.targetLevel !== 'number' ||
    !Number.isFinite(biz.pendingUpgrade.targetLevel) ||
    typeof biz.pendingUpgrade.completesAtMs !== 'number' ||
    !Number.isFinite(biz.pendingUpgrade.completesAtMs) ||
    !isFiniteDecimalString(biz.pendingUpgrade.costPaid)
  ) {
    return { ...biz, pendingUpgrade: null };
  }
  return biz;
}

function normalizeHoldingsState(
  rawHoldings: unknown,
  supportedBusinesses: readonly BusinessEntity[],
  safeNowMs: TimestampMs,
): readonly HoldingEntity[] {
  if (!Array.isArray(rawHoldings)) {
    return [];
  }
  const businessById = new Map(supportedBusinesses.map((b) => [b.id, b]));
  const claimedBusinessIds = new Set<string>();
  const normalized: HoldingEntity[] = [];

  for (const item of rawHoldings) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<HoldingEntity>;
    if (typeof raw.id !== 'string' || typeof raw.name !== 'string') continue;
    const blueprint = raw.blueprintId
      ? findNonDestructiveHoldingBlueprint(raw.blueprintId)
      : undefined;
    if (!blueprint) continue;

    const tier =
      typeof raw.tier === 'number' && Number.isFinite(raw.tier)
        ? Math.max(1, Math.min(blueprint.tiers.length, Math.floor(raw.tier)))
        : 1;
    const maxMembers =
      blueprint.tiers[tier - 1]?.maxMembers ?? blueprint.tiers[0]!.maxMembers;

    const rawMembers = Array.isArray(raw.memberBusinessIds) ? raw.memberBusinessIds : [];
    const members: string[] = [];
    for (const memberId of rawMembers) {
      if (members.length >= maxMembers) break;
      if (typeof memberId !== 'string') continue;
      if (claimedBusinessIds.has(memberId)) continue;
      const biz = businessById.get(memberId);
      if (!biz || biz.mergerId) continue;
      if (
        blueprint.compatibleSectors.length > 0 &&
        !blueprint.compatibleSectors.includes(biz.sectorId)
      ) {
        continue;
      }
      claimedBusinessIds.add(memberId);
      members.push(memberId);
    }

    if (members.length < blueprint.minMembers) continue;

    normalized.push({
      id: raw.id,
      name: raw.name.trim() || blueprint.id,
      blueprintId: blueprint.id,
      memberBusinessIds: members,
      tier,
      headquartersInvestment: isFiniteDecimalString(raw.headquartersInvestment)
        ? raw.headquartersInvestment
        : blueprint.creationCost,
      createdAtMs:
        typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
          ? raw.createdAtMs
          : safeNowMs,
    });
  }

  return normalized;
}

function normalizeEcosystemLinksState(
  rawLinks: unknown,
  supportedBusinesses: readonly BusinessEntity[],
  safeNowMs: TimestampMs,
): readonly EcosystemLinkInstance[] {
  if (!Array.isArray(rawLinks)) {
    return [];
  }
  const businessById = new Map(supportedBusinesses.map((b) => [b.id, b]));
  const seenBlueprints = new Set<string>();
  const normalized: EcosystemLinkInstance[] = [];

  for (const item of rawLinks) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<EcosystemLinkInstance>;
    if (
      typeof raw.id !== 'string' ||
      typeof raw.blueprintId !== 'string' ||
      typeof raw.sourceBusinessId !== 'string' ||
      typeof raw.targetBusinessId !== 'string'
    ) {
      continue;
    }
    if (raw.sourceBusinessId === raw.targetBusinessId || seenBlueprints.has(raw.blueprintId)) {
      continue;
    }
    const spec = findEcosystemLinkBlueprint(raw.blueprintId);
    const sourceBiz = businessById.get(raw.sourceBusinessId);
    const targetBiz = businessById.get(raw.targetBusinessId);
    if (!spec || !sourceBiz || !targetBiz || sourceBiz.mergerId || targetBiz.mergerId) {
      continue;
    }
    if (sourceBiz.sectorId !== spec.sourceSector || targetBiz.sectorId !== spec.targetSector) {
      continue;
    }
    seenBlueprints.add(raw.blueprintId);
    normalized.push({
      id: raw.id,
      blueprintId: raw.blueprintId,
      sourceBusinessId: raw.sourceBusinessId,
      targetBusinessId: raw.targetBusinessId,
      createdAtMs:
        typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
          ? raw.createdAtMs
          : safeNowMs,
    });
  }

  return normalized;
}

function normalizeEmpireProgressionState(
  rawProgression: unknown,
  fromVersion: number,
  businessesCount: number,
  safeNowMs: TimestampMs,
): EmpireProgressionState {
  const preV7Min =
    fromVersion < 7
      ? getDefaultPreV7PreservedSlots(businessesCount)
      : Math.max(EMPIRE_RANKS_CATALOG[0]!.maxBusinessSlots, businessesCount);

  if (!rawProgression || typeof rawProgression !== 'object') {
    return createInitialEmpireProgression(safeNowMs, preV7Min);
  }

  const raw = rawProgression as Partial<EmpireProgressionState>;
  const validRankIds = new Set<EmpireRankId>(EMPIRE_RANKS_CATALOG.map((r) => r.id));
  const unlockedRankId: EmpireRankId =
    typeof raw.unlockedRankId === 'string' && validRankIds.has(raw.unlockedRankId)
      ? raw.unlockedRankId
      : EMPIRE_RANKS_CATALOG[0]!.id;

  const unlockedAtMs =
    typeof raw.unlockedAtMs === 'number' && Number.isFinite(raw.unlockedAtMs)
      ? raw.unlockedAtMs
      : safeNowMs;

  const preservedSlotCapacity =
    typeof raw.preservedSlotCapacity === 'number' &&
    Number.isFinite(raw.preservedSlotCapacity) &&
    raw.preservedSlotCapacity >= 1
      ? Math.max(preV7Min, Math.floor(raw.preservedSlotCapacity))
      : preV7Min;

  return {
    unlockedRankId,
    unlockedAtMs,
    preservedSlotCapacity,
  };
}

const VALID_BANK_CARD_IDS = new Set<BankCardId>(BANK_CARDS.map((c) => c.id));
const VALID_ACHIEVEMENT_IDS = new Set<string>(ACHIEVEMENTS_CATALOG.map((a) => a.id));
const VALID_DAILY_METRICS = new Set<DailyContractMetricId>([
  'taps_performed',
  'cash_earned',
  'business_opened_or_upgraded',
  'investments_bought',
  'sector_projects_launched',
  'auctions_sold',
  'crisis_resolved',
]);

function normalizeSelectedCardId(rawCardId: unknown): BankCardId {
  if (typeof rawCardId === 'string' && VALID_BANK_CARD_IDS.has(rawCardId as BankCardId)) {
    return rawCardId as BankCardId;
  }
  return 'base';
}

function normalizeAchievementsState(raw: unknown, safeNowMs: TimestampMs): AchievementsState {
  if (!raw || typeof raw !== 'object') {
    return createInitialAchievementsState();
  }
  const obj = raw as Partial<AchievementsState>;
  const seen = new Set<string>();
  const unlocked: UnlockedAchievementRecord[] = [];
  if (Array.isArray(obj.unlocked)) {
    for (const item of obj.unlocked) {
      if (
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        VALID_ACHIEVEMENT_IDS.has(item.id) &&
        !seen.has(item.id)
      ) {
        seen.add(item.id);
        unlocked.push({
          id: item.id,
          unlockedAtMs:
            typeof item.unlockedAtMs === 'number' && Number.isFinite(item.unlockedAtMs)
              ? item.unlockedAtMs
              : safeNowMs,
          syncedToPlayGames: Boolean(item.syncedToPlayGames),
        });
      }
    }
  }
  const rawCounters = obj.counters;
  const clampCount = (val: unknown): number =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
  const clampMoney = (val: unknown, fallback: string): string =>
    isFiniteDecimalString(val) && toDecimal(val).greaterThanOrEqualTo(0)
      ? toMoneyString(toDecimal(val))
      : fallback;

  return {
    unlocked,
    counters: {
      crisesResolved: clampCount(rawCounters?.crisesResolved ?? DEFAULT_ACHIEVEMENTS_COUNTERS.crisesResolved),
      positiveCrisesResolved: clampCount(
        rawCounters?.positiveCrisesResolved ?? DEFAULT_ACHIEVEMENTS_COUNTERS.positiveCrisesResolved,
      ),
      auctionsWonAndSold: clampCount(rawCounters?.auctionsWonAndSold ?? DEFAULT_ACHIEVEMENTS_COUNTERS.auctionsWonAndSold),
      profitableRestoredAuctions: clampCount(
        rawCounters?.profitableRestoredAuctions ?? DEFAULT_ACHIEVEMENTS_COUNTERS.profitableRestoredAuctions,
      ),
      projectsCompletedOrLaunched: clampCount(
        rawCounters?.projectsCompletedOrLaunched ?? DEFAULT_ACHIEVEMENTS_COUNTERS.projectsCompletedOrLaunched,
      ),
      esportsTournamentsWon: clampCount(
        rawCounters?.esportsTournamentsWon ?? DEFAULT_ACHIEVEMENTS_COUNTERS.esportsTournamentsWon,
      ),
      excellentGamesReleased: clampCount(
        rawCounters?.excellentGamesReleased ?? DEFAULT_ACHIEVEMENTS_COUNTERS.excellentGamesReleased,
      ),
      propertyProjectsCompleted: clampCount(
        rawCounters?.propertyProjectsCompleted ?? DEFAULT_ACHIEVEMENTS_COUNTERS.propertyProjectsCompleted,
      ),
      fashionCollectionsLaunched: clampCount(
        rawCounters?.fashionCollectionsLaunched ?? DEFAULT_ACHIEVEMENTS_COUNTERS.fashionCollectionsLaunched,
      ),
      fullContractDaysCompleted: clampCount(
        rawCounters?.fullContractDaysCompleted ?? DEFAULT_ACHIEVEMENTS_COUNTERS.fullContractDaysCompleted,
      ),
      profitableInvestmentSales: clampCount(
        rawCounters?.profitableInvestmentSales ?? DEFAULT_ACHIEVEMENTS_COUNTERS.profitableInvestmentSales,
      ),
      realizedInvestmentProfit: clampMoney(
        rawCounters?.realizedInvestmentProfit,
        DEFAULT_ACHIEVEMENTS_COUNTERS.realizedInvestmentProfit,
      ),
      peakRealizedInvestmentProfit: clampMoney(
        rawCounters?.peakRealizedInvestmentProfit,
        DEFAULT_ACHIEVEMENTS_COUNTERS.peakRealizedInvestmentProfit,
      ),
      peakNetWorth: clampMoney(
        rawCounters?.peakNetWorth,
        DEFAULT_ACHIEVEMENTS_COUNTERS.peakNetWorth,
      ),
    },
  };
}

const VALID_DAILY_DIFFICULTIES = new Set<DailyContractDifficulty>(['easy', 'medium', 'hard']);
const FALLBACK_DIFFICULTY_BY_INDEX: readonly DailyContractDifficulty[] = [
  'easy',
  'medium',
  'hard',
];

function normalizeDailyContractsState(
  raw: unknown,
  safeNowMs: TimestampMs,
  seed: number,
): DailyContractsState {
  if (!raw || typeof raw !== 'object') {
    return createInitialDailyContractsState(safeNowMs, seed);
  }
  const obj = raw as Partial<DailyContractsState>;
  if (typeof obj.utcDayKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.utcDayKey)) {
    return createInitialDailyContractsState(safeNowMs, seed);
  }
  const contracts: DailyContractItem[] = [];
  if (Array.isArray(obj.contracts)) {
    for (let idx = 0; idx < obj.contracts.length; idx += 1) {
      const c = obj.contracts[idx];
      if (
        c &&
        typeof c === 'object' &&
        typeof c.id === 'string' &&
        typeof c.templateId === 'string' &&
        typeof c.metric === 'string' &&
        VALID_DAILY_METRICS.has(c.metric as DailyContractMetricId) &&
        typeof c.titleKey === 'string' &&
        typeof c.descriptionKey === 'string' &&
        typeof c.targetValue === 'number' &&
        Number.isFinite(c.targetValue) &&
        c.targetValue >= 1 &&
        isFiniteDecimalString(c.rewardCash)
      ) {
        const target = Math.floor(c.targetValue);
        const progress =
          typeof c.progressValue === 'number' && Number.isFinite(c.progressValue) && c.progressValue >= 0
            ? Math.min(target, Math.floor(c.progressValue))
            : 0;
        const difficulty: DailyContractDifficulty =
          typeof c.difficulty === 'string' &&
          VALID_DAILY_DIFFICULTIES.has(c.difficulty as DailyContractDifficulty)
            ? (c.difficulty as DailyContractDifficulty)
            : (FALLBACK_DIFFICULTY_BY_INDEX[idx] ?? 'medium');
        contracts.push({
          id: c.id,
          templateId: c.templateId,
          difficulty,
          metric: c.metric as DailyContractMetricId,
          titleKey: c.titleKey,
          descriptionKey: c.descriptionKey,
          targetValue: target,
          progressValue: progress,
          ...(isFiniteDecimalString(c.targetMoney) ? { targetMoney: c.targetMoney } : {}),
          ...(isFiniteDecimalString(c.progressMoney) ? { progressMoney: c.progressMoney } : {}),
          ...(isFiniteDecimalString(c.referenceNetWorth)
            ? { referenceNetWorth: c.referenceNetWorth }
            : {}),
          rewardCash: c.rewardCash,
          claimed: Boolean(c.claimed),
        });
      }
    }
  }
  const clampInt = (val: unknown): number =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
  const streakDays = clampInt(obj.streakDays);
  const bestStreakDays = Math.max(streakDays, clampInt(obj.bestStreakDays));
  return {
    utcDayKey: obj.utcDayKey,
    contracts,
    allCompletedClaimed: Boolean(obj.allCompletedClaimed),
    streakBonusCash: isFiniteDecimalString(obj.streakBonusCash) ? obj.streakBonusCash : '250.00',
    ...(typeof obj.streakBonusRatio === 'string' && isFiniteDecimalString(obj.streakBonusRatio)
      ? { streakBonusRatio: obj.streakBonusRatio }
      : {}),
    ...(isFiniteDecimalString(obj.referenceNetWorth)
      ? { referenceNetWorth: obj.referenceNetWorth }
      : {}),
    ...(isFiniteDecimalString(obj.referenceHourlyNet)
      ? { referenceHourlyNet: obj.referenceHourlyNet }
      : {}),
    streakDays,
    bestStreakDays,
    lastCompletedDayKey:
      typeof obj.lastCompletedDayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.lastCompletedDayKey)
        ? obj.lastCompletedDayKey
        : null,
    totalContractsClaimed: clampInt(obj.totalContractsClaimed),
  };
}

/**
 * Pure incremental save migrator handling v1 -> v2 -> v3 -> v4 -> v5 -> v6 -> v7 -> v13 normalization.
 * Rejects future schema versions and malformed payloads explicitly instead of dropping data.
 */
function normalizeFinancialPortfolioStats(
  raw: unknown,
): FinancialPortfolioStats | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined;
  }
  const stats = raw as Partial<FinancialPortfolioStats>;
  let dividendAccruedFraction = '0';
  if (isFiniteDecimalString(stats.dividendAccruedFraction)) {
    const fracDec = toDecimal(stats.dividendAccruedFraction);
    if (fracDec.greaterThanOrEqualTo(0) && fracDec.lessThan('0.01')) {
      dividendAccruedFraction = stats.dividendAccruedFraction;
    }
  }
  return {
    totalDividendsEarned: isFiniteDecimalString(stats.totalDividendsEarned)
      ? stats.totalDividendsEarned
      : ZERO_MONEY,
    totalFeesPaid: isFiniteDecimalString(stats.totalFeesPaid)
      ? stats.totalFeesPaid
      : ZERO_MONEY,
    totalRealizedProfit: isFiniteDecimalString(stats.totalRealizedProfit)
      ? stats.totalRealizedProfit
      : ZERO_MONEY,
    dividendAccruedFraction,
  };
}

export function migrateRawGameState(
  raw: unknown,
  nowMs: TimestampMs = Date.now(),
): RawMigrationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      reason: 'corrupted',
      message: 'Save payload is not a JSON object.',
    };
  }

  const record = raw as Record<string, unknown>;
  const rawVersion = record.schemaVersion;
  let fromVersion = 1;

  if (rawVersion !== undefined) {
    if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
      return {
        ok: false,
        reason: 'corrupted',
        message: 'Save payload contains invalid schemaVersion.',
      };
    }
    fromVersion = rawVersion;
  }

  if (fromVersion > SAVE_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'incompatible_version',
      detectedVersion: fromVersion,
      message: `Save schemaVersion ${fromVersion} is newer than supported version ${SAVE_SCHEMA_VERSION}.`,
    };
  }

  const candidate = raw as Partial<GameState>;
  if (
    !candidate.profile ||
    typeof candidate.profile !== 'object' ||
    !isFiniteDecimalString(candidate.profile.balance) ||
    !Array.isArray(candidate.businesses) ||
    !candidate.economy ||
    typeof candidate.economy !== 'object'
  ) {
    return {
      ok: false,
      reason: 'corrupted',
      detectedVersion: fromVersion,
      message: 'Save payload is missing required profile, businesses, or economy structures.',
    };
  }

  const legacyRng = normalizeRngState(candidate.rng);
  if (!legacyRng) {
    return {
      ok: false,
      reason: 'corrupted',
      detectedVersion: fromVersion,
      message: 'Save payload contains invalid RNG state.',
    };
  }

  const cyclePhase = candidate.economy.cyclePhase;
  if (typeof cyclePhase !== 'string' || !VALID_CYCLE_PHASES.has(cyclePhase)) {
    return {
      ok: false,
      reason: 'corrupted',
      detectedVersion: fromVersion,
      message: 'Save payload contains invalid economy cyclePhase.',
    };
  }

  try {
    const safeNowMs = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : 0;

    // Step v1 -> v2 base normalization
    const tapLevel =
      typeof candidate.profile.tapLevel === 'number' &&
      Number.isFinite(candidate.profile.tapLevel) &&
      candidate.profile.tapLevel >= 1
        ? Math.floor(candidate.profile.tapLevel)
        : 1;

    const totalTaps =
      typeof candidate.profile.totalTaps === 'number' &&
      Number.isFinite(candidate.profile.totalTaps) &&
      candidate.profile.totalTaps >= 0
        ? Math.floor(candidate.profile.totalTaps)
        : 0;

    const totalEarnedLifetime = isFiniteDecimalString(candidate.profile.totalEarnedLifetime)
      ? candidate.profile.totalEarnedLifetime
      : candidate.profile.balance;

    const accruedFraction = isFiniteDecimalString(candidate.profile.accruedFraction)
      ? candidate.profile.accruedFraction
      : '0';

    // Refund unsupported legacy sector valuations into cash balance cleanly & normalize v6 sector state
    let migratedBalance = candidate.profile.balance;
    const supportedBusinesses: BusinessEntity[] = [];
    for (const biz of candidate.businesses) {
      if (biz && typeof biz.sectorId === 'string' && isSupportedBusinessSectorId(biz.sectorId)) {
        supportedBusinesses.push(
          normalizeBusinessPendingUpgrade(normalizeBusinessForCurrentSchema(biz, safeNowMs)),
        );
      } else if (biz && isFiniteDecimalString(biz.valuation)) {
        migratedBalance = addMoney(migratedBalance, biz.valuation);
      }
    }

    // Step v3 -> v4: domain-isolated PRNG streams & monotonic transaction sequence
    let rngStreams: DomainRngStreams = isValidDomainStreams(candidate.rngStreams)
      ? candidate.rngStreams
      : deriveDomainRngStreamsFromLegacy(legacyRng);

    let market: MarketState | undefined = candidate.market;
    if (!market || !market.stocks || !market.crypto) {
      const [initMarket, updatedMarketRng] = createInitialMarketState(rngStreams.market, safeNowMs);
      market = initMarket;
      rngStreams = { ...rngStreams, market: updatedMarketRng };
    } else {
      const [patchedMarket, updatedMarketRng] = normalizeMarketStateForSchemaV17(
        market,
        rngStreams.market,
        safeNowMs,
        { anchorNewCommoditiesToFair: true },
      );
      market = patchedMarket;
      rngStreams = { ...rngStreams, market: updatedMarketRng };
    }

    // Step v2->v3->v4->v5 residence & independent 3-chamber vault migration
    const residence = migrateResidenceState(candidate.residence);

    const nextTxSeq =
      typeof candidate.profile.nextTxSeq === 'number' &&
      Number.isInteger(candidate.profile.nextTxSeq) &&
      candidate.profile.nextTxSeq >= 1
        ? candidate.profile.nextTxSeq
        : 1;

    const lastTickAtMs =
      typeof candidate.lastTickAtMs === 'number' && Number.isFinite(candidate.lastTickAtMs)
        ? candidate.lastTickAtMs
        : safeNowMs;

    const lastSavedAtMs =
      typeof candidate.lastSavedAtMs === 'number' && Number.isFinite(candidate.lastSavedAtMs)
        ? candidate.lastSavedAtMs
        : safeNowMs;

    const defaultClockMeta = createInitialClockMeta(Math.max(lastTickAtMs, lastSavedAtMs));
    const rawClockMeta = candidate.clockMeta;
    const clockMeta =
      rawClockMeta && typeof rawClockMeta === 'object'
        ? {
            maxObservedWallClockMs:
              typeof rawClockMeta.maxObservedWallClockMs === 'number' &&
              Number.isFinite(rawClockMeta.maxObservedWallClockMs)
                ? Math.max(rawClockMeta.maxObservedWallClockMs, lastTickAtMs)
                : defaultClockMeta.maxObservedWallClockMs,
            totalClockRollbacks:
              typeof rawClockMeta.totalClockRollbacks === 'number' &&
              Number.isFinite(rawClockMeta.totalClockRollbacks) &&
              rawClockMeta.totalClockRollbacks >= 0
                ? Math.floor(rawClockMeta.totalClockRollbacks)
                : 0,
            lastRollbackAtMs:
              typeof rawClockMeta.lastRollbackAtMs === 'number' &&
              Number.isFinite(rawClockMeta.lastRollbackAtMs)
                ? rawClockMeta.lastRollbackAtMs
                : null,
            lastRollbackDeltaMs:
              typeof rawClockMeta.lastRollbackDeltaMs === 'number' &&
              Number.isFinite(rawClockMeta.lastRollbackDeltaMs) &&
              rawClockMeta.lastRollbackDeltaMs >= 0
                ? rawClockMeta.lastRollbackDeltaMs
                : 0,
          }
        : defaultClockMeta;

    const normalizedHoldings = normalizeHoldingsState(
      candidate.holdings,
      supportedBusinesses,
      safeNowMs,
    );
    const normalizedLinks = normalizeEcosystemLinksState(
      candidate.ecosystemLinks,
      supportedBusinesses,
      safeNowMs,
    );
    const initialProgression = normalizeEmpireProgressionState(
      candidate.empireProgression,
      fromVersion,
      supportedBusinesses.length,
      safeNowMs,
    );

    // Immutable base seed for deterministic R2 real estate lease outcomes.
    const realEstateSeed =
      typeof candidate.realEstateSeed === 'number' &&
      Number.isFinite(candidate.realEstateSeed) &&
      Number.isInteger(candidate.realEstateSeed)
        ? candidate.realEstateSeed >>> 0
        : deriveImmutableRealEstateSeedFromRng(rngStreams.gameplay);

    // RE-005 fix: validate, deduplicate, and normalize ownedProperties while preserving legacy contracts.
    const rawOwnedProperties: OwnedProperty[] = normalizeOwnedProperties(
      candidate.ownedProperties,
      realEstateSeed,
      safeNowMs,
    );

    // Step v15 -> v16: honest ownership history (never fabricate previously sold items).
    const sanitizedSectorHistoryInput = Array.isArray(candidate.ownedSectorHistory)
      ? candidate.ownedSectorHistory.filter(
          (id): id is BusinessEntity['sectorId'] =>
            typeof id === 'string' && isSupportedBusinessSectorId(id),
        )
      : [];
    const ownedSectorHistory = appendUniqueSectorHistory(
      sanitizedSectorHistoryInput,
      ...supportedBusinesses.map((b) => b.sectorId),
    );

    const sanitizedPropertyHistoryInput = Array.isArray(candidate.ownedPropertyHistory)
      ? candidate.ownedPropertyHistory.filter((id): id is string => typeof id === 'string')
      : [];
    const ownedPropertyHistory = appendUniquePropertyHistory(
      sanitizedPropertyHistoryInput,
      ...rawOwnedProperties
        .map((p) => (p && typeof p.propertyId === 'string' ? p.propertyId : ''))
        .filter((id) => id.length > 0),
    );

    const draftNormalized: GameState = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      profile: {
        id: typeof candidate.profile.id === 'string' ? candidate.profile.id : 'player-1',
        bossName: typeof candidate.profile.bossName === 'string' ? candidate.profile.bossName : 'Boss',
        balance: migratedBalance,
        totalEarnedLifetime,
        totalTaps,
        tapLevel,
        baseTapReward: getTapReward(tapLevel),
        accruedFraction,
        claimedRewardIds: Array.isArray(candidate.profile.claimedRewardIds)
          ? candidate.profile.claimedRewardIds.filter((id): id is string => typeof id === 'string')
          : [],
        nextTxSeq,
        ...(candidate.profile.coopDividendBridge &&
        typeof candidate.profile.coopDividendBridge === 'object'
          ? {
              coopDividendBridge: {
                watermarksByUserId: Object.fromEntries(
                  Object.entries(
                    candidate.profile.coopDividendBridge.watermarksByUserId ?? {},
                  ).filter(
                    (entry): entry is [string, number] =>
                      typeof entry[0] === 'string' &&
                      entry[0].length > 0 &&
                      typeof entry[1] === 'number' &&
                      Number.isSafeInteger(entry[1]) &&
                      entry[1] >= 0,
                  ),
                ),
                totalBridgedToSolo:
                  typeof candidate.profile.coopDividendBridge.totalBridgedToSolo === 'string' &&
                  toDecimal(candidate.profile.coopDividendBridge.totalBridgedToSolo).isFinite() &&
                  toDecimal(candidate.profile.coopDividendBridge.totalBridgedToSolo).gte(0)
                    ? toMoneyString(toDecimal(candidate.profile.coopDividendBridge.totalBridgedToSolo))
                    : ZERO_MONEY,
                ...(typeof candidate.profile.coopDividendBridge.totalContributedToCoop === 'string' &&
                toDecimal(candidate.profile.coopDividendBridge.totalContributedToCoop).isFinite() &&
                toDecimal(candidate.profile.coopDividendBridge.totalContributedToCoop).gte(0)
                  ? {
                      totalContributedToCoop: toMoneyString(
                        toDecimal(candidate.profile.coopDividendBridge.totalContributedToCoop),
                      ),
                    }
                  : {}),
                recentTxIds: Array.isArray(candidate.profile.coopDividendBridge.recentTxIds)
                  ? candidate.profile.coopDividendBridge.recentTxIds
                      .filter((id): id is string => typeof id === 'string' && id.length > 0)
                      .slice(-200)
                  : [],
              },
            }
          : {}),
      },
      businesses: supportedBusinesses,
      holdings: normalizedHoldings,
      ecosystemLinks: normalizedLinks,
      empireProgression: initialProgression,
      ownedFacilities: Array.isArray(candidate.ownedFacilities) ? candidate.ownedFacilities : [],
      ownedItems: Array.isArray(candidate.ownedItems) ? candidate.ownedItems : [],
      ownedCollectionIds: Array.isArray(candidate.ownedCollectionIds)
        ? candidate.ownedCollectionIds
        : [],
      selectedCardId: normalizeSelectedCardId(candidate.selectedCardId),
      market,
      stockHoldings: Array.isArray(candidate.stockHoldings) ? candidate.stockHoldings : [],
      ownedProperties: rawOwnedProperties,
      ownedSectorHistory,
      ownedPropertyHistory,
      realEstateSeed,
      cryptoHoldings: Array.isArray(candidate.cryptoHoldings) ? candidate.cryptoHoldings : [],
      ...(normalizeFinancialPortfolioStats(candidate.financialStats)
        ? { financialStats: normalizeFinancialPortfolioStats(candidate.financialStats) }
        : {}),
      economy: {
        ...candidate.economy,
        activeEvents: Array.isArray(candidate.economy.activeEvents)
          ? candidate.economy.activeEvents
          : [],
        trendingGameGenre:
          typeof candidate.economy.trendingGameGenre === 'string' &&
          GAME_STUDIO_CONFIG.GENRES.includes(candidate.economy.trendingGameGenre)
            ? candidate.economy.trendingGameGenre
            : 'rpg',
        lastUpdatedAtMs:
          typeof candidate.economy.lastUpdatedAtMs === 'number' &&
          Number.isFinite(candidate.economy.lastUpdatedAtMs)
            ? candidate.economy.lastUpdatedAtMs
            : safeNowMs,
      },
      newsFeed: Array.isArray(candidate.newsFeed) ? candidate.newsFeed : [],
      pendingCrisis: candidate.pendingCrisis ?? null,
      lastEventSpawnAtMs:
        typeof candidate.lastEventSpawnAtMs === 'number' &&
        Number.isFinite(candidate.lastEventSpawnAtMs)
          ? candidate.lastEventSpawnAtMs
          : safeNowMs,
      lastCrisisAtMs:
        typeof candidate.lastCrisisAtMs === 'number' &&
        Number.isFinite(candidate.lastCrisisAtMs)
          ? candidate.lastCrisisAtMs
          : safeNowMs,
      residence,
      adMonetization: normalizeAdMonetizationState(
        candidate.adMonetization,
        isEstablishedLegacySave(candidate, fromVersion),
      ),
      dailyContracts: normalizeDailyContractsState(
        candidate.dailyContracts,
        safeNowMs,
        rngStreams.gameplay.seed,
      ),
      achievements: normalizeAchievementsState(candidate.achievements, safeNowMs),
      playGamesSync: normalizePlayGamesSyncMetadata(
        candidate.playGamesSync,
        VALID_ACHIEVEMENT_IDS,
      ),
      ...(candidate.adBoosts && typeof candidate.adBoosts === 'object'
        ? {
            adBoosts: {
              tapBoostEndsAtMs:
                typeof candidate.adBoosts.tapBoostEndsAtMs === 'number' &&
                Number.isFinite(candidate.adBoosts.tapBoostEndsAtMs)
                  ? candidate.adBoosts.tapBoostEndsAtMs
                  : 0,
              tapBoostCooldownEndsAtMs:
                typeof candidate.adBoosts.tapBoostCooldownEndsAtMs === 'number' &&
                Number.isFinite(candidate.adBoosts.tapBoostCooldownEndsAtMs)
                  ? candidate.adBoosts.tapBoostCooldownEndsAtMs
                  : 0,
              tapBoostMultiplier:
                typeof candidate.adBoosts.tapBoostMultiplier === 'number' &&
                Number.isFinite(candidate.adBoosts.tapBoostMultiplier)
                  ? candidate.adBoosts.tapBoostMultiplier
                  : 6,
              incomeBoostEndsAtMs:
                typeof candidate.adBoosts.incomeBoostEndsAtMs === 'number' &&
                Number.isFinite(candidate.adBoosts.incomeBoostEndsAtMs)
                  ? candidate.adBoosts.incomeBoostEndsAtMs
                  : 0,
              incomeBoostBonusRatio:
                typeof candidate.adBoosts.incomeBoostBonusRatio === 'number' &&
                Number.isFinite(candidate.adBoosts.incomeBoostBonusRatio)
                  ? candidate.adBoosts.incomeBoostBonusRatio
                  : 0.3,
            },
          }
        : {}),
      rng: rngStreams.gameplay,
      rngStreams,
      clockMeta,
      lastTickAtMs,
      lastSavedAtMs,
    };

    const syncedProgression = buildNextEmpireProgression(
      draftNormalized.empireProgression,
      getNetWorth(draftNormalized),
      supportedBusinesses.length,
      safeNowMs,
    );
    const withProgression: GameState =
      syncedProgression === draftNormalized.empireProgression
        ? draftNormalized
        : { ...draftNormalized, empireProgression: syncedProgression };
    const withDaily = ensureDailyContractsCurrent(withProgression, safeNowMs);
    const evalRes = evaluateAchievements(withDaily, safeNowMs);
    const normalized = evalRes.state;

    return {
      ok: true,
      state: normalized,
      fromVersion,
      migrated: fromVersion < SAVE_SCHEMA_VERSION || !candidate.rngStreams || !candidate.profile.nextTxSeq,
      retroactiveUnlockedIds: evalRes.newlyUnlockedIds,
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'migration_error',
      detectedVersion: fromVersion,
      message: err instanceof Error ? err.message : 'Unexpected save migration failure.',
    };
  }
}
