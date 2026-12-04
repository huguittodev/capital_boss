import { ECONOMY_CONFIG } from '@/config/economy';
import {
  advanceLivingEconomy,
  buyBusiness,
  buyEstate,
  buyVaultAsset,
  createInitialGameState,
  getBusinessHourlyNumbers,
  getFortuneBreakdown,
  getResidenceValuation,
  getResidenceVaultSummary,
  resolveExecutiveCrisis,
  sellVaultAsset,
  upgradeResidenceSecurity,
} from '@/engine';

describe('engine/livingEconomy', () => {
  const START_MS = 1_700_000_000_000;

  function withBalance(balance: string, seed = 42) {
    const state = createInitialGameState(seed, START_MS, 'Alex');
    return {
      ...state,
      profile: {
        ...state.profile,
        balance,
        totalEarnedLifetime: balance,
      },
    };
  }

  it('rotates macro economic cycles and appends headlines to newsFeed', () => {
    const initial = createInitialGameState(42, START_MS);
    expect(initial.economy.cyclePhase).toBe('recovery');
    expect(initial.newsFeed).toHaveLength(0);

    // Advance past ECONOMY_CYCLE_INTERVAL_MS -> expansion
    const afterExpansion = advanceLivingEconomy(
      initial,
      START_MS + ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS + 1000,
    );
    expect(afterExpansion.economy.cyclePhase).toBe('expansion');
    expect(afterExpansion.newsFeed.length).toBeGreaterThanOrEqual(2);
    // Chronologically, events spawn at 90s/180s before the 300s cycle rotation
    expect(afterExpansion.newsFeed[0]?.category).toBe('cycle');
    expect(afterExpansion.newsFeed.some((item) => item.category === 'event')).toBe(true);

    // Advance another cycle interval -> peak
    const afterPeak = advanceLivingEconomy(
      afterExpansion,
      afterExpansion.economy.lastUpdatedAtMs + ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS + 1000,
    );
    expect(afterPeak.economy.cyclePhase).toBe('peak');

    // Advance another cycle interval -> contraction
    const afterContraction = advanceLivingEconomy(
      afterPeak,
      afterPeak.economy.lastUpdatedAtMs + ECONOMY_CONFIG.ECONOMY_CYCLE_INTERVAL_MS + 1000,
    );
    expect(afterContraction.economy.cyclePhase).toBe('contraction');
  });

  it('spawns timed market events, prunes expired events, and modifies business revenue', () => {
    const base = withBalance('100000.00', 11);
    const bought = buyBusiness(base, 'coffee_chain', 'Roast Co', START_MS + 100);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    const eventStart = START_MS + ECONOMY_CONFIG.MARKET_EVENT_COOLDOWN_MS + 5000;
    const withEvent = advanceLivingEconomy(bought.state, eventStart);
    expect(withEvent.economy.activeEvents.length).toBeGreaterThanOrEqual(1);

    const spawned = withEvent.economy.activeEvents[0]!;
    expect(spawned.endsAtMs).toBeGreaterThan(eventStart);

    // Verify expired events prune cleanly without crashing
    const farFuture = spawned.endsAtMs + 1000;
    const pruned = advanceLivingEconomy(withEvent, farFuture);
    expect(pruned.economy.activeEvents.some((ev) => ev.id === spawned.id)).toBe(false);

    // Verify Coffee event multiplier visibly alters hourly numbers when matching coffee_chain
    const customEventState = {
      ...bought.state,
      economy: {
        ...bought.state.economy,
        activeEvents: [
          {
            id: 'test-coffee-boom',
            titleKey: 't',
            summaryKey: 's',
            affectedSectors: ['coffee_chain'] as const,
            revenueMultiplier: 1.5,
            expenseMultiplier: 1.0,
            startsAtMs: START_MS + 100,
            endsAtMs: START_MS + 60_000,
          },
        ],
      },
    };
    const normalRev = getBusinessHourlyNumbers(
      bought.business,
      bought.state.economy,
      START_MS + 200,
      bought.state.businesses,
    ).hourlyRevenue;
    const boostedRev = getBusinessHourlyNumbers(
      bought.business,
      customEventState.economy,
      START_MS + 200,
      customEventState.businesses,
    ).hourlyRevenue;
    expect(Number(boostedRev)).toBeGreaterThan(Number(normalRev) * 1.45);
  });

  it('spawns Executive Crisis only when owning businesses and resolves Option A & B', () => {
    const empty = withBalance('50000.00', 77);
    const noCrisisYet = advanceLivingEconomy(
      empty,
      START_MS + ECONOMY_CONFIG.CRISIS_COOLDOWN_MS + 5000,
    );
    expect(noCrisisYet.pendingCrisis).toBeNull();

    const bought = buyBusiness(empty, 'coffee_chain', 'Velvet Roast', START_MS + 100);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;

    const withCrisis = advanceLivingEconomy(
      bought.state,
      START_MS + ECONOMY_CONFIG.CRISIS_COOLDOWN_MS + 5000,
    );
    expect(withCrisis.pendingCrisis).not.toBeNull();
    expect(withCrisis.pendingCrisis!.optionBCost).toBe('0.00');

    // Resolving Option B should always succeed even with low cash
    const resolvedB = resolveExecutiveCrisis(
      withCrisis,
      'option_b',
      START_MS + ECONOMY_CONFIG.CRISIS_COOLDOWN_MS + 6000,
    );
    expect(resolvedB.ok).toBe(true);
    if (!resolvedB.ok) return;
    expect(resolvedB.state.pendingCrisis).toBeNull();
    expect(resolvedB.transaction.type).toBe('crisis_decision');
    expect(resolvedB.state.newsFeed[0]?.category).toBe('crisis');

    // Trigger another crisis later and resolve Option A (paid)
    const secondCrisis = advanceLivingEconomy(
      resolvedB.state,
      resolvedB.state.lastCrisisAtMs + ECONOMY_CONFIG.CRISIS_COOLDOWN_MS + 5000,
    );
    expect(secondCrisis.pendingCrisis).not.toBeNull();
    const resolvedA = resolveExecutiveCrisis(
      secondCrisis,
      'option_a',
      secondCrisis.pendingCrisis!.createdAtMs + 1000,
    );
    expect(resolvedA.ok).toBe(true);
    if (!resolvedA.ok) return;
    expect(resolvedA.state.pendingCrisis).toBeNull();
  });

  it('manages Residence Vault estates, security upgrades, bullion chambers, and fortune', () => {
    let state = withBalance('5000000.00', 99);

    // Cannot upgrade security or buy bullion before buying an estate
    expect(upgradeResidenceSecurity(state, START_MS + 10).ok).toBe(false);
    expect(buyVaultAsset(state, 'gold', 1, START_MS + 20).ok).toBe(false);

    // Buy Penthouse ($250,000, 10 gold capacity)
    const penthouse = buyEstate(state, 'penthouse_suite', START_MS + 100);
    expect(penthouse.ok).toBe(true);
    if (!penthouse.ok) return;
    state = penthouse.state;
    expect(state.residence.estateId).toBe('penthouse_suite');
    expect(state.residence.securityLevel).toBe(1);

    // Upgrade to Cliffside Villa paying only net difference ($2.5M - $250k = $2.25M, 25 gold capacity)
    const villa = buyEstate(state, 'cliffside_villa', START_MS + 200);
    expect(villa.ok).toBe(true);
    if (!villa.ok) return;
    expect(villa.cost).toBe('2250000.00');
    state = villa.state;

    // Upgrade security to Lv.2 ($75,000 -> liquidation 95.75%)
    const secUp = upgradeResidenceSecurity(state, START_MS + 300);
    expect(secUp.ok).toBe(true);
    if (!secUp.ok) return;
    state = secUp.state;
    expect(state.residence.securityLevel).toBe(2);

    // Buy 5 Gold ingots & test chamber limit enforcement (max 25 gold slots on Villa)
    const boughtGold = buyVaultAsset(state, 'gold', 5, START_MS + 400);
    expect(boughtGold.ok).toBe(true);
    if (!boughtGold.ok) return;
    state = boughtGold.state;
    expect(getResidenceVaultSummary(state.residence, state.market).usedSlots).toBe(5);

    const overflow = buyVaultAsset(state, 'gold', 21, START_MS + 500);
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) {
      expect(overflow.reason).toBe('slots_full');
    }

    // Sell 1 Gold ingot at Lv.2 liquidation rate (95.75%)
    const goldSpot = Number(state.market.commodities.gold.currentPrice);
    const soldGold = sellVaultAsset(state, 'gold', 1, START_MS + 600);
    expect(soldGold.ok).toBe(true);
    if (!soldGold.ok) return;
    expect(Number(soldGold.payout)).toBeCloseTo(goldSpot * 0.9575, 2);
    state = soldGold.state;

    const expectedVal = getResidenceValuation(state.residence, state.market);
    expect(getFortuneBreakdown(state).residence).toBe(expectedVal);
  });
});
