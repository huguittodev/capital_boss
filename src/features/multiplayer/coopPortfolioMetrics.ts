/**
 * Pure TypeScript cooperative portfolio financial calculations (Phase 2.3.7).
 * - Uses arbitrary-precision `decimal.js` via `@/engine/money` (ZERO native JS float math).
 * - Strictly separates personal online wallet cash, company operating cash, and
 *   expected personal payout/hour (respecting each company's auto-payout policy!).
 * - Models a 2-company cap for new starts while grandfathering legacy 3-company memberships.
 */
import { ZERO_MONEY, toDecimal } from '@/engine/money';
import type {
  CanonicalMoneyString,
  CompanyBusinessOverview,
  CompanySummary,
} from '@/services/multiplayer/contracts/types';

export const MAX_COOP_COMPANIES = 3;

export interface CoopPortfolioSummary {
  readonly totalCompanies: number;
  readonly activeCompanyCount: number;
  readonly maxCompanies: number;
  readonly effectiveDisplayCap: number;
  readonly personalWalletBalance: CanonicalMoneyString;
  readonly totalCompanyOperatingCash: CanonicalMoneyString;
  readonly totalCompanyHourlyNet: CanonicalMoneyString;
  readonly estimatedShareHourlyNet: CanonicalMoneyString;
  readonly expectedPersonalHourlyPayout: CanonicalMoneyString;
  readonly hasAutoPayoutCompany: boolean;
  readonly nextAutoPayoutAt: string | null;
  readonly hasOverviewData: boolean;
  readonly totalActionableCount: number;
}

export function isOperationalCompanyStatus(status: CompanySummary['status']): boolean {
  return status === 'active' || status === 'expanding';
}

export function computeCompanyShareHourlyNet(
  hourlyNet: CanonicalMoneyString,
  ownershipBps: number,
): CanonicalMoneyString {
  const clampedBps = Math.max(0, Math.min(10_000, Math.round(Number.isFinite(ownershipBps) ? ownershipBps : 0)));
  return toDecimal(hourlyNet).mul(clampedBps).div(10_000).toDecimalPlaces(2).toFixed(2);
}

export function computeCompanyExpectedPayoutHourly(
  overview: CompanyBusinessOverview,
  ownershipBps: number,
): CanonicalMoneyString {
  const payoutBps = Math.max(0, Math.min(10_000, Math.round(overview.autoPayoutBps ?? 0)));
  if (payoutBps <= 0) return ZERO_MONEY;
  if (overview.myExpectedHourlyPayout) {
    return toDecimal(overview.myExpectedHourlyPayout).toDecimalPlaces(2).toFixed(2);
  }
  const clampedShare = Math.max(0, Math.min(10_000, Math.round(Number.isFinite(ownershipBps) ? ownershipBps : 0)));
  return toDecimal(overview.hourlyNet)
    .mul(payoutBps)
    .div(10_000)
    .mul(clampedShare)
    .div(10_000)
    .toDecimalPlaces(2)
    .toFixed(2);
}

export function computeCompanyActionableCount(
  company: CompanySummary,
  overview: CompanyBusinessOverview | undefined,
  userId: string | null,
): number {
  let count = 0;

  if (company.status === 'ready' && overview) {
    const accepted = userId ? overview.activation.acceptedUserIds.includes(userId) : false;
    if (!accepted || overview.activation.unanimousReady) {
      count += 1;
    }
  }

  if (overview) {
    if (overview.distressMode) {
      count += 1;
    }
    for (const proposal of overview.proposals) {
      if (proposal.status === 'open' && proposal.myVote === null) {
        count += 1;
      } else if (proposal.status === 'approved') {
        count += 1;
      }
    }
  }

  return count;
}

export function computeCoopPortfolioSummary(
  companies: readonly CompanySummary[],
  overviewsById: Readonly<Record<string, CompanyBusinessOverview>>,
  walletBalance: CanonicalMoneyString | null | undefined,
  userId: string | null = null,
): CoopPortfolioSummary {
  let activeCompanyCount = 0;
  let totalCompanyCash = toDecimal(ZERO_MONEY);
  let totalCompanyHourly = toDecimal(ZERO_MONEY);
  let estimatedShareHourly = toDecimal(ZERO_MONEY);
  let expectedPayoutHourly = toDecimal(ZERO_MONEY);
  let hasAutoPayoutCompany = false;
  let nextAutoPayoutAt: string | null = null;
  let hasOverviewData = false;
  let totalActionableCount = 0;

  for (const company of companies) {
    const overview = overviewsById[company.id];
    totalActionableCount += computeCompanyActionableCount(company, overview, userId);

    if (overview) {
      hasOverviewData = true;
      totalCompanyCash = totalCompanyCash.plus(toDecimal(overview.operatingBalance));
      if ((overview.autoPayoutBps ?? 0) > 0) {
        hasAutoPayoutCompany = true;
        if (overview.nextAutoPayoutAt) {
          if (!nextAutoPayoutAt || overview.nextAutoPayoutAt < nextAutoPayoutAt) {
            nextAutoPayoutAt = overview.nextAutoPayoutAt;
          }
        }
      }
    }

    if (isOperationalCompanyStatus(company.status)) {
      activeCompanyCount += 1;
      if (overview) {
        const net = toDecimal(overview.hourlyNet);
        totalCompanyHourly = totalCompanyHourly.plus(net);
        const clampedBps = Math.max(0, Math.min(10_000, Math.round(company.myOwnershipBps)));
        estimatedShareHourly = estimatedShareHourly.plus(net.mul(clampedBps).div(10_000));
        if ((overview.autoPayoutBps ?? 0) > 0) {
          expectedPayoutHourly = expectedPayoutHourly.plus(
            toDecimal(computeCompanyExpectedPayoutHourly(overview, company.myOwnershipBps)),
          );
        }
      }
    }
  }

  return {
    totalCompanies: companies.length,
    activeCompanyCount,
    maxCompanies: MAX_COOP_COMPANIES,
    effectiveDisplayCap: Math.max(MAX_COOP_COMPANIES, companies.length),
    personalWalletBalance: walletBalance ?? ZERO_MONEY,
    totalCompanyOperatingCash: totalCompanyCash.toDecimalPlaces(2).toFixed(2),
    totalCompanyHourlyNet: totalCompanyHourly.toDecimalPlaces(2).toFixed(2),
    estimatedShareHourlyNet: estimatedShareHourly.toDecimalPlaces(2).toFixed(2),
    expectedPersonalHourlyPayout: expectedPayoutHourly.toDecimalPlaces(2).toFixed(2),
    hasAutoPayoutCompany,
    nextAutoPayoutAt,
    hasOverviewData,
    totalActionableCount,
  };
}
