import { BUSINESS_CATEGORIES } from '@/config/businesses';
import { REAL_ESTATE_CATALOG } from '@/config/markets';
import {
  appendUniquePropertyHistory,
  appendUniqueSectorHistory,
  buyBusiness,
  buyRealEstateProperty,
  createInitialGameState,
  executeBusinessMerger,
  getEligibleNewBusinessSectorIds,
  getEligibleNewPropertyIds,
  hasAffordableNewBusiness,
  hasAffordableNewProperty,
  isBusinessSectorEligibleAsNew,
  isPropertyEligibleAsNew,
  resolveBusinessesTabBadge,
  sellBusiness,
  sellRealEstateProperty,
  upgradeBusiness,
  type GameState,
} from '@/engine';

const T0 = 1_700_000_000_000;

function withBalance(state: GameState, balance: string): GameState {
  return {
    ...state,
    profile: { ...state.profile, balance },
  };
}

describe('engine/ownershipHistoryAndDiscovery (Phase 1.6.1)', () => {
  it('tracks business ownership history across buy, sell, rebuy, duplicates, and failed purchases', () => {
    let state = createInitialGameState(1, T0, 'Boss');

    // Failed purchase (insufficient funds) must NOT record history
    const brokeFail = buyBusiness(state, 'street_stand', 'Broke', T0);
    expect(brokeFail.ok).toBe(false);
    expect(brokeFail.state.ownedSectorHistory).toEqual([]);

    // Affordable before first acquisition -> street_stand is eligible as New
    state = withBalance(state, '1000.00');
    expect(hasAffordableNewBusiness(state.businesses, state.profile.balance, 3, state.ownedSectorHistory)).toBe(true);
    expect(
      isBusinessSectorEligibleAsNew('street_stand', state.businesses, state.profile.balance, 3, state.ownedSectorHistory),
    ).toBe(true);
    expect(
      isBusinessSectorEligibleAsNew('coffee_chain', state.businesses, state.profile.balance, 3, state.ownedSectorHistory),
    ).toBe(false);

    // First acquisition records sector history and removes New status
    const b1 = buyBusiness(state, 'street_stand', 'Stand 1', T0 + 1);
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    state = withBalance(b1.state, '1000.00');
    expect(state.ownedSectorHistory).toEqual(['street_stand']);
    expect(
      isBusinessSectorEligibleAsNew('street_stand', state.businesses, state.profile.balance, 3, state.ownedSectorHistory),
    ).toBe(false);

    // Multiple businesses in same sector must not duplicate history
    const b2 = buyBusiness(state, 'street_stand', 'Stand 2', T0 + 2);
    expect(b2.ok).toBe(true);
    if (!b2.ok) return;
    expect(b2.state.ownedSectorHistory).toEqual(['street_stand']);

    // Fill remaining entrepreneur slots (maxBusinessSlots = 5) with street_stand
    let filled = withBalance(b2.state, '50000.00');
    for (let i = 3; i <= 5; i += 1) {
      const extra = buyBusiness(filled, 'street_stand', `Stand ${i}`, T0 + i);
      expect(extra.ok).toBe(true);
      if (!extra.ok) return;
      filled = extra.state;
    }
    expect(filled.businesses.length).toBe(5);
    expect(filled.ownedSectorHistory).toEqual(['street_stand']);

    // Failed purchase due to full slots must not record new sector
    const fullFail = buyBusiness(filled, 'coffee_chain', 'Full', T0 + 6);
    expect(fullFail.ok).toBe(false);
    if (!fullFail.ok) {
      expect(fullFail.reason).toBe('max_slots_reached');
    }
    expect(fullFail.state.ownedSectorHistory).toEqual(['street_stand']);
    expect(
      getEligibleNewBusinessSectorIds(
        fullFail.state.businesses,
        '50000.00',
        5,
        fullFail.state.ownedSectorHistory,
      ),
    ).toEqual([]);

    // Sell all stands -> history stays, New badge must NOT return for street_stand
    let afterSellState = fullFail.state;
    for (const biz of fullFail.state.businesses) {
      const soldRes = sellBusiness(afterSellState, biz.id, T0 + 10);
      expect(soldRes.ok).toBe(true);
      if (!soldRes.ok) return;
      afterSellState = soldRes.state;
    }

    const afterSell = withBalance(afterSellState, '1000.00');
    expect(afterSell.businesses).toEqual([]);
    expect(afterSell.ownedSectorHistory).toEqual(['street_stand']);
    expect(
      hasAffordableNewBusiness(afterSell.businesses, afterSell.profile.balance, 5, afterSell.ownedSectorHistory),
    ).toBe(false);

    // Raising cash to $3,500 unlocks coffee_chain specifically (not street_stand)
    const rich = withBalance(afterSell, '3500.00');
    expect(getEligibleNewBusinessSectorIds(rich.businesses, rich.profile.balance, 5, rich.ownedSectorHistory)).toEqual([
      'coffee_chain',
    ]);

    // Repurchasing street_stand keeps history deduplicated and does not restore New
    const rebuy = buyBusiness(rich, 'street_stand', 'Stand Again', T0 + 6);
    expect(rebuy.ok).toBe(true);
    if (!rebuy.ok) return;
    expect(rebuy.state.ownedSectorHistory).toEqual(['street_stand']);
  });

  it('records consumed sectors and merged holding sector on executeBusinessMerger', () => {
    let state = withBalance(createInitialGameState(5, T0, 'Boss'), '500000000.00');
    const c1 = buyBusiness(state, 'coffee_chain', 'Cafe 1', T0 + 1);
    const c2 = buyBusiness(c1.state, 'coffee_chain', 'Cafe 2', T0 + 2);
    const gs = buyBusiness(c2.state, 'game_studio', 'Studio 1', T0 + 3);
    if (!c1.ok || !c2.ok || !gs.ok) throw new Error('setup buy failed');

    let cur = gs.state;
    // Upgrade coffee chains to Lv 4 and studio to Lv 2 (requirements for entertainment_holding)
    for (let i = 0; i < 3; i += 1) {
      const u1 = upgradeBusiness(cur, c1.business.id, T0 + 10 + i);
      if (!u1.ok) throw new Error('u1 failed');
      const u2 = upgradeBusiness(u1.state, c2.business.id, T0 + 20 + i);
      if (!u2.ok) throw new Error('u2 failed');
      cur = u2.state;
    }
    const ug = upgradeBusiness(cur, gs.business.id, T0 + 30);
    if (!ug.ok) throw new Error('ug failed');
    cur = ug.state;

    // Even if ownedSectorHistory were somehow empty, merger records consumed + result sectors
    const preMerger = { ...cur, ownedSectorHistory: [] };
    const merged = executeBusinessMerger(preMerger, 'entertainment_holding', 'Ent Group', T0 + 40);
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;

    expect(merged.state.ownedSectorHistory).toEqual([
      'coffee_chain',
      'game_studio',
      'entertainment_holding',
    ]);
    // Sold/consumed coffee_chain and game_studio must NOT reappear as New
    expect(
      isBusinessSectorEligibleAsNew(
        'coffee_chain',
        merged.state.businesses,
        '999999999.00',
        10,
        merged.state.ownedSectorHistory,
      ),
    ).toBe(false);
    expect(
      isBusinessSectorEligibleAsNew(
        'game_studio',
        merged.state.businesses,
        '999999999.00',
        10,
        merged.state.ownedSectorHistory,
      ),
    ).toBe(false);
  });

  it('tracks real estate ownership history across buy, fail, sell, and rebuy', () => {
    const cheapest = REAL_ESTATE_CATALOG[0]!;
    const second = REAL_ESTATE_CATALOG[1]!;

    let state = createInitialGameState(9, T0, 'Boss');

    // Failed purchase does not record history
    const failBuy = buyRealEstateProperty(state, cheapest.id, T0 + 1);
    expect(failBuy.ok).toBe(false);
    expect(failBuy.state.ownedPropertyHistory).toEqual([]);

    // Eligible when affordable and never owned
    state = withBalance(state, cheapest.price);
    expect(getEligibleNewPropertyIds(state.ownedProperties, state.profile.balance, state.ownedPropertyHistory)).toEqual([
      cheapest.id,
    ]);

    // Buy -> already_owned fails without duplicating history
    const bought = buyRealEstateProperty(state, cheapest.id, T0 + 2);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    expect(bought.state.ownedPropertyHistory).toEqual([cheapest.id]);
    const dupFail = buyRealEstateProperty(withBalance(bought.state, cheapest.price), cheapest.id, T0 + 3);
    expect(dupFail.ok).toBe(false);
    expect(dupFail.state.ownedPropertyHistory).toEqual([cheapest.id]);

    // Sell -> history preserved, New badge stays suppressed for cheapest property
    const sold = sellRealEstateProperty(bought.state, cheapest.id, T0 + 4);
    expect(sold.ok).toBe(true);
    if (!sold.ok) return;
    expect(sold.state.ownedProperties).toEqual([]);
    expect(sold.state.ownedPropertyHistory).toEqual([cheapest.id]);
    expect(
      isPropertyEligibleAsNew(cheapest.id, sold.state.ownedProperties, cheapest.price, sold.state.ownedPropertyHistory),
    ).toBe(false);
    expect(hasAffordableNewProperty(sold.state.ownedProperties, cheapest.price, sold.state.ownedPropertyHistory)).toBe(
      false,
    );

    // Higher cash unlocks second property specifically
    expect(getEligibleNewPropertyIds(sold.state.ownedProperties, second.price, sold.state.ownedPropertyHistory)).toEqual([
      second.id,
    ]);
  });

  it('naturally qualifies future unseen sectors and properties when history contains all current ones', () => {
    const allCurrentSectors = BUSINESS_CATEGORIES.map((c) => c.sectorId);
    const partialSectors = allCurrentSectors.slice(0, -1);
    const remainingSector = allCurrentSectors[allCurrentSectors.length - 1]!;
    expect(getEligibleNewBusinessSectorIds([], '999999999999.00', 10, partialSectors)).toEqual([
      remainingSector,
    ]);

    const partialProps = REAL_ESTATE_CATALOG.slice(0, -1).map((p) => p.id);
    const remainingProp = REAL_ESTATE_CATALOG[REAL_ESTATE_CATALOG.length - 1]!.id;
    expect(getEligibleNewPropertyIds([], '999999999999.00', partialProps)).toEqual([remainingProp]);
  });

  it('deduplicates append helpers idempotently and preserves array identity on no-op', () => {
    const sectors = ['street_stand', 'coffee_chain'] as const;
    expect(appendUniqueSectorHistory(sectors, 'street_stand')).toBe(sectors);
    expect(appendUniqueSectorHistory(['street_stand', 'street_stand'], 'coffee_chain')).toEqual([
      'street_stand',
      'coffee_chain',
    ]);

    const props = ['re_lisbon_studio'] as const;
    expect(appendUniquePropertyHistory(props, 're_lisbon_studio', '  ')).toBe(props);
    expect(appendUniquePropertyHistory([' re_lisbon_studio ', 're_lisbon_studio'], 're_madrid_loft')).toEqual([
      're_lisbon_studio',
      're_madrid_loft',
    ]);
  });

  it('prioritizes actionable counts over discovery badges without dropping discovery signal', () => {
    expect(resolveBusinessesTabBadge(false, 0)).toEqual({
      kind: 'none',
      count: 0,
      showDiscoveryDot: false,
    });
    expect(resolveBusinessesTabBadge(true, 0)).toEqual({
      kind: 'new',
      count: 0,
      showDiscoveryDot: false,
    });
    expect(resolveBusinessesTabBadge(false, 3)).toEqual({
      kind: 'count',
      count: 3,
      showDiscoveryDot: false,
    });
    expect(resolveBusinessesTabBadge(true, 4)).toEqual({
      kind: 'count',
      count: 4,
      showDiscoveryDot: true,
    });
  });
});
