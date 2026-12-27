import {
  ACHIEVEMENT_NON_META_COUNT,
  ACHIEVEMENTS_CATALOG,
  OBSIDIAN_LEGEND_ACHIEVEMENT_ID,
} from '@/config/achievements';
import { BANK_CARDS } from '@/config/cards';
import { ECONOMY_CONFIG } from '@/config/economy';
import { COLLECTION_CATEGORIES, COLLECTION_ITEMS } from '@/config/items';
import { STOCK_CATALOG } from '@/config/markets';
import {
  SAVE_SCHEMA_VERSION,
  buyCollectionItem,
  buyRealEstateProperty,
  buyStockShares,
  buyVehicleItem,
  claimDailyContractReward,
  claimDailyStreakBonus,
  createInitialGameState,
  createTapRateLimiterState,
  ensureDailyContractsCurrent,
  evaluateAchievements,
  getAchievementProgress,
  getAchievementsCatalogSummary,
  getDailyContractsSummary,
  getNextLockedEmpireThreshold,
  getPendingPlayGamesAchievementIds,
  incrementAchievementCounter,
  markAchievementsSyncedToPlayGames,
  migrateRawGameState,
  performTap,
  recordDailyContractMoneyProgress,
  recordDailyContractProgress,
  recordRealizedInvestmentProfit,
  resolveExecutiveCrisis,
  sellCryptoQuantity,
  sellStockShares,
  upgradeTapLevel,
  type GameState,
} from '@/engine';
import { resolvePlayGamesAchievementId } from '@/services/playGames';
import enLocale from '@/locales/en.json';
import esLocale from '@/locales/es.json';

import { FIXTURE_BASE_MS, RAW_V2_SAVE } from '../fixtures/saves';

function resolveKeyPath(obj: Record<string, unknown>, dotPath: string): unknown {
  let cursor: unknown = obj;
  for (const part of dotPath.split('.')) {
    if (!cursor || typeof cursor !== 'object') {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return cursor;
}

describe('Achievements Catalog Expansion (70) & Daily Contracts Discoverability', () => {
  it('maintains unique IDs, preserves all 17 original IDs & 6 exclusive cards, and provides complete EN/ES locales', () => {
    expect(ACHIEVEMENTS_CATALOG.length).toBeGreaterThanOrEqual(60);
    expect(ACHIEVEMENTS_CATALOG.length).toBe(70);
    expect(ACHIEVEMENT_NON_META_COUNT).toBe(69);

    const ids = ACHIEVEMENTS_CATALOG.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);

    const playKeys = ACHIEVEMENTS_CATALOG.map((a) => a.playGamesEnvKey);
    expect(new Set(playKeys).size).toBe(playKeys.length);

    const legacyIds = [
      'first_business',
      'rank_investor',
      'rank_tycoon',
      'rank_capital_boss',
      'diversified_portfolio',
      'holding_architect',
      'ecosystem_builder',
      'auction_master',
      'esports_champion',
      'first_investor',
      'stock_monopolist',
      'real_estate_mogul',
      'first_estate',
      'vault_titan',
      'collector_elite',
      'crisis_proof',
      'daily_streak_7',
    ];
    for (const legacyId of legacyIds) {
      expect(ids).toContain(legacyId);
    }

    const cardBacked = BANK_CARDS.filter((c) => c.unlockType === 'achievement');
    expect(cardBacked).toHaveLength(6);
    for (const card of cardBacked) {
      expect(ids).toContain(card.requiredAchievementId);
    }

    const enObj = enLocale as unknown as Record<string, unknown>;
    const esObj = esLocale as unknown as Record<string, unknown>;
    for (const spec of ACHIEVEMENTS_CATALOG) {
      expect(typeof resolveKeyPath(enObj, spec.titleKey)).toBe('string');
      expect(typeof resolveKeyPath(enObj, spec.descriptionKey)).toBe('string');
      expect(typeof resolveKeyPath(esObj, spec.titleKey)).toBe('string');
      expect(typeof resolveKeyPath(esObj, spec.descriptionKey)).toBe('string');
      expect(typeof resolveKeyPath(enObj, `achievements.rarities.${spec.rarity}`)).toBe('string');
      expect(typeof resolveKeyPath(esObj, `achievements.rarities.${spec.rarity}`)).toBe('string');
      expect(typeof resolveKeyPath(enObj, `achievements.categories.${spec.category}`)).toBe('string');
      expect(typeof resolveKeyPath(esObj, `achievements.categories.${spec.category}`)).toBe('string');
    }

    expect(
      resolvePlayGamesAchievementId('net_worth_1t', {
        EXPO_PUBLIC_PG_ACH_NET_WORTH_1T: 'CgkTrillion',
      }),
    ).toBe('CgkTrillion');
  });

  it('tracks peakNetWorth irreversibly so wealth achievements stay unlocked if balance later drops', () => {
    const fresh = createInitialGameState(100, FIXTURE_BASE_MS);
    const rich: GameState = {
      ...fresh,
      profile: {
        ...fresh.profile,
        balance: '150000.00',
        totalEarnedLifetime: '150000.00',
      },
    };
    const evaluated = evaluateAchievements(rich, FIXTURE_BASE_MS + 1000);
    expect(evaluated.newlyUnlockedIds).toEqual(
      expect.arrayContaining(['net_worth_1k', 'net_worth_10k', 'net_worth_100k']),
    );
    expect(evaluated.state.achievements?.counters.peakNetWorth).toBe('150000.00');

    // Spending balance down to $0 never revokes unlocked milestones or reduces peakNetWorth
    const poorer: GameState = {
      ...evaluated.state,
      profile: {
        ...evaluated.state.profile,
        balance: '0.00',
      },
    };
    const reEvaluated = evaluateAchievements(poorer, FIXTURE_BASE_MS + 2000);
    expect(reEvaluated.state.achievements?.counters.peakNetWorth).toBe('150000.00');
    expect(getAchievementProgress(reEvaluated.state, 'net_worth_100k').unlocked).toBe(true);
    expect(getAchievementProgress(reEvaluated.state, 'net_worth_100k').ratio).toBe(1);
  });

  it('measures exact realized investment profit vs cost basis (wash trading at zero profit never unlocks Market Wolf)', () => {
    const fresh = createInitialGameState(202, FIXTURE_BASE_MS);
    const funded: GameState = {
      ...fresh,
      profile: {
        ...fresh.profile,
        balance: '50000000.00',
        totalEarnedLifetime: '50000000.00',
      },
    };
    const stock = STOCK_CATALOG[0]!;
    const bought = buyStockShares(funded, stock.id, 10000, FIXTURE_BASE_MS);
    expect(bought.ok).toBe(true);
    if (!bought.ok) throw new Error('Stock buy failed');

    // Immediate sell at same price loses round-trip stock fees (0.40% buy + 0.40% sell) => realizedProfit < 0
    const flatSold = sellStockShares(bought.state, stock.id, 10000, FIXTURE_BASE_MS + 100);
    expect(flatSold.ok).toBe(true);
    if (!flatSold.ok) throw new Error('Stock flat sell failed');
    expect(Number(flatSold.realizedProfit)).toBeLessThan(0);
    expect(Number(flatSold.fee)).toBeGreaterThan(0);

    let afterWash = recordRealizedInvestmentProfit(flatSold.state, flatSold.realizedProfit);
    afterWash = evaluateAchievements(afterWash, FIXTURE_BASE_MS + 200).state;
    expect(afterWash.achievements?.counters.profitableInvestmentSales).toBe(0);
    expect(getAchievementProgress(afterWash, 'intelligent_investor').unlocked).toBe(false);
    expect(getAchievementProgress(afterWash, 'market_wolf_1m').unlocked).toBe(false);

    // Simulate a profitable BTCX rally trade ($1.5M realized profit)
    let profitState = recordRealizedInvestmentProfit(afterWash, '1500000.00');
    profitState = evaluateAchievements(profitState, FIXTURE_BASE_MS + 300).state;
    expect(getAchievementProgress(profitState, 'intelligent_investor').unlocked).toBe(true);
    expect(getAchievementProgress(profitState, 'market_wolf_1m').unlocked).toBe(true);
    expect(getAchievementProgress(profitState, 'wall_street_master_100m').unlocked).toBe(false);

    // Ensure losing trade offsets current net realized P&L cleanly without crossing negative
    const afterLoss = recordRealizedInvestmentProfit(profitState, '-2000000.00');
    expect(afterLoss.achievements?.counters.realizedInvestmentProfit).toBe('0.00');
    expect(afterLoss.achievements?.counters.peakRealizedInvestmentProfit).toBe('1500000.00');

    // Verify crypto quantity sell also returns realizedProfit + diversified_investor composite
    const cryptoOwned: GameState = {
      ...funded,
      stockHoldings: [{ stockId: stock.id, shares: 5, averageBuyPrice: stock.fairPrice }],
      cryptoHoldings: [
        {
          cryptoId: 'btcx',
          quantity: '1.00000000',
          totalCostBasis: '10000.00',
        },
      ],
      market: {
        ...funded.market,
        crypto: {
          ...funded.market.crypto,
          btcx: {
            currentPrice: '25000.00',
            previousPrice: '10000.00',
            history: ['10000.00', '25000.00'],
          },
        },
      },
    };
    const withProp = buyRealEstateProperty(cryptoOwned, 're_lisbon_studio', FIXTURE_BASE_MS + 400);
    expect(withProp.ok).toBe(true);
    if (withProp.ok) {
      const divEval = evaluateAchievements(withProp.state, FIXTURE_BASE_MS + 450);
      expect(divEval.newlyUnlockedIds).toEqual(
        expect.arrayContaining(['first_investor', 'digital_revolution', 'diversified_investor']),
      );
    }
    const cryptoSale = sellCryptoQuantity(cryptoOwned, 'btcx', '1', FIXTURE_BASE_MS + 500);
    expect(cryptoSale.ok).toBe(true);
    if (cryptoSale.ok) {
      // Gross $25,000.00 - 0.85% crypto sell fee ($212.50) - $10,000.00 basis = $14,787.50
      expect(cryptoSale.fee).toBe('212.50');
      expect(cryptoSale.realizedProfit).toBe('14787.50');
    }
  });

  it('evaluates sector mastery achievements accurately (including Neobank solvency reserve check)', () => {
    const fresh = createInitialGameState(303, FIXTURE_BASE_MS);

    // Healthy Neobank at charter 5 with 4 products and >=18% reserve ratio
    const solventBankState: GameState = {
      ...fresh,
      businesses: [
        {
          id: 'biz-nb-1',
          name: 'Apex Bank',
          sectorId: 'neobank',
          level: 5,
          employees: 120,
          initialCapital: '300000000.00',
          baseHourlyRevenue: '5000000.00',
          baseHourlyExpense: '1000000.00',
          reputation: 85,
          marketShare: 0.1,
          debt: '0.00',
          valuation: '1000000000.00',
          strategy: 'balanced',
          createdAtMs: FIXTURE_BASE_MS,
          neobankState: {
            charterLevel: 5,
            reputation: 85,
            bankEquity: '800000000.00',
            customerDeposits: '1000000000.00',
            activeLoans: '1200000000.00', // Pool = $1.8B, reserve = $600M => 60% reserve >= 18%
            depositRatePct: 6,
            loanRatePct: 10.5,
            creditRiskTier: 'prime',
            unlockedProducts: [
              'debit_cards',
              'business_accounts',
              'wealth_cards',
              'institutional_desk',
            ],
            riskOfficerHired: true,
            riskOfficerAutoShield: true,
            lastBankTickAtMs: FIXTURE_BASE_MS,
          },
        },
      ],
    };

    const resSolvent = evaluateAchievements(solventBankState, FIXTURE_BASE_MS + 100);
    expect(resSolvent.newlyUnlockedIds).toContain('elite_banker');

    // Insolvent Neobank with <18% reserve must NOT unlock elite_banker
    const underReservedBankState: GameState = {
      ...fresh,
      businesses: [
        {
          ...solventBankState.businesses[0]!,
          neobankState: {
            ...solventBankState.businesses[0]!.neobankState!,
            activeLoans: '1750000000.00', // Pool = $1.8B, reserve = $50M => 5% < 18%
          },
        },
      ],
    };
    const resUnder = evaluateAchievements(underReservedBankState, FIXTURE_BASE_MS + 100);
    expect(resUnder.newlyUnlockedIds).not.toContain('elite_banker');
  });

  it('evaluates luxury, collections, and earnings token-bucket tap achievements cleanly without touching RNG', () => {
    const fresh = createInitialGameState(404, FIXTURE_BASE_MS);
    const rich: GameState = {
      ...fresh,
      profile: {
        ...fresh.profile,
        balance: '50000000000.00',
        totalEarnedLifetime: '50000000000.00',
      },
      ownedFacilities: ['garage', 'hangar', 'harbor'],
    };

    // Valid taps increment totalTaps while rate-limited rejected taps are excluded
    let limiter = createTapRateLimiterState();
    let tapState = rich;
    let acceptedCount = 0;
    for (let i = 0; i < 8; i += 1) {
      const r = performTap(tapState, FIXTURE_BASE_MS, {
        rateLimiter: limiter,
        monotonicNowMs: 1000,
      });
      limiter = r.rateLimiter!;
      if (r.accepted) {
        tapState = r.state;
        acceptedCount += 1;
      }
    }
    expect(acceptedCount).toBe(ECONOMY_CONFIG.TAP_BURST_CAPACITY);
    expect(tapState.profile.totalTaps).toBe(ECONOMY_CONFIG.TAP_BURST_CAPACITY);

    // Upgrade clicker to level 5
    let clickerState = tapState;
    for (let lv = 1; lv < 5; lv += 1) {
      const u = upgradeTapLevel(clickerState, FIXTURE_BASE_MS + lv);
      expect(u.ok).toBe(true);
      if (u.ok) clickerState = u.state;
    }
    const postClicker = evaluateAchievements(
      {
        ...clickerState,
        profile: { ...clickerState.profile, totalTaps: 1000 },
      },
      FIXTURE_BASE_MS + 100,
      { domains: ['earnings'] },
    );
    expect(postClicker.newlyUnlockedIds).toEqual(
      expect.arrayContaining(['taps_100', 'taps_1000', 'tap_level_5']),
    );
    // Domain scoping skips unrelated empire wealth checks during taps
    expect(postClicker.newlyUnlockedIds).not.toContain('net_worth_1k');
    expect(getNextLockedEmpireThreshold(postClicker.state)).toBe('1000.00');

    // Luxury & full collection category completion
    let luxState = postClicker.state;
    const carBuy = buyVehicleItem(luxState, 'car_golfino', FIXTURE_BASE_MS + 200);
    expect(carBuy.ok).toBe(true);
    if (carBuy.ok) luxState = carBuy.state;

    const coins = COLLECTION_ITEMS.filter((c) => c.category === COLLECTION_CATEGORIES[0]!.id);
    for (const c of coins) {
      const cb = buyCollectionItem(luxState, c.id, FIXTURE_BASE_MS + 300);
      expect(cb.ok).toBe(true);
      if (cb.ok) luxState = cb.state;
    }
    const luxEval = evaluateAchievements(luxState, FIXTURE_BASE_MS + 400);
    expect(luxEval.newlyUnlockedIds).toEqual(
      expect.arrayContaining(['first_car', 'collector_elite', 'legendary_collector']),
    );
    expect(luxEval.state.rng).toEqual(luxState.rng);
    expect(luxEval.state.rngStreams).toEqual(luxState.rngStreams);
    expect(luxEval.state.rngStreams.market).toEqual(fresh.rngStreams.market);
    expect(luxEval.state.rngStreams.economy).toEqual(fresh.rngStreams.economy);
  });

  it('evaluates secret achievements including ultimate_rival and non-circular obsidian_legend', () => {
    const fresh = createInitialGameState(505, FIXTURE_BASE_MS);

    // Secret crisis option positive vs negative
    const withCrisis: GameState = {
      ...fresh,
      profile: {
        ...fresh.profile,
        balance: '1000000.00',
        totalEarnedLifetime: '1000000.00',
      },
      pendingCrisis: {
        id: 'c-1',
        templateId: 'price_war',
        titleKey: 't',
        summaryKey: 's',
        optionACost: '1500.00',
        optionBCost: '0.00',
        createdAtMs: FIXTURE_BASE_MS,
      },
    };
    const resPos = resolveExecutiveCrisis(withCrisis, 'option_a', FIXTURE_BASE_MS + 50);
    expect(resPos.ok && resPos.wasPositiveOutcome).toBe(true);
    const resNeg = resolveExecutiveCrisis(withCrisis, 'option_b', FIXTURE_BASE_MS + 50);
    expect(resNeg.ok && resNeg.wasPositiveOutcome).toBe(false);

    // Surpass Eliot Misk ($430B) => ultimate_rival unlocks
    const topForbs: GameState = {
      ...fresh,
      profile: {
        ...fresh.profile,
        balance: '450000000000.00',
        totalEarnedLifetime: '450000000000.00',
      },
      ownedCollectionIds: ['island_emerald_isle'],
    };
    const secretEval = evaluateAchievements(topForbs, FIXTURE_BASE_MS + 100);
    expect(secretEval.newlyUnlockedIds).toContain('ultimate_rival');
    expect(secretEval.newlyUnlockedIds).toContain('exclusive_acquisition');
    expect(secretEval.newlyUnlockedIds).not.toContain(OBSIDIAN_LEGEND_ACHIEVEMENT_ID);

    // Simulate unlocking all 69 non-meta achievements -> obsidian_legend unlocks cleanly in Pass 2 without circular dependency
    const allNonMetaUnlocked = ACHIEVEMENTS_CATALOG.filter(
      (a) => a.id !== OBSIDIAN_LEGEND_ACHIEVEMENT_ID,
    ).map((a) => ({
      id: a.id,
      unlockedAtMs: FIXTURE_BASE_MS,
      syncedToPlayGames: true,
    }));
    const nearComplete: GameState = {
      ...fresh,
      achievements: {
        unlocked: allNonMetaUnlocked.slice(0, -1),
        counters: fresh.achievements!.counters,
      },
    };
    // Trigger remaining #69 (`first_business` via owning 1 business) + verify obsidian_legend triggers together!
    const trigger69: GameState = {
      ...nearComplete,
      ownedCollectionIds: ['island_emerald_isle'], // wait, check which one was dropped
    };
    const lastMissingId = allNonMetaUnlocked[allNonMetaUnlocked.length - 1]!.id;
    expect(lastMissingId).toBe('ultimate_rival');
    const ready69: GameState = {
      ...trigger69,
      profile: {
        ...trigger69.profile,
        balance: '450000000000.00',
        totalEarnedLifetime: '450000000000.00',
      },
    };
    const finalEval = evaluateAchievements(ready69, FIXTURE_BASE_MS + 200);
    expect(finalEval.newlyUnlockedIds).toContain('ultimate_rival');
    expect(finalEval.newlyUnlockedIds).toContain(OBSIDIAN_LEGEND_ACHIEVEMENT_ID);
    const catalogSummary = getAchievementsCatalogSummary(finalEval.state);
    expect(catalogSummary.unlockedCount).toBe(ACHIEVEMENTS_CATALOG.length);
    expect(catalogSummary.percent).toBe(100);
  });

  it('migrates legacy v2/v13 saves cleanly, unlocks verifiable retroactive achievements conservatively, and queues Play Games', () => {
    const migrated = migrateRawGameState(RAW_V2_SAVE, FIXTURE_BASE_MS);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) throw new Error('Expected v2 migration ok');

    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.retroactiveUnlockedIds).toBeDefined();
    expect(migrated.retroactiveUnlockedIds).toContain('first_business');
    // Unrecorded historical stats default safely to 0 without fabricating history
    expect(migrated.state.achievements?.counters.positiveCrisesResolved).toBe(0);
    expect(migrated.state.achievements?.counters.profitableRestoredAuctions).toBe(0);
    expect(migrated.state.achievements?.counters.profitableInvestmentSales).toBe(0);
    expect(migrated.state.achievements?.counters.realizedInvestmentProfit).toBe('0.00');

    // Sync queue tracks pending unlock IDs until marked synced
    const pending = getPendingPlayGamesAchievementIds(migrated.state);
    expect(pending).toContain('first_business');
    const marked = markAchievementsSyncedToPlayGames(migrated.state, ['first_business']);
    expect(getPendingPlayGamesAchievementIds(marked)).not.toContain('first_business');

    // Daily contracts claimed stats track 1..100 + full day
    let contractState = incrementAchievementCounter(marked, 'fullContractDaysCompleted', 1);
    contractState = {
      ...contractState,
      dailyContracts: {
        ...contractState.dailyContracts!,
        totalContractsClaimed: 50,
      },
    };
    const afterContracts = evaluateAchievements(contractState, FIXTURE_BASE_MS + 500);
    expect(afterContracts.newlyUnlockedIds).toEqual(
      expect.arrayContaining([
        'contracts_claimed_1',
        'contracts_full_day_1',
        'contracts_claimed_10',
        'contracts_claimed_50',
      ]),
    );
  });

  it('computes all 5 DailyContractsSummaryCard states accurately without duplicating reward math', () => {
    // 1. Loading / empty state
    const loadingSummary = getDailyContractsSummary(undefined);
    expect(loadingSummary.status).toBe('loading');
    expect(loadingSummary.hasContracts).toBe(false);
    expect(loadingSummary.availableRewardCash).toBe('0.00');

    // 2. Pending (0/3 completed)
    let state = createInitialGameState(606, FIXTURE_BASE_MS);
    state = ensureDailyContractsCurrent(state, FIXTURE_BASE_MS);
    const pendingSummary = getDailyContractsSummary(state.dailyContracts);
    expect(pendingSummary.status).toBe('pending');
    expect(pendingSummary.completedCount).toBe(0);
    expect(pendingSummary.availableRewardCash).toBe('0.00');

    // 3. Partial progress (progress started but not yet claimable)
    const first = state.dailyContracts!.contracts[0]!;
    state =
      first.metric === 'cash_earned'
        ? recordDailyContractMoneyProgress(state, '10.00', FIXTURE_BASE_MS)
        : recordDailyContractProgress(state, first.metric, 5, FIXTURE_BASE_MS);
    const partialSummary = getDailyContractsSummary(state.dailyContracts);
    expect(partialSummary.status).toBe('partial');
    expect(partialSummary.availableRewardCash).toBe('0.00');

    // 4. Claimable state — reward ready on 1st contract; claimed contracts excluded from availableRewardCash
    state =
      first.metric === 'cash_earned' && first.targetMoney
        ? recordDailyContractMoneyProgress(state, first.targetMoney, FIXTURE_BASE_MS)
        : recordDailyContractProgress(state, first.metric, first.targetValue + 100, FIXTURE_BASE_MS);
    const claimableOne = getDailyContractsSummary(state.dailyContracts);
    expect(claimableOne.status).toBe('claimable');
    expect(claimableOne.completedCount).toBe(1);
    expect(claimableOne.claimableContractCount).toBe(1);
    expect(claimableOne.availableRewardCash).toBe(first.rewardCash);

    // Claiming 1st contract drops availableRewardCash back to $0.00 (no double-counting claimed contract)
    const claimedFirst = claimDailyContractReward(state, first.id, FIXTURE_BASE_MS + 10);
    expect(claimedFirst.ok).toBe(true);
    if (!claimedFirst.ok) throw new Error('Claim 1 failed');
    state = claimedFirst.state;
    const afterClaim1 = getDailyContractsSummary(state.dailyContracts);
    expect(afterClaim1.availableRewardCash).toBe('0.00');
    expect(afterClaim1.claimedCount).toBe(1);

    // Complete and claim remaining 2 contracts -> streak bonus becomes available!
    for (const c of state.dailyContracts!.contracts.slice(1)) {
      state =
        c.metric === 'cash_earned' && c.targetMoney
          ? recordDailyContractMoneyProgress(state, c.targetMoney, FIXTURE_BASE_MS + 20)
          : recordDailyContractProgress(state, c.metric, c.targetValue + 100, FIXTURE_BASE_MS + 20);
      const cr = claimDailyContractReward(state, c.id, FIXTURE_BASE_MS + 30);
      expect(cr.ok).toBe(true);
      if (cr.ok) state = cr.state;
    }
    const streakReadySummary = getDailyContractsSummary(state.dailyContracts);
    expect(streakReadySummary.status).toBe('claimable');
    expect(streakReadySummary.streakBonusReady).toBe(true);
    expect(streakReadySummary.availableRewardCash).toBe(state.dailyContracts!.streakBonusCash);

    // 5. Completed state — streak claimed, all 3 claimed, $0 remaining
    const streakClaimed = claimDailyStreakBonus(state, FIXTURE_BASE_MS + 40);
    expect(streakClaimed.ok).toBe(true);
    if (!streakClaimed.ok) throw new Error('Streak claim failed');
    const doneSummary = getDailyContractsSummary(streakClaimed.state.dailyContracts);
    expect(doneSummary.status).toBe('completed');
    expect(doneSummary.allClaimedAndDone).toBe(true);
    expect(doneSummary.completedCount).toBe(3);
    expect(doneSummary.availableRewardCash).toBe('0.00');
  });
});
