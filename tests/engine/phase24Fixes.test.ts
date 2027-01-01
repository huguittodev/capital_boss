import { BUSINESS_CATEGORIES } from '@/config/businesses';
import { FASHION_HOUSE_CONFIG } from '@/config/block3dSectors';
import { findBankCardSpec } from '@/config/cards';
import { CRYPTO_CATALOG, REAL_ESTATE_CATALOG, STOCK_CATALOG } from '@/config/markets';
import { VEHICLE_ITEMS_CATALOG } from '@/config/items';
import {
  activateBusinessIncomeAdBoost,
  activateTapAdBoost,
  buyBusiness,
  buyCryptoUsd,
  buyFacility,
  buyRealEstateProperty,
  buyStockShares,
  buyVehicleItem,
  computeBusinessHourlyExact,
  createInitialGameState,
  ensureDailyContractsCurrent,
  establishEcosystemLink,
  evaluateAchievements,
  executeBusinessMerger,
  getAchievementProgress,
  getAuctionLevelBenefits,
  getBusinessActionableCount,
  getBusinessUpgradeCost,
  getFashionHouseMetrics,
  getGameThemeSynergyPreview,
  getPendingPlayGamesAchievementIds,
  guardClockAdvance,
  isAchievementUnlocked,
  isBankCardUnlockedForState,
  launchFashionCollection,
  migrateRawGameState,
  releaseGameProject,
  sellBusiness,
  sellCryptoQuantity,
  sellRealEstateProperty,
  sellStockShares,
  sellVehicleItem,
  settleTimeElapsed,
  startGameProject,
  subMoney,
  toDecimal,
  upgradeBusiness,
  type GameState,
  type GameThemeId,
} from '@/engine';

const START_MS = 1_760_000_000_000;

function withBalance(state: GameState, balance: string): GameState {
  return {
    ...state,
    profile: { ...state.profile, balance },
  };
}

function buildEntertainmentHoldingPrereqs(seed: number, nowMs: number): GameState {
  let state = withBalance(createInitialGameState(seed, nowMs, 'MergerTester'), '500000000.00');
  const c1 = buyBusiness(state, 'coffee_chain', 'Cafe One', nowMs);
  if (!c1.ok) throw new Error('Failed to buy coffee 1');
  state = c1.state;
  const c1Id = state.businesses[state.businesses.length - 1]!.id;
  for (let i = 0; i < 3; i += 1) {
    const up = upgradeBusiness(state, c1Id, nowMs + 10 + i);
    if (!up.ok) throw new Error('Failed to upgrade coffee 1');
    state = up.state;
  }

  const c2 = buyBusiness(state, 'coffee_chain', 'Cafe Two', nowMs + 20);
  if (!c2.ok) throw new Error('Failed to buy coffee 2');
  state = c2.state;
  const c2Id = state.businesses[state.businesses.length - 1]!.id;
  for (let i = 0; i < 3; i += 1) {
    const up = upgradeBusiness(state, c2Id, nowMs + 30 + i);
    if (!up.ok) throw new Error('Failed to upgrade coffee 2');
    state = up.state;
  }

  const g1 = buyBusiness(state, 'game_studio', 'Studio One', nowMs + 40);
  if (!g1.ok) throw new Error('Failed to buy game studio');
  state = g1.state;
  const g1Id = state.businesses[state.businesses.length - 1]!.id;
  const gUp = upgradeBusiness(state, g1Id, nowMs + 50);
  if (!gUp.ok) throw new Error('Failed to upgrade game studio');
  return gUp.state;
}

describe('Phase 2.4 fixes — BUG-001 to BUG-005, UX-001 & Game Studio Chinese Dynasties', () => {
  describe('BUG-001: Fashion House Runway Collections exploit fix', () => {
    it('rebalances ROI to ~15% and blocks repeat launches during hype and cooldown', () => {
      let state = withBalance(createInitialGameState(2401, START_MS, 'FashionQA'), '5000000000.00');
      const opened = buyBusiness(state, 'fashion_house', 'Maison Safe', START_MS);
      if (!opened.ok) throw new Error('open fashion failed');
      state = opened.state;
      const fashionId = state.businesses[0]!.id;

      // Upgrade to level 5 to unlock Met Gala Couture
      for (let i = 0; i < 4; i += 1) {
        const up = upgradeBusiness(state, fashionId, START_MS + 10 + i);
        if (!up.ok) throw new Error('upgrade fashion failed');
        state = up.state;
      }

      const metSpec = FASHION_HOUSE_CONFIG.DROPS.find((d) => d.id === 'met_gala_couture')!;
      const expectedNet = Number(subMoney(metSpec.instantPayout, metSpec.launchCost));
      expect(expectedNet).toBe(85_000_000); // ~$85M net (~15.45% ROI), NOT $300M

      const balanceBefore = Number(state.profile.balance);
      const launchAt = START_MS + 1000;
      const first = launchFashionCollection(state, fashionId, 'met_gala_couture', launchAt);
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      state = first.state;

      expect(Number(state.profile.balance) - balanceBefore).toBeCloseTo(expectedNet, 2);
      // Boutique Lv 5->6 upgrade is affordable (+1), but drop itself is on cooldown (not +2!)
      expect(getBusinessActionableCount(state.businesses[0]!, state.profile.balance, launchAt + 1000)).toBe(1);
      // After cooldown expires, drop becomes actionable again (+1 upgrade + 1 drop = 2)
      expect(
        getBusinessActionableCount(
          state.businesses[0]!,
          state.profile.balance,
          launchAt + metSpec.cooldownSeconds * 1000 + 1,
        ),
      ).toBe(2);

      // Spamming same or different drop immediately MUST fail
      const repeatSame = launchFashionCollection(state, fashionId, 'met_gala_couture', launchAt + 500);
      expect(repeatSame.ok).toBe(false);
      expect(repeatSame.state.profile.balance).toBe(state.profile.balance);

      const repeatOther = launchFashionCollection(state, fashionId, 'capsule_drop', launchAt + 500);
      expect(repeatOther.ok).toBe(false);
      expect(repeatOther.state.profile.balance).toBe(state.profile.balance);

      // After hype expires (480s) but BEFORE cooldown expires (1200s): still locked!
      const afterHypeMs = launchAt + metSpec.durationSeconds * 1000 + 5_000;
      const settledAfterHype = settleTimeElapsed(state, afterHypeMs);
      const fashionAfterHype = settledAfterHype.state.businesses[0]!.fashionState!;
      expect(fashionAfterHype.activeDropId).toBeNull();
      expect(fashionAfterHype.dropCooldownEndsAtMs).toBe(launchAt + metSpec.cooldownSeconds * 1000);

      const duringCooldown = getFashionHouseMetrics(fashionAfterHype, afterHypeMs);
      expect(duringCooldown.isHypeActive).toBe(false);
      expect(duringCooldown.isDropCooldownActive).toBe(true);
      expect(duringCooldown.dropCooldownRemainingMs).toBeGreaterThan(0);

      const blockedDuringCooldown = launchFashionCollection(
        settledAfterHype.state,
        fashionId,
        'capsule_drop',
        afterHypeMs,
      );
      expect(blockedDuringCooldown.ok).toBe(false);

      // Simulated app restart (migrateRawGameState) preserves cooldown lock
      const reloaded = migrateRawGameState(settledAfterHype.state, afterHypeMs);
      expect(reloaded.ok).toBe(true);
      if (!reloaded.ok) return;
      const blockedAfterRestart = launchFashionCollection(
        reloaded.state,
        fashionId,
        'met_gala_couture',
        afterHypeMs + 1000,
      );
      expect(blockedAfterRestart.ok).toBe(false);

      // Clock rollback shifts cooldown backward so remaining cooldown cannot be bypassed
      const rollbackMs = afterHypeMs - 30 * 60_000;
      const guarded = guardClockAdvance(reloaded.state, rollbackMs);
      expect(guarded.kind).toBe('rollback');
      const shiftedMetrics = getFashionHouseMetrics(
        guarded.state.businesses[0]!.fashionState!,
        rollbackMs,
      );
      expect(shiftedMetrics.isDropCooldownActive).toBe(true);
      expect(shiftedMetrics.dropCooldownRemainingMs).toBe(duringCooldown.dropCooldownRemainingMs);

      const blockedAfterRollback = launchFashionCollection(
        guarded.state,
        fashionId,
        'met_gala_couture',
        rollbackMs,
      );
      expect(blockedAfterRollback.ok).toBe(false);

      // Once cooldown genuinely expires, next drop succeeds cleanly
      const afterCooldownMs = launchAt + metSpec.cooldownSeconds * 1000 + 1;
      const second = launchFashionCollection(
        settledAfterHype.state,
        fashionId,
        'capsule_drop',
        afterCooldownMs,
      );
      expect(second.ok).toBe(true);
    });
  });

  describe('BUG-002 & BUG-003: Corporate Architect & Royal Amethyst + retroactive save repair', () => {
    it('unlocks Corporate Architect & Royal Amethyst when executing a merged holding', () => {
      let state = buildEntertainmentHoldingPrereqs(2402, START_MS);
      const merged = executeBusinessMerger(state, 'entertainment_holding', '宋朝', START_MS + 100);
      expect(merged.ok).toBe(true);
      if (!merged.ok) return;
      state = merged.state;

      const evalRes = evaluateAchievements(state, START_MS + 200);
      state = evalRes.state;

      expect(isAchievementUnlocked(state, 'holding_architect')).toBe(true);
      expect(getAchievementProgress(state, 'holding_architect').current).toBe(1);
      expect(isBankCardUnlockedForState(state, findBankCardSpec('royal_amethyst'))).toBe(true);
      expect(getPendingPlayGamesAchievementIds(state)).toContain('holding_architect');
    });

    it('retroactively repairs existing v17 saves with merged holdings without duplicates', () => {
      let state = buildEntertainmentHoldingPrereqs(2403, START_MS);
      const merged = executeBusinessMerger(state, 'entertainment_holding', '唐朝', START_MS + 100);
      if (!merged.ok) throw new Error('merge failed');

      // Simulate pre-fix save: merged holding exists in businesses, holdings=[], achievements unlocked=[]
      const preFixSave: GameState = {
        ...merged.state,
        holdings: [],
        achievements: {
          ...merged.state.achievements!,
          unlocked: [],
        },
      };

      const migrated1 = migrateRawGameState(preFixSave, START_MS + 1000);
      expect(migrated1.ok).toBe(true);
      if (!migrated1.ok) return;
      expect(migrated1.retroactiveUnlockedIds).toContain('holding_architect');
      expect(isAchievementUnlocked(migrated1.state, 'holding_architect')).toBe(true);
      expect(isBankCardUnlockedForState(migrated1.state, findBankCardSpec('royal_amethyst'))).toBe(true);
      expect(getPendingPlayGamesAchievementIds(migrated1.state)).toContain('holding_architect');

      // Reload again -> zero duplicate unlock records
      const migrated2 = migrateRawGameState(migrated1.state, START_MS + 2000);
      expect(migrated2.ok).toBe(true);
      if (!migrated2.ok) return;
      const architectCount = migrated2.state.achievements!.unlocked.filter(
        (u) => u.id === 'holding_architect',
      ).length;
      expect(architectCount).toBe(1);
      expect(migrated2.retroactiveUnlockedIds ?? []).not.toContain('holding_architect');
    });
  });

  describe('BUG-004 & BUG-005: Synergy Network & Everything Is Connected', () => {
    it('tracks 0->5 simultaneous ecosystem links and cleans up on sell/merge', () => {
      let state = withBalance(createInitialGameState(2404, START_MS, 'EcoQA'), '500000000.00');

      const openedStudio = buyBusiness(state, 'game_studio', 'Studio', START_MS);
      const openedEsports = buyBusiness(openedStudio.state, 'esports_club', 'Esports', START_MS + 1);
      const openedSaas = buyBusiness(openedEsports.state, 'saas_startup', 'SaaS', START_MS + 2);
      const openedCoffee = buyBusiness(openedSaas.state, 'coffee_chain', 'Coffee', START_MS + 3);
      const openedEv = buyBusiness(openedCoffee.state, 'ev_automaker', 'EV', START_MS + 4);
      const openedAuction = buyBusiness(openedEv.state, 'auction_house', 'Auction', START_MS + 5);
      state = openedAuction.state;

      const bySector = (sector: string) => state.businesses.find((b) => b.sectorId === sector)!.id;
      const studioId = bySector('game_studio');
      const esportsId = bySector('esports_club');
      const saasId = bySector('saas_startup');
      const coffeeId = bySector('coffee_chain');
      const evId = bySector('ev_automaker');
      const auctionId = bySector('auction_house');

      // Level up required businesses
      state = upgradeBusiness(state, studioId, START_MS + 10).state; // Lv 2
      state = upgradeBusiness(state, saasId, START_MS + 11).state; // Lv 2
      state = upgradeBusiness(state, evId, START_MS + 12).state; // Lv 2
      for (let i = 0; i < 3; i += 1) {
        state = upgradeBusiness(state, coffeeId, START_MS + 20 + i).state; // Lv 4
      }
      state = upgradeBusiness(state, auctionId, START_MS + 30).state; // Lv 2

      // 0 links
      expect(getAchievementProgress(state, 'ecosystem_builder').current).toBe(0);
      expect(getAchievementProgress(state, 'everything_connected').current).toBe(0);

      // 1 link
      const l1 = establishEcosystemLink(state, 'studio_esports_circuit', studioId, esportsId, START_MS + 40);
      expect(l1.ok).toBe(true);
      state = evaluateAchievements(l1.state, START_MS + 41).state;
      expect(getAchievementProgress(state, 'ecosystem_builder').current).toBe(1);
      expect(isAchievementUnlocked(state, 'ecosystem_builder')).toBe(false);
      expect(getAchievementProgress(state, 'everything_connected').current).toBe(1);

      // 2 links -> Synergy Network unlocked!
      const l2 = establishEcosystemLink(state, 'saas_game_backend', saasId, studioId, START_MS + 42);
      expect(l2.ok).toBe(true);
      state = evaluateAchievements(l2.state, START_MS + 43).state;
      expect(isAchievementUnlocked(state, 'ecosystem_builder')).toBe(true);
      expect(getAchievementProgress(state, 'everything_connected').current).toBe(2);

      // 3 links
      const l3 = establishEcosystemLink(state, 'coffee_esports_arenas', coffeeId, esportsId, START_MS + 44);
      expect(l3.ok).toBe(true);
      state = evaluateAchievements(l3.state, START_MS + 45).state;
      expect(getAchievementProgress(state, 'everything_connected').current).toBe(3);

      // 4 links
      const l4 = establishEcosystemLink(state, 'ev_saas_telemetry', evId, saasId, START_MS + 46);
      expect(l4.ok).toBe(true);
      state = evaluateAchievements(l4.state, START_MS + 47).state;
      expect(getAchievementProgress(state, 'everything_connected').current).toBe(4);
      expect(isAchievementUnlocked(state, 'everything_connected')).toBe(false);

      // 5 links -> Everything Is Connected unlocked!
      const l5 = establishEcosystemLink(state, 'auction_ev_heritage', auctionId, evId, START_MS + 48);
      expect(l5.ok).toBe(true);
      state = evaluateAchievements(l5.state, START_MS + 49).state;
      expect(isAchievementUnlocked(state, 'everything_connected')).toBe(true);

      // Selling auction house removes its link cleanly while keeping unlocked achievements
      const sold = sellBusiness(state, auctionId, START_MS + 50);
      expect(sold.ok).toBe(true);
      state = sold.state;
      expect(state.ecosystemLinks).toHaveLength(4);
      expect(isAchievementUnlocked(state, 'ecosystem_builder')).toBe(true);
      expect(isAchievementUnlocked(state, 'everything_connected')).toBe(true);

      // Merging coffee + studio cleanly detaches their ecosystem links too!
      const coffee2 = buyBusiness(state, 'coffee_chain', 'Coffee 2', START_MS + 55);
      state = coffee2.state;
      const coffee2Id = state.businesses[state.businesses.length - 1]!.id;
      for (let i = 0; i < 3; i += 1) {
        state = upgradeBusiness(state, coffee2Id, START_MS + 60 + i).state;
      }
      const merged = executeBusinessMerger(state, 'entertainment_holding', 'Merged', START_MS + 70);
      expect(merged.ok).toBe(true);
      // Only ev_saas_telemetry should remain since studio_esports_circuit, saas_game_backend, coffee_esports_arenas lost a member
      expect(merged.state.ecosystemLinks.map((l) => l.blueprintId)).toEqual(['ev_saas_telemetry']);

      // Reload persists both unlocked achievements and valid links
      const reloaded = migrateRawGameState(merged.state, START_MS + 80);
      expect(reloaded.ok).toBe(true);
      if (!reloaded.ok) return;
      expect(isAchievementUnlocked(reloaded.state, 'ecosystem_builder')).toBe(true);
      expect(isAchievementUnlocked(reloaded.state, 'everything_connected')).toBe(true);
      expect(reloaded.state.ecosystemLinks).toHaveLength(1);
    });
  });

  describe('UX-001: Auction & Restoration House Level 7 real data', () => {
    it('returns exact config-driven benefits for showroom level 7 and previews level 8', () => {
      const benefits = getAuctionLevelBenefits(7, 50, 1);
      expect(benefits.level).toBe(7);
      expect(benefits.bayCapacity).toBe(5);
      expect(benefits.unlockedCategories).toEqual([
        'electronics',
        'mobility',
        'vehicles',
        'watches_jewelry',
        'fine_art',
      ]);
      expect(benefits.availableRarities).toEqual(['common', 'uncommon', 'rare', 'legendary']);
      expect(benefits.unlockedTemplateCount).toBe(15);
      expect(benefits.totalTemplateCount).toBe(18);
      expect(benefits.topCategoryId).toBe('fine_art');
      expect(benefits.topCategoryBaseValueMin).toBe('185000.00');
      expect(benefits.topCategoryBaseValueMax).toBe('960000.00');
      expect(benefits.baseValueMin).toBe('850.00');
      expect(benefits.baseValueMax).toBe('960000.00');
      expect(benefits.commissionRatePct).toBe(9);
      expect(benefits.restoreCostRateMinPct).toBe(56);
      expect(benefits.restoreCostRateMaxPct).toBe(63);
      expect(benefits.nextLevel).not.toBeNull();
      expect(benefits.nextLevel!.level).toBe(8);
      expect(benefits.nextLevel!.bayCapacity).toBe(6);
      expect(benefits.nextLevel!.unlockedCategories).toEqual(['classic_luxury']);
      expect(benefits.nextLevel!.passiveRevenueBonusPct).toBe(66);
    });
  });

  describe('P3: Game Studio Chinese historical dynasty themes', () => {
    it('allows all 6 Chinese dynasties separated from genre and persists themeId across migration', () => {
      const dynasties: readonly GameThemeId[] = [
        'three_kingdoms',
        'han_dynasty',
        'tang_dynasty',
        'song_dynasty',
        'ming_dynasty',
        'qing_dynasty',
      ];
      expect(getGameThemeSynergyPreview('rpg', 'classic').hasSynergy).toBe(false);
      expect(getGameThemeSynergyPreview('city_builder', 'song_dynasty').hasSynergy).toBe(true);
      expect(getGameThemeSynergyPreview('rpg', 'tang_dynasty').hasSynergy).toBe(true);
      expect(getGameThemeSynergyPreview('racing', 'song_dynasty').hasSynergy).toBe(false);

      let state = withBalance(createInitialGameState(2405, START_MS, 'DynastyStudio'), '50000000.00');
      const opened = buyBusiness(state, 'game_studio', 'Jade Interactive', START_MS);
      if (!opened.ok) throw new Error('open studio failed');
      state = opened.state;
      const studioId = state.businesses[0]!.id;

      // Upgrade engine to Lv 4 so all 6 dynasty games fit in active catalog simultaneously
      for (let i = 0; i < 3; i += 1) {
        const up = upgradeBusiness(state, studioId, START_MS + 10 + i);
        if (!up.ok) throw new Error('upgrade studio failed');
        state = up.state;
      }

      let cursorMs = START_MS + 1000;
      for (const themeId of dynasties) {
        const started = startGameProject(
          state,
          studioId,
          `Chronicles of ${themeId}`,
          themeId === 'song_dynasty' ? 'city_builder' : 'rpg',
          'indie',
          'story',
          cursorMs,
          { themeId },
        );
        expect(started.ok).toBe(true);
        if (!started.ok) return;
        expect(started.state.businesses[0]!.gameStudioState!.activeProject!.themeId).toBe(themeId);

        // Verify persistence preserves themeId
        const migrated = migrateRawGameState(started.state, cursorMs + 500);
        expect(migrated.ok).toBe(true);
        if (!migrated.ok) return;
        expect(migrated.state.businesses[0]!.gameStudioState!.activeProject!.themeId).toBe(themeId);

        const releaseMs = migrated.state.businesses[0]!.gameStudioState!.activeProject!.endsAtMs + 1000;
        const released = releaseGameProject(migrated.state, studioId, releaseMs);
        expect(released.ok).toBe(true);
        if (!released.ok) return;
        expect(released.game.themeId).toBe(themeId);
        state = released.state;
        cursorMs = releaseMs + 1000;
      }

      // Verify published games retain their exact themeId across restart/migration
      const reloadedAfterAll = migrateRawGameState(state, cursorMs + 500);
      expect(reloadedAfterAll.ok).toBe(true);
      if (!reloadedAfterAll.ok) return;
      const persistedThemes = reloadedAfterAll.state.businesses[0]!.gameStudioState!.publishedGames
        .map((g) => g.themeId)
        .filter((id): id is GameThemeId => Boolean(id));
      for (const themeId of dynasties) {
        expect(persistedThemes).toContain(themeId);
      }
    });
  });

  describe('Global 12-business & cross-system economy audit', () => {
    it('confirms all 12 solo businesses have finite metrics and zero buy/sell profit loops at Lv1 and Max Lv', () => {
      const HUGE_CASH = '1000000000000000.00';
      expect(BUSINESS_CATEGORIES).toHaveLength(12);

      for (const cat of BUSINESS_CATEGORIES) {
        const base = withBalance(createInitialGameState(2410, START_MS, 'AuditBoss'), HUGE_CASH);
        const bought = buyBusiness(base, cat.sectorId, cat.sectorId, START_MS);
        expect(bought.ok).toBe(true);
        if (!bought.ok) return;

        const bizLv1 = bought.state.businesses[0]!;
        const lv1Hourly = computeBusinessHourlyExact(bizLv1, bought.state.economy, START_MS, [], []);
        expect(lv1Hourly.revenue.isFinite()).toBe(true);
        expect(lv1Hourly.expense.isFinite()).toBe(true);
        expect(lv1Hourly.net.isFinite()).toBe(true);

        // Immediate buy + sell MUST strictly lose money (zero instant arbitrage)
        const soldLv1 = sellBusiness(bought.state, bizLv1.id, START_MS + 1);
        expect(soldLv1.ok).toBe(true);
        expect(toDecimal(soldLv1.state.profile.balance).lessThan(toDecimal(HUGE_CASH))).toBe(true);

        // Upgrade to max level -> verify finite numbers and resale < total cash spent
        let cur = bought.state;
        let totalSpent = toDecimal(cat.fromCost);
        let guard = 0;
        while (guard < 50) {
          const b = cur.businesses[0]!;
          const upgCost = getBusinessUpgradeCost(b);
          if (upgCost === null) break;
          const up = upgradeBusiness(cur, b.id, START_MS + 2 + guard);
          if (!up.ok) break;
          totalSpent = totalSpent.plus(toDecimal(upgCost));
          cur = up.state;
          guard += 1;
        }

        const bizMax = cur.businesses[0]!;
        const maxHourly = computeBusinessHourlyExact(bizMax, cur.economy, START_MS + 100, [], []);
        expect(maxHourly.revenue.isFinite()).toBe(true);
        expect(maxHourly.expense.isFinite()).toBe(true);
        expect(maxHourly.net.isFinite()).toBe(true);

        const soldMax = sellBusiness(cur, bizMax.id, START_MS + 101);
        expect(soldMax.ok).toBe(true);
        if (!soldMax.ok) return;
        expect(toDecimal(soldMax.resaleValue).lessThan(totalSpent)).toBe(true);
      }
    });

    it('confirms zero instant buy-sell arbitrage across stocks, crypto, real estate, and vehicles', () => {
      const CASH = '50000000000.00';
      const base = withBalance(createInitialGameState(2411, START_MS, 'ArbAudit'), CASH);

      // Stocks
      const sBuy = buyStockShares(base, STOCK_CATALOG[0]!.id, 100, START_MS);
      expect(sBuy.ok).toBe(true);
      if (sBuy.ok) {
        const sSell = sellStockShares(sBuy.state, STOCK_CATALOG[0]!.id, 100, START_MS);
        expect(sSell.ok).toBe(true);
        expect(toDecimal(sSell.state.profile.balance).lessThan(toDecimal(CASH))).toBe(true);
      }

      // Crypto
      const cBuy = buyCryptoUsd(base, CRYPTO_CATALOG[0]!.id, '1000.00', START_MS);
      expect(cBuy.ok).toBe(true);
      if (cBuy.ok) {
        const cSell = sellCryptoQuantity(
          cBuy.state,
          CRYPTO_CATALOG[0]!.id,
          cBuy.holding.quantity,
          START_MS,
        );
        expect(cSell.ok).toBe(true);
        expect(toDecimal(cSell.state.profile.balance).lessThan(toDecimal(CASH))).toBe(true);
      }

      // Real Estate
      const reBuy = buyRealEstateProperty(base, REAL_ESTATE_CATALOG[0]!.id, START_MS);
      expect(reBuy.ok).toBe(true);
      if (reBuy.ok) {
        const reSell = sellRealEstateProperty(reBuy.state, REAL_ESTATE_CATALOG[0]!.id, START_MS);
        expect(reSell.ok).toBe(true);
        expect(toDecimal(reSell.state.profile.balance).lessThan(toDecimal(CASH))).toBe(true);
      }

      // Luxury Vehicles (requires garage facility first)
      const gBuy = buyFacility(base, 'garage', START_MS);
      expect(gBuy.ok).toBe(true);
      if (gBuy.ok) {
        const balanceBeforeCar = gBuy.state.profile.balance;
        const vBuy = buyVehicleItem(gBuy.state, VEHICLE_ITEMS_CATALOG[0]!.id, START_MS);
        expect(vBuy.ok).toBe(true);
        if (vBuy.ok) {
          const vSell = sellVehicleItem(vBuy.state, vBuy.item.id, START_MS);
          expect(vSell.ok).toBe(true);
          expect(toDecimal(vSell.state.profile.balance).lessThan(toDecimal(balanceBeforeCar))).toBe(true);
        }
      }
    });

    it('preserves tap boost cooldown when activating business income ad boost', () => {
      const base = createInitialGameState(2412, START_MS, 'CooldownAudit');
      const tapRes = activateTapAdBoost(base, 'rew_tap_1', START_MS);
      expect(tapRes.ok).toBe(true);
      if (!tapRes.ok) return;
      const expectedCooldown = tapRes.state.adBoosts!.tapBoostCooldownEndsAtMs;
      expect(expectedCooldown).toBeGreaterThan(START_MS);

      const incomeRes = activateBusinessIncomeAdBoost(tapRes.state, 'rew_inc_1', START_MS + 1000);
      expect(incomeRes.ok).toBe(true);
      if (!incomeRes.ok) return;
      expect(incomeRes.state.adBoosts!.tapBoostCooldownEndsAtMs).toBe(expectedCooldown);
    });

    it('respects Fashion House post-hype cooldown inside daily contract eligibility', () => {
      let state = withBalance(createInitialGameState(2413, START_MS, 'ContractAudit'), '5000000000.00');
      const opened = buyBusiness(state, 'fashion_house', 'Maison DC', START_MS);
      if (!opened.ok) throw new Error('open fashion failed');
      state = opened.state;
      const fashionId = state.businesses[0]!.id;

      const drop = launchFashionCollection(state, fashionId, 'capsule_drop', START_MS);
      if (!drop.ok) throw new Error('drop failed');
      // After hype (240s) but inside cooldown (600s) -> fashion_house has NO launchable project
      const duringCooldownMs = START_MS + 300_000;
      const settled = settleTimeElapsed(drop.state, duringCooldownMs);
      const synced = ensureDailyContractsCurrent(settled.state, duringCooldownMs);
      const hasSectorProjectContract = synced.dailyContracts!.contracts.some(
        (c) => c.metric === 'sector_projects_launched',
      );
      expect(hasSectorProjectContract).toBe(false);
    });
  });
});
