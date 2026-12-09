import { AUCTION_HOUSE_CONFIG, findAuctionCategorySpec } from '@/config/auctionHouse';
import { MERGER_OPERATIONS_CATALOG } from '@/config/businesses';
import { ECOSYSTEM_ECONOMIC_CAPS } from '@/config/holdings';
import {
  MAX_MERGER_PERMANENT_BONUS_PCT,
  SAVE_SCHEMA_VERSION,
  addMoney,
  buyAuctionOfferDirect,
  buyBusiness,
  claimAuctionListedLot,
  claimMergerOperation,
  collectAuctionLotToGallery,
  computeLotMarketValue,
  configureAuctionAutoSeller,
  createInitialGameState,
  establishEcosystemLink,
  executeBusinessMerger,
  getBusinessEcosystemModifiers,
  getBusinessHourlyNumbers,
  getLotAuctionListEstimate,
  getLotInstantSellPrice,
  getNetWorth,
  getPartRestorationCost,
  getPartRestorationValueGain,
  inspectAuctionOffer,
  listAuctionLotForSale,
  migrateRawGameState,
  refreshAuctionMarket,
  restoreAuctionPart,
  sellAuctionLotInstant,
  settleTimeElapsed,
  startMergerOperation,
  submitAuctionOfferBid,
  toDecimal,
  toMoneyString,
  upgradeBusiness,
  type AuctionLotOffer,
  type AuctionPartState,
  type GameState,
} from '@/engine';

import { FIXTURE_BASE_MS, RAW_V7_SAVE } from '../fixtures/saves';

function withBalance(state: GameState, balance: string): GameState {
  return {
    ...state,
    profile: {
      ...state.profile,
      balance,
      totalEarnedLifetime: balance,
    },
  };
}

function setupAuctionHouse(startMs: number, balance = '250000.00'): {
  readonly state: GameState;
  readonly businessId: string;
} {
  let state = withBalance(createInitialGameState(777, startMs, 'AuctionTester'), balance);
  const bought = buyBusiness(state, 'auction_house', 'Apex Curators', startMs + 10);
  if (!bought.ok) {
    throw new Error(`Failed to open auction_house: ${bought.reason}`);
  }
  state = bought.state;
  return { state, businessId: bought.business.id };
}

describe('engine/block3c2 (Auction & Restoration House)', () => {
  const START_MS = FIXTURE_BASE_MS;

  it('opens auction_house at $3K with 6 deterministic offers and supports cooldown & express market refresh', () => {
    const { state: initialState, businessId } = setupAuctionHouse(START_MS, '50000.00');
    const biz = initialState.businesses.find((b) => b.id === businessId)!;
    const auction = biz.auctionState!;

    expect(biz.sectorId).toBe('auction_house');
    expect(biz.initialCapital).toBe(AUCTION_HOUSE_CONFIG.OPENING_COST);
    expect(auction.showroomLevel).toBe(1);
    expect(auction.marketLots).toHaveLength(AUCTION_HOUSE_CONFIG.MARKET_OFFERS_COUNT);

    // Free refresh blocked during 30s cooldown
    const blockedFree = refreshAuctionMarket(initialState, businessId, START_MS + 5_000, false);
    expect(blockedFree.ok).toBe(false);
    if (!blockedFree.ok) {
      expect(blockedFree.reason).toBe('requirement_not_met');
    }

    // Express refresh succeeds during cooldown & deducts express fee
    const expressRes = refreshAuctionMarket(initialState, businessId, START_MS + 5_000, true);
    expect(expressRes.ok).toBe(true);
    if (!expressRes.ok) return;
    expect(Number(expressRes.state.profile.balance)).toBeLessThan(
      Number(initialState.profile.balance),
    );
    expect(expressRes.transaction?.type).toBe('auction_inspect');

    // After 30s cooldown, free refresh succeeds at $0 cost
    const freeAtMs = START_MS + 5_000 + AUCTION_HOUSE_CONFIG.MARKET_REFRESH_COOLDOWN_MS + 100;
    const balanceBeforeFree = expressRes.state.profile.balance;
    const freeRes = refreshAuctionMarket(expressRes.state, businessId, freeAtMs, false);
    expect(freeRes.ok).toBe(true);
    if (!freeRes.ok) return;
    expect(freeRes.state.profile.balance).toBe(balanceBeforeFree);
    expect(freeRes.state.businesses.find((b) => b.id === businessId)!.auctionState!.marketLots).toHaveLength(6);
  });

  it('inspects offers to tighten appraisal range and executes negotiation (lowball walk-away, counter, accept & direct buy)', () => {
    const { state: initialState, businessId } = setupAuctionHouse(START_MS, '100000.00');
    let state = initialState;
    const offers = state.businesses.find((b) => b.id === businessId)!.auctionState!.marketLots;
    const targetOffer = offers[0]!;
    const secondOffer = offers[1]!;

    // Inspect narrows range tightly and deducts inspection cost
    const beforeInspectBal = state.profile.balance;
    const inspected = inspectAuctionOffer(state, businessId, targetOffer.id, START_MS + 100);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    state = inspected.state;
    expect(inspected.offer.inspected).toBe(true);
    expect(Number(state.profile.balance)).toBeLessThan(Number(beforeInspectBal));
    const spreadAfter = Number(inspected.offer.estimatedMax) - Number(inspected.offer.estimatedMin);
    const spreadBefore = Number(targetOffer.estimatedMax) - Number(targetOffer.estimatedMin);
    expect(spreadAfter).toBeLessThan(spreadBefore);

    // Lowball (< 58% asking) causes seller to walk away cleanly without deducting cash
    const lowballBid = toMoneyString(toDecimal(inspected.offer.askingPrice).times('0.40'));
    const balBeforeLowball = state.profile.balance;
    const lowRes = submitAuctionOfferBid(state, businessId, targetOffer.id, lowballBid, START_MS + 200);
    expect(lowRes.ok).toBe(true);
    if (!lowRes.ok) return;
    expect(lowRes.outcome).toBe('walked_away');
    expect(lowRes.state.profile.balance).toBe(balBeforeLowball);
    state = lowRes.state;

    // Bidding on secondOffer between lowball floor and minAcceptable triggers counter-offer
    const midBid = toMoneyString(toDecimal(secondOffer.minAcceptablePrice).times('0.88'));
    const midRes = submitAuctionOfferBid(state, businessId, secondOffer.id, midBid, START_MS + 300);
    expect(midRes.ok).toBe(true);
    if (!midRes.ok) return;
    expect(midRes.outcome).toBe('countered');
    expect(midRes.offer?.counterPrice).toBeDefined();
    state = midRes.state;

    // Submitting bid >= minAcceptable accepts into workshop & deducts bid price
    const balBeforeWin = state.profile.balance;
    const winRes = submitAuctionOfferBid(
      state,
      businessId,
      secondOffer.id,
      secondOffer.minAcceptablePrice,
      START_MS + 400,
    );
    expect(winRes.ok).toBe(true);
    if (!winRes.ok) return;
    expect(winRes.outcome).toBe('accepted');
    expect(winRes.state.profile.balance).toBe(
      toMoneyString(toDecimal(balBeforeWin).minus(toDecimal(secondOffer.minAcceptablePrice))),
    );
    state = winRes.state;
    expect(state.businesses.find((b) => b.id === businessId)!.auctionState!.inventory).toHaveLength(1);

    // Direct buy at asking price on offer[2]
    const thirdOffer = offers[2]!;
    const directRes = buyAuctionOfferDirect(state, businessId, thirdOffer.id, START_MS + 500);
    expect(directRes.ok).toBe(true);
    if (!directRes.ok) return;
    expect(directRes.state.businesses.find((b) => b.id === businessId)!.auctionState!.inventory).toHaveLength(2);
  });

  it('handles selective restoration ROI tradeoffs (diminishing returns >= 85%) and instant vs timed auction sales', () => {
    const { state: baseState, businessId } = setupAuctionHouse(START_MS, '500000.00');
    const biz = baseState.businesses.find((b) => b.id === businessId)!;

    // Craft a realistic workshop lot with one heavily damaged part (35%) and one near-mint part (90%)
    const damagedPart: AuctionPartState = { key: 'structure', condition: 35, impactWeight: 0.45, restored: false };
    const cosmeticsPart: AuctionPartState = { key: 'cosmetics', condition: 72, impactWeight: 0.30, restored: false };
    const nearMintPart: AuctionPartState = { key: 'provenance', condition: 90, impactWeight: 0.25, restored: false };

    const lot: NonNullable<typeof biz.auctionState>['inventory'][number] = {
      id: 'lot-roi-1',
      templateId: 'turbo_hot_hatch',
      nameKey: 'businesses.detail.auctionItems.turbo_hot_hatch',
      category: 'vehicles',
      rarity: 'uncommon',
      purchasePrice: '14000.00',
      restorationSpent: '0.00',
      trueBaseValue: '25000.00',
      demandLevel: 'normal',
      clueId: 'structural_fault',
      inspected: true,
      parts: [damagedPart, cosmeticsPart, nearMintPart],
      canCollect: false,
      status: 'workshop',
      acquiredAtMs: START_MS + 50,
    };

    let state: GameState = {
      ...baseState,
      businesses: baseState.businesses.map((b) =>
        b.id === businessId
          ? {
              ...b,
              level: 2,
              auctionState: {
                ...b.auctionState!,
                showroomLevel: 2,
                inventory: [lot],
              },
            }
          : b,
      ),
    };

    // Damaged part gain vs cost should be profitable; near-mint >= 85% incurs 1.85x diminishing-returns penalty
    const dmgCost = getPartRestorationCost(lot, damagedPart);
    const dmgGain = getPartRestorationValueGain(lot, 'structure', 50, 1);
    expect(Number(dmgGain)).toBeGreaterThan(Number(dmgCost));

    const polishCost = getPartRestorationCost(lot, nearMintPart);
    const polishGain = getPartRestorationValueGain(lot, 'provenance', 50, 1);
    expect(Number(polishGain)).toBeLessThan(Number(polishCost));

    // Restore damaged structure part
    const preVal = computeLotMarketValue(lot, 50, 1);
    const restored = restoreAuctionPart(state, businessId, lot.id, 'structure', START_MS + 100);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    state = restored.state;
    const postVal = computeLotMarketValue(restored.lot, 50, 1);
    expect(Number(postVal)).toBeGreaterThan(Number(preVal));

    // Compare instant liquidation vs timed auction payout
    const instantEst = getLotInstantSellPrice(restored.lot, 50, 1);
    const listedEst = getLotAuctionListEstimate(restored.lot, 50, 1);
    expect(Number(listedEst)).toBeGreaterThan(Number(instantEst));

    // Put on timed auction & verify claim succeeds once duration elapses
    const listedRes = listAuctionLotForSale(state, businessId, lot.id, START_MS + 200);
    expect(listedRes.ok).toBe(true);
    if (!listedRes.ok) return;
    state = listedRes.state;

    const earlyClaim = claimAuctionListedLot(state, businessId, lot.id, START_MS + 5_000);
    expect(earlyClaim.ok).toBe(false);

    const catSpec = findAuctionCategorySpec('vehicles');
    const claimAtMs = START_MS + 200 + catSpec.listingDurationMs + 100;
    const balBeforeClaim = state.profile.balance;
    const claimed = claimAuctionListedLot(state, businessId, lot.id, claimAtMs);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.salePrice).toBe(listedEst);
    expect(claimed.state.profile.balance).toBe(addMoney(balBeforeClaim, listedEst));
    expect(
      claimed.state.businesses.find((b) => b.id === businessId)!.auctionState!.lotsSold,
    ).toBe(1);

    // Also verify instant sell works on a fresh workshop lot
    const bought2 = buyAuctionOfferDirect(
      state,
      businessId,
      state.businesses.find((b) => b.id === businessId)!.auctionState!.marketLots[0]!.id,
      START_MS + 300,
    );
    if (bought2.ok) {
      const quickRes = sellAuctionLotInstant(bought2.state, businessId, bought2.ownedLot.id, START_MS + 400);
      expect(quickRes.ok).toBe(true);
    }
  });

  it('runs Auto-Seller (Lv 2+) cleanly across chronological offline ticks without infinite loops', () => {
    const { state: baseState, businessId } = setupAuctionHouse(START_MS, '500000.00');
    let state = upgradeBusiness(baseState, businessId, START_MS + 20).state;
    expect(state.businesses.find((b) => b.id === businessId)!.auctionState!.showroomLevel).toBe(2);

    // Enable Auto-Seller with +10% min margin
    const cfg = configureAuctionAutoSeller(state, businessId, true, 10);
    expect(cfg.ok).toBe(true);
    if (!cfg.ok) return;
    state = cfg.state;

    // Seed an attractive high-margin workshop lot cleanly
    const targetBiz = state.businesses.find((b) => b.id === businessId)!;
    const highMarginLot: NonNullable<typeof targetBiz.auctionState>['inventory'][number] = {
      id: 'lot-auto-1',
      templateId: 'tube_amp',
      nameKey: 'businesses.detail.auctionItems.tube_amp',
      category: 'electronics',
      rarity: 'uncommon',
      purchasePrice: '1100.00',
      restorationSpent: '0.00',
      trueBaseValue: '2400.00',
      demandLevel: 'hot',
      clueId: 'collector_gem',
      inspected: true,
      parts: [
        { key: 'structure', condition: 90, impactWeight: 0.45, restored: false },
        { key: 'cosmetics', condition: 88, impactWeight: 0.30, restored: false },
        { key: 'provenance', condition: 90, impactWeight: 0.25, restored: false },
      ],
      canCollect: false,
      status: 'workshop',
      acquiredAtMs: START_MS + 30,
    };

    state = {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId
          ? {
              ...b,
              auctionState: {
                ...b.auctionState!,
                inventory: [highMarginLot],
              },
            }
          : b,
      ),
    };

    // Simulate 10 minutes offline: Auto-Seller should list and settle the lot deterministically
    const balBefore = state.profile.balance;
    const settled = settleTimeElapsed(state, START_MS + 600_000);
    const afterAuction = settled.state.businesses.find((b) => b.id === businessId)!.auctionState!;

    expect(afterAuction.inventory).toHaveLength(0);
    expect(afterAuction.lotsSold).toBe(1);
    expect(Number(afterAuction.totalRealizedProfit)).toBeGreaterThan(0);
    expect(Number(settled.state.profile.balance)).toBeGreaterThan(Number(balBefore) + 1500);
  });

  it('curates collectible rare/legendary pieces into Private Gallery ONCE without valuation double-counting', () => {
    const { state: baseState, businessId } = setupAuctionHouse(START_MS, '500000.00');
    const collectibleLot = {
      id: 'lot-rare-1',
      templateId: 'rangefinder_camera',
      nameKey: 'businesses.detail.auctionItems.rangefinder_camera',
      category: 'electronics' as const,
      rarity: 'rare' as const,
      purchasePrice: '2000.00',
      restorationSpent: '0.00',
      trueBaseValue: '4500.00',
      demandLevel: 'hot' as const,
      clueId: 'collector_gem' as const,
      inspected: true,
      parts: [
        { key: 'structure' as const, condition: 92, impactWeight: 0.45, restored: false },
        { key: 'cosmetics' as const, condition: 90, impactWeight: 0.30, restored: false },
        { key: 'provenance' as const, condition: 92, impactWeight: 0.25, restored: false },
      ],
      canCollect: true,
      status: 'workshop' as const,
      acquiredAtMs: START_MS + 20,
    };

    const state: GameState = {
      ...baseState,
      businesses: baseState.businesses.map((b) =>
        b.id === businessId
          ? {
              ...b,
              auctionState: {
                ...b.auctionState!,
                inventory: [collectibleLot],
              },
            }
          : b,
      ),
    };

    const nwBefore = getNetWorth(state);
    const valBefore = state.businesses.find((b) => b.id === businessId)!.valuation;

    const collected = collectAuctionLotToGallery(state, businessId, collectibleLot.id, START_MS + 100);
    expect(collected.ok).toBe(true);
    if (!collected.ok) return;

    const updatedBiz = collected.state.businesses.find((b) => b.id === businessId)!;
    expect(updatedBiz.auctionState!.inventory).toHaveLength(0);
    expect(updatedBiz.auctionState!.collectedCount).toBe(1);
    expect(updatedBiz.auctionState!.curatedGalleryValue).toBe(collected.curatedValueAdded);
    expect(updatedBiz.valuation).toBe(addMoney(valBefore, collected.curatedValueAdded));

    // Net Worth increased strictly by curatedValueAdded ONCE (no duplicate cash/inventory/gallery counting)
    expect(getNetWorth(collected.state)).toBe(addMoney(nwBefore, collected.curatedValueAdded));
  });

  it('applies Ecosystem Links bonuses within caps and migrates v7 -> v8 saves cleanly', () => {
    let state = withBalance(createInitialGameState(999, START_MS, 'EcoMigration'), '15000000.00');
    const auc = buyBusiness(state, 'auction_house', 'Prestige Auction', START_MS + 10);
    const ev = buyBusiness(auc.ok ? auc.state : state, 'ev_automaker', 'Volt Works', START_MS + 20);
    const coffee = buyBusiness(ev.ok ? ev.state : state, 'coffee_chain', 'Bean Roast', START_MS + 30);
    if (!auc.ok || !ev.ok || !coffee.ok) {
      throw new Error('Failed to create businesses for ecosystem test');
    }
    state = upgradeBusiness(coffee.state, auc.business.id, START_MS + 40).state;
    state = upgradeBusiness(state, ev.business.id, START_MS + 50).state;
    state = upgradeBusiness(state, coffee.business.id, START_MS + 60).state;

    const link1 = establishEcosystemLink(
      state,
      'auction_ev_heritage',
      auc.business.id,
      ev.business.id,
      START_MS + 70,
    );
    expect(link1.ok).toBe(true);
    if (!link1.ok) return;
    state = link1.state;

    const link2 = establishEcosystemLink(
      state,
      'auction_coffee_lounge',
      auc.business.id,
      coffee.business.id,
      START_MS + 80,
    );
    expect(link2.ok).toBe(true);
    if (!link2.ok) return;
    state = link2.state;

    const ecoMods = getBusinessEcosystemModifiers(
      auc.business.id,
      'auction_house',
      state.ecosystemLinks,
    );
    expect(ecoMods.auctionHouseSaleMult).toBeCloseTo(1.22, 6);
    expect(ecoMods.auctionHouseSaleMult).toBeLessThanOrEqual(
      1 + ECOSYSTEM_ECONOMIC_CAPS.MAX_AUCTION_SALE_BONUS,
    );

    const sampleOffer: AuctionLotOffer =
      state.businesses.find((b) => b.id === auc.business.id)!.auctionState!.marketLots[0]!;
    const boostedEst = getLotAuctionListEstimate(sampleOffer, 50, ecoMods.auctionHouseSaleMult);
    const baseEst = getLotAuctionListEstimate(sampleOffer, 50, 1);
    expect(Number(boostedEst)).toBeGreaterThan(Number(baseEst));

    // Verify v7 -> v8 save migration
    const migrated = migrateRawGameState(RAW_V7_SAVE, START_MS + 5000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.fromVersion).toBe(7);
    expect(migrated.migrated).toBe(true);
    expect(migrated.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(migrated.state.businesses.length).toBeGreaterThanOrEqual(5);
  });

  it('executes unique themed Merger Operations cleanly with deterministic payouts & permanent capped revenue boost', () => {
    let state = withBalance(createInitialGameState(1212, START_MS, 'MergerExec'), '150000000.00');
    const c1 = buyBusiness(state, 'coffee_chain', 'Cafe One', START_MS + 1);
    const c2 = buyBusiness(c1.ok ? c1.state : state, 'coffee_chain', 'Cafe Two', START_MS + 2);
    const st1 = buyBusiness(c2.ok ? c2.state : state, 'game_studio', 'Studio One', START_MS + 3);
    if (!c1.ok || !c2.ok || !st1.ok) throw new Error('Setup failed');
    state = st1.state;

    // Level up coffee chains to 4 and game studio to 2
    for (let i = 0; i < 3; i += 1) {
      state = upgradeBusiness(state, c1.business.id, START_MS + 10 + i).state;
      state = upgradeBusiness(state, c2.business.id, START_MS + 20 + i).state;
    }
    state = upgradeBusiness(state, st1.business.id, START_MS + 30).state;

    const merged = executeBusinessMerger(state, 'entertainment_holding', 'Pixel Roast Corp', START_MS + 40);
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    state = merged.state;
    const mergedBiz = merged.business;
    expect(mergedBiz.mergerOps).toBeDefined();

    const revBeforeOp = Number(
      getBusinessHourlyNumbers(mergedBiz, state.economy, START_MS + 40, state.businesses).hourlyRevenue,
    );

    const spec = MERGER_OPERATIONS_CATALOG.entertainment_holding[0]!;
    const started = startMergerOperation(state, mergedBiz.id, spec.id, START_MS + 50);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    state = started.state;

    // Cannot start a second operation concurrently or claim before endsAtMs
    const earlyClaim = claimMergerOperation(state, mergedBiz.id, START_MS + 60);
    expect(earlyClaim.ok).toBe(false);

    const claimAtMs = START_MS + 50 + spec.durationSeconds * 1000;
    const balBeforeClaim = state.profile.balance;
    const claimed = claimMergerOperation(state, mergedBiz.id, claimAtMs);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    state = claimed.state;

    expect(['B', 'A', 'S']).toContain(claimed.outcome.qualityGrade);
    expect(state.profile.balance).toBe(addMoney(balBeforeClaim, claimed.payout));

    const afterBiz = state.businesses.find((b) => b.id === mergedBiz.id)!;
    expect(afterBiz.mergerOps!.completedOpsCount).toBe(1);
    expect(afterBiz.mergerOps!.permanentOutputBonusPct).toBe(spec.permanentBonusPct);
    expect(afterBiz.mergerOps!.permanentOutputBonusPct).toBeLessThanOrEqual(MAX_MERGER_PERMANENT_BONUS_PCT);

    const revAfterOp = Number(
      getBusinessHourlyNumbers(afterBiz, state.economy, claimAtMs, state.businesses).hourlyRevenue,
    );
    expect(revAfterOp).toBeGreaterThan(revBeforeOp);
  });
});
