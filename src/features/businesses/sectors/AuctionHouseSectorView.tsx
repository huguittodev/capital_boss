import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Flame,
  Gavel,
  Handshake,
  Info,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Wrench,
  X,
} from '@/components/icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  AUCTION_HOUSE_CONFIG,
  findAuctionCategorySpec,
} from '@/config/auctionHouse';
import {
  ZERO_MONEY,
  addMoney,
  computeLotConditionScore,
  computeLotMarketValue,
  getAuctionHouseMetrics,
  getAuctionLevelBenefits,
  getBusinessEcosystemModifiers,
  getInspectedOfferVerdict,
  getLotAuctionListBreakdown,
  getLotInstantSellPrice,
  getPartRestorationCost,
  getPartRestorationImpactBand,
  gtMoney,
  gteMoney,
  isNegative,
  subMoney,
  toDecimal,
  toMoneyString,
  type AuctionAppraisalVerdict,
  type AuctionLotOffer,
} from '@/engine';
import { useGameStore, type AuctionSaleFeedbackResult } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

type AuctionTab = 'market' | 'workshop' | 'gallery';
const AUCTION_TABS: readonly AuctionTab[] = ['market', 'workshop', 'gallery'];

export function AuctionHouseSectorView({
  business,
  balance,
  nowMs,
  accentColor,
  upgradeCost,
  expectedGrowth,
  canUpgrade,
  showPositiveGrowth,
  onUpgrade,
}: SectorDetailViewProps) {
  const { t, i18n } = useTranslation();
  const ecosystemLinks = useGameStore((s) => s.gameState.ecosystemLinks);
  const refreshAuctionMarket = useGameStore((s) => s.refreshAuctionMarket);
  const inspectAuctionOffer = useGameStore((s) => s.inspectAuctionOffer);
  const buyAuctionOfferDirect = useGameStore((s) => s.buyAuctionOfferDirect);
  const submitAuctionOfferBid = useGameStore((s) => s.submitAuctionOfferBid);
  const restoreAuctionPart = useGameStore((s) => s.restoreAuctionPart);
  const sellAuctionLotInstantDetailed = useGameStore((s) => s.sellAuctionLotInstantDetailed);
  const listAuctionLotForSale = useGameStore((s) => s.listAuctionLotForSale);
  const claimAuctionListedLotDetailed = useGameStore((s) => s.claimAuctionListedLotDetailed);
  const collectAuctionLotToGallery = useGameStore((s) => s.collectAuctionLotToGallery);
  const configureAuctionAutoSeller = useGameStore((s) => s.configureAuctionAutoSeller);

  const [tab, setTab] = useState<AuctionTab>('market');
  const [showGalleryInfo, setShowGalleryInfo] = useState(false);
  const [showLevelBenefits, setShowLevelBenefits] = useState(true);
  const [negotiatingOfferId, setNegotiatingOfferId] = useState<string | null>(null);
  const [customBidInput, setCustomBidInput] = useState('');
  const [negotiationOutcome, setNegotiationOutcome] = useState<
    'accepted' | 'countered' | 'walked_away' | 'error' | null
  >(null);
  const [lastSaleResult, setLastSaleResult] = useState<
    Extract<AuctionSaleFeedbackResult, { readonly ok: true }> | null
  >(null);
  const [beginnerTipDismissed, setBeginnerTipDismissed] = useState(false);
  const actionBusyRef = useRef(false);

  const runGuarded = (fn: () => void) => {
    if (actionBusyRef.current) return;
    actionBusyRef.current = true;
    try {
      fn();
    } finally {
      Promise.resolve().then(() => {
        actionBusyRef.current = false;
      });
    }
  };

  const auction = business.auctionState;
  if (!auction) return null;

  const metrics = getAuctionHouseMetrics(auction, nowMs);
  const ecoMods = getBusinessEcosystemModifiers(business.id, business.sectorId, ecosystemLinks);
  const ecoSaleMult = ecoMods.auctionHouseSaleMult;
  const levelBenefits = getAuctionLevelBenefits(
    auction.showroomLevel,
    auction.reputation,
    ecoSaleMult,
  );
  const baysFull = metrics.freeBays <= 0;

  const activeOffer: AuctionLotOffer | null = negotiatingOfferId
    ? auction.marketLots.find((o) => o.id === negotiatingOfferId) ?? null
    : null;

  const openNegotiationModal = (offer: AuctionLotOffer) => {
    const anchor =
      offer.negotiationStatus === 'countered' && offer.counterPrice
        ? offer.counterPrice
        : offer.askingPrice;
    const defaultBid = toMoneyString(toDecimal(anchor).times('0.85'));
    setCustomBidInput(defaultBid);
    setNegotiationOutcome(null);
    setNegotiatingOfferId(offer.id);
  };

  const handleSubmitBid = (offerId: string, bidPrice: string) => {
    runGuarded(() => {
      const outcome = submitAuctionOfferBid(business.id, offerId, bidPrice);
      setNegotiationOutcome(outcome ?? 'error');
      if (outcome === 'accepted') {
        setNegotiatingOfferId(null);
        setTab('workshop');
      }
    });
  };

  const getVerdictMeta = (verdict: AuctionAppraisalVerdict) => {
    switch (verdict) {
      case 'hidden_gem':
        return {
          labelKey: 'businesses.detail.auction.verdictHiddenGem',
          bg: colors.prestigeSubtle,
          border: colors.prestigeBorder,
          text: colors.prestige,
        };
      case 'good_value':
        return {
          labelKey: 'businesses.detail.auction.verdictGoodValue',
          bg: colors.emeraldSoft,
          border: colors.successBorder,
          text: colors.emeraldDark,
        };
      case 'fair':
        return {
          labelKey: 'businesses.detail.auction.verdictFair',
          bg: colors.surfaceInteractive,
          border: colors.borderStrong,
          text: colors.textSecondary,
        };
      case 'overpriced':
        return {
          labelKey: 'businesses.detail.auction.verdictOverpriced',
          bg: colors.dangerSoft,
          border: colors.dangerBorder,
          text: colors.danger,
        };
    }
  };

  const parsedCustomBid = (() => {
    const sanitized = customBidInput.replace(/[^0-9.]/g, '').trim();
    if (!sanitized || sanitized === '.') return null;
    try {
      const dec = toDecimal(sanitized);
      if (!dec.isFinite() || dec.lte(0)) return null;
      return toMoneyString(dec);
    } catch {
      return null;
    }
  })();

  const profitNegative = isNegative(auction.totalRealizedProfit);

  return (
    <>
      {/* 3-Tab Executive Bar */}
      <View style={styles.sectorTabBar}>
        {AUCTION_TABS.map((tId) => {
          const active = tab === tId;
          const label =
            tId === 'market'
              ? t('businesses.detail.auction.tabMarket', { count: auction.marketLots.length })
              : tId === 'workshop'
                ? t('businesses.detail.auction.tabWorkshop', { count: auction.inventory.length })
                : t('businesses.detail.auction.tabGallery', { count: auction.collectedCount });

          return (
            <Pressable
              key={tId}
              onPress={() => setTab(tId)}
              style={[
                styles.sectorTabPill,
                active && { backgroundColor: accentColor },
              ]}
            >
              <Text
                style={[styles.sectorTabText, active && { color: '#FFFFFF' }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Shared Compact KPI Strip */}
      <View style={styles.elevatedCard}>
        <View style={styles.statsStrip}>
          <View style={styles.statCell}>
            <Text style={styles.statLabel} numberOfLines={2}>
              {t('businesses.detail.auction.baysLabel')}
            </Text>
            <Text
              style={[styles.statValue, baysFull && styles.dangerText]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {metrics.usedBays} / {metrics.bayCapacity}
            </Text>
          </View>
          <View style={styles.statCell}>
            <Text style={styles.statLabel} numberOfLines={2}>
              {t('businesses.detail.auction.reputationLabel')}
            </Text>
            <Text
              style={styles.statValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {auction.reputation}/100
            </Text>
          </View>
          <View style={styles.statCell}>
            <Text style={styles.statLabel} numberOfLines={2}>
              {t('businesses.detail.auction.profitLabel')}
            </Text>
            <Text
              style={[styles.statValue, profitNegative ? styles.dangerText : styles.emeraldText]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {profitNegative ? '' : '+'}
              {formatMoney(auction.totalRealizedProfit, i18n.language, { compact: true })}
            </Text>
          </View>
        </View>
      </View>

      {/* Last Sale Result Card */}
      {lastSaleResult ? (() => {
        const lastSaleLoss = isNegative(lastSaleResult.netProfit);
        return (
        <View style={[localStyles.lastSaleCard, lastSaleLoss && localStyles.lastSaleCardLoss]}>
          <View style={styles.rowBetween}>
            <View style={styles.headerTitleRow}>
              <CheckCircle2
                size={16}
                color={lastSaleLoss ? colors.danger : colors.emeraldDark}
              />
              <Text
                style={[localStyles.lastSaleTitle, lastSaleLoss && styles.dangerText]}
              >
                {t('businesses.detail.auction.lastSaleTitle')} •{' '}
                {t(
                  lastSaleResult.mode === 'listed'
                    ? 'businesses.detail.auction.lastSaleListedTag'
                    : 'businesses.detail.auction.lastSaleInstantTag',
                )}
              </Text>
            </View>
            <Pressable onPress={() => setLastSaleResult(null)} hitSlop={8}>
              <X size={16} color={colors.textSecondary} />
            </Pressable>
          </View>
          <Text style={styles.subTitle}>{t(lastSaleResult.nameKey)}</Text>
          <View style={localStyles.lastSaleRows}>
            <View style={styles.rowBetween}>
              <Text style={styles.mutedText}>{t('businesses.detail.auction.lastSalePurchase')}</Text>
              <Text style={localStyles.lastSaleVal}>
                -{formatMoney(lastSaleResult.purchasePrice, i18n.language, { compact: false })}
              </Text>
            </View>
            {gtMoney(lastSaleResult.inspectionCost, ZERO_MONEY) ? (
              <View style={styles.rowBetween}>
                <Text style={styles.mutedText}>
                  {t('businesses.detail.auction.lastSaleInspection')}
                </Text>
                <Text style={localStyles.lastSaleVal}>
                  -{formatMoney(lastSaleResult.inspectionCost, i18n.language, { compact: false })}
                </Text>
              </View>
            ) : null}
            {gtMoney(lastSaleResult.restorationSpent, ZERO_MONEY) ? (
              <View style={styles.rowBetween}>
                <Text style={styles.mutedText}>
                  {t('businesses.detail.auction.lastSaleRestoration')}
                </Text>
                <Text style={localStyles.lastSaleVal}>
                  -{formatMoney(lastSaleResult.restorationSpent, i18n.language, { compact: false })}
                </Text>
              </View>
            ) : null}
            <View style={styles.rowBetween}>
              <Text style={styles.mutedText}>{t('businesses.detail.auction.lastSaleGross')}</Text>
              <Text style={localStyles.lastSaleVal}>
                {formatMoney(lastSaleResult.grossSalePrice, i18n.language, { compact: false })}
              </Text>
            </View>
            {gtMoney(lastSaleResult.commissionFee, ZERO_MONEY) ? (
              <View style={styles.rowBetween}>
                <Text style={styles.mutedText}>{t('businesses.detail.auction.lastSaleFee')}</Text>
                <Text style={[localStyles.lastSaleVal, styles.dangerText]}>
                  -{formatMoney(lastSaleResult.commissionFee, i18n.language, { compact: false })}
                </Text>
              </View>
            ) : null}
            <View
              style={[
                styles.rowBetween,
                localStyles.lastSaleDivider,
                lastSaleLoss && localStyles.lastSaleDividerLoss,
              ]}
            >
              <Text style={localStyles.lastSaleNetLabel}>
                {t('businesses.detail.auction.lastSaleProceeds')}
              </Text>
              <Text style={localStyles.lastSaleVal}>
                {formatMoney(lastSaleResult.salePrice, i18n.language, { compact: false })}
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={localStyles.lastSaleNetLabel}>
                {t('businesses.detail.auction.lastSaleNetProfit')}
              </Text>
              <Text
                style={[
                  localStyles.lastSaleNetVal,
                  lastSaleLoss ? styles.dangerText : styles.emeraldText,
                ]}
              >
                {lastSaleLoss ? '' : '+'}
                {formatMoney(lastSaleResult.netProfit, i18n.language, { compact: false })}
              </Text>
            </View>
          </View>
        </View>
        );
      })() : null}

      {/* TAB 1: MARKET OFFERS */}
      {tab === 'market' ? (
        <>
          {auction.lotsSold < 3 && !beginnerTipDismissed ? (
            <View style={styles.infoTipBox}>
              <Info size={14} color={colors.primaryAccent} />
              <Text style={[styles.infoTipText, styles.flexTitle]}>
                {t('businesses.detail.auction.beginnerMarketTip')}
              </Text>
              <Pressable onPress={() => setBeginnerTipDismissed(true)} hitSlop={8}>
                <X size={14} color={colors.textSecondary} />
              </Pressable>
            </View>
          ) : null}

          {auction.marketLots.map((offer) => {
            const catSpec = findAuctionCategorySpec(offer.category);
            const effectivePrice =
              offer.negotiationStatus === 'countered' && offer.counterPrice
                ? offer.counterPrice
                : offer.askingPrice;
            const canAffordBuy = !baysFull && gteMoney(balance, effectivePrice);
            const canAffordInspect = !offer.inspected && gteMoney(balance, offer.inspectionCost);
            const walkedAway = offer.negotiationStatus === 'walked_away';
            const verdict = offer.inspected
              ? getInspectedOfferVerdict(offer, auction.reputation, ecoSaleMult)
              : null;
            const verdictMeta = verdict ? getVerdictMeta(verdict) : null;

            return (
              <View key={offer.id} style={styles.elevatedCard}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.subTitle, styles.flexTitle]}>{t(offer.nameKey)}</Text>
                  <View style={[localStyles.rarityBadge, { borderColor: catSpec.accentColor }]}>
                    <Text style={[localStyles.rarityText, { color: catSpec.accentColor }]}>
                      {t(`businesses.detail.auctionRarities.${offer.rarity}`)}
                    </Text>
                  </View>
                </View>

                <View style={styles.actionWrapRow}>
                  <View style={styles.phaseBadge}>
                    <Text style={styles.phaseBadgeText}>{t(catSpec.nameKey)}</Text>
                  </View>
                  <View
                    style={[
                      localStyles.demandPill,
                      offer.demandLevel === 'hot'
                        ? localStyles.demandHot
                        : offer.demandLevel === 'low'
                          ? localStyles.demandLow
                          : localStyles.demandNormal,
                    ]}
                  >
                    {offer.demandLevel === 'hot' ? <Flame size={12} color={colors.warning} /> : null}
                    <Text
                      style={[
                        localStyles.demandText,
                        offer.demandLevel === 'hot' && { color: colors.warning },
                        offer.demandLevel === 'low' && { color: colors.textMuted },
                      ]}
                    >
                      {t(`businesses.detail.auctionDemand.${offer.demandLevel}`)}
                    </Text>
                  </View>
                  {offer.canCollect ? (
                    <View style={styles.reqChipOk}>
                      <Text style={styles.reqChipOkText}>
                        {t('businesses.detail.auction.collectibleTag')}
                      </Text>
                    </View>
                  ) : null}
                  {verdictMeta ? (
                    <View
                      style={[
                        localStyles.verdictBadge,
                        { backgroundColor: verdictMeta.bg, borderColor: verdictMeta.border },
                      ]}
                    >
                      <Text style={[localStyles.verdictText, { color: verdictMeta.text }]}>
                        {t(verdictMeta.labelKey)}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.infoTipBox}>
                  <Info size={14} color={colors.primaryAccent} />
                  <Text style={styles.infoTipText}>
                    {t(`businesses.detail.auctionClues.${offer.clueId}`)}
                  </Text>
                </View>

                <Text style={localStyles.appraisalText}>
                  {t(
                    offer.inspected
                      ? 'businesses.detail.auction.inspectedValue'
                      : 'businesses.detail.auction.estimateRange',
                    {
                      min: formatMoney(offer.estimatedMin, i18n.language, { compact: true }),
                      max: formatMoney(offer.estimatedMax, i18n.language, { compact: true }),
                    },
                  )}
                </Text>

                {offer.inspected ? (
                  <View style={styles.actionWrapRow}>
                    {offer.parts.map((p) => (
                      <View key={p.key} style={localStyles.partMiniChip}>
                        <Text style={localStyles.partMiniText}>
                          {t(`businesses.detail.auctionParts.${p.key}`)}: {p.condition}%
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                <View style={styles.rowBetween}>
                  <Text style={[styles.mutedText, styles.flexTitle]} numberOfLines={2}>
                    {offer.negotiationStatus === 'countered' && offer.counterPrice
                      ? t('businesses.detail.auction.counterLabel')
                      : t('businesses.detail.auction.askingLabel')}
                  </Text>
                  <Text
                    style={[styles.badgeValue, localStyles.priceValueRight, { color: accentColor }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.68}
                  >
                    {formatMoney(effectivePrice, i18n.language, {
                      compact: toDecimal(effectivePrice).abs().gte('1000000000000'),
                    })}
                  </Text>
                </View>

                {walkedAway ? (
                  <View style={styles.reqChipMiss}>
                    <Text style={styles.reqChipMissText}>
                      {t('businesses.detail.auction.walkedAwayTag')}
                    </Text>
                  </View>
                ) : (
                  <View style={localStyles.offerActionsStack}>
                    <View style={localStyles.offerSecondaryRow}>
                      {!offer.inspected ? (
                        <Pressable
                          disabled={!canAffordInspect}
                          onPress={() => runGuarded(() => inspectAuctionOffer(business.id, offer.id))}
                          style={[
                            localStyles.secondaryActionBtn,
                            localStyles.equalRowAction,
                            !canAffordInspect && styles.disabledBtn,
                          ]}
                        >
                          <Search size={14} color={colors.primaryAccent} />
                          <Text
                            style={localStyles.secondaryActionText}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.78}
                          >
                            {t('businesses.detail.auction.inspectBtn', {
                              cost: formatMoney(offer.inspectionCost, i18n.language, {
                                compact: true,
                              }),
                            })}
                          </Text>
                        </Pressable>
                      ) : (
                        <View style={[localStyles.inspectedStatusBadge, localStyles.equalRowAction]}>
                          <CheckCircle2 size={14} color={colors.emeraldDark} />
                          <Text
                            style={localStyles.inspectedStatusText}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.82}
                          >
                            {t('businesses.detail.auction.inspectedTag')}
                          </Text>
                        </View>
                      )}

                      <Pressable
                        disabled={baysFull}
                        onPress={() => openNegotiationModal(offer)}
                        style={[
                          localStyles.secondaryActionBtn,
                          localStyles.equalRowAction,
                          baysFull && styles.disabledBtn,
                        ]}
                      >
                        <Handshake size={14} color={colors.primaryAccent} />
                        <Text
                          style={localStyles.secondaryActionText}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.78}
                        >
                          {t('businesses.detail.auction.negotiateBtn')}
                        </Text>
                      </Pressable>
                    </View>

                    <Pressable
                      disabled={!canAffordBuy}
                      onPress={() =>
                        runGuarded(() => {
                          if (buyAuctionOfferDirect(business.id, offer.id)) {
                            setTab('workshop');
                          }
                        })
                      }
                      style={[
                        localStyles.primaryActionBtn,
                        localStyles.fullWidthActionBtn,
                        { backgroundColor: accentColor },
                        !canAffordBuy && styles.disabledBtn,
                      ]}
                    >
                      <Gavel size={15} color="#FFFFFF" />
                      <Text
                        style={localStyles.primaryActionText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {t('businesses.detail.auction.buyDirectBtn', {
                          price: formatMoney(effectivePrice, i18n.language, { compact: true }),
                        })}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })}

          <Pressable
            disabled={
              metrics.refreshCooldownRemainingMs > 0 &&
              !gteMoney(balance, metrics.expressRefreshCost)
            }
            onPress={() =>
              refreshAuctionMarket(business.id, metrics.refreshCooldownRemainingMs > 0)
            }
            style={[
              styles.claimBtn,
              {
                backgroundColor:
                  metrics.refreshCooldownRemainingMs === 0 ? colors.primary : accentColor,
              },
              metrics.refreshCooldownRemainingMs > 0 &&
                !gteMoney(balance, metrics.expressRefreshCost) &&
                styles.disabledBtn,
            ]}
          >
            <RefreshCw size={16} color="#FFFFFF" />
            <Text style={styles.claimBtnText}>
              {metrics.refreshCooldownRemainingMs === 0
                ? t('businesses.detail.auction.refreshFreeBtn')
                : t('businesses.detail.auction.refreshCooldownBtn', {
                    cost: formatMoney(metrics.expressRefreshCost, i18n.language, {
                      compact: true,
                    }),
                    duration: formatDuration(metrics.refreshCooldownRemainingMs, i18n.language),
                  })}
            </Text>
          </Pressable>
        </>
      ) : null}

      {/* TAB 2: WORKSHOP & SELECTIVE RESTORATION */}
      {tab === 'workshop' ? (
        <>
          {/* Auto-Seller Control Card */}
          <View style={styles.elevatedCard}>
            <View style={styles.rowBetween}>
              <View style={styles.headerTitleRow}>
                <Sparkles size={18} color={accentColor} />
                <Text style={[styles.cardTitle, styles.flexTitle]}>
                  {t('businesses.detail.auction.autoSellerTitle')}
                </Text>
              </View>
              {auction.showroomLevel >= AUCTION_HOUSE_CONFIG.AUTO_SELLER_UNLOCK_LEVEL ? (
                <Pressable
                  onPress={() =>
                    configureAuctionAutoSeller(
                      business.id,
                      !auction.autoSellerEnabled,
                      auction.autoSellerMinMarginPct,
                    )
                  }
                  style={[
                    localStyles.togglePill,
                    auction.autoSellerEnabled
                      ? { backgroundColor: colors.success }
                      : { backgroundColor: colors.surfaceInteractive },
                  ]}
                >
                  <Text style={localStyles.togglePillText}>
                    {t(
                      auction.autoSellerEnabled
                        ? 'businesses.detail.auction.autoSellerOn'
                        : 'businesses.detail.auction.autoSellerOff',
                    )}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {auction.showroomLevel < AUCTION_HOUSE_CONFIG.AUTO_SELLER_UNLOCK_LEVEL ? (
              <Text style={styles.mutedText}>
                {t('businesses.detail.auction.autoSellerLocked', {
                  level: AUCTION_HOUSE_CONFIG.AUTO_SELLER_UNLOCK_LEVEL,
                })}
              </Text>
            ) : (
              <>
                <Text style={styles.mutedText}>
                  {t('businesses.detail.auction.autoSellerDesc')}
                </Text>
                <Text style={styles.subTitle}>
                  {t('businesses.detail.auction.autoSellerMarginLabel')}
                </Text>
                <View style={styles.actionWrapRow}>
                  {AUCTION_HOUSE_CONFIG.AUTO_SELLER_MARGIN_OPTIONS.map((pct) => {
                    const selected = auction.autoSellerMinMarginPct === pct;
                    return (
                      <Pressable
                        key={pct}
                        onPress={() =>
                          configureAuctionAutoSeller(business.id, auction.autoSellerEnabled, pct)
                        }
                        style={[
                          localStyles.marginPill,
                          selected && { backgroundColor: accentColor, borderColor: accentColor },
                        ]}
                      >
                        <Text
                          style={[
                            localStyles.marginPillText,
                            selected && { color: '#FFFFFF' },
                          ]}
                        >
                          +{pct}%
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
          </View>

          {auction.lotsSold < 3 && !beginnerTipDismissed ? (
            <View style={styles.infoTipBox}>
              <Info size={14} color={colors.primaryAccent} />
              <Text style={[styles.infoTipText, styles.flexTitle]}>
                {t('businesses.detail.auction.beginnerWorkshopTip')}
              </Text>
              <Pressable onPress={() => setBeginnerTipDismissed(true)} hitSlop={8}>
                <X size={14} color={colors.textSecondary} />
              </Pressable>
            </View>
          ) : null}

          {auction.inventory.length === 0 ? (
            <View style={styles.elevatedCard}>
              <Text style={styles.mutedText}>{t('businesses.detail.auction.emptyWorkshop')}</Text>
            </View>
          ) : (
            auction.inventory.map((lot) => {
              const catSpec = findAuctionCategorySpec(lot.category);
              const inspectionCost = lot.inspectionSpent ?? ZERO_MONEY;
              const totalCost = addMoney(
                addMoney(lot.purchasePrice, lot.restorationSpent),
                inspectionCost,
              );
              const marketValue = computeLotMarketValue(lot, auction.reputation, ecoSaleMult);
              const instantPrice = getLotInstantSellPrice(lot, auction.reputation, ecoSaleMult);
              const listBreakdown = getLotAuctionListBreakdown(
                lot,
                auction.reputation,
                ecoSaleMult,
              );
              const listedEstimate = lot.listedEstimatePrice ?? listBreakdown.netProceeds;
              const projectedNet = subMoney(listedEstimate, totalCost);
              const projNeg = isNegative(projectedNet);
              const condScore = computeLotConditionScore(lot.parts);
              const listingRemainingMs =
                lot.status === 'listed' && lot.listingEndsAtMs
                  ? Math.max(0, lot.listingEndsAtMs - nowMs)
                  : 0;
              const listingReady = lot.status === 'listed' && listingRemainingMs === 0;

              return (
                <View key={lot.id} style={styles.elevatedCard}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.subTitle, styles.flexTitle]}>{t(lot.nameKey)}</Text>
                    <View style={styles.phaseBadge}>
                      <Text style={styles.phaseBadgeText}>{condScore}%</Text>
                    </View>
                  </View>

                  <View style={styles.statsStrip}>
                    <View style={styles.statCell}>
                      <Text style={styles.statLabel}>
                        {t('businesses.detail.auction.investedLabel')}
                      </Text>
                      <Text
                        style={styles.statValue}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {formatMoney(totalCost, i18n.language, { compact: true })}
                      </Text>
                    </View>
                    <View style={styles.statCell}>
                      <Text style={styles.statLabel}>
                        {t('businesses.detail.auction.marketValueLabel')}
                      </Text>
                      <Text
                        style={styles.statValue}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {formatMoney(marketValue, i18n.language, { compact: true })}
                      </Text>
                    </View>
                    <View style={styles.statCell}>
                      <Text style={styles.statLabel}>
                        {t('businesses.detail.auction.projectedNetLabel')}
                      </Text>
                      <Text
                        style={[styles.statValue, projNeg ? styles.dangerText : styles.emeraldText]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {projNeg ? '' : '+'}
                        {formatMoney(projectedNet, i18n.language, { compact: true })}
                      </Text>
                    </View>
                  </View>

                  {gtMoney(inspectionCost, ZERO_MONEY) ? (
                    <Text style={localStyles.inspectionHint}>
                      {t('businesses.detail.auction.inspectionIncludedHint', {
                        cost: formatMoney(inspectionCost, i18n.language, { compact: true }),
                      })}
                    </Text>
                  ) : null}

                  {lot.status === 'workshop' ? (
                    <>
                      <Text style={styles.mutedText}>
                        {t('businesses.detail.auction.selectiveHint')}
                      </Text>

                      {lot.parts.map((part) => {
                        const partCost = getPartRestorationCost(lot, part);
                        const impactBand = getPartRestorationImpactBand(
                          lot,
                          part,
                          auction.reputation,
                          ecoSaleMult,
                        );
                        const canRestore = part.condition < 100 && gteMoney(balance, partCost);
                        const impactLabelKey =
                          impactBand === 'high'
                            ? 'businesses.detail.auction.impactHigh'
                            : impactBand === 'moderate'
                              ? 'businesses.detail.auction.impactModerate'
                              : 'businesses.detail.auction.impactLow';
                        const impactStyle =
                          impactBand === 'high'
                            ? styles.emeraldText
                            : impactBand === 'moderate'
                              ? localStyles.amberText
                              : localStyles.lowRoiBadge;

                        return (
                          <View key={part.key} style={localStyles.partCard}>
                            <View style={localStyles.partHeaderRow}>
                              <Text style={localStyles.partTitle} numberOfLines={2}>
                                {t(`businesses.detail.auctionParts.${part.key}`)}
                              </Text>
                              <Text style={localStyles.partPct}>{part.condition}%</Text>
                            </View>

                            <View style={localStyles.progressTrack}>
                              <View
                                style={[
                                  localStyles.progressFill,
                                  {
                                    width: `${Math.min(100, part.condition)}%`,
                                    backgroundColor:
                                      part.condition >= 85
                                        ? colors.emeraldDark
                                        : part.condition >= 55
                                          ? accentColor
                                          : colors.danger,
                                  },
                                ]}
                              />
                            </View>

                            <View style={localStyles.partFooterRow}>
                              <View style={localStyles.partRoiWrap}>
                                {part.condition < 100 ? (
                                  <Text style={[localStyles.roiHint, impactStyle]}>
                                    {t(impactLabelKey)}
                                  </Text>
                                ) : (
                                  <Text style={localStyles.restoredCaption}>
                                    {t('businesses.detail.auction.restoredTag')}
                                  </Text>
                                )}
                              </View>

                              {part.condition >= 100 ? (
                                <View style={localStyles.partRestoredPill}>
                                  <CheckCircle2 size={13} color={colors.emeraldDark} />
                                  <Text style={styles.reqChipOkText}>
                                    {t('businesses.detail.auction.restoredTag')}
                                  </Text>
                                </View>
                              ) : (
                                <Pressable
                                  disabled={!canRestore}
                                  onPress={() =>
                                    runGuarded(() => restoreAuctionPart(business.id, lot.id, part.key))
                                  }
                                  style={[
                                    localStyles.restoreBtn,
                                    !canRestore && styles.disabledBtn,
                                  ]}
                                >
                                  <Wrench size={13} color="#FFFFFF" />
                                  <Text
                                    style={localStyles.restoreBtnText}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                    minimumFontScale={0.8}
                                  >
                                    {t('businesses.detail.auction.restoreBtn', {
                                      cost: formatMoney(partCost, i18n.language, { compact: true }),
                                    })}
                                  </Text>
                                </Pressable>
                              )}
                            </View>
                          </View>
                        );
                      })}

                      <View style={localStyles.feeBreakdownBox}>
                        <Text style={localStyles.feeBreakdownText}>
                          {t('businesses.detail.auction.commissionFeeNote', {
                            pct: Math.round(listBreakdown.commissionRate * 100),
                            fee: formatMoney(listBreakdown.commissionFee, i18n.language, {
                              compact: true,
                            }),
                            gross: formatMoney(listBreakdown.grossPrice, i18n.language, {
                              compact: true,
                            }),
                            net: formatMoney(listBreakdown.netProceeds, i18n.language, {
                              compact: true,
                            }),
                          })}
                        </Text>
                        <Text style={localStyles.feeZeroText}>
                          {t('businesses.detail.auction.instantZeroFeeNote')}
                        </Text>
                      </View>

                      <View style={localStyles.offerActionsStack}>
                        <Pressable
                          onPress={() => runGuarded(() => listAuctionLotForSale(business.id, lot.id))}
                          style={[
                            localStyles.primaryActionBtn,
                            localStyles.fullWidthActionBtn,
                            { backgroundColor: accentColor },
                          ]}
                        >
                          <Gavel size={15} color="#FFFFFF" />
                          <Text
                            style={localStyles.primaryActionText}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.78}
                          >
                            {t('businesses.detail.auction.listAuctionBtn', {
                              price: formatMoney(listBreakdown.netProceeds, i18n.language, {
                                compact: true,
                              }),
                              duration: formatDuration(catSpec.listingDurationMs, i18n.language),
                            })}
                          </Text>
                        </Pressable>

                        <View style={localStyles.offerSecondaryRow}>
                          <Pressable
                            onPress={() =>
                              runGuarded(() => {
                                const res = sellAuctionLotInstantDetailed(business.id, lot.id);
                                if (res.ok) setLastSaleResult(res);
                              })
                            }
                            style={[localStyles.secondaryActionBtn, localStyles.equalRowAction]}
                          >
                            <Tag size={14} color={colors.primaryAccent} />
                            <Text
                              style={localStyles.secondaryActionText}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.78}
                            >
                              {t('businesses.detail.auction.instantSellBtn', {
                                price: formatMoney(instantPrice, i18n.language, { compact: true }),
                              })}
                            </Text>
                          </Pressable>

                          {lot.canCollect ? (
                            <Pressable
                              onPress={() => collectAuctionLotToGallery(business.id, lot.id)}
                              style={[localStyles.galleryBtn, localStyles.equalRowAction]}
                            >
                              <Crown size={14} color="#FFFFFF" />
                              <Text
                                style={localStyles.galleryBtnText}
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                minimumFontScale={0.78}
                              >
                                {t('businesses.detail.auction.collectGalleryBtn')}
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      </View>
                    </>
                  ) : listingReady ? (
                    <Pressable
                      onPress={() =>
                        runGuarded(() => {
                          const res = claimAuctionListedLotDetailed(business.id, lot.id);
                          if (res.ok) setLastSaleResult(res);
                        })
                      }
                      style={styles.claimBtn}
                    >
                      <CheckCircle2 size={18} color="#FFFFFF" />
                      <Text style={styles.claimBtnText}>
                        {t('businesses.detail.auction.claimSaleBtn', {
                          price: formatMoney(
                            lot.listedEstimatePrice ?? listedEstimate,
                            i18n.language,
                            { compact: true },
                          ),
                        })}
                      </Text>
                    </Pressable>
                  ) : (
                    <View style={styles.infoTipBox}>
                      <Clock size={15} color={colors.primaryAccent} />
                      <Text style={styles.infoTipText}>
                        {t('businesses.detail.auction.listedCountdown', {
                          duration: formatDuration(listingRemainingMs, i18n.language),
                        })}
                      </Text>
                    </View>
                  )}
                </View>
              );
            })
          )}
        </>
      ) : null}

      {/* TAB 3: SHOWROOM, GALLERY & HISTORY */}
      {tab === 'gallery' ? (
        <>
          <PrimaryExpansionCard
            sectorId={business.sectorId}
            accentColor={accentColor}
            actionTitle={t('businesses.detail.auction.upgradeShowroomBtn')}
            upgradeCost={upgradeCost}
            expectedGrowth={expectedGrowth}
            canUpgrade={canUpgrade}
            showPositiveGrowth={showPositiveGrowth}
            onUpgrade={onUpgrade}
          />

          <View style={styles.elevatedCard}>
            <Pressable
              onPress={() => setShowLevelBenefits((prev) => !prev)}
              style={styles.rowBetween}
              accessibilityRole="button"
              accessibilityState={{ expanded: showLevelBenefits }}
            >
              <View style={[styles.headerTitleRow, styles.flexTitle]}>
                <Info size={18} color={accentColor} />
                <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
                  {t('businesses.detail.auction.levelBenefitsTitle', {
                    level: levelBenefits.level,
                  })}
                </Text>
              </View>
              {showLevelBenefits ? (
                <ChevronUp size={18} color={colors.textSecondary} />
              ) : (
                <ChevronDown size={18} color={colors.textSecondary} />
              )}
            </Pressable>

            {showLevelBenefits ? (
              <View style={localStyles.benefitsBody}>
                <View style={localStyles.benefitsSection}>
                  <Text style={localStyles.benefitsLabel}>
                    {t('businesses.detail.auction.benefitsRaritiesLabel')}
                  </Text>
                  <View style={styles.actionWrapRow}>
                    {levelBenefits.availableRarities.map((rarity) => (
                      <View key={rarity} style={localStyles.benefitsPill}>
                        <Text style={localStyles.benefitsPillText}>
                          {t(`businesses.detail.auctionRarities.${rarity}`)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>

                <View style={localStyles.benefitsRow}>
                  <Text style={[styles.mutedText, localStyles.benefitsRowLabel]}>
                    {t('businesses.detail.auction.benefitsItemsUnlockedLabel')}
                  </Text>
                  <Text style={[localStyles.benefitsVal, styles.noShrink]}>
                    {levelBenefits.unlockedTemplateCount} / {levelBenefits.totalTemplateCount}
                  </Text>
                </View>

                <View style={localStyles.benefitsRow}>
                  <Text style={[styles.mutedText, localStyles.benefitsRowLabel]}>
                    {t('businesses.detail.auction.benefitsBaysLabel')}
                  </Text>
                  <Text style={[localStyles.benefitsVal, styles.noShrink]}>{levelBenefits.bayCapacity}</Text>
                </View>

                <View style={localStyles.benefitsRow}>
                  <Text style={[styles.mutedText, localStyles.benefitsRowLabel]}>
                    {t('businesses.detail.auction.benefitsTopCategoryLabel', {
                      category: t(findAuctionCategorySpec(levelBenefits.topCategoryId).nameKey),
                    })}
                  </Text>
                  <Text style={[localStyles.benefitsVal, styles.noShrink]}>
                    {formatMoney(levelBenefits.topCategoryBaseValueMin, i18n.language, {
                      compact: true,
                    })}{' '}
                    –{' '}
                    {formatMoney(levelBenefits.topCategoryBaseValueMax, i18n.language, {
                      compact: true,
                    })}
                  </Text>
                </View>

                <View style={localStyles.benefitsRow}>
                  <Text style={[styles.mutedText, localStyles.benefitsRowLabel]}>
                    {t('businesses.detail.auction.benefitsPurchaseRangeLabel')}
                  </Text>
                  <Text style={[localStyles.benefitsVal, styles.noShrink]}>
                    {formatMoney(levelBenefits.estimatedPurchaseMin, i18n.language, {
                      compact: true,
                    })}{' '}
                    –{' '}
                    {formatMoney(levelBenefits.estimatedPurchaseMax, i18n.language, {
                      compact: true,
                    })}
                  </Text>
                </View>

                <View style={localStyles.benefitsRow}>
                  <Text style={[styles.mutedText, localStyles.benefitsRowLabel]}>
                    {t('businesses.detail.auction.benefitsResaleRangeLabel', {
                      fee: levelBenefits.commissionRatePct,
                    })}
                  </Text>
                  <Text style={[localStyles.benefitsVal, styles.emeraldText, styles.noShrink]}>
                    {formatMoney(levelBenefits.estimatedResaleMin, i18n.language, {
                      compact: true,
                    })}{' '}
                    –{' '}
                    {formatMoney(levelBenefits.estimatedResaleMax, i18n.language, {
                      compact: true,
                    })}
                  </Text>
                </View>

                <Text style={localStyles.benefitsHint}>
                  {t('businesses.detail.auction.benefitsRestoreHint', {
                    min: levelBenefits.restoreCostRateMinPct,
                    max: levelBenefits.restoreCostRateMaxPct,
                  })}
                </Text>

                {levelBenefits.nextLevel ? (
                  <View style={localStyles.nextLevelBox}>
                    <Text style={localStyles.nextLevelTitle}>
                      {t('businesses.detail.auction.benefitsNextLevelTitle', {
                        level: levelBenefits.nextLevel.level,
                      })}
                    </Text>
                    <Text style={localStyles.nextLevelBody}>
                      {levelBenefits.nextLevel.unlockedCategories.length > 0
                        ? t('businesses.detail.auction.benefitsNextLevelWithCategory', {
                            categories: levelBenefits.nextLevel.unlockedCategories
                              .map((cId) => t(findAuctionCategorySpec(cId).nameKey))
                              .join(', '),
                            bays: levelBenefits.nextLevel.bayCapacity,
                            bonus: levelBenefits.nextLevel.passiveRevenueBonusPct,
                          })
                        : t('businesses.detail.auction.benefitsNextLevelStandard', {
                            bays: levelBenefits.nextLevel.bayCapacity,
                            bonus: levelBenefits.nextLevel.passiveRevenueBonusPct,
                          })}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.emeraldCaption}>
                    {t('businesses.detail.auction.benefitsMaxLevelReached')}
                  </Text>
                )}
              </View>
            ) : null}
          </View>

          <View style={styles.elevatedCard}>
            <Text style={styles.cardTitle}>{t('businesses.detail.auction.categoriesTitle')}</Text>
            <View style={styles.actionWrapRow}>
              {AUCTION_HOUSE_CONFIG.CATEGORIES.map((cat) => {
                const unlocked = auction.showroomLevel >= cat.unlockLevel;
                return (
                  <View
                    key={cat.id}
                    style={unlocked ? styles.reqChipOk : styles.reqChipMiss}
                  >
                    <Text style={unlocked ? styles.reqChipOkText : styles.reqChipMissText}>
                      {t(cat.nameKey)}
                      {unlocked
                        ? ''
                        : ` (${t('businesses.detail.auction.categoryLockedAt', {
                            level: cat.unlockLevel,
                          })})`}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={styles.elevatedCard}>
            <View style={styles.rowBetween}>
              <View style={styles.headerTitleRow}>
                <Award size={20} color="#D97706" />
                <Text style={[styles.cardTitle, styles.flexTitle]}>
                  {t('businesses.detail.auction.galleryTitle')}
                </Text>
                <Pressable
                  onPress={() => setShowGalleryInfo((prev) => !prev)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={t('businesses.detail.auction.galleryInfoTitle')}
                  style={localStyles.infoIconBtn}
                >
                  <Info size={16} color={colors.primaryAccent} />
                </Pressable>
              </View>
              <Text style={[styles.badgeValue, styles.noShrink, { color: '#D97706' }]}>
                {t('businesses.detail.auction.galleryPieces', {
                  count: auction.collectedCount,
                })}
              </Text>
            </View>
            {showGalleryInfo ? (
              <View style={localStyles.galleryInfoBox}>
                <View style={styles.rowBetween}>
                  <Text style={localStyles.galleryInfoTitle}>
                    {t('businesses.detail.auction.galleryInfoTitle')}
                  </Text>
                  <Pressable onPress={() => setShowGalleryInfo(false)} hitSlop={8}>
                    <X size={16} color={colors.textSecondary} />
                  </Pressable>
                </View>
                <Text style={localStyles.galleryInfoBody}>
                  {t('businesses.detail.auction.galleryInfoBody')}
                </Text>
              </View>
            ) : null}
            <Text style={styles.mutedText}>{t('businesses.detail.auction.galleryDesc')}</Text>
            <Text
              style={[styles.badgeValue, styles.emeraldText]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.68}
            >
              {formatMoney(auction.curatedGalleryValue, i18n.language, {
                compact: toDecimal(auction.curatedGalleryValue).abs().gte('1000000000000'),
              })}
            </Text>
          </View>

          <View style={styles.elevatedCard}>
            <Text style={styles.cardTitle}>{t('businesses.detail.auction.historyTitle')}</Text>
            {auction.recentHistory.length === 0 ? (
              <Text style={styles.mutedText}>{t('businesses.detail.auction.emptyHistory')}</Text>
            ) : (
              auction.recentHistory.map((entry) => {
                const negProfit = isNegative(entry.netProfit);
                const hasFee =
                  entry.commissionFee !== undefined && gtMoney(entry.commissionFee, ZERO_MONEY);
                return (
                  <View key={entry.id} style={styles.listItemRow}>
                    <View style={styles.listItemMeta}>
                      <Text style={styles.listItemTitle}>{t(entry.nameKey)}</Text>
                      <Text style={styles.mutedText}>
                        {t(
                          entry.outcome === 'collected'
                            ? 'businesses.detail.auction.outcomeCollected'
                            : 'businesses.detail.auction.outcomeSold',
                        )}{' '}
                        •{' '}
                        {hasFee
                          ? t('businesses.detail.auction.historyMetaWithFee', {
                              cost: formatMoney(entry.totalCost, i18n.language, { compact: true }),
                              fee: formatMoney(entry.commissionFee!, i18n.language, {
                                compact: true,
                              }),
                              sale: formatMoney(entry.salePrice, i18n.language, { compact: true }),
                            })
                          : t('businesses.detail.auction.historyMeta', {
                              cost: formatMoney(entry.totalCost, i18n.language, { compact: true }),
                              sale: formatMoney(entry.salePrice, i18n.language, { compact: true }),
                            })}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.badgeValue,
                        negProfit ? styles.dangerText : styles.emeraldText,
                      ]}
                    >
                      {negProfit ? '' : '+'}
                      {formatMoney(entry.netProfit, i18n.language, { compact: true })}
                    </Text>
                  </View>
                );
              })
            )}
          </View>
        </>
      ) : null}

      {/* Negotiation Modal */}
      <Modal
        visible={activeOffer !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setNegotiatingOfferId(null)}
      >
        <KeyboardAvoidingView
          style={localStyles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={localStyles.modalCard}>
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={localStyles.modalScrollContent}
            >
              {activeOffer ? (
                <>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, styles.flexTitle]}>
                      {t('businesses.detail.auction.negotiateTitle')}
                    </Text>
                    <Pressable onPress={() => setNegotiatingOfferId(null)} hitSlop={10}>
                      <X size={20} color={colors.textSecondary} />
                    </Pressable>
                  </View>

                  <Text style={styles.subTitle}>{t(activeOffer.nameKey)}</Text>
                  <Text style={styles.mutedText}>
                    {t('businesses.detail.auction.attemptsStatus', {
                      used: activeOffer.attemptsUsed,
                      max: activeOffer.maxAttempts,
                    })}
                  </Text>

                  {activeOffer.negotiationStatus === 'countered' && activeOffer.counterPrice ? (
                    <View style={styles.infoTipBox}>
                      <Handshake size={15} color={colors.primaryAccent} />
                      <Text style={styles.infoTipText}>
                        {t('businesses.detail.auction.counterNotice', {
                          price: formatMoney(activeOffer.counterPrice, i18n.language, {
                            compact: false,
                          }),
                        })}
                      </Text>
                    </View>
                  ) : null}

                  {negotiationOutcome === 'error' ? (
                    <View style={styles.reqChipMiss}>
                      <Text style={styles.reqChipMissText}>
                        {t('businesses.detail.auction.negotiationFailedNotice')}
                      </Text>
                    </View>
                  ) : null}

                  {negotiationOutcome === 'walked_away' ||
                  activeOffer.negotiationStatus === 'walked_away' ? (
                    <View style={styles.reqChipMiss}>
                      <Text style={styles.reqChipMissText}>
                        {t('businesses.detail.auction.walkedAwayNotice')}
                      </Text>
                    </View>
                  ) : (
                    <>
                      <Text style={styles.mutedText}>
                        {t('businesses.detail.auction.bidPresetLabel')}
                      </Text>
                      <View style={styles.actionWrapRow}>
                        {(['0.75', '0.85', '0.92'] as const).map((ratio) => {
                          const anchor =
                            activeOffer.negotiationStatus === 'countered' && activeOffer.counterPrice
                              ? activeOffer.counterPrice
                              : activeOffer.askingPrice;
                          const presetBid = toMoneyString(toDecimal(anchor).times(ratio));
                          const pctOff = Math.round((1 - Number(ratio)) * 100);
                          const affordable = gteMoney(balance, presetBid);
                          return (
                            <Pressable
                              key={ratio}
                              disabled={!affordable}
                              onPress={() => handleSubmitBid(activeOffer.id, presetBid)}
                              style={[
                                localStyles.secondaryActionBtn,
                                !affordable && styles.disabledBtn,
                              ]}
                            >
                              <Text style={localStyles.secondaryActionText}>
                                -{pctOff}% ({formatMoney(presetBid, i18n.language, { compact: true })})
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>

                      <Text style={styles.mutedText}>
                        {t('businesses.detail.auction.bidCustomInputLabel')}
                      </Text>
                      <TextInput
                        value={customBidInput}
                        onChangeText={setCustomBidInput}
                        keyboardType="numeric"
                        style={localStyles.inputBox}
                      />

                      <View style={localStyles.offerSecondaryRow}>
                        {activeOffer.negotiationStatus === 'countered' && activeOffer.counterPrice ? (
                          <Pressable
                            disabled={!gteMoney(balance, activeOffer.counterPrice)}
                            onPress={() => {
                              if (buyAuctionOfferDirect(business.id, activeOffer.id)) {
                                setNegotiatingOfferId(null);
                                setTab('workshop');
                              }
                            }}
                            style={[
                              localStyles.galleryBtn,
                              localStyles.equalRowAction,
                              !gteMoney(balance, activeOffer.counterPrice) && styles.disabledBtn,
                            ]}
                          >
                            <Text
                              style={localStyles.galleryBtnText}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.78}
                            >
                              {t('businesses.detail.auction.acceptCounterBtn', {
                                price: formatMoney(activeOffer.counterPrice, i18n.language, {
                                  compact: true,
                                }),
                              })}
                            </Text>
                          </Pressable>
                        ) : null}

                        <Pressable
                          disabled={!parsedCustomBid || !gteMoney(balance, parsedCustomBid)}
                          onPress={() => {
                            if (parsedCustomBid) {
                              handleSubmitBid(activeOffer.id, parsedCustomBid);
                            }
                          }}
                          style={[
                            localStyles.primaryActionBtn,
                            localStyles.equalRowAction,
                            { backgroundColor: accentColor },
                            (!parsedCustomBid || !gteMoney(balance, parsedCustomBid)) &&
                              styles.disabledBtn,
                          ]}
                        >
                          <Text
                            style={localStyles.primaryActionText}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.78}
                          >
                            {t('businesses.detail.auction.submitCustomBidBtn')}
                          </Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const localStyles = StyleSheet.create({
  rarityBadge: {
    borderWidth: 1,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  rarityText: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
  },
  demandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  demandHot: {
    backgroundColor: colors.warningSubtle,
  },
  demandNormal: {
    backgroundColor: colors.surfaceElevated,
  },
  demandLow: {
    backgroundColor: colors.surfaceInteractive,
  },
  demandText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
  },
  appraisalText: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  partMiniChip: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  partMiniText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  secondaryActionBtn: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  secondaryActionText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  primaryActionBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  primaryActionText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  galleryBtn: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  galleryBtnText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  offerActionsStack: {
    gap: spacing.xs,
  },
  offerSecondaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  equalRowAction: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 120,
  },
  fullWidthActionBtn: {
    width: '100%',
    minHeight: 46,
  },
  inspectedStatusBadge: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  inspectedStatusText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  priceValueRight: {
    flexShrink: 0,
    maxWidth: '58%',
    textAlign: 'right',
  },
  togglePill: {
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  togglePillText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  marginPill: {
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    backgroundColor: colors.surfaceElevated,
  },
  marginPillText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  partCard: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  partHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  partTitle: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    flex: 1,
    minWidth: 0,
  },
  partPct: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  partFooterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginTop: 2,
  },
  partRoiWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
    flex: 1,
    minWidth: 110,
  },
  restoredCaption: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontFamily: fontFamilies.semibold,
  },
  partRestoredPill: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    flexShrink: 0,
  },
  progressTrack: {
    height: 7,
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  roiHint: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  amberText: {
    color: colors.warning,
  },
  lowRoiBadge: {
    ...typography.caption,
    color: colors.warning,
    fontFamily: fontFamilies.bold,
  },
  restoreBtn: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    flexShrink: 0,
  },
  restoreBtnText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    maxHeight: '88%',
    backgroundColor: colors.glassElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.xxl,
    overflow: 'hidden',
  },
  modalScrollContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  inputBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    ...typography.body,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  infoIconBtn: {
    width: 28,
    height: 28,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  galleryInfoBox: {
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  galleryInfoTitle: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
  },
  galleryInfoBody: {
    ...typography.caption,
    color: colors.textPrimary,
    lineHeight: 18,
  },
  verdictBadge: {
    borderWidth: 1,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  verdictText: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
  },
  inspectionHint: {
    ...typography.caption,
    color: colors.textMuted,
    fontStyle: 'italic',
  },
  feeBreakdownBox: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    gap: 2,
  },
  feeBreakdownText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  feeZeroText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  lastSaleCard: {
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.xs,
  },
  lastSaleCardLoss: {
    backgroundColor: colors.dangerSoft,
    borderColor: colors.dangerBorder,
  },
  lastSaleTitle: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontFamily: fontFamilies.bold,
  },
  lastSaleRows: {
    gap: 3,
    marginTop: 2,
  },
  lastSaleVal: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  lastSaleDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.successBorder,
    paddingTop: 4,
    marginTop: 2,
  },
  lastSaleDividerLoss: {
    borderTopColor: colors.dangerBorder,
  },
  lastSaleNetLabel: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  lastSaleNetVal: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  benefitsBody: {
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  benefitsSection: {
    gap: 6,
    marginBottom: 4,
  },
  benefitsLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  benefitsPill: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  benefitsPillText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
  },
  benefitsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  benefitsRowLabel: {
    flex: 1,
    minWidth: 120,
    flexShrink: 1,
  },
  benefitsVal: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  benefitsHint: {
    ...typography.caption,
    color: colors.textMuted,
    lineHeight: 16,
    marginTop: 2,
  },
  nextLevelBox: {
    marginTop: spacing.xs,
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: 2,
  },
  nextLevelTitle: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
  },
  nextLevelBody: {
    ...typography.caption,
    color: colors.textPrimary,
    lineHeight: 16,
  },
});
