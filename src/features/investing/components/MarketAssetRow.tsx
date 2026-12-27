import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/components/BrandLogo';
import type { ObservableAssetViewModel } from '@/engine';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatAssetPrice } from '@/utils/format';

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

  const displayedPct =
    showDrawdownInsteadOfPrimary && item.drawdownFromHighPct !== null
      ? item.drawdownFromHighPct
      : item.primaryChangePct;
  const isFlat = Math.abs(displayedPct) < 0.005;
  const isPositive = displayedPct >= 0;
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
      accessibilityLabel={`${item.name} (${item.symbol}), ${formatAssetPrice(item.currentPrice, language)}, ${isPositive ? '+' : '-'}${Math.abs(displayedPct).toFixed(2)}%`}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <BrandLogo
        id={item.assetId}
        kind={item.kind}
        size={38}
        fallbackColor={item.accentColor}
        fallbackLabel={item.symbol}
      />

      <View style={styles.meta}>
        <View style={styles.nameLine}>
          <Text style={styles.name} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.ticker} numberOfLines={1}>
            {item.symbol}
          </Text>
        </View>
        <View style={styles.subLine}>
          {ownedText ? (
            <Text style={styles.ownedText} numberOfLines={1}>
              {ownedText}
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
                {badgeTag === 'dividend_payer'
                  ? `${(item.dividendHourlyRate * 100).toFixed(1)}%/h`
                  : t(`investing.tags.${badgeTag}`)}
              </Text>
            </View>
          ) : (
            <Text style={styles.mutedSub} numberOfLines={1}>
              {item.kind === 'stock'
                ? `${(item.dividendHourlyRate * 100).toFixed(2)}%/h`
                : t('investing.available')}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.sparkWrap}>
        <AssetSparkline
          values={item.sparkline}
          isPositive={item.primaryChangePct >= 0}
          isFlat={Math.abs(item.primaryChangePct) < 0.005}
          width={44}
          height={22}
        />
      </View>

      <View style={styles.priceCol}>
        <Text
          style={styles.price}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.72}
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
          {Math.abs(displayedPct).toFixed(2)}%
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
  rowPressed: {
    opacity: 0.72,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    minWidth: 0,
  },
  name: {
    ...typography.secondary,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
    fontSize: 14.5,
    flexShrink: 1,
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
    minWidth: 0,
  },
  ownedText: {
    ...typography.micro,
    color: colors.primaryAccent,
    fontVariant: ['tabular-nums'],
  },
  mutedSub: {
    ...typography.micro,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  tagPill: {
    borderRadius: radii.xs,
    borderWidth: borderWidths.hairline,
    paddingHorizontal: 5,
    paddingVertical: 1,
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
    maxWidth: 104,
    gap: 2,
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
