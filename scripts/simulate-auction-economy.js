#!/usr/bin/env node
/**
 * Rigorous deterministic validation harness for the Capital Boss Auction House.
 * Loads the REAL TypeScript engine modules from src/engine/ and src/config/auctionHouse.ts
 * in-memory (no build step, no extra dependencies).
 *
 * Usage: node scripts/simulate-auction-economy.js
 */
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const ts = require('typescript');

const REPO_ROOT = path.resolve(__dirname, '..');
const SRC_ROOT = path.join(REPO_ROOT, 'src');

const origResolveFilename = Module._resolveFilename;
Module._resolveFilename = function patchedResolve(request, parent, isMain, options) {
  if (request.startsWith('@/')) {
    const candidateBase = path.join(SRC_ROOT, request.slice(2));
    for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
      const full = candidateBase + ext;
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        return full;
      }
    }
  }
  return origResolveFilename.call(this, request, parent, isMain, options);
};

require.extensions['.ts'] = function loadTs(mod, filename) {
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      resolveJsonModule: true,
      isolatedModules: true,
    },
  });
  mod._compile(outputText, filename);
};

const { AUCTION_HOUSE_CONFIG } = require('@/config/auctionHouse');
const {
  addMoney,
  buyAuctionOfferDirect,
  buyBusiness,
  claimAuctionListedLot,
  computeLotMarketValue,
  createInitialGameState,
  getAuctionHouseMetrics,
  getInspectedOfferVerdict,
  getLotAuctionListBreakdown,
  getNetWorth,
  getPartRestorationCost,
  getPartRestorationImpactBand,
  gteMoney,
  inspectAuctionOffer,
  listAuctionLotForSale,
  refreshAuctionMarket,
  restoreAuctionPart,
  sellAuctionLotInstant,
  submitAuctionOfferBid,
  toDecimal,
  toMoneyString,
  upgradeBusiness,
  ZERO_MONEY,
} = require('@/engine');

const BASE_MS = 1_770_000_000_000;
const REALISTIC_TIMING = {
  inspect: 5000,
  negotiate: 7000,
  buy: 4000,
  restore: 4500,
  list: 4000,
  instant: 3500,
  claim: 3000,
  refresh: 3500,
  upgrade: 4000,
};

function percentile(arr, p) {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function fmtUsd(n) {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function snapshotConfig() {
  return {
    MARKET_REFRESH_COOLDOWN_MS: AUCTION_HOUSE_CONFIG.MARKET_REFRESH_COOLDOWN_MS,
    EXPRESS_REFRESH_BASE_COST: AUCTION_HOUSE_CONFIG.EXPRESS_REFRESH_BASE_COST,
    EXPRESS_REFRESH_COST_RATE: AUCTION_HOUSE_CONFIG.EXPRESS_REFRESH_COST_RATE,
    UPGRADE_BASE_COST: AUCTION_HOUSE_CONFIG.UPGRADE_BASE_COST,
    UPGRADE_COST_RATE: AUCTION_HOUSE_CONFIG.UPGRADE_COST_RATE,
    INSTANT_SALE_FACTOR: AUCTION_HOUSE_CONFIG.INSTANT_SALE_FACTOR,
    LISTED_SALE_BASE_FACTOR: AUCTION_HOUSE_CONFIG.LISTED_SALE_BASE_FACTOR,
    LISTED_SALE_COMMISSION_RATE: AUCTION_HOUSE_CONFIG.LISTED_SALE_COMMISSION_RATE,
    MARKET_REPUTATION_BONUS_PER_POINT: AUCTION_HOUSE_CONFIG.MARKET_REPUTATION_BONUS_PER_POINT,
    LISTED_REPUTATION_BONUS_PER_POINT: AUCTION_HOUSE_CONFIG.LISTED_REPUTATION_BONUS_PER_POINT,
    NEGOTIATION_COUNTER_STICKINESS: AUCTION_HOUSE_CONFIG.NEGOTIATION_COUNTER_STICKINESS,
    UNINSPECTED_ASK_ANCHOR: AUCTION_HOUSE_CONFIG.UNINSPECTED_ASK_ANCHOR,
    UNINSPECTED_BASE_SPREAD: AUCTION_HOUSE_CONFIG.UNINSPECTED_BASE_SPREAD,
    APPRAISAL_UNCERTAINTY_MAX_BIAS: AUCTION_HOUSE_CONFIG.APPRAISAL_UNCERTAINTY_MAX_BIAS,
    APPRAISAL_DISPLAY_SPREAD: AUCTION_HOUSE_CONFIG.APPRAISAL_DISPLAY_SPREAD,
    MIN_INSPECTION_FEE: AUCTION_HOUSE_CONFIG.MIN_INSPECTION_FEE,
    OPPORTUNITY_ARCHETYPES: AUCTION_HOUSE_CONFIG.OPPORTUNITY_ARCHETYPES.map((a) => ({ ...a })),
    CATEGORIES: AUCTION_HOUSE_CONFIG.CATEGORIES.map((c) => ({ ...c })),
  };
}

function restoreConfig(snap) {
  Object.assign(AUCTION_HOUSE_CONFIG, {
    MARKET_REFRESH_COOLDOWN_MS: snap.MARKET_REFRESH_COOLDOWN_MS,
    EXPRESS_REFRESH_BASE_COST: snap.EXPRESS_REFRESH_BASE_COST,
    EXPRESS_REFRESH_COST_RATE: snap.EXPRESS_REFRESH_COST_RATE,
    UPGRADE_BASE_COST: snap.UPGRADE_BASE_COST,
    UPGRADE_COST_RATE: snap.UPGRADE_COST_RATE,
    INSTANT_SALE_FACTOR: snap.INSTANT_SALE_FACTOR,
    LISTED_SALE_BASE_FACTOR: snap.LISTED_SALE_BASE_FACTOR,
    LISTED_SALE_COMMISSION_RATE: snap.LISTED_SALE_COMMISSION_RATE,
    MARKET_REPUTATION_BONUS_PER_POINT: snap.MARKET_REPUTATION_BONUS_PER_POINT,
    LISTED_REPUTATION_BONUS_PER_POINT: snap.LISTED_REPUTATION_BONUS_PER_POINT,
    NEGOTIATION_COUNTER_STICKINESS: snap.NEGOTIATION_COUNTER_STICKINESS,
    UNINSPECTED_ASK_ANCHOR: snap.UNINSPECTED_ASK_ANCHOR,
    UNINSPECTED_BASE_SPREAD: snap.UNINSPECTED_BASE_SPREAD,
    APPRAISAL_UNCERTAINTY_MAX_BIAS: snap.APPRAISAL_UNCERTAINTY_MAX_BIAS,
    APPRAISAL_DISPLAY_SPREAD: snap.APPRAISAL_DISPLAY_SPREAD,
    MIN_INSPECTION_FEE: snap.MIN_INSPECTION_FEE,
  });
  AUCTION_HOUSE_CONFIG.OPPORTUNITY_ARCHETYPES = snap.OPPORTUNITY_ARCHETYPES.map((a) => ({ ...a }));
  snap.CATEGORIES.forEach((c, i) => {
    AUCTION_HOUSE_CONFIG.CATEGORIES[i].unlockLevel = c.unlockLevel;
    AUCTION_HOUSE_CONFIG.CATEGORIES[i].inspectionFeeRate = c.inspectionFeeRate;
    AUCTION_HOUSE_CONFIG.CATEGORIES[i].restoreCostRate = c.restoreCostRate;
    AUCTION_HOUSE_CONFIG.CATEGORIES[i].listingDurationMs = c.listingDurationMs;
  });
}

function simulateRun({
  seed,
  profile,
  durationMs,
  postOpenCash = '5000.00',
  startingLevel = 1,
  allowUpgrades = true,
  allowExpress = false,
  freezeRep = false,
  includePassive = true,
}) {
  const startingCash = addMoney(postOpenCash, AUCTION_HOUSE_CONFIG.OPENING_COST);
  let state = createInitialGameState(seed, BASE_MS);
  state = {
    ...state,
    profile: { ...state.profile, balance: startingCash },
  };

  let nowMs = BASE_MS;
  const endMs = BASE_MS + durationMs;

  const buyRes = buyBusiness(state, 'auction_house', 'Auction House', nowMs);
  if (!buyRes.ok) {
    throw new Error(`Failed to open auction house for seed ${seed}: ${buyRes.reason}`);
  }
  state = buyRes.state;
  const businessId = state.businesses.find((b) => b.sectorId === 'auction_house').id;

  if (startingLevel > 1) {
    state = {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId
          ? {
              ...b,
              level: startingLevel,
              auctionState: {
                ...b.auctionState,
                showroomLevel: startingLevel,
              },
            }
          : b,
      ),
    };
    const refreshed = refreshAuctionMarket(state, businessId, nowMs, true);
    if (refreshed.ok) state = refreshed.state;
    // Restore exact requested postOpenCash after level-boost refresh
    state = {
      ...state,
      profile: { ...state.profile, balance: postOpenCash },
    };
  }

  let inspectSpentTotal = 0;
  let restoreSpentTotal = 0;
  let purchaseSpentTotal = 0;
  let saleProceedsTotal = 0;
  let refreshSpentTotal = 0;
  let upgradeSpentTotal = 0;
  let passiveEarnedTotal = 0;
  let lossesCount = 0;
  let exc50Count = 0;
  let lotsSold = 0;
  let generatedCount = 6;
  let realizedNetSum = 0;
  const rois = [];
  const inspectedIds = new Set();

  // Learning beginner (A2): adapts strictly from observed loss outcomes (UI-visible).
  let a2LossCount = 0;
  let a2LearnedNoInstant = false;
  let a2LearnedInspect = false;
  let a2LearnedSelectiveRestore = false;

  function getBiz() {
    return state.businesses.find((b) => b.id === businessId);
  }

  function maybeFreezeRep() {
    if (!freezeRep) return;
    state = {
      ...state,
      businesses: state.businesses.map((b) =>
        b.id === businessId
          ? { ...b, reputation: 50, auctionState: { ...b.auctionState, reputation: 50 } }
          : b,
      ),
    };
  }

  function advanceTime(dtMs) {
    const prev = nowMs;
    nowMs = Math.min(endMs, nowMs + dtMs);
    if (includePassive && nowMs > prev) {
      const m = getAuctionHouseMetrics(getBiz().auctionState, nowMs);
      const passiveDelta = toDecimal(m.hourlyNetProfit).times((nowMs - prev) / 3_600_000);
      if (passiveDelta.gt(0)) {
        const dStr = toMoneyString(passiveDelta);
        passiveEarnedTotal += Number(dStr);
        state = {
          ...state,
          profile: { ...state.profile, balance: addMoney(state.profile.balance, dStr) },
        };
      }
    }
  }

  function recordSale(res, lotBefore) {
    if (!res.ok) return;
    const netNum = Number(res.netProfit);
    const totalCostNum = Number(
      addMoney(
        addMoney(lotBefore.purchasePrice, lotBefore.restorationSpent),
        lotBefore.inspectionSpent ?? ZERO_MONEY,
      ),
    );
    saleProceedsTotal += Number(res.salePrice);
    lotsSold += 1;
    realizedNetSum += netNum;
    if (netNum < 0) {
      lossesCount += 1;
      a2LossCount += 1;
      if (profile === 'A2') {
        if (a2LossCount >= 1) a2LearnedNoInstant = true;
        if (a2LossCount >= 2) a2LearnedInspect = true;
        if (a2LossCount >= 3) a2LearnedSelectiveRestore = true;
      }
    }
    if (totalCostNum > 0) {
      const roi = netNum / totalCostNum;
      rois.push(roi);
      if (roi >= 0.5) exc50Count += 1;
    }
  }

  let stepGuard = 0;
  while (nowMs < endMs && stepGuard < 10_000) {
    stepGuard += 1;
    let biz = getBiz();
    let auction = biz.auctionState;
    let metrics = getAuctionHouseMetrics(auction, nowMs);
    let acted = false;

    // 1. Claim matured listings
    for (const lot of [...auction.inventory]) {
      if (lot.status === 'listed' && lot.listingEndsAtMs && nowMs >= lot.listingEndsAtMs) {
        const res = claimAuctionListedLot(state, businessId, lot.id, nowMs);
        if (res.ok) {
          state = res.state;
          maybeFreezeRep();
          recordSale(res, lot);
          advanceTime(REALISTIC_TIMING.claim);
          acted = true;
          break;
        }
      }
    }
    if (acted) continue;

    // 2. Workshop lots (restore & list or quick-sell)
    biz = getBiz();
    auction = biz.auctionState;
    metrics = getAuctionHouseMetrics(auction, nowMs);
    for (const lot of [...auction.inventory]) {
      if (lot.status !== 'workshop') continue;

      if (profile === 'A' || (profile === 'A2' && !a2LearnedSelectiveRestore)) {
        const partToFix = lot.parts.find((p) => p.condition < 90);
        if (partToFix) {
          const cost = getPartRestorationCost(lot, partToFix);
          if (gteMoney(state.profile.balance, cost)) {
            const r = restoreAuctionPart(state, businessId, lot.id, partToFix.key, nowMs);
            if (r.ok) {
              state = r.state;
              restoreSpentTotal += Number(cost);
              advanceTime(REALISTIC_TIMING.restore);
              acted = true;
              break;
            }
          }
        }
      } else {
        const fixPart = lot.parts.find(
          (p) =>
            p.condition < 100 &&
            getPartRestorationImpactBand(lot, p, auction.reputation, 1) === 'high',
        );
        if (fixPart) {
          const cost = getPartRestorationCost(lot, fixPart);
          if (gteMoney(state.profile.balance, cost)) {
            const r = restoreAuctionPart(state, businessId, lot.id, fixPart.key, nowMs);
            if (r.ok) {
              state = r.state;
              restoreSpentTotal += Number(cost);
              advanceTime(REALISTIC_TIMING.restore);
              acted = true;
              break;
            }
          }
        }
      }

      const useInstant =
        profile === 'A' ||
        (profile === 'A2' && !a2LearnedNoInstant) ||
        (profile === 'B' && auction.inventory.length >= metrics.bayCapacity && lotsSold % 3 === 0);

      if (useInstant) {
        const s = sellAuctionLotInstant(state, businessId, lot.id, nowMs);
        if (s.ok) {
          state = s.state;
          maybeFreezeRep();
          recordSale(s, lot);
          advanceTime(REALISTIC_TIMING.instant);
          acted = true;
          break;
        }
      } else {
        const l = listAuctionLotForSale(state, businessId, lot.id, nowMs);
        if (l.ok) {
          state = l.state;
          advanceTime(REALISTIC_TIMING.list);
          acted = true;
          break;
        }
      }
    }
    if (acted) continue;

    // 3. Showroom upgrades (strictly with cash cushion)
    biz = getBiz();
    auction = biz.auctionState;
    metrics = getAuctionHouseMetrics(auction, nowMs);
    if (
      allowUpgrades &&
      (profile === 'C' || profile === 'D' || profile === 'E' || profile === 'B' || profile === 'C_NO_INSPECT') &&
      metrics.nextUpgradeCost &&
      toDecimal(state.profile.balance).gte(
        toDecimal(metrics.nextUpgradeCost).times(profile === 'B' ? '2.5' : '2.1'),
      )
    ) {
      const up = upgradeBusiness(state, businessId, nowMs);
      if (up.ok) {
        upgradeSpentTotal += Number(metrics.nextUpgradeCost);
        state = up.state;
        advanceTime(REALISTIC_TIMING.upgrade);
        continue;
      }
    }

    // 4. Inspect & buy from market (strictly UI-visible info for A, A2, B, C, D, C_NO_INSPECT)
    biz = getBiz();
    auction = biz.auctionState;
    metrics = getAuctionHouseMetrics(auction, nowMs);
    if (metrics.freeBays > 0) {
      for (let i = 0; i < auction.marketLots.length; i += 1) {
        const offer = auction.marketLots[i];
        if (offer.negotiationStatus === 'walked_away') continue;
        if (!gteMoney(state.profile.balance, toMoneyString(toDecimal(offer.askingPrice).times('0.85')))) {
          continue;
        }

        const wantsInspect =
          profile === 'C' ||
          profile === 'D' ||
          (profile === 'B' && i % 2 === 0) ||
          (profile === 'A2' && a2LearnedInspect);

        if (wantsInspect && !offer.inspected && !inspectedIds.has(offer.id)) {
          if (gteMoney(state.profile.balance, offer.inspectionCost)) {
            const ins = inspectAuctionOffer(state, businessId, offer.id, nowMs);
            if (ins.ok) {
              inspectedIds.add(offer.id);
              inspectSpentTotal += Number(offer.inspectionCost);
              state = ins.state;
              advanceTime(REALISTIC_TIMING.inspect);
              acted = true;
              break;
            }
          }
        }

        if (profile === 'A' || (profile === 'A2' && !a2LearnedInspect)) {
          if (gteMoney(state.profile.balance, offer.askingPrice)) {
            const buy = buyAuctionOfferDirect(state, businessId, offer.id, nowMs);
            if (buy.ok) {
              purchaseSpentTotal += Number(offer.askingPrice);
              state = buy.state;
              advanceTime(REALISTIC_TIMING.buy);
              acted = true;
              break;
            }
          }
        } else if (profile === 'C_NO_INSPECT' || profile === 'A2' || profile === 'B') {
          if (offer.inspected && getInspectedOfferVerdict(offer) === 'overpriced') continue;
          const factor = profile === 'C_NO_INSPECT' ? '0.88' : '0.90';
          const bid = toMoneyString(toDecimal(offer.askingPrice).times(factor));
          if (!gteMoney(state.profile.balance, bid)) continue;
          const bidRes = submitAuctionOfferBid(state, businessId, offer.id, bid, nowMs);
          if (bidRes.ok) {
            state = bidRes.state;
            advanceTime(REALISTIC_TIMING.negotiate);
            if (bidRes.outcome === 'accepted') {
              purchaseSpentTotal += Number(bid);
            } else if (
              bidRes.outcome === 'countered' &&
              bidRes.offer.counterPrice &&
              gteMoney(state.profile.balance, bidRes.offer.counterPrice)
            ) {
              const accept = buyAuctionOfferDirect(state, businessId, offer.id, nowMs);
              if (accept.ok) {
                purchaseSpentTotal += Number(bidRes.offer.counterPrice);
                state = accept.state;
                advanceTime(REALISTIC_TIMING.buy);
              }
            }
            acted = true;
            break;
          }
        } else if (profile === 'C' || profile === 'D') {
          if (!offer.inspected) continue;
          const verdict = getInspectedOfferVerdict(offer);
          if (verdict === 'overpriced') continue;
          // Strictly UI-visible midpoint from inspected estimatedMin/estimatedMax
          const uiMid = toDecimal(offer.estimatedMin)
            .plus(toDecimal(offer.estimatedMax))
            .dividedBy(2);
          if (profile === 'D' && verdict === 'fair' && toDecimal(offer.askingPrice).gt(uiMid)) {
            continue;
          }
          const factor = verdict === 'fair' ? '0.86' : profile === 'D' ? '0.84' : '0.87';
          const bid = toMoneyString(toDecimal(offer.askingPrice).times(factor));
          if (!gteMoney(state.profile.balance, bid)) continue;
          const bidRes = submitAuctionOfferBid(state, businessId, offer.id, bid, nowMs);
          if (bidRes.ok) {
            state = bidRes.state;
            advanceTime(REALISTIC_TIMING.negotiate);
            if (bidRes.outcome === 'accepted') {
              purchaseSpentTotal += Number(bid);
            } else if (bidRes.outcome === 'countered' && bidRes.offer.counterPrice) {
              const okCounter =
                verdict === 'good_value' ||
                toDecimal(bidRes.offer.counterPrice).lte(uiMid.times('0.94'));
              if (okCounter && gteMoney(state.profile.balance, bidRes.offer.counterPrice)) {
                const accept = buyAuctionOfferDirect(state, businessId, offer.id, nowMs);
                if (accept.ok) {
                  purchaseSpentTotal += Number(bidRes.offer.counterPrice);
                  state = accept.state;
                  advanceTime(REALISTIC_TIMING.buy);
                }
              }
            }
            acted = true;
            break;
          }
        } else if (profile === 'E') {
          // OMNISCIENT DIAGNOSTIC ONLY: reads true market value / net proceeds & exact minAcceptablePrice
          const breakdown = getLotAuctionListBreakdown(offer, auction.reputation, 1);
          const estNet = toDecimal(breakdown.netProceeds).minus(toDecimal(offer.askingPrice));
          if (estNet.lte(0)) continue;
          const bid = offer.minAcceptablePrice;
          if (!gteMoney(state.profile.balance, bid)) continue;
          const bidRes = submitAuctionOfferBid(state, businessId, offer.id, bid, nowMs);
          if (bidRes.ok) {
            if (bidRes.outcome === 'accepted') purchaseSpentTotal += Number(bid);
            state = bidRes.state;
            advanceTime(REALISTIC_TIMING.negotiate);
            acted = true;
            break;
          }
        }
      }
    }
    if (acted) continue;

    // 5. Free or express refresh
    biz = getBiz();
    auction = biz.auctionState;
    metrics = getAuctionHouseMetrics(auction, nowMs);
    if (metrics.freeBays > 0 && metrics.refreshCooldownRemainingMs === 0) {
      const ref = refreshAuctionMarket(state, businessId, nowMs, false);
      if (ref.ok) {
        state = ref.state;
        generatedCount += 6;
        advanceTime(REALISTIC_TIMING.refresh);
        continue;
      }
    }
    if (
      allowExpress &&
      metrics.freeBays > 0 &&
      metrics.refreshCooldownRemainingMs > 0 &&
      toDecimal(state.profile.balance).gte(toDecimal(metrics.expressRefreshCost).times('8'))
    ) {
      const ref = refreshAuctionMarket(state, businessId, nowMs, true);
      if (ref.ok) {
        refreshSpentTotal += Number(metrics.expressRefreshCost);
        state = ref.state;
        generatedCount += 6;
        advanceTime(REALISTIC_TIMING.refresh);
        continue;
      }
    }

    let nextWake = endMs;
    if (metrics.freeBays > 0 && metrics.refreshCooldownRemainingMs > 0) {
      nextWake = Math.min(nextWake, nowMs + metrics.refreshCooldownRemainingMs);
    }
    for (const lot of auction.inventory) {
      if (lot.status === 'listed' && lot.listingEndsAtMs && lot.listingEndsAtMs > nowMs) {
        nextWake = Math.min(nextWake, lot.listingEndsAtMs);
      }
    }
    if (nextWake <= nowMs) nextWake = Math.min(endMs, nowMs + 5000);
    advanceTime(nextWake - nowMs);
  }

  const finalBiz = getBiz();
  const unsoldVal = finalBiz.auctionState.inventory.reduce(
    (sum, lot) => sum + Number(computeLotMarketValue(lot, finalBiz.auctionState.reputation, 1)),
    0,
  );
  return {
    realizedProfit: realizedNetSum,
    endingCash: Number(state.profile.balance),
    endingNetWorth: Number(getNetWorth(state)),
    showroomLevel: finalBiz.auctionState.showroomLevel,
    lotsSold,
    lossesCount,
    exc50Count,
    generatedCount,
    inspectSpentTotal,
    restoreSpentTotal,
    purchaseSpentTotal,
    saleProceedsTotal,
    refreshSpentTotal,
    upgradeSpentTotal,
    passiveEarnedTotal,
    unsoldVal,
    medRoiPct: rois.length ? percentile(rois, 0.5) * 100 : 0,
  };
}

function summarize(rows) {
  const totLots = rows.reduce((a, r) => a + r.lotsSold, 0);
  const totLosses = rows.reduce((a, r) => a + r.lossesCount, 0);
  const totExc = rows.reduce((a, r) => a + r.exc50Count, 0);
  const totGen = rows.reduce((a, r) => a + r.generatedCount, 0);
  return {
    seeds: rows.length,
    medProf: percentile(rows.map((r) => r.realizedProfit), 0.5),
    p10: percentile(rows.map((r) => r.realizedProfit), 0.1),
    p90: percentile(rows.map((r) => r.realizedProfit), 0.9),
    medCash: percentile(rows.map((r) => r.endingCash), 0.5),
    medNW: percentile(rows.map((r) => r.endingNetWorth), 0.5),
    medLv: Math.round(percentile(rows.map((r) => r.showroomLevel), 0.5)),
    avgLots: totLots / rows.length,
    lossPct: totLots > 0 ? (totLosses / totLots) * 100 : 0,
    exc50SoldPct: totLots > 0 ? (totExc / totLots) * 100 : 0,
    exc50GenPct: totGen > 0 ? (totExc / totGen) * 100 : 0,
    medRoiPct: percentile(rows.map((r) => r.medRoiPct), 0.5),
    medIns: percentile(rows.map((r) => r.inspectSpentTotal), 0.5),
    medUpg: percentile(rows.map((r) => r.upgradeSpentTotal), 0.5),
    medRest: percentile(rows.map((r) => r.restoreSpentTotal), 0.5),
    medPurch: percentile(rows.map((r) => r.purchaseSpentTotal), 0.5),
    medSales: percentile(rows.map((r) => r.saleProceedsTotal), 0.5),
    medPassive: percentile(rows.map((r) => r.passiveEarnedTotal), 0.5),
    medUnsold: percentile(rows.map((r) => r.unsoldVal), 0.5),
  };
}

function runCohort(label, opts, startSeed = 5001, seeds = 100) {
  const rows = [];
  for (let s = startSeed; s < startSeed + seeds; s += 1) {
    rows.push(simulateRun({ ...opts, seed: s }));
  }
  const st = summarize(rows);
  console.log(
    `${label.padEnd(28)} | prof ${fmtUsd(st.medProf).padStart(8)} | cash ${fmtUsd(st.medCash).padStart(8)} | NW ${fmtUsd(st.medNW).padStart(8)} | Lv ${String(st.medLv).padStart(2)} | lots ${st.avgLots.toFixed(1).padStart(5)} | loss ${st.lossPct.toFixed(1).padStart(4)}% | exc50/s ${st.exc50SoldPct.toFixed(1).padStart(4)}% | exc50/g ${st.exc50GenPct.toFixed(1).padStart(4)}% | ROI ${st.medRoiPct.toFixed(1).padStart(5)}%`,
  );
  return st;
}

function main() {
  console.log('=== CAPITAL BOSS — AUCTION HOUSE VALIDATION HARNESS (REAL ENGINE, INDEPENDENT SEEDS 5001..5100) ===\n');

  console.log('--- 1. Player Profiles ($20K start -> $5K post-open cash, 30 active min, realistic mobile timing) ---');
  const aStats = runCohort('A  (Blind beginner, 30m)', { profile: 'A', durationMs: 30 * 60_000 });
  const a2Stats = runCohort('A2 (Learning beginner, 30m)', { profile: 'A2', durationMs: 30 * 60_000 });
  runCohort('B  (Casual, 30m)', { profile: 'B', durationMs: 30 * 60_000 });
  runCohort('C  (Experienced, 30m)', { profile: 'C', durationMs: 30 * 60_000 });
  runCohort('D  (Optimizer, 30m)', { profile: 'D', durationMs: 30 * 60_000 });
  console.log('  [Diagnostic upper bound — reads hidden engine state, NOT a normal player]:');
  runCohort('E  (Omniscient diag, 30m)', { profile: 'E', durationMs: 30 * 60_000 });

  console.log('\n--- 2. Cash-Flow Breakdown: Blind Beginner (A) vs Learning Beginner (A2) ---');
  console.log(`A : purch ${fmtUsd(aStats.medPurch)} | restore ${fmtUsd(aStats.medRest)} | ins ${fmtUsd(aStats.medIns)} | sales ${fmtUsd(aStats.medSales)} | passive ${fmtUsd(aStats.medPassive)} | unsold ${fmtUsd(aStats.medUnsold)} | cash ${fmtUsd(aStats.medCash)} | NW ${fmtUsd(aStats.medNW)}`);
  console.log(`A2: purch ${fmtUsd(a2Stats.medPurch)} | restore ${fmtUsd(a2Stats.medRest)} | ins ${fmtUsd(a2Stats.medIns)} | sales ${fmtUsd(a2Stats.medSales)} | passive ${fmtUsd(a2Stats.medPassive)} | unsold ${fmtUsd(a2Stats.medUnsold)} | cash ${fmtUsd(a2Stats.medCash)} | NW ${fmtUsd(a2Stats.medNW)}`);

  console.log('\n--- 3. Horizons (Profile C, $5K post-open cash) ---');
  for (const mins of [5, 15, 30, 60, 120]) {
    runCohort(`Profile C (${mins}m)`, { profile: 'C', durationMs: mins * 60_000 });
  }

  console.log('\n--- 4. Starting Tiers (Profile C, 30 active min, distinct post-open cash) ---');
  runCohort('Lv1 ($5K post-open)', { profile: 'C', postOpenCash: '5000.00', startingLevel: 1, durationMs: 30 * 60_000 });
  runCohort('Lv3 ($150K post-open)', { profile: 'C', postOpenCash: '150000.00', startingLevel: 3, durationMs: 30 * 60_000 });
  runCohort('Lv5 ($1.5M post-open)', { profile: 'C', postOpenCash: '1500000.00', startingLevel: 5, durationMs: 30 * 60_000 });

  console.log('\n--- 5. Inspection A/B Test (Profile C, $5K post-open, 30m, 100 independent seeds) ---');
  const withIns = runCohort('WITH Inspection', { profile: 'C', durationMs: 30 * 60_000 });
  const noIns = runCohort('WITHOUT Inspection', { profile: 'C_NO_INSPECT', durationMs: 30 * 60_000 });
  console.log(`Delta (WITH - WITHOUT): medProf ${fmtUsd(withIns.medProf - noIns.medProf)} | lossRate ${(withIns.lossPct - noIns.lossPct).toFixed(1)}pp`);

  console.log('\n--- 6. Compounding Isolation (Profile C, 60m & 120m, 60 seeds) ---');
  for (const mins of [60, 120]) {
    runCohort(`C ${mins}m FULL`, { profile: 'C', durationMs: mins * 60_000 }, 5001, 60);
    runCohort(`C ${mins}m Upgrades OFF`, { profile: 'C', durationMs: mins * 60_000, allowUpgrades: false }, 5001, 60);
    runCohort(`C ${mins}m Express ON`, { profile: 'C', durationMs: mins * 60_000, allowExpress: true }, 5001, 60);
    runCohort(`C ${mins}m Rep Frozen=50`, { profile: 'C', durationMs: mins * 60_000, freezeRep: true }, 5001, 60);
  }

  console.log('\n--- 7. Apples-to-Apples Comparison: Pre-D3 Baseline vs Initial D3 vs Refined D3.2 (60 seeds, realistic timing) ---');
  const d32Snap = snapshotConfig();
  try {
    // Refined D3.2 (live config)
    runCohort('D3.2 Refined (C, 30m)', { profile: 'C', durationMs: 30 * 60_000 }, 5001, 60);
    runCohort('D3.2 Refined (C, 60m)', { profile: 'C', durationMs: 60 * 60_000 }, 5001, 60);

    // Initial D3
    AUCTION_HOUSE_CONFIG.LISTED_SALE_BASE_FACTOR = '1.08';
    AUCTION_HOUSE_CONFIG.UPGRADE_COST_RATE = '2.20';
    AUCTION_HOUSE_CONFIG.MARKET_REPUTATION_BONUS_PER_POINT = 0.0008;
    AUCTION_HOUSE_CONFIG.LISTED_REPUTATION_BONUS_PER_POINT = 0.0005;
    AUCTION_HOUSE_CONFIG.APPRAISAL_UNCERTAINTY_MAX_BIAS = 0;
    AUCTION_HOUSE_CONFIG.APPRAISAL_DISPLAY_SPREAD = 0.04;
    AUCTION_HOUSE_CONFIG.CATEGORIES[3].unlockLevel = 3;
    AUCTION_HOUSE_CONFIG.CATEGORIES[4].unlockLevel = 4;
    AUCTION_HOUSE_CONFIG.CATEGORIES[5].unlockLevel = 5;
    runCohort('D3 Initial   (C, 30m)', { profile: 'C', durationMs: 30 * 60_000 }, 5001, 60);
    runCohort('D3 Initial   (C, 60m)', { profile: 'C', durationMs: 60 * 60_000 }, 5001, 60);

    // Pre-D3 Baseline approximation under identical realistic mobile timings
    AUCTION_HOUSE_CONFIG.MARKET_REFRESH_COOLDOWN_MS = 30_000;
    AUCTION_HOUSE_CONFIG.EXPRESS_REFRESH_BASE_COST = '750.00';
    AUCTION_HOUSE_CONFIG.EXPRESS_REFRESH_COST_RATE = '1.45';
    AUCTION_HOUSE_CONFIG.UPGRADE_BASE_COST = '14000.00';
    AUCTION_HOUSE_CONFIG.UPGRADE_COST_RATE = '1.95';
    AUCTION_HOUSE_CONFIG.INSTANT_SALE_FACTOR = '0.86';
    AUCTION_HOUSE_CONFIG.LISTED_SALE_BASE_FACTOR = '1.04';
    AUCTION_HOUSE_CONFIG.LISTED_SALE_COMMISSION_RATE = '0.00';
    AUCTION_HOUSE_CONFIG.MARKET_REPUTATION_BONUS_PER_POINT = 0.0012;
    AUCTION_HOUSE_CONFIG.LISTED_REPUTATION_BONUS_PER_POINT = 0.0008;
    AUCTION_HOUSE_CONFIG.NEGOTIATION_COUNTER_STICKINESS = '0.50';
    AUCTION_HOUSE_CONFIG.APPRAISAL_UNCERTAINTY_MAX_BIAS = 0;
    AUCTION_HOUSE_CONFIG.APPRAISAL_DISPLAY_SPREAD = 0.04;
    AUCTION_HOUSE_CONFIG.OPPORTUNITY_ARCHETYPES = [
      { id: 'fair_tight', weight: 1, askRatioMin: 0.68, askRatioMax: 0.94, reserveRatioMin: 0.72, reserveRatioMax: 0.88, walkawayRatioMin: 0.58, walkawayRatioMax: 0.58 },
    ];
    const oldRestore = [0.34, 0.35, 0.37, 0.36, 0.38, 0.40];
    const oldDur = [45_000, 60_000, 90_000, 120_000, 150_000, 180_000];
    const oldIns = [0.045, 0.045, 0.04, 0.038, 0.035, 0.032];
    AUCTION_HOUSE_CONFIG.CATEGORIES.forEach((c, i) => {
      c.restoreCostRate = oldRestore[i];
      c.listingDurationMs = oldDur[i];
      c.inspectionFeeRate = oldIns[i];
    });
    runCohort('Pre-D3 Base  (C, 30m)', { profile: 'C', durationMs: 30 * 60_000 }, 5001, 60);
    runCohort('Pre-D3 Base  (C, 60m)', { profile: 'C', durationMs: 60 * 60_000 }, 5001, 60);
  } finally {
    restoreConfig(d32Snap);
  }
}

main();
