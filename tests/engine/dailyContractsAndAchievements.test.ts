import { ACHIEVEMENTS_CATALOG } from '@/config/achievements';
import { BANK_CARDS, findBankCardSpec } from '@/config/cards';
import { DAILY_CONTRACTS_CONFIG, DAILY_CONTRACT_TEMPLATES } from '@/config/dailyContracts';
import { STOCK_CATALOG } from '@/config/markets';
import {
  SAVE_SCHEMA_VERSION,
  buyBusiness,
  buyStockShares,
  claimDailyContractReward,
  claimDailyStreakBonus,
  computeDynamicContractReward,
  computeDynamicStreakBonus,
  createInitialGameState,
  ensureDailyContractsCurrent,
  evaluateAchievements,
  getAchievementProgress,
  getBusinessUpgradeCost,
  getDailyContractProgressRatio,
  getDailyContractsActionableCount,
  getMaxBusinessSlots,
  getPendingPlayGamesAchievementIds,
  getStreakBonusRatio,
  getTotalHourlyNetProfit,
  incrementAchievementCounter,
  isBankCardUnlockedForState,
  isDailyContractComplete,
  markAchievementsSyncedToPlayGames,
  migrateRawGameState,
  recordDailyContractMoneyProgress,
  recordDailyContractProgress,
  selectBankCard,
  sellStockShares,
  syncEmpireProgression,
  type GameState,
} from '@/engine';
import {
  NoopPlayGamesService,
  resolvePlayGamesAchievementId,
} from '@/services/playGames';
import enLocale from '@/locales/en.json';
import esLocale from '@/locales/es.json';

import { FIXTURE_BASE_MS, RAW_V2_SAVE } from '../fixtures/saves';

const DAY_1_MS = Date.UTC(2026, 11, 10, 12, 0, 0);
const DAY_2_MS = Date.UTC(2026, 11, 11, 12, 0, 0);
const DAY_3_MS = Date.UTC(2026, 11, 12, 12, 0, 0);
const DAY_4_MS = Date.UTC(2026, 11, 13, 12, 0, 0);
const DAY_5_MS = Date.UTC(2026, 11, 14, 12, 0, 0);
const DAY_6_MS = Date.UTC(2026, 11, 15, 12, 0, 0);
const DAY_7_MS = Date.UTC(2026, 11, 16, 12, 0, 0);
const DAY_9_MS = Date.UTC(2026, 11, 18, 12, 0, 0);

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

function advanceAndCompleteAllForDay(state: GameState, dayMs: number): GameState {
  let s = ensureDailyContractsCurrent(state, dayMs);
  for (const c of s.dailyContracts!.contracts) {
    if (c.metric === 'cash_earned' && c.targetMoney) {
      s = recordDailyContractMoneyProgress(s, c.targetMoney, dayMs);
    } else {
      s = recordDailyContractProgress(s, c.metric, c.targetValue + 1000, dayMs);
    }
    const res = claimDailyContractReward(s, c.id, dayMs);
    if (res.ok) s = res.state;
  }
  const streakRes = claimDailyStreakBonus(s, dayMs);
  if (!streakRes.ok) {
    throw new Error(`Expected streak claim ok at ${dayMs}, got ${streakRes.reason}`);
  }
  return streakRes.state;
}

describe('Phase 1 — Dynamic Daily Contracts, Achievements & Exclusive Bank Cards', () => {
  it('generates deterministic daily contracts without mutating rngStreams or rng', () => {
    const a = createInitialGameState(4242, DAY_1_MS, 'DailyBoss');
    const b = createInitialGameState(4242, DAY_1_MS, 'DailyBoss');

    expect(a.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(a.dailyContracts).toEqual(b.dailyContracts);
    expect(a.dailyContracts?.contracts).toHaveLength(3);
    expect(a.dailyContracts?.contracts.map((c) => c.difficulty)).toEqual([
      'easy',
      'medium',
      'hard',
    ]);
    expect(a.rng.calls).toBe(0);
    expect(a.rngStreams.gameplay.calls).toBe(0);
    expect(a.rngStreams.economy.calls).toBe(0);
    expect(a.rngStreams.market).toEqual(b.rngStreams.market);

    // Rotating to a new UTC day must NEVER perturb market, economy, or gameplay RNGs
    const rolled = ensureDailyContractsCurrent(a, DAY_2_MS);
    expect(rolled.rng).toEqual(a.rng);
    expect(rolled.rngStreams).toEqual(a.rngStreams);
  });

  it('scales rewards cleanly with getNetWorth across $0, negative net worth, mid-game, and extreme MoneyDecimal scales', () => {
    // Zero & negative net worth clamp cleanly to minimum rewards ($150 / $250 / $400)
    expect(computeDynamicContractReward('0.00', 'easy')).toBe('150.00');
    expect(computeDynamicContractReward('0.00', 'medium')).toBe('250.00');
    expect(computeDynamicContractReward('0.00', 'hard')).toBe('400.00');
    expect(computeDynamicContractReward('-500000.00', 'easy')).toBe('150.00');
    expect(computeDynamicContractReward('-500000.00', 'medium')).toBe('250.00');
    expect(computeDynamicContractReward('-500000.00', 'hard')).toBe('400.00');

    // Mid-game: $10,000,000 net worth -> 0.10% = $10K, 0.20% = $20K, 0.30% = $30K
    expect(computeDynamicContractReward('10000000.00', 'easy')).toBe('10000.00');
    expect(computeDynamicContractReward('10000000.00', 'medium')).toBe('20000.00');
    expect(computeDynamicContractReward('10000000.00', 'hard')).toBe('30000.00');

    // Late-game: $1,000,000,000,000 ($1T) -> 0.10% = $1B, 0.20% = $2B, 0.30% = $3B
    expect(computeDynamicContractReward('1000000000000.00', 'easy')).toBe('1000000000.00');
    expect(computeDynamicContractReward('1000000000000.00', 'medium')).toBe('2000000000.00');
    expect(computeDynamicContractReward('1000000000000.00', 'hard')).toBe('3000000000.00');

    // Extreme MoneyDecimal: 10^24 ($1 Septillion) — exact arbitrary precision without Number overflow
    expect(computeDynamicContractReward('1000000000000000000000000.00', 'hard')).toBe(
      '3000000000000000000000.00',
    );
  });

  it('freezes economic snapshot for the day and adapts only on next UTC rollover', () => {
    const base = createInitialGameState(333, DAY_1_MS);
    const day1 = ensureDailyContractsCurrent(base, DAY_1_MS);
    expect(day1.dailyContracts?.referenceNetWorth).toBe('0.00');
    expect(day1.dailyContracts?.contracts.map((c) => c.rewardCash)).toEqual([
      '150.00',
      '250.00',
      '400.00',
    ]);

    // Player suddenly gains $100,000,000 mid-day: existing contracts & rewards MUST stay frozen
    const richerMidDay: GameState = {
      ...day1,
      profile: {
        ...day1.profile,
        balance: '100000000.00',
        totalEarnedLifetime: '100000000.00',
      },
    };
    const stillDay1 = ensureDailyContractsCurrent(richerMidDay, DAY_1_MS + 3_600_000);
    expect(stillDay1.dailyContracts?.contracts.map((c) => c.rewardCash)).toEqual([
      '150.00',
      '250.00',
      '400.00',
    ]);
    expect(stillDay1.dailyContracts?.referenceNetWorth).toBe('0.00');

    // Next UTC day adapts cleanly to $100M net worth ($100K / $200K / $300K)
    const day2 = ensureDailyContractsCurrent(stillDay1, DAY_2_MS);
    expect(day2.dailyContracts?.referenceNetWorth).toBe('100000000.00');
    expect(day2.dailyContracts?.contracts.map((c) => c.rewardCash)).toEqual([
      '100000.00',
      '200000.00',
      '300000.00',
    ]);
  });

  it('prevents impossible contracts when slots are full, businesses are maxed/upgrading, and liquidity is zero', () => {
    const base = createInitialGameState(909, DAY_1_MS);
    let loaded: GameState = {
      ...base,
      profile: {
        ...base.profile,
        balance: '5000000.00',
        totalEarnedLifetime: '5000000.00',
      },
    };
    loaded = syncEmpireProgression(loaded, DAY_1_MS);
    const maxSlots = getMaxBusinessSlots(loaded);
    for (let i = 0; i < maxSlots; i += 1) {
      const b = buyBusiness(loaded, 'coffee_chain', `Coffee ${i}`, DAY_1_MS);
      if (b.ok) {
        loaded = b.state;
      }
    }
    // Simulate all businesses at max or currently upgrading, $0 liquidity, no crisis, no auction house
    const lockedEndgame: GameState = {
      ...loaded,
      profile: {
        ...loaded.profile,
        balance: '0.00',
      },
      businesses: loaded.businesses.map((b) => ({
        ...b,
        pendingUpgrade: {
          targetLevel: b.level + 1,
          costPaid: '1000.00',
          startedAtMs: DAY_1_MS,
          endsAtMs: DAY_1_MS + 86_400_000,
          completesAtMs: DAY_1_MS + 86_400_000,
        },
      })),
      pendingCrisis: null,
    };

    const generated = ensureDailyContractsCurrent(
      { ...lockedEndgame, dailyContracts: undefined },
      DAY_2_MS,
    );
    const metrics = generated.dailyContracts!.contracts.map((c) => c.metric);
    expect(generated.dailyContracts!.contracts).toHaveLength(3);
    expect(metrics).not.toContain('business_opened_or_upgraded');
    expect(metrics).not.toContain('investments_bought');
    expect(metrics).not.toContain('auctions_sold');
    expect(metrics).not.toContain('crisis_resolved');
    expect(metrics).not.toContain('sector_projects_launched');
    // Confirm getBusinessUpgradeCost helper sanity on regular businesses
    expect(getBusinessUpgradeCost(loaded.businesses[0]!)).not.toBeNull();
  });

  it('handles huge MoneyDecimal cash_earned contracts cleanly without floating-point loss', () => {
    const rich = createInitialGameState(123, DAY_1_MS);
    const opened = buyBusiness(
      {
        ...rich,
        profile: {
          ...rich.profile,
          balance: '1000000000000000000.00', // $1 Quintillion
          totalEarnedLifetime: '1000000000000000000.00',
        },
      },
      'coffee_chain',
      'Mega Cafe',
      DAY_1_MS,
    );
    if (!opened.ok) throw new Error('Expected coffee shop open');

    const hourly = getTotalHourlyNetProfit(opened.state, DAY_1_MS);
    expect(Number(hourly)).toBeGreaterThan(0);

    const rolled = ensureDailyContractsCurrent(
      { ...opened.state, dailyContracts: undefined },
      DAY_2_MS,
    );
    const cashContract = rolled.dailyContracts!.contracts.find((c) => c.metric === 'cash_earned');
    expect(cashContract).toBeDefined();
    if (cashContract) {
      expect(cashContract.targetMoney).toBeDefined();
      expect(isDailyContractComplete(cashContract)).toBe(false);
      expect(getDailyContractProgressRatio(cashContract)).toBe(0);

      const halfDone = recordDailyContractMoneyProgress(
        rolled,
        '1.00',
        DAY_2_MS,
      );
      const updated = halfDone.dailyContracts!.contracts.find((c) => c.id === cashContract.id)!;
      expect(updated.progressMoney).toBe('1.00');

      const completed = recordDailyContractMoneyProgress(
        halfDone,
        cashContract.targetMoney!,
        DAY_2_MS,
      );
      const doneItem = completed.dailyContracts!.contracts.find((c) => c.id === cashContract.id)!;
      expect(isDailyContractComplete(doneItem)).toBe(true);
      expect(getDailyContractProgressRatio(doneItem)).toBe(1);
    }
  });

  it('guards UTC rollover against backward clock rollback via maxObservedWallClockMs', () => {
    const base = createInitialGameState(101, DAY_1_MS);
    const progressed = recordDailyContractProgress(
      base,
      base.dailyContracts!.contracts[0]!.metric,
      5,
      DAY_1_MS,
    );
    const advancedClock: GameState = {
      ...progressed,
      clockMeta: {
        ...progressed.clockMeta,
        maxObservedWallClockMs: DAY_2_MS,
      },
    };

    const rotated = ensureDailyContractsCurrent(advancedClock, DAY_2_MS);
    expect(rotated.dailyContracts?.utcDayKey).toBe('2026-12-11');

    // Rolling OS wall clock back to DAY_1 must NOT regenerate or revert contracts
    const spoofedBack = ensureDailyContractsCurrent(rotated, DAY_1_MS);
    expect(spoofedBack.dailyContracts?.utcDayKey).toBe('2026-12-11');
    expect(spoofedBack.dailyContracts).toEqual(rotated.dailyContracts);
  });

  it('scales daily streak bonus from +5% (Day 1) up to +20% (Day 7) of the 3-contract sum and resets missed streaks cleanly', () => {
    expect(getStreakBonusRatio(0)).toBe('0.05');
    expect(getStreakBonusRatio(6)).toBe('0.20');
    expect(getStreakBonusRatio(15)).toBe('0.20');

    const day7Streak = computeDynamicStreakBonus(
      [
        { rewardCash: '100000.00' },
        { rewardCash: '200000.00' },
        { rewardCash: '300000.00' },
      ],
      6,
    );
    expect(day7Streak.ratio).toBe('0.20');
    expect(day7Streak.reward).toBe('120000.00'); // 0.60% + 0.12% = 0.72% of $100M

    let state = createInitialGameState(777, DAY_1_MS);
    state = advanceAndCompleteAllForDay(state, DAY_1_MS);
    expect(state.dailyContracts?.streakDays).toBe(1);

    // Replay streak claim on Day 1 must be rejected idempotently
    expect(claimDailyStreakBonus(state, DAY_1_MS).ok).toBe(false);

    // Complete Days 2..7 consecutively
    state = advanceAndCompleteAllForDay(state, DAY_2_MS);
    state = advanceAndCompleteAllForDay(state, DAY_3_MS);
    state = advanceAndCompleteAllForDay(state, DAY_4_MS);
    state = advanceAndCompleteAllForDay(state, DAY_5_MS);
    state = advanceAndCompleteAllForDay(state, DAY_6_MS);
    state = advanceAndCompleteAllForDay(state, DAY_7_MS);
    expect(state.dailyContracts?.streakDays).toBe(7);
    expect(state.dailyContracts?.bestStreakDays).toBe(7);

    // Unlock daily_streak_7 achievement and aurora_obsidian exclusive card
    const achEval = evaluateAchievements(state, DAY_7_MS);
    expect(achEval.newlyUnlockedIds).toContain('daily_streak_7');
    expect(isBankCardUnlockedForState(achEval.state, findBankCardSpec('aurora_obsidian'))).toBe(
      true,
    );

    // Skip Day 8 -> Day 9 resets streakDays to 0 while keeping businesses & bestStreakDays = 7
    const missed = ensureDailyContractsCurrent(achEval.state, DAY_9_MS);
    expect(missed.dailyContracts?.streakDays).toBe(0);
    expect(missed.dailyContracts?.bestStreakDays).toBe(7);
    expect(missed.dailyContracts?.streakBonusRatio).toBe('0.05');
  });

  it('preserves active legacy-shape daily contracts on load without altering their reward or progress', () => {
    const legacyActiveSave = {
      ...createInitialGameState(404, DAY_1_MS),
      dailyContracts: {
        utcDayKey: '2026-12-10',
        contracts: [
          {
            id: 'dc-2026-12-10-tap_sprint',
            templateId: 'tap_sprint',
            metric: 'taps_performed',
            titleKey: 'contracts.templates.tap_sprint.title',
            descriptionKey: 'contracts.templates.tap_sprint.description',
            targetValue: 80,
            progressValue: 45,
            rewardCash: '250.00',
            claimed: false,
          },
          {
            id: 'dc-2026-12-10-cash_surge_early',
            templateId: 'cash_surge_early',
            metric: 'cash_earned',
            titleKey: 'contracts.templates.cash_surge_early.title',
            descriptionKey: 'contracts.templates.cash_surge_early.description',
            targetValue: 1500,
            progressValue: 900,
            rewardCash: '275.00',
            claimed: false,
          },
          {
            id: 'dc-2026-12-10-portfolio_expansion',
            templateId: 'portfolio_expansion',
            metric: 'business_opened_or_upgraded',
            titleKey: 'contracts.templates.portfolio_expansion.title',
            descriptionKey: 'contracts.templates.portfolio_expansion.description',
            targetValue: 1,
            progressValue: 1,
            rewardCash: '337.50',
            claimed: true,
          },
        ],
        allCompletedClaimed: false,
        streakBonusCash: '312.50',
        streakDays: 2,
        bestStreakDays: 4,
        lastCompletedDayKey: '2026-12-09',
        totalContractsClaimed: 12,
      },
    };

    const migrated = migrateRawGameState(legacyActiveSave, DAY_1_MS);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) throw new Error('Expected migration ok');

    // Existing active day preserves exact progress & rewards verbatim
    const c = migrated.state.dailyContracts!.contracts;
    expect(c[0]!.progressValue).toBe(45);
    expect(c[0]!.rewardCash).toBe('250.00');
    expect(c[1]!.progressValue).toBe(900);
    expect(c[1]!.rewardCash).toBe('275.00');
    expect(c[2]!.claimed).toBe(true);
    expect(migrated.state.dailyContracts!.streakBonusCash).toBe('312.50');
    expect(getDailyContractsActionableCount(migrated.state)).toBe(0);

    // Completing remaining contract works cleanly and rollover applies new dynamic system
    const finishedTap = recordDailyContractProgress(migrated.state, 'taps_performed', 35, DAY_1_MS);
    expect(isDailyContractComplete(finishedTap.dailyContracts!.contracts[0]!)).toBe(true);

    const nextDay = ensureDailyContractsCurrent(finishedTap, DAY_2_MS);
    expect(nextDay.dailyContracts?.utcDayKey).toBe('2026-12-11');
    expect(nextDay.dailyContracts?.streakBonusRatio).toBeDefined();
    expect(nextDay.dailyContracts?.contracts[0]?.difficulty).toBe('easy');
  });

  it('evaluates rank thresholds accurately (0-indexed EMPIRE_RANKS_CATALOG) and unlocks exclusive cards only when achievements unlock', () => {
    const fresh = createInitialGameState(55, FIXTURE_BASE_MS);
    const stockCard = findBankCardSpec('obsidian_apex');
    expect(isBankCardUnlockedForState(fresh, stockCard)).toBe(false);
    expect(selectBankCard(fresh, 'obsidian_apex').ok).toBe(false);

    const rich: GameState = syncEmpireProgression(
      {
        ...fresh,
        profile: {
          ...fresh.profile,
          balance: '400000000000.00',
          totalEarnedLifetime: '400000000000.00',
        },
      },
      FIXTURE_BASE_MS,
    );
    const richEval = evaluateAchievements(rich, FIXTURE_BASE_MS);
    expect(richEval.newlyUnlockedIds).toContain('rank_investor');
    expect(richEval.newlyUnlockedIds).toContain('rank_tycoon');
    expect(richEval.newlyUnlockedIds).toContain('rank_capital_boss');

    const firstStock = STOCK_CATALOG[0]!;
    const stockRes = buyStockShares(
      richEval.state,
      firstStock.id,
      firstStock.totalShares,
      FIXTURE_BASE_MS,
    );
    expect(stockRes.ok).toBe(true);
    if (!stockRes.ok) throw new Error('Expected stock buyout');

    // Selling stocks does not inflate totalEarnedLifetime beyond principal cost
    const sellRes = sellStockShares(stockRes.state, firstStock.id, 1, FIXTURE_BASE_MS + 500);
    expect(sellRes.ok).toBe(true);

    const postBuy = evaluateAchievements(stockRes.state, FIXTURE_BASE_MS + 1000);
    expect(postBuy.newlyUnlockedIds).toContain('first_investor');
    expect(postBuy.newlyUnlockedIds).toContain('stock_monopolist');
    expect(isBankCardUnlockedForState(postBuy.state, stockCard)).toBe(true);

    const equipRes = selectBankCard(postBuy.state, 'obsidian_apex');
    expect(equipRes.ok).toBe(true);
    if (equipRes.ok) {
      expect(equipRes.state.selectedCardId).toBe('obsidian_apex');
    }

    const pendingBefore = getPendingPlayGamesAchievementIds(postBuy.state);
    expect(pendingBefore).toContain('stock_monopolist');
    const synced = markAchievementsSyncedToPlayGames(postBuy.state, ['stock_monopolist']);
    expect(getPendingPlayGamesAchievementIds(synced)).not.toContain('stock_monopolist');
  });

  it('retroactively evaluates achievements on v2 migrations and handles counter-based achievements', () => {
    const migrated = migrateRawGameState(RAW_V2_SAVE, FIXTURE_BASE_MS);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) throw new Error('Expected v2 migration ok');

    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.state.dailyContracts?.contracts).toHaveLength(3);
    expect(getAchievementProgress(migrated.state, 'first_business').unlocked).toBe(true);

    let crisisState = incrementAchievementCounter(migrated.state, 'crisesResolved', 3);
    crisisState = evaluateAchievements(crisisState, FIXTURE_BASE_MS + 500).state;
    expect(getAchievementProgress(crisisState, 'crisis_proof').unlocked).toBe(true);
    expect(isBankCardUnlockedForState(crisisState, findBankCardSpec('crimson_executive'))).toBe(
      true,
    );

    const opened = buyBusiness(crisisState, 'coffee_chain', 'Ach Cafe', FIXTURE_BASE_MS + 600);
    expect(opened.ok).toBe(true);
  });

  it('provides safe NoopPlayGamesService fallback and valid bilingual locale keys for all cards, contracts, and achievements', async () => {
    expect(DAILY_CONTRACTS_CONFIG.DIFFICULTY_NET_WORTH_MULTIPLIERS).toEqual({
      easy: '0.0010',
      medium: '0.0020',
      hard: '0.0030',
    });

    const service = new NoopPlayGamesService();
    expect(service.isAvailable()).toBe(false);
    expect((await service.signIn()).signedIn).toBe(false);
    expect(await service.unlockAchievement('CgkTest123')).toBe(false);
    expect((await service.saveCloudSnapshot('{}', 'test', 0)).ok).toBe(false);
    expect((await service.loadCloudSnapshot()).ok).toBe(false);

    expect(
      resolvePlayGamesAchievementId('first_business', {
        EXPO_PUBLIC_PG_ACH_FIRST_BUSINESS: 'CgkFirstBiz',
      }),
    ).toBe('CgkFirstBiz');
    expect(resolvePlayGamesAchievementId('unknown_id', {})).toBeNull();

    const enObj = enLocale as unknown as Record<string, unknown>;
    const esObj = esLocale as unknown as Record<string, unknown>;

    for (const card of BANK_CARDS) {
      expect(typeof resolveKeyPath(enObj, card.nameKey)).toBe('string');
      expect(typeof resolveKeyPath(esObj, card.nameKey)).toBe('string');
    }
    for (const ach of ACHIEVEMENTS_CATALOG) {
      expect(typeof resolveKeyPath(enObj, ach.titleKey)).toBe('string');
      expect(typeof resolveKeyPath(enObj, ach.descriptionKey)).toBe('string');
      expect(typeof resolveKeyPath(esObj, ach.titleKey)).toBe('string');
      expect(typeof resolveKeyPath(esObj, ach.descriptionKey)).toBe('string');
    }
    for (const tpl of DAILY_CONTRACT_TEMPLATES) {
      expect(typeof resolveKeyPath(enObj, tpl.titleKey)).toBe('string');
      expect(typeof resolveKeyPath(enObj, tpl.descriptionKey)).toBe('string');
      expect(typeof resolveKeyPath(esObj, tpl.titleKey)).toBe('string');
      expect(typeof resolveKeyPath(esObj, tpl.descriptionKey)).toBe('string');
    }
  });
});
