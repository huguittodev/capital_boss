import {
  buyCollectionItem,
  buyFacility,
  buyVehicleItem,
  createInitialGameState,
  getForbsLeaderboard,
  getFortuneBreakdown,
  selectBankCard,
  sellVehicleItem,
} from '@/engine';

describe('engine/items-cards-forbs', () => {
  const START_MS = 1_700_000_000_000;

  it('gates vehicles behind facilities and supports 85% resale value', () => {
    let state = createInitialGameState(10, START_MS, 'Boss');
    state = {
      ...state,
      profile: {
        ...state.profile,
        balance: '100000.00',
        totalEarnedLifetime: '100000.00',
      },
    };

    // Buying car without Garage fails
    const blocked = buyVehicleItem(state, 'car_dmw_m4', START_MS + 100);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toBe('facility_required');
    }

    // Unlock Garage ($5,000) -> Buy DMW M4 ($68,000) -> Sell ($57,800)
    const garage = buyFacility(state, 'garage', START_MS + 200);
    expect(garage.ok).toBe(true);
    if (!garage.ok) return;

    const car = buyVehicleItem(garage.state, 'car_dmw_m4', START_MS + 300);
    expect(car.ok).toBe(true);
    if (!car.ok) return;
    expect(car.state.profile.balance).toBe('27000.00');
    expect(getFortuneBreakdown(car.state).transport).toBe('73000.00'); // $5k garage + $68k car

    // Buying the exact same vehicle again while owned is rejected
    const duplicate = buyVehicleItem(
      {
        ...car.state,
        profile: { ...car.state.profile, balance: '200000.00' },
      },
      'car_dmw_m4',
      START_MS + 350,
    );
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.reason).toBe('already_owned');
      expect(duplicate.state.profile.balance).toBe('200000.00');
      expect(duplicate.state.ownedItems).toHaveLength(1);
    }

    const sold = sellVehicleItem(car.state, car.item.id, START_MS + 400);
    expect(sold.ok).toBe(true);
    if (sold.ok) {
      expect(sold.resalePrice).toBe('57800.00'); // 85% of $68,000
      expect(sold.state.profile.balance).toBe('84800.00');
      expect(sold.state.ownedItems).toHaveLength(0);

      // Once sold, the same vehicle can be purchased again
      const rebought = buyVehicleItem(sold.state, 'car_dmw_m4', START_MS + 450);
      expect(rebought.ok).toBe(true);
      if (rebought.ok) {
        expect(rebought.state.ownedItems).toHaveLength(1);
      }
    }
  });

  it('tracks collection purchases, prevents duplicate collections, bank card thresholds, and Forbs climbing', () => {
    let state = createInitialGameState(20, START_MS, 'Huguitto');
    const initialBoard = getForbsLeaderboard(state);
    expect(initialBoard.playerRank).toBe(16);

    state = {
      ...state,
      profile: {
        ...state.profile,
        balance: '60000.00',
        totalEarnedLifetime: '60000.00',
      },
    };

    // Rank climbs past Daniel Cruz ($10k) and Sofia Lin ($50k) -> #14
    expect(getForbsLeaderboard(state).playerRank).toBe(14);

    // Silver card ($50k fortune) unlocks, Gold ($500k) stays locked
    const goldBlocked = selectBankCard(state, 'gold');
    expect(goldBlocked.ok).toBe(false);

    const silverOk = selectBankCard(state, 'silver');
    expect(silverOk.ok).toBe(true);
    if (silverOk.ok) {
      expect(silverOk.state.selectedCardId).toBe('silver');
    }

    // Buy collectible coin ($500)
    const coinRes = buyCollectionItem(state, 'coin_silver_mint', START_MS + 500);
    expect(coinRes.ok).toBe(true);
    if (coinRes.ok) {
      expect(coinRes.state.ownedCollectionIds).toContain('coin_silver_mint');
      expect(getFortuneBreakdown(coinRes.state).collections).toBe('500.00');

      const duplicateCoin = buyCollectionItem(coinRes.state, 'coin_silver_mint', START_MS + 550);
      expect(duplicateCoin.ok).toBe(false);
      if (!duplicateCoin.ok) {
        expect(duplicateCoin.reason).toBe('already_owned');
        expect(duplicateCoin.state.profile.balance).toBe(coinRes.state.profile.balance);
        expect(duplicateCoin.state.ownedCollectionIds).toHaveLength(1);
      }
    }
  });
});
