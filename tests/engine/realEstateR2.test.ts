import { AUCTION_HOUSE_CONFIG } from '@/config/auctionHouse';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  FINANCIAL_MARKET_CONFIG,
  REAL_ESTATE_CATALOG,
  REAL_ESTATE_CONFIG,
} from '@/config/markets';
import {
  advanceSimulationTo,
  buyBusiness,
  buyRealEstateProperty,
  buyStockShares,
  computeRealEstateHourlyRentExact,
  createInitialGameState,
  deriveRealEstateRentalFactor,
  evaluateAchievements,
  getDailyContractProgressRatio,
  getPropertyCurrentMetrics,
  getPropertyEstimatedRentRange,
  getRealEstateSummary,
  isValueRenovationCapReached,
  quoteRealEstatePurchase,
  quoteRealEstateRenovation,
  quoteRealEstateSale,
  recordDailyContractProgress,
  sellRealEstateProperty,
  settleTimeElapsed,
  toDecimal,
  toMoneyString,
  upgradeRealEstateProperty,
  type GameState,
  type OwnedProperty,
  type PropertyRenovationTrack,
} from '@/engine';

const START_MS = 1_760_000_000_000;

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

function allRenovationSequences(): PropertyRenovationTrack[][] {
  const out: PropertyRenovationTrack[][] = [[]];
  const tracks: PropertyRenovationTrack[] = ['rental', 'value'];
  for (const a of tracks) {
    out.push([a]);
    for (const b of tracks) {
      out.push([a, b]);
      for (const c of tracks) {
        out.push([a, b, c]);
      }
    }
  }
  return out;
}

describe('Phase 1.6.4.1 — Real Estate R2 Strategic Ownership Engine', () => {
  it('preserves canonical 10-property catalog, stable IDs, base rents, and archetype/demand mapping', () => {
    expect(REAL_ESTATE_CATALOG).toHaveLength(10);
    expect(REAL_ESTATE_CATALOG[0]!.id).toBe('re_lisbon_studio');

    const archetypes = { residential: 0, commercial: 0, luxury: 0 };
    const demands = { low: 0, medium: 0, high: 0 };
    for (const spec of REAL_ESTATE_CATALOG) {
      archetypes[spec.archetype] += 1;
      demands[spec.demand] += 1;
    }
    expect(archetypes).toEqual({ residential: 3, commercial: 3, luxury: 4 });
    expect(demands).toEqual({ low: 3, medium: 4, high: 3 });

    // Confirm protected configs remain untouched.
    expect(FINANCIAL_MARKET_CONFIG.FEES.STOCK_SIDE_RATE).toBe('0.004');
    expect(FINANCIAL_MARKET_CONFIG.FEES.CRYPTO_SIDE_RATE).toBe('0.0085');
    expect(AUCTION_HOUSE_CONFIG.LISTED_SALE_COMMISSION_RATE).toBe('0.09');
    expect(ECONOMY_CONFIG.REAL_ESTATE_RESALE_FACTOR).toBe('0.90');
    expect(ECONOMY_CONFIG.MAX_OFFLINE_HOURS).toBe(8);
  });

  it('generates deterministic centered triangular rental factors strictly in [0.8800, 1.1200]', () => {
    const samples: number[] = [];
    let minVal = Infinity;
    let maxVal = -Infinity;
    let centerCount = 0;
    let tailCount = 0;

    for (let seed = 1; seed <= 5000; seed += 1) {
      const factor = Number(deriveRealEstateRentalFactor(seed, 're_lisbon_studio'));
      expect(factor).toBeGreaterThanOrEqual(0.88);
      expect(factor).toBeLessThanOrEqual(1.12);
      samples.push(factor);
      if (factor < minVal) minVal = factor;
      if (factor > maxVal) maxVal = factor;
      if (factor >= 0.96 && factor <= 1.04) centerCount += 1;
      if (factor < 0.92 || factor > 1.08) tailCount += 1;
    }

    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    expect(Math.abs(mean - 1.0)).toBeLessThan(0.01);
    expect(minVal).toBeGreaterThanOrEqual(0.88);
    expect(maxVal).toBeLessThanOrEqual(1.12);
    // Triangular distribution has strictly higher probability density near center than tails.
    expect(centerCount).toBeGreaterThan(tailCount * 2);
  });

  it('guarantees actual rent inside estimated range and prevents reroll across sell/rebuy/RNG shifts', () => {
    const base = withBalance(createInitialGameState(7777, START_MS), '10000000000.00');
    const preMarketRng = base.rngStreams.market;
    const preGameplayRng = base.rngStreams.gameplay;

    for (const spec of REAL_ESTATE_CATALOG) {
      const quote = quoteRealEstatePurchase(base, spec.id)!;
      expect(quote.ok).toBe(true);
      expect('rentalMultiplier' in quote).toBe(false);
      expect('actualHourlyRent' in quote).toBe(false);

      const buy1 = buyRealEstateProperty(base, spec.id, START_MS + 100);
      expect(buy1.ok).toBe(true);
      if (!buy1.ok) continue;

      // RNG streams untouched by real estate purchases.
      expect(buy1.state.rngStreams.market).toEqual(preMarketRng);
      expect(buy1.state.rngStreams.gameplay).toEqual(preGameplayRng);

      const actual = toDecimal(buy1.actualHourlyRent);
      const min = toDecimal(buy1.estimatedMinRent);
      const max = toDecimal(buy1.estimatedMaxRent);
      expect(actual.greaterThanOrEqualTo(min)).toBe(true);
      expect(actual.lessThanOrEqualTo(max)).toBe(true);

      // Sell and rebuy must yield the exact same rental multiplier & base rent (no reroll).
      const sold = sellRealEstateProperty(buy1.state, spec.id, START_MS + 200);
      expect(sold.ok).toBe(true);
      if (!sold.ok) continue;

      const buy2 = buyRealEstateProperty(sold.state, spec.id, START_MS + 300);
      expect(buy2.ok).toBe(true);
      if (!buy2.ok) continue;

      expect(buy2.property.rentalMultiplier).toBe(buy1.property.rentalMultiplier);
      expect(buy2.actualHourlyRent).toBe(buy1.actualHourlyRent);

      // Verify ownership history retained across sell/rebuy.
      expect(sold.state.ownedPropertyHistory).toContain(spec.id);
    }

    // Advance market & simulation ticks — realEstateSeed & derived lease must stay invariant.
    const advanced = advanceSimulationTo(base, START_MS + 3_600_000, {
      logOfflineTransaction: false,
    }).state;
    const buyAfterAdvance = buyRealEstateProperty(advanced, 're_madrid_loft', START_MS + 3_600_000);
    const buyImmediate = buyRealEstateProperty(base, 're_madrid_loft', START_MS + 100);
    expect(buyAfterAdvance.ok && buyImmediate.ok).toBe(true);
    if (buyAfterAdvance.ok && buyImmediate.ok) {
      expect(buyAfterAdvance.property.rentalMultiplier).toBe(buyImmediate.property.rentalMultiplier);
    }
  });

  it('preserves independent permanent contributions across all 15 legal renovation sequences', () => {
    const base = withBalance(createInitialGameState(10101, START_MS), '10000000000.00');
    const sequences = allRenovationSequences();
    expect(sequences).toHaveLength(15);

    for (const seq of sequences) {
      const bought = buyRealEstateProperty(base, 're_berlin_office', START_MS);
      expect(bought.ok).toBe(true);
      if (!bought.ok) continue;

      let state = bought.state;
      const baseRent = toDecimal(bought.actualHourlyRent);
      let expectedRentalCount = 0;
      let expectedValueCount = 0;

      for (let i = 0; i < seq.length; i += 1) {
        const track = seq[i]!;
        const quote = quoteRealEstateRenovation(state, 're_berlin_office', track)!;
        expect(quote.ok).toBe(true);

        const upg = upgradeRealEstateProperty(state, 're_berlin_office', START_MS, track);
        expect(upg.ok).toBe(true);
        if (!upg.ok) continue;

        // Quote matches engine execution exactly.
        expect(upg.cost).toBe(quote.cost);
        expect(upg.newHourlyRent).toBe(quote.expectedHourlyRent);
        expect(upg.addedHourlyRent).toBe(quote.addedHourlyRent);
        expect(upg.newResaleValue).toBe(quote.expectedResaleValue);

        if (track === 'rental') expectedRentalCount += 1;
        else expectedValueCount += 1;

        state = upg.state;
        const owned = state.ownedProperties[0]!;
        expect(owned.renovations).toEqual(seq.slice(0, i + 1));

        const expectedBoost = toDecimal(1)
          .plus(toDecimal(REAL_ESTATE_CONFIG.RENOVATION_TRACKS.rental.rentBoostFraction).times(expectedRentalCount))
          .plus(toDecimal(REAL_ESTATE_CONFIG.RENOVATION_TRACKS.value.rentBoostFraction).times(expectedValueCount));
        const expectedRent = toMoneyString(baseRent.times(expectedBoost));
        expect(getPropertyCurrentMetrics(owned)!.hourlyRent).toBe(expectedRent);
      }

      if (seq.length === 3) {
        const overMax = upgradeRealEstateProperty(state, 're_berlin_office', START_MS, 'rental');
        expect(overMax.ok).toBe(false);
        if (!overMax.ok) expect(overMax.reason).toBe('max_level_reached');
      }
    }
  });

  it('prevents ALL zero-time buy+upgrade+sell AND already-owned upgrade+sell exploits across all 10 properties', () => {
    const startBal = '100000000000.00';
    const base = withBalance(createInitialGameState(202612, START_MS), startBal);
    const sequences = allRenovationSequences();

    for (const spec of REAL_ESTATE_CATALOG) {
      for (const seq of sequences) {
        const bought = buyRealEstateProperty(base, spec.id, START_MS);
        expect(bought.ok).toBe(true);
        if (!bought.ok) continue;

        let state = bought.state;
        for (const track of seq) {
          const prevResale = quoteRealEstateSale(state, spec.id)!.resaleValue;
          const upgQuote = quoteRealEstateRenovation(state, spec.id, track)!;
          const ownedBefore = state.ownedProperties.find((p) => p.propertyId === spec.id)!;
          const capReached = track === 'value' && isValueRenovationCapReached(ownedBefore, spec);
          const upg = upgradeRealEstateProperty(state, spec.id, START_MS, track);

          if (capReached) {
            expect(upgQuote.ok).toBe(false);
            expect(upgQuote.isEligible).toBe(false);
            expect(upgQuote.reason).toBe('value_renovation_cap_reached');
            expect(upgQuote.extraResaleOverRental).toBe('0.00');
            expect(upg.ok).toBe(false);
            if (!upg.ok) {
              expect(upg.reason).toBe('value_renovation_cap_reached');
              expect(upg.state).toBe(state);
            }
            continue;
          }

          expect(upg.ok).toBe(true);
          if (!upg.ok) continue;
          const nextResale = quoteRealEstateSale(upg.state, spec.id)!.resaleValue;

          // Already-owned exploit invariant: Δresale < renovation cost strictly!
          const netInstantGain = toDecimal(nextResale).minus(toDecimal(prevResale)).minus(toDecimal(upgQuote.cost));
          expect(netInstantGain.isNegative()).toBe(true);
          state = upg.state;
        }

        // Complete zero-time buy+renovate+sell exploit invariant: endingCash < startingCash strictly!
        const sold = sellRealEstateProperty(state, spec.id, START_MS);
        expect(sold.ok).toBe(true);
        if (!sold.ok) continue;
        expect(toDecimal(sold.state.profile.balance).lessThan(toDecimal(startBal))).toBe(true);
      }
    }
  });

  it('fixes RE-001: buy, renovate, and sell settle pending business, rent, and dividend income identically to explicit settle', () => {
    let setup = withBalance(createInitialGameState(555, START_MS), '500000000.00');
    const biz = buyBusiness(setup, 'street_stand', undefined, START_MS);
    expect(biz.ok).toBe(true);
    if (!biz.ok) return;
    setup = biz.state;

    const stock = buyStockShares(setup, 'add', 1000, START_MS);
    expect(stock.ok).toBe(true);
    if (!stock.ok) return;
    setup = stock.state;

    const prop = buyRealEstateProperty(setup, 're_madrid_loft', START_MS);
    expect(prop.ok).toBe(true);
    if (!prop.ok) return;
    setup = prop.state;

    const tAction = START_MS + 18 * 60_000; // 18 minutes of pending business + dividend + rental income

    // Reference: explicitly settle first, then act at the exact same timestamp.
    const settledRef = advanceSimulationTo(setup, tAction, { logOfflineTransaction: false }).state;

    const directBuy = buyRealEstateProperty(setup, 're_lisbon_studio', tAction);
    const refBuy = buyRealEstateProperty(settledRef, 're_lisbon_studio', tAction);
    expect(directBuy.ok && refBuy.ok).toBe(true);
    if (directBuy.ok && refBuy.ok) {
      expect(directBuy.state.profile.balance).toBe(refBuy.state.profile.balance);
      expect(directBuy.state.profile.accruedFraction).toBe(refBuy.state.profile.accruedFraction);
      expect(directBuy.state.financialStats?.totalDividendsEarned).toBe(
        refBuy.state.financialStats?.totalDividendsEarned,
      );
      expect(directBuy.state.lastTickAtMs).toBe(tAction);
    }

    const directUpg = upgradeRealEstateProperty(setup, 're_madrid_loft', tAction, 'value');
    const refUpg = upgradeRealEstateProperty(settledRef, 're_madrid_loft', tAction, 'value');
    expect(directUpg.ok && refUpg.ok).toBe(true);
    if (directUpg.ok && refUpg.ok) {
      expect(directUpg.state.profile.balance).toBe(refUpg.state.profile.balance);
      expect(directUpg.state.profile.accruedFraction).toBe(refUpg.state.profile.accruedFraction);
    }

    const directSell = sellRealEstateProperty(setup, 're_madrid_loft', tAction);
    const refSell = sellRealEstateProperty(settledRef, 're_madrid_loft', tAction);
    expect(directSell.ok && refSell.ok).toBe(true);
    if (directSell.ok && refSell.ok) {
      expect(directSell.state.profile.balance).toBe(refSell.state.profile.balance);
      expect(directSell.state.profile.accruedFraction).toBe(refSell.state.profile.accruedFraction);
      expect(directSell.state.ownedProperties).toHaveLength(0);
    }

    // Direct sell without settlement would have left balance strictly lower by pending income.
    const naiveDiff = toDecimal(directSell.ok ? directSell.state.profile.balance : '0').minus(
      toDecimal(setup.profile.balance).plus(toDecimal(directSell.ok ? directSell.resaleValue : '0')),
    );
    expect(naiveDiff.greaterThan(0)).toBe(true);
  });

  it('maintains deterministic offline equivalence, 8h cap, clock rollback safety, and zero duplicate payouts', () => {
    let state = withBalance(createInitialGameState(333, START_MS), '10000000.00');
    const bought = buyRealEstateProperty(state, 're_berlin_office', START_MS);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    state = bought.state;

    // 1h single analytical step vs 3600 x 1s steps
    const oneShot = advanceSimulationTo(state, START_MS + 3_600_000, {
      logOfflineTransaction: false,
      skipMarketTicks: true,
    }).state;
    let stepped = state;
    for (let s = 1; s <= 60; s += 1) {
      stepped = advanceSimulationTo(stepped, START_MS + s * 60_000, {
        logOfflineTransaction: false,
        skipMarketTicks: true,
      }).state;
    }
    expect(stepped.profile.balance).toBe(oneShot.profile.balance);

    // 12h absence capped strictly at 8h
    const capped12 = settleTimeElapsed(state, START_MS + 12 * 3_600_000);
    const exact8 = settleTimeElapsed(state, START_MS + 8 * 3_600_000);
    expect(capped12.summary.wasCapped).toBe(true);
    expect(capped12.summary.cappedElapsedMs).toBe(8 * 3_600_000);
    expect(capped12.summary.earned).toBe(exact8.summary.earned);

    // Repeated identical resume timestamp awards $0
    const repeat = settleTimeElapsed(capped12.state, START_MS + 12 * 3_600_000);
    expect(repeat.summary.earned).toBe('0.00');

    // Clock rollback awards $0
    const rollback = settleTimeElapsed(capped12.state, START_MS + 6 * 3_600_000);
    expect(rollback.summary.earned).toBe('0.00');
  });

  it('preserves state immutability on quotes, selectors, and rejected transactions', () => {
    const base = withBalance(createInitialGameState(808, START_MS), '1000.00');
    Object.freeze(base);
    Object.freeze(base.profile);
    Object.freeze(base.ownedProperties);

    expect(() => quoteRealEstatePurchase(base, 're_lisbon_studio')).not.toThrow();
    expect(() => getPropertyEstimatedRentRange(REAL_ESTATE_CATALOG[0]!)).not.toThrow();
    expect(() => getRealEstateSummary(base)).not.toThrow();
    expect(() => computeRealEstateHourlyRentExact(base)).not.toThrow();

    const failBuy = buyRealEstateProperty(base, 're_lisbon_studio', START_MS + 100);
    expect(failBuy.ok).toBe(false);
    expect(failBuy.state).toBe(base);

    const unknownBuy = buyRealEstateProperty(base, 'does_not_exist', START_MS + 100);
    expect(unknownBuy.ok).toBe(false);
    expect(unknownBuy.state).toBe(base);
  });

  it('keeps real estate achievements, daily contracts, and mixed legacy+R2 upgrades intact', () => {
    let state = withBalance(createInitialGameState(909, START_MS), '5000000000.00');
    for (let i = 0; i < 3; i += 1) {
      const res = buyRealEstateProperty(state, REAL_ESTATE_CATALOG[i]!.id, START_MS + i * 10);
      expect(res.ok).toBe(true);
      if (res.ok) state = res.state;
    }
    const eval3 = evaluateAchievements(state, START_MS + 100);
    expect(eval3.state.achievements?.unlocked.map((u) => u.id)).toContain('real_estate_mogul');

    // Mixed legacy + R2 renovation preservation
    const legacyProp: OwnedProperty = {
      propertyId: 're_miami_villa',
      upgradeLevel: 2,
      investedTotal: '4920000.00',
      purchasedAtMs: START_MS - 10_000,
      economicModel: 'legacy_v1',
      legacyUpgradeCount: 2,
    };
    const withLegacy: GameState = {
      ...state,
      ownedProperties: [legacyProp],
    };
    const legacyRentBefore = getPropertyCurrentMetrics(legacyProp)!.hourlyRent;
    expect(legacyRentBefore).toBe('165000.00'); // 110,000 * (1 + 2*0.25)

    const mixedUpg = upgradeRealEstateProperty(withLegacy, 're_miami_villa', START_MS + 200, 'value');
    expect(mixedUpg.ok).toBe(true);
    if (mixedUpg.ok) {
      expect(mixedUpg.property.legacyUpgradeCount).toBe(2);
      expect(mixedUpg.property.renovations).toEqual(['value']);
      // 110,000 * (1 + 0.50 + 0.14) = 180,400.00
      expect(mixedUpg.newHourlyRent).toBe('180400.00');
      // Resale = (4920000 + 2400000*0.60) * (0.90 + 0.015) = 6360000 * 0.915 = 5819400.00
      expect(mixedUpg.newResaleValue).toBe('5819400.00');
    }

    // Daily contract compatibility
    const withContract = recordDailyContractProgress(state, 'investments_bought', 1, START_MS + 300);
    expect(withContract.dailyContracts?.contracts.length).toBeGreaterThan(0);
    expect(getDailyContractProgressRatio(withContract.dailyContracts!.contracts[0]!)).toBeGreaterThanOrEqual(0);
  });

  it('enforces authoritative value_renovation_cap_reached on Luxury Lv2 after 2 Value upgrades without mutating state', () => {
    let state = withBalance(createInitialGameState(4242, START_MS), '10000000000.00');
    const bought = buyRealEstateProperty(state, 're_dubai_resort', START_MS);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    state = bought.state;

    // Lv0 (0.92): Value eligible
    const q0 = quoteRealEstateRenovation(state, 're_dubai_resort', 'value')!;
    expect(q0.ok && q0.isEligible).toBe(true);
    expect(toDecimal(q0.extraResaleOverRental).greaterThan(0)).toBe(true);

    const u1 = upgradeRealEstateProperty(state, 're_dubai_resort', START_MS + 100, 'value');
    expect(u1.ok).toBe(true);
    if (!u1.ok) return;

    // Capture quote at Lv1 (0.935): Value eligible (stale-quote check)
    const staleQuoteLv1 = quoteRealEstateRenovation(u1.state, 're_dubai_resort', 'value')!;
    expect(staleQuoteLv1.ok && staleQuoteLv1.isEligible).toBe(true);

    const u2 = upgradeRealEstateProperty(u1.state, 're_dubai_resort', START_MS + 200, 'value');
    expect(u2.ok).toBe(true);
    if (!u2.ok) return;

    // Lv2 (0.95 cap reached!): Value strictly ineligible, Rental still eligible!
    const q2Value = quoteRealEstateRenovation(u2.state, 're_dubai_resort', 'value')!;
    const q2Rental = quoteRealEstateRenovation(u2.state, 're_dubai_resort', 'rental')!;
    expect(q2Value.ok).toBe(false);
    expect(q2Value.isEligible).toBe(false);
    expect(q2Value.reason).toBe('value_renovation_cap_reached');
    expect(q2Value.extraResaleOverRental).toBe('0.00');
    expect(q2Rental.ok && q2Rental.isEligible).toBe(true);

    // Attempt with pending elapsed time (15 min) — rejection MUST return exact original state untouched!
    const rejected = upgradeRealEstateProperty(u2.state, 're_dubai_resort', START_MS + 900_000, 'value');
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.reason).toBe('value_renovation_cap_reached');
      expect(rejected.state).toBe(u2.state);
    }

    // Rental Lv2->Lv3 still succeeds cleanly on the same state.
    const u3Rental = upgradeRealEstateProperty(u2.state, 're_dubai_resort', START_MS + 900_000, 'rental');
    expect(u3Rental.ok).toBe(true);
    if (u3Rental.ok) {
      expect(u3Rental.property.upgradeLevel).toBe(3);
      expect(u3Rental.property.renovations).toEqual(['value', 'value', 'rental']);
    }

    // Luxury with ['rental', 'value'] (0.935) MUST still allow 3rd Value upgrade (0.95).
    const luxMixed = buyRealEstateProperty(
      withBalance(createInitialGameState(4242, START_MS), '10000000000.00'),
      're_miami_villa',
      START_MS,
    );
    expect(luxMixed.ok).toBe(true);
    if (!luxMixed.ok) return;
    const m1 = upgradeRealEstateProperty(luxMixed.state, 're_miami_villa', START_MS, 'rental');
    expect(m1.ok).toBe(true);
    if (!m1.ok) return;
    const m2 = upgradeRealEstateProperty(m1.state, 're_miami_villa', START_MS, 'value');
    expect(m2.ok).toBe(true);
    if (!m2.ok) return;
    expect(quoteRealEstateRenovation(m2.state, 're_miami_villa', 'value')!.isEligible).toBe(true);

    // Residential (0.90 -> 0.93) and Commercial (0.88 -> 0.91) MUST still allow 3rd Value upgrade.
    for (const id of ['re_madrid_loft', 're_berlin_office']) {
      let s = withBalance(createInitialGameState(4242, START_MS), '10000000000.00');
      const b = buyRealEstateProperty(s, id, START_MS);
      expect(b.ok).toBe(true);
      if (!b.ok) continue;
      const r1 = upgradeRealEstateProperty(b.state, id, START_MS, 'value');
      expect(r1.ok).toBe(true);
      if (!r1.ok) continue;
      const r2 = upgradeRealEstateProperty(r1.state, id, START_MS, 'value');
      expect(r2.ok).toBe(true);
      if (!r2.ok) continue;
      expect(quoteRealEstateRenovation(r2.state, id, 'value')!.isEligible).toBe(true);
    }
  });
});
