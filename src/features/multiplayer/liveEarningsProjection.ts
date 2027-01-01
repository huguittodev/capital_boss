/**
 * Pure TypeScript live presentation projection engine for Phase 2.3.7.
 * - Uses arbitrary-precision `decimal.js` via `@/engine/money` (ZERO native float math for money).
 * - Animates purely from a trusted server snapshot using a monotonic elapsed delta.
 * - NEVER authorizes transactions locally; detects boundary crossings so the UI can trigger
 *   a single bounded server reconciliation (no per-second DB writes or refresh loops).
 */
import { ZERO_MONEY, toDecimal } from '@/engine/money';
import type {
  ActionAvailabilityState,
  ActionBlockedReason,
  CanonicalMoneyString,
  CompanyBusinessOverview,
  CompanyContractItem,
  CompanyMemberInfo,
  DividendPreviewItem,
} from '@/services/multiplayer/contracts/types';

export interface LiveCompanyProjection {
  readonly estimatedServerNowMs: number;
  readonly elapsedSeconds: number;
  readonly operatingBalance: CanonicalMoneyString;
  readonly netDeltaSinceSnapshot: CanonicalMoneyString;
  readonly distributableEarnings: CanonicalMoneyString;
  readonly contractProgressUnits: number;
  readonly contractProgressRevenue: CanonicalMoneyString;
  readonly contractExpiresInMs: number | null;
  readonly campaignRemainingMs: number | null;
  readonly cooldownRemainingMs: number | null;
  readonly nextAutoPayoutInMs: number | null;
  readonly crossedBoundary: boolean;
  readonly boundaryKey: string | null;
}

function parseIsoMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Computes a smooth, display-only projection between authoritative server snapshots.
 * Stops advancing at the earliest rate boundary (marketing/focus expiry, cap, or contract expiry).
 */
export function projectLiveCompanySnapshot(
  overview: CompanyBusinessOverview,
  activeContract: CompanyContractItem | null,
  snapshotReceivedAtMs: number,
  nowMs: number,
): LiveCompanyProjection {
  const serverBaseMs = parseIsoMs(overview.serverNow) ?? snapshotReceivedAtMs;
  const rawElapsedMs = Math.max(0, nowMs - snapshotReceivedAtMs);
  const estServerNowMs = serverBaseMs + rawElapsedMs;

  const rateBoundaryMs = parseIsoMs(overview.nextRateChangeAt);
  const capBoundaryMs = parseIsoMs(overview.capEndsAt);
  const autoPayoutMs = parseIsoMs(overview.nextAutoPayoutAt);
  const campaignEndMs = parseIsoMs(overview.marketingEndsAt);
  const cooldownEndMs = parseIsoMs(overview.campaignCooldownUntil);
  const contractExpMs = activeContract ? parseIsoMs(activeContract.expiresAt) : null;

  // Stop local money animation at the earliest authoritative rate boundary / cap
  let effectiveNowMs = estServerNowMs;
  if (rateBoundaryMs !== null && rateBoundaryMs > serverBaseMs) {
    effectiveNowMs = Math.min(effectiveNowMs, rateBoundaryMs);
  }
  if (capBoundaryMs !== null && capBoundaryMs > serverBaseMs) {
    effectiveNowMs = Math.min(effectiveNowMs, capBoundaryMs);
  }
  const effectiveElapsedSec = Math.max(0, (effectiveNowMs - serverBaseMs) / 1000);

  const hourlyNetDec = toDecimal(overview.hourlyNet);
  const netDeltaDec = hourlyNetDec.mul(effectiveElapsedSec).div(3600);
  const baseOpDec = toDecimal(overview.operatingBalance);
  const projOpDec = baseOpDec.plus(netDeltaDec);
  const clampedOpDec = projOpDec.isNegative() ? toDecimal(ZERO_MONEY) : projOpDec;

  // Distributable only increases when positive profit accumulates above prior cumulative profit
  const baseDistDec = toDecimal(overview.distributableEarnings);
  const projDistDec = netDeltaDec.gt(0)
    ? baseDistDec.plus(netDeltaDec)
    : baseDistDec;

  // Contract accrual stops strictly at contract expires_at
  let ctElapsedSec = effectiveElapsedSec;
  if (contractExpMs !== null) {
    const preExpNowMs = Math.min(effectiveNowMs, Math.max(serverBaseMs, contractExpMs));
    ctElapsedSec = Math.max(0, (preExpNowMs - serverBaseMs) / 1000);
  }

  let projCtUnits = activeContract?.progressUnits ?? 0;
  let projCtRevDec = toDecimal(activeContract?.progressRevenue ?? ZERO_MONEY);
  if (activeContract && activeContract.status === 'accepted' && ctElapsedSec > 0) {
    projCtUnits = Number(
      (projCtUnits + (overview.fulfilledUnits * ctElapsedSec) / 3600).toFixed(2),
    );
    projCtRevDec = projCtRevDec.plus(
      toDecimal(overview.hourlyRevenue).mul(ctElapsedSec).div(3600),
    );
  }

  // Detect once-per-boundary reconciliation triggers (never loops on same timestamp!)
  let crossedBoundary = false;
  let boundaryKey: string | null = null;
  if (autoPayoutMs !== null && autoPayoutMs > serverBaseMs && estServerNowMs >= autoPayoutMs) {
    crossedBoundary = true;
    boundaryKey = `payout:${autoPayoutMs}`;
  } else if (rateBoundaryMs !== null && rateBoundaryMs > serverBaseMs && estServerNowMs >= rateBoundaryMs) {
    crossedBoundary = true;
    boundaryKey = `rate:${rateBoundaryMs}`;
  } else if (contractExpMs !== null && contractExpMs > serverBaseMs && estServerNowMs >= contractExpMs) {
    crossedBoundary = true;
    boundaryKey = `contract_exp:${contractExpMs}`;
  } else if (
    activeContract &&
    activeContract.status === 'accepted' &&
    activeContract.isClaimable !== true &&
    projCtUnits >= activeContract.targetUnits &&
    projCtRevDec.gte(toDecimal(activeContract.targetRevenue)) &&
    overview.qualityScore >= activeContract.minQuality &&
    (overview.permanentCapacityUnits ?? overview.capacityUnits) >= activeContract.minCapacity &&
    overview.efficiencyScore >= activeContract.minEfficiency
  ) {
    crossedBoundary = true;
    boundaryKey = `contract_ready:${activeContract.id}`;
  }

  return {
    estimatedServerNowMs: estServerNowMs,
    elapsedSeconds: rawElapsedMs / 1000,
    operatingBalance: clampedOpDec.toDecimalPlaces(2).toFixed(2),
    netDeltaSinceSnapshot: netDeltaDec.toDecimalPlaces(2).toFixed(2),
    distributableEarnings: (projDistDec.isNegative() ? toDecimal(ZERO_MONEY) : projDistDec)
      .toDecimalPlaces(2)
      .toFixed(2),
    contractProgressUnits: projCtUnits,
    contractProgressRevenue: projCtRevDec.toDecimalPlaces(2).toFixed(2),
    contractExpiresInMs: contractExpMs !== null ? Math.max(0, contractExpMs - estServerNowMs) : null,
    campaignRemainingMs: campaignEndMs !== null ? Math.max(0, campaignEndMs - estServerNowMs) : null,
    cooldownRemainingMs: cooldownEndMs !== null ? Math.max(0, cooldownEndMs - estServerNowMs) : null,
    nextAutoPayoutInMs: autoPayoutMs !== null ? Math.max(0, autoPayoutMs - estServerNowMs) : null,
    crossedBoundary,
    boundaryKey,
  };
}

/**
 * Exact-cent largest-remainder dividend preview matching PostgreSQL `compute_dividend_allocation`.
 * Used strictly as fallback when server previews aren't attached to a legacy snapshot.
 */
export function computeDividendPreview(
  distributableEarnings: CanonicalMoneyString,
  operatingBalance: CanonicalMoneyString,
  pct: 25 | 50 | 100,
  members: readonly CompanyMemberInfo[],
  myUserId: string | null,
): DividendPreviewItem {
  const distDec = toDecimal(distributableEarnings);
  const opDec = toDecimal(operatingBalance);
  const totalDec = distDec.mul(pct).div(100).toDecimalPlaces(2);
  const totalCents = totalDec.mul(100).round().toNumber();

  let myAmount = ZERO_MONEY;
  const allocations: {
    userId: string;
    handle: string;
    displayName: string;
    ownershipBps: number;
    amount: CanonicalMoneyString;
  }[] = [];
  if (totalCents > 0 && members.length > 0) {
    const alloc = members.map((m) => {
      const exact = (totalCents * m.ownershipBps) / 10_000;
      const base = Math.floor(exact);
      return { m, base, frac: exact - base };
    });
    const allocated = alloc.reduce((acc, a) => acc + a.base, 0);
    const rem = totalCents - allocated;
    const sorted = [...alloc].sort((a, b) => {
      if (b.frac !== a.frac) return b.frac - a.frac;
      if (b.m.ownershipBps !== a.m.ownershipBps) return b.m.ownershipBps - a.m.ownershipBps;
      if (a.m.joinedAt !== b.m.joinedAt) return a.m.joinedAt.localeCompare(b.m.joinedAt);
      return a.m.userId.localeCompare(b.m.userId);
    });
    const bonusSet = new Set(sorted.slice(0, rem).map((x) => x.m.userId));
    for (const item of alloc) {
      const cents = item.base + (bonusSet.has(item.m.userId) ? 1 : 0);
      const amt = toDecimal(cents).div(100).toFixed(2);
      allocations.push({
        userId: item.m.userId,
        handle: item.m.handle,
        displayName: item.m.displayName,
        ownershipBps: item.m.ownershipBps,
        amount: amt,
      });
      if (myUserId && item.m.userId === myUserId) {
        myAmount = amt;
      }
    }
  } else if (members.length > 0) {
    for (const m of members) {
      allocations.push({
        userId: m.userId,
        handle: m.handle,
        displayName: m.displayName,
        ownershipBps: m.ownershipBps,
        amount: ZERO_MONEY,
      });
    }
  }

  const remaining = opDec.minus(totalDec);
  return {
    pct,
    totalAmount: totalDec.toFixed(2),
    myAmount,
    remainingCash: (remaining.isNegative() ? toDecimal(ZERO_MONEY) : remaining).toFixed(2),
    allocations,
  };
}

/**
 * Merges server-authoritative `actionState` with live client cash shortfall and offline/busy guards.
 */
export function mergeClientActionAvailability(
  serverState: ActionAvailabilityState,
  liveOperatingBalance: CanonicalMoneyString,
  isOffline: boolean,
  isBusy: boolean,
): {
  readonly enabled: boolean;
  readonly shortfall: CanonicalMoneyString;
  readonly primaryReason: ActionBlockedReason | null;
  readonly extraReasons: readonly ActionBlockedReason[];
} {
  const reasons: ActionBlockedReason[] = [...serverState.blockedReasons.filter((r) => r !== 'insufficient_funds')];
  const costDec = toDecimal(serverState.cost);
  const cashDec = toDecimal(liveOperatingBalance);
  const shortfallDec = costDec.gt(cashDec) ? costDec.minus(cashDec) : toDecimal(ZERO_MONEY);

  if (shortfallDec.gt(0)) {
    reasons.push('insufficient_funds');
  }
  if (isOffline) {
    reasons.unshift('offline');
  } else if (isBusy) {
    reasons.unshift('busy');
  }

  // Deduplicate preserving priority order
  const unique: ActionBlockedReason[] = [];
  for (const r of reasons) {
    if (!unique.includes(r)) unique.push(r);
  }

  return {
    enabled: unique.length === 0,
    shortfall: shortfallDec.toDecimalPlaces(2).toFixed(2),
    primaryReason: unique[0] ?? null,
    extraReasons: unique.slice(1),
  };
}

export function formatCountdownCompact(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || ms <= 0) return '0s';
  const totalSec = Math.ceil(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}
