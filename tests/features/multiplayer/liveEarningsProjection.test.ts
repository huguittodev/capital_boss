import {
  getBusinessAdvisorInsight,
} from '@/features/multiplayer/businessAdvisor';
import {
  MAX_COOP_COMPANIES,
  computeCoopPortfolioSummary,
} from '@/features/multiplayer/coopPortfolioMetrics';
import {
  computeDividendPreview,
  formatCountdownCompact,
  mergeClientActionAvailability,
  projectLiveCompanySnapshot,
} from '@/features/multiplayer/liveEarningsProjection';
import type {
  ActionAvailabilityState,
  CompanyBusinessOverview,
  CompanyContractItem,
  CompanyMemberInfo,
  CompanySummary,
} from '@/services/multiplayer/contracts/types';

function makeOverview(overrides: Partial<CompanyBusinessOverview> = {}): CompanyBusinessOverview {
  return {
    serverNow: '2027-01-01T12:00:00.000Z',
    stateVersion: 1,
    lastSettledAt: '2027-01-01T12:00:00.000Z',
    nextRateChangeAt: null,
    capEndsAt: '2027-01-04T12:00:00.000Z',
    simVersion: 2,
    companyLevel: 1,
    companyXp: 0,
    expansionTier: 1,
    distressMode: false,
    strategicFocus: 'balanced',
    strategicFocusEndsAt: null,
    activeCampaignCode: null,
    marketingEndsAt: null,
    campaignCooldownUntil: null,
    baseCapacityUnits: 24,
    permanentCapacityUnits: 24,
    capacityUnits: 24,
    effectiveDemand: 18,
    fulfilledUnits: 18,
    utilizationBps: 7500,
    qualityScore: 50,
    efficiencyScore: 50,
    reputationScore: 50,
    costOptBps: 0,
    hourlyRevenue: '288.00',
    hourlyVarCost: '54.00',
    hourlyFixedCost: '28.00',
    hourlyNet: '206.00',
    operatingBalance: '2000.00',
    restrictedBalance: '3000.00',
    requiredReserve: '200.00',
    distributableEarnings: '185.95',
    cumulativeOperatingProfit: '185.95',
    cumulativeDividendsPaid: '0.00',
    contractsCompletedCount: 0,
    autoPayoutBps: 5000,
    autoPayoutIntervalMinutes: 15,
    lastAutoPayoutAt: '2027-01-01T12:00:00.000Z',
    lastAutoPayoutAmount: '0.00',
    nextAutoPayoutAt: '2027-01-01T12:15:00.000Z',
    pendingAutoPayoutTotal: '0.00',
    myExpectedHourlyPayout: '51.50',
    levels: { opsCap: 0, opsEff: 0, opsQual: 0, mktPr: 0, finOpt: 0 },
    budgets: { ops: '0.00', mkt: '0.00', ceo: '0.00', spentOps: '0.00', spentMkt: '0.00', spentCeo: '0.00' },
    activation: { fingerprint: 'a'.repeat(64), acceptedUserIds: [], unanimousReady: false },
    proposals: [],
    ...overrides,
  };
}

describe('Phase 2.3.7 liveEarningsProjection & portfolio rules', () => {
  it('projects 10 minutes of live earnings for a $206/h company (~$34.33) and detects payout boundary', () => {
    const ov = makeOverview();
    const baseMs = Date.parse('2027-01-01T12:00:00.000Z');
    const ct: CompanyContractItem = {
      id: 'ct-1',
      templateCode: 'qual_lv1',
      archetype: 'quality_standard',
      status: 'accepted',
      targetUnits: 0,
      targetRevenue: '400.00',
      minQuality: 57,
      minCapacity: 0,
      minEfficiency: 0,
      progressUnits: 0,
      progressRevenue: '0.00',
      rewardAmount: '480.00',
      xpReward: 80,
      durationHours: 48,
      acceptedAt: '2027-01-01T12:00:00.000Z',
      expiresAt: '2027-01-03T12:00:00.000Z',
      completedAt: null,
      isClaimable: false,
    };

    const proj10m = projectLiveCompanySnapshot(ov, ct, baseMs, baseMs + 600_000);
    expect(proj10m.netDeltaSinceSnapshot).toBe('34.33');
    expect(proj10m.operatingBalance).toBe('2034.33');
    expect(proj10m.contractProgressRevenue).toBe('48.00');
    expect(proj10m.crossedBoundary).toBe(false);

    const proj15m = projectLiveCompanySnapshot(ov, ct, baseMs, baseMs + 900_000);
    expect(proj15m.crossedBoundary).toBe(true);
    expect(proj15m.boundaryKey).toContain('payout:');
  });

  it('computes exact-cent dividend preview matching the $185.95 / $445.95 screen example', () => {
    const members: CompanyMemberInfo[] = [
      { userId: 'u1', handle: 'one', displayName: 'One', avatarId: 'default_01', ownershipBps: 5000, leadDesks: ['ceo'], isFounder: true, joinedAt: '2027-01-01T00:00:00Z' },
      { userId: 'u2', handle: 'two', displayName: 'Two', avatarId: 'default_01', ownershipBps: 5000, leadDesks: ['finance'], isFounder: false, joinedAt: '2027-01-01T00:01:00Z' },
    ];
    const p50 = computeDividendPreview('185.95', '445.95', 50, members, 'u1');
    expect(p50.totalAmount).toBe('92.98');
    expect(p50.myAmount).toBe('46.49');
    expect(p50.remainingCash).toBe('352.97');
    expect(p50.allocations).toEqual([
      { userId: 'u1', handle: 'one', displayName: 'One', ownershipBps: 5000, amount: '46.49' },
      { userId: 'u2', handle: 'two', displayName: 'Two', ownershipBps: 5000, amount: '46.49' },
    ]);
  });

  it('merges authoritative action availability with exact live shortfall ($74.05 and $409.05)', () => {
    const brandState: ActionAvailabilityState = {
      code: 'mkt_brand_campaign',
      desk: 'marketing',
      cost: '520.00',
      enabled: false,
      currentLevel: 0,
      maxLevel: null,
      minCompanyLevel: 2,
      shortfall: '74.05',
      budgetRemaining: null,
      activeUntil: null,
      cooldownUntil: null,
      responsibleHandles: ['two'],
      blockedReasons: ['insufficient_funds'],
      estimatedDeltaOrders: 4,
      estimatedDeltaHourlyNet: '52.00',
    };
    const mergedBrand = mergeClientActionAvailability(brandState, '445.95', false, false);
    expect(mergedBrand.enabled).toBe(false);
    expect(mergedBrand.shortfall).toBe('74.05');
    expect(mergedBrand.primaryReason).toBe('insufficient_funds');

    const expensiveState: ActionAvailabilityState = { ...brandState, cost: '855.00' };
    const mergedExp = mergeClientActionAvailability(expensiveState, '445.95', false, false);
    expect(mergedExp.shortfall).toBe('409.05');
  });

  it('never recommends a second marketing campaign while one is already active', () => {
    const ov = makeOverview({
      capacityUnits: 32,
      effectiveDemand: 20,
      activeCampaignCode: 'mkt_local_campaign',
      marketingEndsAt: '2027-01-01T18:00:00.000Z',
    });
    const insight = getBusinessAdvisorInsight(ov, null, Date.parse('2027-01-01T12:00:00.000Z'));
    expect(insight.code).toBe('campaign_running');
    expect(insight.recommendedActionCode).not.toBe('mkt_local_campaign');
    expect(insight.recommendedActionCode).not.toBe('mkt_brand_campaign');
  });

  it('computes exact odd-cent largest-remainder per-partner allocations for 3 owners', () => {
    const members: CompanyMemberInfo[] = [
      { userId: 'u1', handle: 'a', displayName: 'A', avatarId: 'default_01', ownershipBps: 3334, leadDesks: ['ceo'], isFounder: true, joinedAt: '2027-01-01T00:00:00Z' },
      { userId: 'u2', handle: 'b', displayName: 'B', avatarId: 'default_01', ownershipBps: 3333, leadDesks: ['operations'], isFounder: false, joinedAt: '2027-01-01T00:01:00Z' },
      { userId: 'u3', handle: 'c', displayName: 'C', avatarId: 'default_01', ownershipBps: 3333, leadDesks: ['finance'], isFounder: false, joinedAt: '2027-01-01T00:02:00Z' },
    ];
    const p100 = computeDividendPreview('10.00', '300.00', 100, members, 'u2');
    expect(p100.allocations?.map((a) => a.amount)).toEqual(['3.34', '3.33', '3.33']);
    expect(p100.myAmount).toBe('3.33');
    expect(p100.remainingCash).toBe('290.00');
  });

  it('uses provisional 3-company cap and grandfathers larger portfolios', () => {
    expect(MAX_COOP_COMPANIES).toBe(3);
    const makeCo = (id: string, sectorId: CompanySummary['sectorId']): CompanySummary => ({
      id,
      name: id,
      sectorId,
      visibility: 'private',
      status: 'active',
      memberCount: 2,
      maxMembers: 2,
      ownershipFinalized: true,
      preferredLang: 'en',
      playStyle: 'balanced',
      myOwnershipBps: 5000,
      myDesks: ['ceo'],
      isFounder: true,
    });
    const leg4 = [
      makeCo('c1', 'tech_studio'),
      makeCo('c2', 'artisan_roastery'),
      makeCo('c3', 'artisan_roastery'),
      makeCo('c4', 'clean_manufacturing'),
    ];
    const summary = computeCoopPortfolioSummary(leg4, { c1: makeOverview() }, '0.00', 'u1');
    expect(summary.totalCompanies).toBe(4);
    expect(summary.effectiveDisplayCap).toBe(4);
    expect(summary.expectedPersonalHourlyPayout).toBe('51.50');
    expect(summary.hasAutoPayoutCompany).toBe(true);
  });

  it('formats countdowns cleanly', () => {
    expect(formatCountdownCompact(45_000)).toBe('45s');
    expect(formatCountdownCompact(15 * 60_000)).toBe('15m 00s');
    expect(formatCountdownCompact(4 * 3600_000 + 12 * 60_000)).toBe('4h 12m');
  });
});
