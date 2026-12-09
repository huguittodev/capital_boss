import { EMPIRE_RANKS_CATALOG } from '@/config/ranks';
import {
  SAVE_SCHEMA_VERSION,
  addBusinessToHolding,
  buyBusiness,
  claimEsportsTournament,
  createHolding,
  createInitialGameState,
  dissolveHolding,
  establishEcosystemLink,
  getBusinessEcosystemModifiers,
  getBusinessHourlyNumbers,
  getEmpireRankProgress,
  getFortuneBreakdown,
  getHoldingConsolidatedSummary,
  getMaxBusinessSlots,
  getNetWorth,
  migrateRawGameState,
  releaseGameProject,
  removeBusinessFromHolding,
  removeEcosystemLink,
  renameHolding,
  runSaasGrowthCampaign,
  sellBusiness,
  settleTimeElapsed,
  startEsportsTournament,
  startGameProject,
  upgradeBusiness,
  upgradeHoldingTier,
  type GameState,
} from '@/engine';

import { FIXTURE_BASE_MS, RAW_V6_SAVE, buildFullBaselineV3GameState } from '../fixtures/saves';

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

describe('engine/block3c1 (Ranks, Progressive Slots, Non-Destructive Holdings & Ecosystem Links)', () => {
  const START_MS = FIXTURE_BASE_MS;

  it('scales business slots by wealth rank (5/8/12/18/25) and never downgrades unlocked ranks', () => {
    let state = createInitialGameState(101, START_MS, 'RankTester');
    expect(getEmpireRankProgress(state).currentRank.id).toBe('entrepreneur');
    expect(getMaxBusinessSlots(state)).toBe(5);

    // Give enough money for 5 Coffee Chains ($17.5K) without crossing Businessman ($150K)
    state = withBalance(state, '30000.00');
    for (let i = 0; i < 5; i += 1) {
      const bought = buyBusiness(state, 'coffee_chain', `Cafe ${i + 1}`, START_MS + i + 1);
      expect(bought.ok).toBe(true);
      if (!bought.ok) return;
      state = bought.state;
    }
    expect(state.businesses).toHaveLength(5);

    // 6th business blocked at Entrepreneur (5 slots)
    const sixthBlocked = buyBusiness(state, 'coffee_chain', 'Cafe 6', START_MS + 10);
    expect(sixthBlocked.ok).toBe(false);
    if (!sixthBlocked.ok) {
      expect(sixthBlocked.reason).toBe('max_slots_reached');
    }

    // Crossing $150K unlocks Businessman (8 slots) irreversibly
    state = withBalance(state, '200000.00');
    const settled = settleTimeElapsed(state, START_MS + 1000);
    state = settled.state;
    expect(getEmpireRankProgress(state).currentRank.id).toBe('businessman');
    expect(getMaxBusinessSlots(state)).toBe(8);

    // Even if cash drops sharply below $150K, rank & 8 slots remain unlocked
    state = withBalance(state, '10000.00');
    state = settleTimeElapsed(state, START_MS + 2000).state;
    expect(getEmpireRankProgress(state).currentRank.id).toBe('businessman');
    expect(getMaxBusinessSlots(state)).toBe(8);

    // Buy a 6th company now -> succeeds under unlocked Businessman capacity
    const sixthOk = buyBusiness(state, 'coffee_chain', 'Cafe 6', START_MS + 2100);
    expect(sixthOk.ok).toBe(true);
    if (sixthOk.ok) {
      expect(sixthOk.state.businesses).toHaveLength(6);
    }

    // Verify all 5 configured rank tiers exist and expose expected slot steps
    expect(EMPIRE_RANKS_CATALOG.map((r) => r.maxBusinessSlots)).toEqual([5, 8, 12, 18, 25]);
  });

  it('migrates pre-v7 saves preserving at least 10 slots and existing companies without downgrades', () => {
    const res = migrateRawGameState(RAW_V6_SAVE, START_MS + 5000);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.fromVersion).toBe(6);
    expect(res.migrated).toBe(true);
    expect(res.state.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(res.state.businesses).toHaveLength(5);
    expect(res.state.empireProgression.preservedSlotCapacity).toBeGreaterThanOrEqual(10);
    expect(getMaxBusinessSlots(res.state)).toBeGreaterThanOrEqual(10);
  });

  it('creates non-destructive Holdings consuming 0 extra slots, prevents double-counting, and supports rename/add/remove/upgrade/dissolve', () => {
    let state = withBalance(createInitialGameState(202, START_MS, 'HoldingBoss'), '50000000.00');
    const c1 = buyBusiness(state, 'coffee_chain', 'Roast One', START_MS + 10);
    expect(c1.ok).toBe(true);
    if (!c1.ok) return;
    state = upgradeBusiness(c1.state, c1.business.id, START_MS + 11).state;

    const c2 = buyBusiness(state, 'coffee_chain', 'Roast Two', START_MS + 12);
    expect(c2.ok).toBe(true);
    if (!c2.ok) return;
    state = upgradeBusiness(c2.state, c2.business.id, START_MS + 13).state;

    const studio = buyBusiness(state, 'game_studio', 'Nova Studio', START_MS + 14);
    expect(studio.ok).toBe(true);
    if (!studio.ok) return;
    state = upgradeBusiness(studio.state, studio.business.id, START_MS + 15).state;

    const slotsUsedBefore = state.businesses.length;
    const netWorthBeforeHolding = getNetWorth(state);
    const revBefore = Number(
      getBusinessHourlyNumbers(
        state.businesses.find((b) => b.id === c1.business.id)!,
        state.economy,
        START_MS + 20,
        state.businesses,
        state.holdings,
        state.ecosystemLinks,
      ).hourlyRevenue,
    );

    const created = createHolding(
      state,
      'entertainment_group',
      'Apex Entertainment Co',
      [c1.business.id, c2.business.id],
      START_MS + 20,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    state = created.state;

    // Non-destructive invariants:
    // 1. Subsidiaries stay intact inside businesses[]
    expect(state.businesses).toHaveLength(slotsUsedBefore);
    // 2. Parent Holding consumes 0 additional business slots
    expect(state.holdings).toHaveLength(1);
    expect(getEmpireRankProgress(state).usedBusinessSlots).toBe(slotsUsedBefore);
    // 3. No double counting of subsidiary valuations into net worth (net worth simply reflects cash spent - $0 fake inflation)
    const netWorthAfterHolding = getNetWorth(state);
    expect(Number(netWorthAfterHolding)).toBeLessThan(Number(netWorthBeforeHolding));
    expect(getFortuneBreakdown(state).businesses).toBe(
      getFortuneBreakdown({ ...state, holdings: [] }).businesses,
    );

    // 4. Holding perks measurably boost subsidiary revenue & lower expenses
    const summary = getHoldingConsolidatedSummary(created.holding, state, START_MS + 20);
    expect(summary).not.toBeNull();
    expect(Number(summary?.perkHourlyBonusSavings)).toBeGreaterThan(0);
    const revAfter = Number(
      getBusinessHourlyNumbers(
        state.businesses.find((b) => b.id === c1.business.id)!,
        state.economy,
        START_MS + 20,
        state.businesses,
        state.holdings,
        state.ecosystemLinks,
      ).hourlyRevenue,
    );
    expect(revAfter).toBeGreaterThan(revBefore);

    // 5. Cannot assign the same subsidiary into a second holding simultaneously
    const duplicateHolding = createHolding(
      state,
      'mobility_alliance',
      'Illegal Duplicate Group',
      [c1.business.id, studio.business.id],
      START_MS + 25,
    );
    expect(duplicateHolding.ok).toBe(false);
    if (!duplicateHolding.ok) {
      expect(duplicateHolding.reason).toBe('already_in_holding');
    }

    // 6. Cannot remove subsidiary below minMembers (2), CAN add 3rd compatible, then remove
    const blockedRemove = removeBusinessFromHolding(state, created.holding.id, c1.business.id);
    expect(blockedRemove.ok).toBe(false);
    if (!blockedRemove.ok) {
      expect(blockedRemove.reason).toBe('requirement_not_met');
    }

    const added = addBusinessToHolding(state, created.holding.id, studio.business.id);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    state = added.state;
    expect(state.holdings[0]!.memberBusinessIds).toHaveLength(3);

    const removed = removeBusinessFromHolding(state, created.holding.id, c2.business.id);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    state = removed.state;
    expect(state.holdings[0]!.memberBusinessIds).toHaveLength(2);
    // Removed company remains 100% intact in businesses[]
    expect(state.businesses.some((b) => b.id === c2.business.id)).toBe(true);

    // 7. Rename & upgrade governance tier
    const renamed = renameHolding(state, created.holding.id, 'Starlight Holdings');
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      state = renamed.state;
      expect(state.holdings[0]!.name).toBe('Starlight Holdings');
    }

    const upgraded = upgradeHoldingTier(state, created.holding.id, START_MS + 30);
    expect(upgraded.ok).toBe(true);
    if (upgraded.ok) {
      state = upgraded.state;
      expect(state.holdings[0]!.tier).toBe(2);
    }

    // 8. Dissolve Holding leaves all subsidiaries untouched
    const dissolved = dissolveHolding(state, created.holding.id);
    expect(dissolved.ok).toBe(true);
    if (dissolved.ok) {
      state = dissolved.state;
      expect(state.holdings).toHaveLength(0);
      expect(state.businesses).toHaveLength(slotsUsedBefore);
    }
  });

  it('activates mechanical Ecosystem Links with strict deduplication, caps, and clean detachment on sale', () => {
    let state = buildFullBaselineV3GameState(START_MS, 5151);
    const studio = state.businesses.find((b) => b.sectorId === 'game_studio')!;
    const esports = state.businesses.find((b) => b.sectorId === 'esports_club')!;
    const saas = state.businesses.find((b) => b.sectorId === 'saas_startup')!;

    // Upgrade Game Studio to Lv.2 so studio_esports_circuit requirement (Lv.2+) passes
    state = withBalance(state, '5000000.00');
    const studioUp = upgradeBusiness(state, studio.id, START_MS + 10);
    expect(studioUp.ok).toBe(true);
    if (studioUp.ok) state = studioUp.state;

    // Baseline SaaS growth campaign & expenses before linking
    const saasBefore = getBusinessHourlyNumbers(
      saas,
      state.economy,
      START_MS + 20,
      state.businesses,
      state.holdings,
      state.ecosystemLinks,
    );

    // 1. Activate studio_esports_circuit & saas_game_backend
    const link1 = establishEcosystemLink(
      state,
      'studio_esports_circuit',
      studio.id,
      esports.id,
      START_MS + 25,
    );
    expect(link1.ok).toBe(true);
    if (!link1.ok) return;
    state = link1.state;

    // Duplicate activation rejected cleanly
    const dupLink = establishEcosystemLink(
      state,
      'studio_esports_circuit',
      studio.id,
      esports.id,
      START_MS + 26,
    );
    expect(dupLink.ok).toBe(false);
    if (!dupLink.ok) {
      expect(dupLink.reason).toBe('already_owned');
    }

    // Upgrade SaaS to Lv.2 for saas_game_backend
    const saasUp = upgradeBusiness(state, saas.id, START_MS + 30);
    if (saasUp.ok) state = saasUp.state;

    const link2 = establishEcosystemLink(
      state,
      'saas_game_backend',
      saas.id,
      studio.id,
      START_MS + 35,
    );
    expect(link2.ok).toBe(true);
    if (!link2.ok) return;
    state = link2.state;

    // SaaS expense drops noticeably vs unlinked at same rack level
    const saasNow = state.businesses.find((b) => b.id === saas.id)!;
    const saasLinked = getBusinessHourlyNumbers(
      saasNow,
      state.economy,
      START_MS + 40,
      state.businesses,
      state.holdings,
      state.ecosystemLinks,
    );
    const saasUnlinkedSameLv = getBusinessHourlyNumbers(
      saasNow,
      state.economy,
      START_MS + 40,
      state.businesses,
      [],
      [],
    );
    expect(Number(saasLinked.hourlyExpense)).toBeLessThan(Number(saasUnlinkedSameLv.hourlyExpense));
    expect(Number(saasBefore.hourlyExpense)).toBeGreaterThan(0);

    // Studio ecosystem modifiers expose concrete mechanical boosts (copies, fans, score)
    const studioMods = getBusinessEcosystemModifiers(studio.id, 'game_studio', state.ecosystemLinks);
    expect(studioMods.gameCopiesMult).toBeCloseTo(1.25, 2);
    expect(studioMods.gameFanMult).toBeCloseTo(1.25, 2);
    expect(studioMods.gameScoreBonus).toBeCloseTo(0.3, 2);

    // Launch a game under linked ecosystem and verify it ships cleanly
    const devStart = startGameProject(
      state,
      studio.id,
      'Linked Legends',
      'rpg',
      'indie',
      'story',
      START_MS + 100,
    );
    expect(devStart.ok).toBe(true);
    if (!devStart.ok) return;
    state = devStart.state;
    const rel = releaseGameProject(state, studio.id, START_MS + 200_000);
    expect(rel.ok).toBe(true);
    if (!rel.ok) return;
    state = rel.state;
    expect(rel.game.copiesSold).toBeGreaterThan(0);

    // Esports tournament fans gain works cleanly with link active
    const tournStart = startEsportsTournament(state, esports.id, 'city_open', START_MS + 201_000);
    if (tournStart.ok) {
      const claimed = claimEsportsTournament(tournStart.state, esports.id, START_MS + 400_000);
      expect(claimed.ok).toBe(true);
      if (claimed.ok) state = claimed.state;
    }

    // Running SaaS growth campaign works cleanly with linked multipliers
    const saasGrowth = runSaasGrowthCampaign(state, saas.id, START_MS + 410_000);
    expect(saasGrowth.ok).toBe(true);
    if (saasGrowth.ok) state = saasGrowth.state;

    // Sever link manually
    const severed = removeEcosystemLink(state, link1.link.id);
    expect(severed.ok).toBe(true);
    if (severed.ok) state = severed.state;
    expect(state.ecosystemLinks).toHaveLength(1);

    // Selling the linked Game Studio automatically detaches remaining ecosystem links
    const soldStudio = sellBusiness(state, studio.id, START_MS + 420_000);
    expect(soldStudio.ok).toBe(true);
    if (soldStudio.ok) {
      expect(soldStudio.state.ecosystemLinks).toHaveLength(0);
    }
  });
});
