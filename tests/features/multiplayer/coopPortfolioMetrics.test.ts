import {
  MAX_COOP_COMPANIES,
  computeCompanyActionableCount,
  computeCompanyShareHourlyNet,
  computeCoopPortfolioSummary,
} from '@/features/multiplayer/coopPortfolioMetrics';
import type {
  CompanyBusinessOverview,
  CompanySummary,
} from '@/services/multiplayer/contracts/types';

function makeCompany(overrides: Partial<CompanySummary>): CompanySummary {
  return {
    id: 'c1',
    name: 'Test Studio',
    sectorId: 'tech_studio',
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
    ...overrides,
  };
}

function makeOverview(overrides: Partial<CompanyBusinessOverview>): CompanyBusinessOverview {
  return {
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
    capacityUnits: 24,
    effectiveDemand: 18,
    fulfilledUnits: 18,
    utilizationBps: 7500,
    qualityScore: 50,
    efficiencyScore: 50,
    reputationScore: 50,
    costOptBps: 0,
    hourlyRevenue: '300.00',
    hourlyVarCost: '60.00',
    hourlyFixedCost: '34.00',
    hourlyNet: '206.00',
    operatingBalance: '2002.36',
    restrictedBalance: '3000.00',
    requiredReserve: '200.00',
    distributableEarnings: '2.36',
    cumulativeOperatingProfit: '2.36',
    cumulativeDividendsPaid: '0.00',
    contractsCompletedCount: 0,
    levels: { opsCap: 0, opsEff: 0, opsQual: 0, mktPr: 0, finOpt: 0 },
    budgets: { ops: '0.00', mkt: '0.00', ceo: '0.00', spentOps: '0.00', spentMkt: '0.00', spentCeo: '0.00' },
    activation: { fingerprint: 'a'.repeat(64), acceptedUserIds: [], unanimousReady: false },
    proposals: [],
    ...overrides,
  };
}

describe('Phase 2.3.6 — Cooperative portfolio financial metrics', () => {
  it('handles empty portfolio cleanly with zero balances and cap of 3', () => {
    const s = computeCoopPortfolioSummary([], {}, null, 'u1');
    expect(s.totalCompanies).toBe(0);
    expect(s.activeCompanyCount).toBe(0);
    expect(s.maxCompanies).toBe(MAX_COOP_COMPANIES);
    expect(s.maxCompanies).toBe(3);
    expect(s.effectiveDisplayCap).toBe(3);
    expect(s.expectedPersonalHourlyPayout).toBe('0.00');
    expect(s.hasAutoPayoutCompany).toBe(false);
    expect(s.nextAutoPayoutAt).toBeNull();
    expect(s.personalWalletBalance).toBe('0.00');
    expect(s.totalCompanyOperatingCash).toBe('0.00');
    expect(s.totalCompanyHourlyNet).toBe('0.00');
    expect(s.estimatedShareHourlyNet).toBe('0.00');
    expect(s.hasOverviewData).toBe(false);
    expect(s.totalActionableCount).toBe(0);
  });

  it('computes exact arbitrary-precision ownership shares across multiple companies without mixing personal wallet', () => {
    const c1 = makeCompany({ id: 'c1', status: 'active', myOwnershipBps: 5000 });
    const c2 = makeCompany({ id: 'c2', status: 'expanding', myOwnershipBps: 3333 });
    const c3 = makeCompany({ id: 'c3', status: 'ready', myOwnershipBps: 5000 });
    const ovs = {
      c1: makeOverview({ operatingBalance: '2002.36', hourlyNet: '206.00' }),
      c2: makeOverview({ operatingBalance: '1000.10', hourlyNet: '100.00' }),
      c3: makeOverview({ operatingBalance: '0.00', hourlyNet: '999.00' }),
    };

    const s = computeCoopPortfolioSummary([c1, c2, c3], ovs, '15.25', 'u1');
    expect(s.totalCompanies).toBe(3);
    expect(s.activeCompanyCount).toBe(2);
    expect(s.personalWalletBalance).toBe('15.25');
    // Company operating cash summed separately from personal wallet
    expect(s.totalCompanyOperatingCash).toBe('3002.46');
    // Ready company hourlyNet MUST NOT be counted as active income
    expect(s.totalCompanyHourlyNet).toBe('306.00');
    // 206.00 * 0.50 + 100.00 * 0.3333 = 103.00 + 33.33 = 136.33
    expect(s.estimatedShareHourlyNet).toBe('136.33');
    expect(computeCompanyShareHourlyNet('100.00', 3333)).toBe('33.33');
  });

  it('counts actionable launch consents, distress, unvoted proposals, and approved proposals accurately', () => {
    const readyComp = makeCompany({ id: 'c1', status: 'ready' });
    const ovReady = makeOverview({
      activation: { fingerprint: 'b'.repeat(64), acceptedUserIds: ['u2'], unanimousReady: false },
    });
    expect(computeCompanyActionableCount(readyComp, ovReady, 'u1')).toBe(1);

    const activeComp = makeCompany({ id: 'c2', status: 'active' });
    const ovActive = makeOverview({
      distressMode: true,
      proposals: [
        {
          id: 'p1',
          proposalType: 'dividend_distribution',
          payload: { amount: '10.00' },
          status: 'open',
          requiredBps: 6000,
          requiredVoters: 2,
          expiresAt: '',
          executedAt: null,
          yesBps: 5000,
          yesVoters: 1,
          myVote: null,
        },
        {
          id: 'p2',
          proposalType: 'dividend_distribution',
          payload: { amount: '20.00' },
          status: 'approved',
          requiredBps: 6000,
          requiredVoters: 2,
          expiresAt: '',
          executedAt: null,
          yesBps: 10000,
          yesVoters: 2,
          myVote: true,
        },
        {
          id: 'p3',
          proposalType: 'dividend_distribution',
          payload: { amount: '5.00' },
          status: 'open',
          requiredBps: 6000,
          requiredVoters: 2,
          expiresAt: '',
          executedAt: null,
          yesBps: 5000,
          yesVoters: 1,
          myVote: true,
        },
      ],
    });
    // distress (1) + unvoted open p1 (1) + approved p2 (1) = 3
    expect(computeCompanyActionableCount(activeComp, ovActive, 'u1')).toBe(3);
  });

  it('grandfathers 4 existing companies in effectiveDisplayCap and calculates expectedPersonalHourlyPayout', () => {
    const c1 = makeCompany({ id: 'c1', status: 'active', myOwnershipBps: 5000 });
    const c2 = makeCompany({ id: 'c2', status: 'active', myOwnershipBps: 5000 });
    const c3 = makeCompany({ id: 'c3', status: 'active', myOwnershipBps: 3333 });
    const c4 = makeCompany({ id: 'c4', status: 'active', myOwnershipBps: 5000 });
    const ovs = {
      c1: makeOverview({
        hourlyNet: '100.00',
        autoPayoutBps: 5000,
        nextAutoPayoutAt: '2027-01-01T12:15:00.000Z',
      }),
      c2: makeOverview({
        hourlyNet: '200.00',
        autoPayoutBps: 0, // legacy manual-only: contributes $0.00 expected payout
        nextAutoPayoutAt: null,
      }),
      c3: makeOverview({
        hourlyNet: '90.00',
        autoPayoutBps: 2500,
        nextAutoPayoutAt: '2027-01-01T12:05:00.000Z',
      }),
      c4: makeOverview({
        hourlyNet: '40.00',
        autoPayoutBps: 0,
        nextAutoPayoutAt: null,
      }),
    };

    const s = computeCoopPortfolioSummary([c1, c2, c3, c4], ovs, '50.00', 'u1');
    expect(s.maxCompanies).toBe(3);
    expect(s.effectiveDisplayCap).toBe(4);
    expect(s.hasAutoPayoutCompany).toBe(true);
    expect(s.nextAutoPayoutAt).toBe('2027-01-01T12:05:00.000Z');
    // c1: 100.00 * 0.50 * 0.50 = 25.00
    // c2: 0.00 (manual-only)
    // c3: 90.00 * 0.25 * 0.3333 = 7.49925 -> 7.50
    // c4: 0.00 (manual-only)
    // Total expected personal hourly payout: 32.50
    expect(s.expectedPersonalHourlyPayout).toBe('32.50');
  });
});
