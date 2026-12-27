import type { SqlDatabaseLike, SqlParam } from '@/database/saveRepository';

let mockDb: InMemorySqlDatabase;

jest.mock('@/database/client', () => ({
  getDatabase: jest.fn(async () => mockDb),
}));

import { AUCTION_HOUSE_CONFIG, findAuctionCategorySpec } from '@/config/auctionHouse';
import {
  parseAndValidateImport,
  serializeExportBundle,
} from '@/database/saveCodec';
import {
  BACKUP_SLOT_ID,
  PRIMARY_SLOT_ID,
  loadGameStateDetailed,
  saveGameSnapshot,
} from '@/database/saveRepository';
import {
  SAVE_SCHEMA_VERSION,
  ZERO_MONEY,
  addMoney,
  buyAuctionOfferDirect,
  buyBusiness,
  claimAuctionListedLot,
  computeAppraisalBias,
  computeLotMarketValue,
  createInitialGameState,
  createRngState,
  generateAuctionMarketLots,
  getAuctionHouseMetrics,
  getInspectedOfferVerdict,
  getLotAuctionListBreakdown,
  getLotAuctionListEstimate,
  getLotInstantSellPrice,
  getPartRestorationImpactBand,
  gtMoney,
  gteMoney,
  inspectAuctionOffer,
  isNegative,
  listAuctionLotForSale,
  migrateRawGameState,
  restoreAuctionPart,
  sellAuctionLotInstant,
  stepAuctionHouseAtBoundary,
  subMoney,
  submitAuctionOfferBid,
  toDecimal,
  toMoneyString,
  type AuctionLotOffer,
  type AuctionOwnedLot,
  type GameState,
} from '@/engine';
import enLocale from '@/locales/en.json';
import esLocale from '@/locales/es.json';

interface FakeSlotRow {
  slot_id: string;
  schema_version: number;
  state_json: string;
  updated_at_ms: number;
}

class InMemorySqlDatabase implements SqlDatabaseLike {
  public saveSlots = new Map<string, FakeSlotRow>();

  async getFirstAsync<T>(source: string, params: readonly SqlParam[] = []): Promise<T | null> {
    if (source.includes('FROM save_slots')) {
      const slotId = String(params[0] ?? '');
      return (this.saveSlots.get(slotId) ?? null) as T | null;
    }
    return null;
  }

  async getAllAsync<T>(): Promise<T[]> {
    return [];
  }

  async runAsync(source: string, params: readonly SqlParam[] = []): Promise<unknown> {
    if (source.includes('INTO save_slots')) {
      const slotId = String(params[0]);
      this.saveSlots.set(slotId, {
        slot_id: slotId,
        schema_version: Number(params[1]),
        state_json: String(params[2]),
        updated_at_ms: Number(params[3]),
      });
    } else if (source.includes('DELETE FROM save_slots')) {
      this.saveSlots.delete(String(params[0]));
    }
    return {};
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    await task();
  }
}

const START_MS = 1_770_000_000_000;

function setupAuctionHouse(seed = 42, balance = '250000.00') {
  let state = createInitialGameState(seed, START_MS);
  state = { ...state, profile: { ...state.profile, balance } };
  const bought = buyBusiness(state, 'auction_house', 'Auction House', START_MS);
  if (!bought.ok) throw new Error(`Failed to open auction house: ${bought.reason}`);
  const businessId = bought.state.businesses.find((b) => b.sectorId === 'auction_house')!.id;
  return { state: bought.state, businessId };
}

describe('Phase 1.6.2 / 1.6.2.1 — Auction Economy & Strategic Gameplay (Refined D3.2)', () => {
  beforeEach(() => {
    mockDb = new InMemorySqlDatabase();
  });

  it('uses refined D3.2 category unlock spacing, base factor 1.04, and moderated reputation scaling', () => {
    const unlocks = Object.fromEntries(
      AUCTION_HOUSE_CONFIG.CATEGORIES.map((c) => [c.id, c.unlockLevel]),
    );
    expect(unlocks).toEqual({
      electronics: 1,
      mobility: 1,
      vehicles: 2,
      watches_jewelry: 4,
      fine_art: 6,
      classic_luxury: 8,
    });
    expect(AUCTION_HOUSE_CONFIG.LISTED_SALE_BASE_FACTOR).toBe('1.04');
    expect(AUCTION_HOUSE_CONFIG.UPGRADE_COST_RATE).toBe('2.25');
    expect(AUCTION_HOUSE_CONFIG.MARKET_REPUTATION_BONUS_PER_POINT).toBe(0.0004);
    expect(AUCTION_HOUSE_CONFIG.LISTED_REPUTATION_BONUS_PER_POINT).toBe(0.0003);
    expect(AUCTION_HOUSE_CONFIG.LISTED_SALE_COMMISSION_RATE).toBe('0.09');
    expect(AUCTION_HOUSE_CONFIG.MARKET_REFRESH_COOLDOWN_MS).toBe(75_000);
  });

  it('generates deterministic archetype offers with walkawayPrice clamped below reserve', () => {
    const g1 = generateAuctionMarketLots(1, createRngState(777), START_MS);
    const g2 = generateAuctionMarketLots(1, createRngState(777), START_MS);
    expect(g1.lots).toEqual(g2.lots);

    let sawOverpricedHighCond = false;
    let rng = createRngState(1001);
    for (let batch = 0; batch < 30; batch += 1) {
      const gen = generateAuctionMarketLots(4, rng, START_MS + batch * 10_000);
      rng = gen.rng;
      for (const offer of gen.lots) {
        expect(offer.walkawayPrice).toBeDefined();
        expect(
          toDecimal(offer.walkawayPrice!).lte(toDecimal(offer.minAcceptablePrice).times('0.8401')),
        ).toBe(true);
        expect(gteMoney(offer.inspectionCost, AUCTION_HOUSE_CONFIG.MIN_INSPECTION_FEE)).toBe(true);

        const appraised = toDecimal(computeLotMarketValue(offer, 50, 1));
        if (toDecimal(offer.askingPrice).gt(appraised.times('1.17'))) {
          expect(offer.parts.every((p) => p.condition >= 74 && p.condition <= 95)).toBe(true);
          sawOverpricedHighCond = true;
        }
      }
    }
    expect(sawOverpricedHighCond).toBe(true);
  });

  it('applies deterministic +/-10% appraisal uncertainty, +/-8% range, and strictly player-visible verdicts', () => {
    const { state: baseState, businessId } = setupAuctionHouse(123, '250000.00');
    const offer = baseState.businesses.find((b) => b.id === businessId)!.auctionState!.marketLots[0]!;

    expect(getInspectedOfferVerdict(offer)).toBeNull();

    const bias1 = computeAppraisalBias(offer.id);
    const bias2 = computeAppraisalBias(offer.id);
    expect(bias1).toBe(bias2);
    expect(Math.abs(bias1)).toBeLessThanOrEqual(AUCTION_HOUSE_CONFIG.APPRAISAL_UNCERTAINTY_MAX_BIAS);

    const inspectedRes = inspectAuctionOffer(baseState, businessId, offer.id, START_MS + 100);
    expect(inspectedRes.ok).toBe(true);
    if (!inspectedRes.ok) return;

    const trueAppraised = toDecimal(computeLotMarketValue(inspectedRes.offer, 50, 1));
    const expectedMid = trueAppraised.times(toDecimal(1 + bias1));
    expect(toDecimal(inspectedRes.offer.estimatedMin).toNumber()).toBeCloseTo(
      expectedMid.times(1 - AUCTION_HOUSE_CONFIG.APPRAISAL_DISPLAY_SPREAD).toNumber(),
      1,
    );
    expect(toDecimal(inspectedRes.offer.estimatedMax).toNumber()).toBeCloseTo(
      expectedMid.times(1 + AUCTION_HOUSE_CONFIG.APPRAISAL_DISPLAY_SPREAD).toNumber(),
      1,
    );

    // Tighter range than uninspected offer
    const spreadBefore = Number(offer.estimatedMax) - Number(offer.estimatedMin);
    const spreadAfter = Number(inspectedRes.offer.estimatedMax) - Number(inspectedRes.offer.estimatedMin);
    expect(spreadAfter).toBeLessThan(spreadBefore);

    // Strictly player-visible verdict classification (never leaks 'hidden_gem' or reads trueBaseValue)
    expect(
      getInspectedOfferVerdict({
        inspected: true,
        askingPrice: '1200.00',
        estimatedMin: '900.00',
        estimatedMax: '1100.00',
      }),
    ).toBe('overpriced');
    expect(
      getInspectedOfferVerdict({
        inspected: true,
        askingPrice: '1000.00',
        estimatedMin: '900.00',
        estimatedMax: '1100.00',
      }),
    ).toBe('fair');
    expect(
      getInspectedOfferVerdict({
        inspected: true,
        askingPrice: '850.00',
        estimatedMin: '900.00',
        estimatedMax: '1100.00',
      }),
    ).toBe('good_value');

    // Counteroffer sticks 72% toward active asking price from minAcceptablePrice
    const bid = toMoneyString(toDecimal(inspectedRes.offer.minAcceptablePrice).times('0.90'));
    const negRes = submitAuctionOfferBid(
      inspectedRes.state,
      businessId,
      offer.id,
      bid,
      START_MS + 200,
    );
    expect(negRes.ok).toBe(true);
    if (!negRes.ok) return;
    expect(negRes.outcome).toBe('countered');
    const minD = toDecimal(inspectedRes.offer.minAcceptablePrice);
    const askD = toDecimal(inspectedRes.offer.askingPrice);
    const expectedCounter = toMoneyString(
      minD.plus(askD.minus(minD).times(AUCTION_HOUSE_CONFIG.NEGOTIATION_COUNTER_STICKINESS)),
    );
    expect(negRes.offer?.counterPrice).toBe(expectedCounter);

    // Walkaway floor strictly honors offer.walkawayPrice
    const offer2 = negRes.state.businesses
      .find((b) => b.id === businessId)!
      .auctionState!.marketLots.find((o) => o.id !== offer.id)!;
    const belowWalk = toMoneyString(toDecimal(offer2.walkawayPrice!).minus('1.00'));
    const walkRes = submitAuctionOfferBid(
      negRes.state,
      businessId,
      offer2.id,
      belowWalk,
      START_MS + 300,
    );
    expect(walkRes.ok).toBe(true);
    if (!walkRes.ok) return;
    expect(walkRes.outcome).toBe('walked_away');
  });

  it('computes qualitative restoration impact bands accurately without spoiling dollars', () => {
    const lot: AuctionOwnedLot = {
      id: 'lot-band-1',
      templateId: 'turbo_hot_hatch',
      nameKey: 'businesses.detail.auctionItems.turbo_hot_hatch',
      category: 'vehicles',
      rarity: 'uncommon',
      purchasePrice: '15000.00',
      restorationSpent: ZERO_MONEY,
      trueBaseValue: '25000.00',
      demandLevel: 'normal',
      clueId: 'structural_fault',
      inspected: true,
      parts: [
        { key: 'structure', condition: 30, impactWeight: 0.45, restored: false },
        { key: 'cosmetics', condition: 75, impactWeight: 0.30, restored: false },
        { key: 'provenance', condition: 90, impactWeight: 0.25, restored: false },
      ],
      canCollect: false,
      status: 'workshop',
      acquiredAtMs: START_MS,
    };

    expect(getPartRestorationImpactBand(lot, lot.parts[0]!, 50, 1)).toBe('high');
    expect(getPartRestorationImpactBand(lot, lot.parts[2]!, 50, 1)).toBe('low');
    expect(
      getPartRestorationImpactBand(lot, { ...lot.parts[0]!, condition: 100 }, 50, 1),
    ).toBe('low');
  });

  it('tracks inspectionSpent in profit basis without double-charging player cash and applies 9% listing fee', () => {
    const { state: baseState, businessId } = setupAuctionHouse(55, '250000.00');
    const offer = baseState.businesses.find((b) => b.id === businessId)!.auctionState!.marketLots[0]!;

    const startBal = baseState.profile.balance;
    const inspRes = inspectAuctionOffer(baseState, businessId, offer.id, START_MS + 10);
    expect(inspRes.ok).toBe(true);
    if (!inspRes.ok) return;
    const balAfterInspect = inspRes.state.profile.balance;
    expect(balAfterInspect).toBe(subMoney(startBal, offer.inspectionCost));

    const buyRes = buyAuctionOfferDirect(inspRes.state, businessId, offer.id, START_MS + 20);
    expect(buyRes.ok).toBe(true);
    if (!buyRes.ok) return;
    expect(buyRes.ownedLot.inspectionSpent).toBe(offer.inspectionCost);
    const balAfterBuy = buyRes.state.profile.balance;
    expect(balAfterBuy).toBe(subMoney(balAfterInspect, offer.askingPrice));

    const listRes = listAuctionLotForSale(buyRes.state, businessId, buyRes.ownedLot.id, START_MS + 30);
    expect(listRes.ok).toBe(true);
    if (!listRes.ok) return;

    const breakdown = getLotAuctionListBreakdown(buyRes.ownedLot, 50, 1);
    expect(breakdown.commissionRate).toBeCloseTo(0.09, 6);
    expect(subMoney(breakdown.grossPrice, breakdown.commissionFee)).toBe(breakdown.netProceeds);
    expect(getLotAuctionListEstimate(buyRes.ownedLot, 50, 1)).toBe(breakdown.netProceeds);
    expect(listRes.lot.listedGrossPrice).toBe(breakdown.grossPrice);
    expect(listRes.lot.listedCommissionFee).toBe(breakdown.commissionFee);
    expect(listRes.lot.listedEstimatePrice).toBe(breakdown.netProceeds);

    const catSpec = findAuctionCategorySpec(buyRes.ownedLot.category);
    const claimRes = claimAuctionListedLot(
      listRes.state,
      businessId,
      buyRes.ownedLot.id,
      START_MS + 30 + catSpec.listingDurationMs,
    );
    expect(claimRes.ok).toBe(true);
    if (!claimRes.ok) return;

    expect(claimRes.state.profile.balance).toBe(addMoney(balAfterBuy, breakdown.netProceeds));
    expect(claimRes.grossSalePrice).toBe(breakdown.grossPrice);
    expect(claimRes.commissionFee).toBe(breakdown.commissionFee);
    expect(claimRes.inspectionCost).toBe(offer.inspectionCost);
    expect(claimRes.netProfit).toBe(
      subMoney(
        breakdown.netProceeds,
        addMoney(offer.askingPrice, offer.inspectionCost),
      ),
    );

    const latestHistory = claimRes.state.businesses.find((b) => b.id === businessId)!.auctionState!
      .recentHistory[0]!;
    expect(latestHistory.inspectionCost).toBe(offer.inspectionCost);
    expect(latestHistory.commissionFee).toBe(breakdown.commissionFee);
    expect(latestHistory.grossSalePrice).toBe(breakdown.grossPrice);
  });

  it('honors zero commission on instant sales and zero retroactive fee on legacy pre-update listings', () => {
    const { state: baseState, businessId } = setupAuctionHouse(77, '250000.00');
    const biz = baseState.businesses.find((b) => b.id === businessId)!;

    const legacyListedLot: AuctionOwnedLot = {
      id: 'legacy-listed-1',
      templateId: 'tube_amp',
      nameKey: 'businesses.detail.auctionItems.tube_amp',
      category: 'electronics',
      rarity: 'uncommon',
      purchasePrice: '1500.00',
      restorationSpent: ZERO_MONEY,
      trueBaseValue: '2400.00',
      demandLevel: 'normal',
      clueId: 'estate_rush',
      inspected: true,
      parts: [
        { key: 'structure', condition: 80, impactWeight: 0.45, restored: false },
        { key: 'cosmetics', condition: 80, impactWeight: 0.30, restored: false },
        { key: 'provenance', condition: 80, impactWeight: 0.25, restored: false },
      ],
      canCollect: false,
      status: 'listed',
      listingStartedAtMs: START_MS - 120_000,
      listingEndsAtMs: START_MS - 1_000,
      listedEstimatePrice: '2150.00',
      acquiredAtMs: START_MS - 150_000,
    };

    const stateWithLegacy: GameState = {
      ...baseState,
      businesses: baseState.businesses.map((b) =>
        b.id === businessId
          ? {
              ...b,
              auctionState: {
                ...b.auctionState!,
                inventory: [legacyListedLot],
              },
            }
          : b,
      ),
    };

    const claimed = claimAuctionListedLot(stateWithLegacy, businessId, legacyListedLot.id, START_MS);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.salePrice).toBe('2150.00');
    expect(claimed.commissionFee).toBe(ZERO_MONEY);
    expect(claimed.grossSalePrice).toBe('2150.00');
    expect(claimed.state.profile.balance).toBe(addMoney(baseState.profile.balance, '2150.00'));

    const offer = biz.auctionState!.marketLots[0]!;
    const bought = buyAuctionOfferDirect(claimed.state, businessId, offer.id, START_MS + 10);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    const curRep = bought.state.businesses.find((b) => b.id === businessId)!.auctionState!.reputation;
    const instantEst = getLotInstantSellPrice(bought.ownedLot, curRep, 1);
    const instantSold = sellAuctionLotInstant(bought.state, businessId, bought.ownedLot.id, START_MS + 20);
    expect(instantSold.ok).toBe(true);
    if (!instantSold.ok) return;
    expect(instantSold.commissionFee).toBe(ZERO_MONEY);
    expect(instantSold.salePrice).toBe(instantEst);
  });

  it('persists ALL 8 auction fields across SQLite save/load, export/import, backup recovery, and v14/v15/v16 migrations', async () => {
    const { state: baseState, businessId } = setupAuctionHouse(99, '250000.00');
    const biz = baseState.businesses.find((b) => b.id === businessId)!;
    const offer0 = biz.auctionState!.marketLots[0]!;
    const offer1 = biz.auctionState!.marketLots[1]!;

    // Create a rich state containing ALL 8 optional/persisted auction fields
    const ins = inspectAuctionOffer(baseState, businessId, offer0.id, START_MS + 10);
    if (!ins.ok) throw new Error('inspect failed');
    const buy = buyAuctionOfferDirect(ins.state, businessId, offer0.id, START_MS + 20);
    if (!buy.ok) throw new Error('buy failed');
    const list = listAuctionLotForSale(buy.state, businessId, buy.ownedLot.id, START_MS + 30);
    if (!list.ok) throw new Error('list failed');
    const buy2 = buyAuctionOfferDirect(list.state, businessId, offer1.id, START_MS + 40);
    if (!buy2.ok) throw new Error('buy2 failed');
    const sold = sellAuctionLotInstant(buy2.state, businessId, buy2.ownedLot.id, START_MS + 50);
    if (!sold.ok) throw new Error('sold failed');

    const richState: GameState = {
      ...sold.state,
      schemaVersion: SAVE_SCHEMA_VERSION,
      playGamesSync: {
        ownerPlayerId: 'player-abc',
        ownerBoundAtMs: START_MS,
        records: {},
        lastSuccessfulSyncAtMs: null,
        lastReconciledAtMs: null,
      },
      businesses: sold.state.businesses.map((b) =>
        b.id === businessId
          ? {
              ...b,
              auctionState: {
                ...b.auctionState!,
                profitableRestoredLotsSold: 7,
                recentHistory: [
                  {
                    ...b.auctionState!.recentHistory[0]!,
                    inspectionCost: '65.00',
                    grossSalePrice: '2000.00',
                    commissionFee: '180.00',
                  },
                ],
              },
            }
          : b,
      ),
    };

    const assertAllEightFields = (loaded: GameState) => {
      const auc = loaded.businesses.find((b) => b.id === businessId)!.auctionState!;
      expect(auc.profitableRestoredLotsSold).toBe(7);
      expect(auc.marketLots.every((o) => Boolean(o.walkawayPrice))).toBe(true);
      const listed = auc.inventory.find((l) => l.id === buy.ownedLot.id)!;
      expect(listed.inspectionSpent).toBe(offer0.inspectionCost);
      expect(listed.listedGrossPrice).toBe(list.lot.listedGrossPrice);
      expect(listed.listedCommissionFee).toBe(list.lot.listedCommissionFee);
      const hist = auc.recentHistory[0]!;
      expect(hist.inspectionCost).toBe('65.00');
      expect(hist.grossSalePrice).toBe('2000.00');
      expect(hist.commissionFee).toBe('180.00');
      expect(loaded.playGamesSync?.ownerPlayerId).toBe('player-abc');
    };

    // 1. SQLite save -> load round-trip (writes main, then rotates main -> main_backup)
    await saveGameSnapshot(richState, [], mockDb, START_MS + 500);
    await saveGameSnapshot(richState, [], mockDb, START_MS + 600);
    const loadedMain = await loadGameStateDetailed(START_MS + 1000, mockDb);
    expect(loadedMain.status).toBe('ok');
    if (loadedMain.status === 'ok') assertAllEightFields(loadedMain.state);

    // 2. Backup recovery when primary slot is corrupted
    const mainRow = mockDb.saveSlots.get(PRIMARY_SLOT_ID)!;
    const backupRow = mockDb.saveSlots.get(BACKUP_SLOT_ID)!;
    expect(backupRow).toBeDefined();
    mockDb.saveSlots.set(PRIMARY_SLOT_ID, { ...mainRow, state_json: '{corrupt-json' });
    const recovered = await loadGameStateDetailed(START_MS + 2000, mockDb);
    expect(recovered.status).toBe('recovered_from_backup');
    if (recovered.status === 'recovered_from_backup') assertAllEightFields(recovered.state);

    // 3. Export -> Import bundle validation
    const bundleJson = serializeExportBundle(richState, START_MS + 3000);
    const imported = parseAndValidateImport(bundleJson, START_MS + 3000);
    expect(imported.ok).toBe(true);
    if (imported.ok) assertAllEightFields(imported.state);

    // 4. Legacy v14 and v15 migration preservation (including profitableRestoredLotsSold)
    for (const legacyVer of [14, 15, 16]) {
      const legacyPayload = {
        ...JSON.parse(JSON.stringify(richState)),
        schemaVersion: legacyVer,
      };
      const mig = migrateRawGameState(legacyPayload, START_MS + 4000);
      expect(mig.ok).toBe(true);
      if (mig.ok) {
        expect(mig.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
        assertAllEightFields(mig.state);
      }
    }
  });

  it('enforces commission and inspectionSpent in Auto-Seller margin floor & tracks profitableRestoredLotsSold', () => {
    const { state: baseState, businessId } = setupAuctionHouse(88, '250000.00');
    const biz = baseState.businesses.find((b) => b.id === businessId)!;

    const tightLot: AuctionOwnedLot = {
      id: 'auto-tight-1',
      templateId: 'tube_amp',
      nameKey: 'businesses.detail.auctionItems.tube_amp',
      category: 'electronics',
      rarity: 'uncommon',
      purchasePrice: '1800.00',
      restorationSpent: ZERO_MONEY,
      inspectionSpent: '250.00',
      trueBaseValue: '2300.00',
      demandLevel: 'normal',
      clueId: 'estate_rush',
      inspected: true,
      parts: [
        { key: 'structure', condition: 95, impactWeight: 0.45, restored: true },
        { key: 'cosmetics', condition: 95, impactWeight: 0.30, restored: false },
        { key: 'provenance', condition: 95, impactWeight: 0.25, restored: false },
      ],
      canCollect: false,
      status: 'workshop',
      acquiredAtMs: START_MS,
    };

    const autoBiz = {
      ...biz,
      level: 2,
      auctionState: {
        ...biz.auctionState!,
        showroomLevel: 2,
        autoSellerEnabled: true,
        autoSellerMinMarginPct: 15,
        inventory: [tightLot],
      },
    };

    const stepRes = stepAuctionHouseAtBoundary(
      {
        business: autoBiz,
        balance: baseState.profile.balance,
        totalEarnedLifetime: baseState.profile.totalEarnedLifetime,
        nextTxSeq: baseState.profile.nextTxSeq,
        ecosystemLinks: baseState.ecosystemLinks,
      },
      START_MS + 1000,
    );
    expect(stepRes.changed).toBe(false);
    expect(stepRes.business.auctionState!.inventory[0]!.status).toBe('workshop');

    const gemLot: AuctionOwnedLot = {
      ...tightLot,
      id: 'gem-restored-1',
      purchasePrice: '900.00',
      inspectionSpent: '40.00',
      restorationSpent: '100.00',
      trueBaseValue: '2800.00',
      demandLevel: 'hot',
    };
    const stateGem: GameState = {
      ...baseState,
      businesses: baseState.businesses.map((b) =>
        b.id === businessId
          ? { ...b, auctionState: { ...b.auctionState!, inventory: [gemLot] } }
          : b,
      ),
    };
    const soldGem = sellAuctionLotInstant(stateGem, businessId, gemLot.id, START_MS + 2000);
    expect(soldGem.ok).toBe(true);
    if (!soldGem.ok) return;
    expect(gtMoney(soldGem.netProfit, ZERO_MONEY)).toBe(true);
    expect(
      soldGem.state.businesses.find((b) => b.id === businessId)!.auctionState!
        .profitableRestoredLotsSold,
    ).toBe(1);
  });

  it('scales express refresh cost at 1.75x and resists blind flipping exploits', () => {
    const { state: baseState, businessId } = setupAuctionHouse(12, '100000.00');
    const biz = baseState.businesses.find((b) => b.id === businessId)!;
    const lv1Cost = getAuctionHouseMetrics(biz.auctionState!, START_MS).expressRefreshCost;
    const lv2Cost = getAuctionHouseMetrics({ ...biz.auctionState!, showroomLevel: 2 }, START_MS)
      .expressRefreshCost;
    expect(lv1Cost).toBe('1800.00');
    expect(lv2Cost).toBe(toMoneyString(toDecimal('1800.00').times('1.75')));

    let inspectedNetSum = 0;
    let blindNetSum = 0;
    let blindLosses = 0;
    let blindCount = 0;
    let inspectedLosses = 0;
    let inspectedCount = 0;

    for (let s = 5001; s < 5041; s += 1) {
      const gen = generateAuctionMarketLots(1, createRngState(s), START_MS);
      for (const offer of gen.lots) {
        const netBlind = toDecimal(getLotAuctionListEstimate(offer, 50, 1)).minus(
          toDecimal(offer.askingPrice),
        );
        blindNetSum += netBlind.toNumber();
        blindCount += 1;
        if (netBlind.lt(0)) blindLosses += 1;

        const appraisedMid = toDecimal(computeLotMarketValue(offer, 50, 1)).times(
          1 + computeAppraisalBias(offer.id),
        );
        const inspectedOffer: AuctionLotOffer = {
          ...offer,
          inspected: true,
          estimatedMin: toMoneyString(appraisedMid.times(0.92)),
          estimatedMax: toMoneyString(appraisedMid.times(1.08)),
        };
        const verdict = getInspectedOfferVerdict(inspectedOffer);
        if (verdict !== 'overpriced') {
          const netIns = toDecimal(getLotAuctionListEstimate(offer, 50, 1))
            .minus(toDecimal(offer.askingPrice))
            .minus(toDecimal(offer.inspectionCost));
          inspectedNetSum += netIns.toNumber();
          inspectedCount += 1;
          if (netIns.lt(0)) inspectedLosses += 1;
        } else {
          inspectedNetSum -= Number(offer.inspectionCost);
        }
      }
    }

    expect(inspectedNetSum).toBeGreaterThan(blindNetSum);
    expect(inspectedLosses / Math.max(1, inspectedCount)).toBeLessThan(blindLosses / blindCount);
  });

  it('maintains symmetric en/es auction localization keys', () => {
    const enKeys = Object.keys(enLocale.businesses.detail.auction).sort();
    const esKeys = Object.keys(esLocale.businesses.detail.auction).sort();
    expect(esKeys).toEqual(enKeys);
  });

  it('supports restore-to-list full cycle without negative balance drift or NaN', () => {
    const { state: baseState, businessId } = setupAuctionHouse(314, '500000.00');
    const offer: AuctionLotOffer = baseState.businesses
      .find((b) => b.id === businessId)!
      .auctionState!.marketLots[0]!;

    const ins = inspectAuctionOffer(baseState, businessId, offer.id, START_MS + 10);
    expect(ins.ok).toBe(true);
    if (!ins.ok) return;

    const buy = buyAuctionOfferDirect(ins.state, businessId, offer.id, START_MS + 20);
    expect(buy.ok).toBe(true);
    if (!buy.ok) return;

    const rest = restoreAuctionPart(buy.state, businessId, buy.ownedLot.id, 'structure', START_MS + 30);
    expect(rest.ok).toBe(true);
    if (!rest.ok) return;

    const list = listAuctionLotForSale(rest.state, businessId, buy.ownedLot.id, START_MS + 40);
    expect(list.ok).toBe(true);
    if (!list.ok) return;

    const catSpec = findAuctionCategorySpec(buy.ownedLot.category);
    const claim = claimAuctionListedLot(
      list.state,
      businessId,
      buy.ownedLot.id,
      START_MS + 40 + catSpec.listingDurationMs,
    );
    expect(claim.ok).toBe(true);
    if (!claim.ok) return;

    expect(isNegative(claim.state.profile.balance)).toBe(false);
    expect(toDecimal(claim.netProfit).isFinite()).toBe(true);
  });
});
