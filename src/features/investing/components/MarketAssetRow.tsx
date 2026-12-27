import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { BrandLogo } from '@/components/BrandLogo';
import type { ObservableAssetViewModel } from '@/engine';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatAssetPrice, formatPercent, formatRatePerHour } from '@/utils/format';

import { formatCryptoDisplayQuantity, formatIntegerCount } from '../marketFormatters';
import { AssetSparkline } from './AssetSparkline';
import { WatchlistButton } from './WatchlistButton';

interface MarketAssetRowProps {
  readonly item: ObservableAssetViewModel;
  readonly language: string;
  readonly onPress: (item: ObservableAssetViewModel) => void;
  readonly onToggleWatchlist: (assetId: string) => void;
  readonly showDrawdownInsteadOfPrimary?: boolean;
}

function MarketAssetRowBase({
  item,
  language,
  onPress,
  onToggleWatchlist,
  showDrawdownInsteadOfPrimary = false,
}: MarketAssetRowProps) {
  const { t } = useTranslation();
  const { width: screenWidth } = useWindowDimensions();
  const isCompactWidth = screenWidth <= 360;
  const sparklineWidth = isCompactWidth ? 34 : 42;
  const logoSize = isCompactWidth ? 36 : 38;

  const displayedPct =
    showDrawdownInsteadOfPrimary && item.drawdownFromHighPct !== null
      ? item.drawdownFromHighPct
      : item.primaryChangePct;
  const isFlat = Math.abs(displayedPct) < 0.005;
  const isPositive = displayedPct >= 0;
  const formattedPctAbs = formatPercent(Math.abs(displayedPct), language, { decimals: 2 });
  const accessiblePct = isFlat
    ? formattedPctAbs
    : `${isPositive ? '+' : '-'}${formattedPctAbs}`;
  const periodText = showDrawdownInsteadOfPrimary
    ? item.coverageLabel === 'limited'
      ? ''
      : t('investing.discovery.fromHighShort', { range: item.coverageLabel })
    : item.primaryChangePeriod === 'tick'
      ? ''
      : item.primaryChangePeriod;

  const badgeTag = item.tags.includes('deep_decline')
    ? 'deep_decline'
    : item.tags.includes('stabilizing')
      ? 'stabilizing'
      : item.tags.includes('positive_momentum')
        ? 'positive_momentum'
        : item.tags.includes('dividend_payer') && item.kind === 'stock'
          ? 'dividend_payer'
          : null;

  const dividendRateText =
    item.kind === 'stock' && item.dividendHourlyRate > 0
      ? formatRatePerHour(item.dividendHourlyRate, language, 2)
      : null;

  const ownedText = item.isOwned
    ? item.kind === 'stock'
      ? t('investing.stockDetail.sharesCount', {
          count: item.ownedShares,
          formattedCount: formatIntegerCount(item.ownedShares, language),
        })
      : `${formatCryptoDisplayQuantity(item.ownedQuantity, language)} ${item.symbol}`
    : null;

  return (
    <Pressable
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${item.name} (${item.symbol}), ${formatAssetPrice(item.currentPrice, language)}, ${accessiblePct}`}
      style={({ pressed }) => [
        styles.row,
        isCompactWidth && styles.rowCompact,
        pressed && styles.rowPressed,
      ]}
    >
      <BrandLogo
        id={item.assetId}
        kind={item.kind}
        size={logoSize}
        fallbackColor={item.accentColor}
        fallbackLabel={item.symbol}
      />

      <View style={styles.meta}>
        <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
          {item.name}
        </Text>
        <View style={styles.subLine}>
          <Text style={styles.ticker} numberOfLines={1}>
            {item.symbol}
          </Text>
          {ownedText ? (
            <Text style={styles.ownedText} numberOfLines={1}>
              · {ownedText}
            </Text>
          ) : badgeTag ? (
            <View
              style={[
                styles.tagPill,
                badgeTag === 'deep_decline' && styles.tagDanger,
                badgeTag === 'stabilizing' && styles.tagInfo,
                badgeTag === 'positive_momentum' && styles.tagSuccess,
                badgeTag === 'dividend_payer' && styles.tagGold,
              ]}
            >
              <Text
                style={[
                  styles.tagText,
                  badgeTag === 'deep_decline' && styles.tagTextDanger,
                  badgeTag === 'stabilizing' && styles.tagTextInfo,
                  badgeTag === 'positive_momentum' && styles.tagTextSuccess,
                  badgeTag === 'dividend_payer' && styles.tagTextGold,
                ]}
                numberOfLines={1}
              >
                {badgeTag === 'dividend_payer' && dividendRateText
                  ? dividendRateText
                  : t(`investing.tags.${badgeTag}`)}
              </Text>
            </View>
          ) : dividendRateText ? (
            <Text style={styles.mutedSub} numberOfLines={1}>
              · {dividendRateText}
            </Text>
          ) : (
            <Text style={styles.mutedSub} numberOfLines={1}>
              · {t('investing.available')}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.sparkWrap}>
        <AssetSparkline
          values={item.sparkline}
          isPositive={item.primaryChangePct >= 0}
          isFlat={Math.abs(item.primaryChangePct) < 0.005}
          width={sparklineWidth}
          height={22}
        />
      </View>

      <View style={[styles.priceCol, isCompactWidth && styles.priceColCompact]}>
        <Text
          style={styles.price}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.74}
        >
          {formatAssetPrice(item.currentPrice, language)}
        </Text>
        <Text
          style={[
            styles.delta,
            isFlat
              ? styles.deltaFlat
              : isPositive
                ? styles.deltaPositive
                : styles.deltaNegative,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
        >
          {isFlat ? '• ' : isPositive ? '▲ +' : '▼ -'}
          {formattedPctAbs}
          {periodText ? ` ${periodText}` : ''}
        </Text>
      </View>

      <WatchlistButton
        assetName={item.name}
        isWatchlisted={item.isWatchlisted}
        onPress={() => onToggleWatchlist(item.assetId)}
        size={16}
        compact
      />
    </Pressable>
  );
}

export const MarketAssetRow = React.memo(MarketAssetRowBase);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    gap: spacing.sm,
    minHeight: 62,
  },
  rowCompact: {
    gap: 6,
  },
  rowPressed: {
    opacity: 0.72,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  name: {
    ...typography.secondary,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
    fontSize: 14.5,
  },
  ticker: {
    ...typography.micro,
    color: colors.textMuted,
    fontSize: 10.5,
    flexShrink: 0,
  },
  subLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
    minWidth: 0,
  },
  ownedText: {
    ...typography.micro,
    color: colors.primaryAccent,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  mutedSub: {
    ...typography.micro,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  tagPill: {
    borderRadius: radii.xs,
    borderWidth: borderWidths.hairline,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    maxWidth: '100%',
    flexShrink: 1,
  },
  tagDanger: {
    backgroundColor: colors.dangerSubtle,
    borderColor: colors.dangerBorder,
  },
  tagInfo: {
    backgroundColor: colors.infoSubtle,
    borderColor: colors.infoBorder,
  },
  tagSuccess: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  tagGold: {
    backgroundColor: colors.goldSoft,
    borderColor: colors.prestigeBorder,
  },
  tagText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 10,
    lineHeight: 13,
    includeFontPadding: false,
  },
  tagTextDanger: { color: colors.dangerAccent },
  tagTextInfo: { color: colors.information },
  tagTextSuccess: { color: colors.successAccent },
  tagTextGold: { color: colors.gold },
  sparkWrap: {
    flexShrink: 0,
  },
  priceCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
    minWidth: 74,
    maxWidth: 106,
    gap: 2,
  },
  priceColCompact: {
    minWidth: 68,
    maxWidth: 94,
  },
  price: {
    ...typography.secondary,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  delta: {
    fontSize: 11,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  deltaPositive: { color: colors.successAccent },
  deltaNegative: { color: colors.dangerAccent },
  deltaFlat: { color: colors.textMuted },
});
