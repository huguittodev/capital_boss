import { Clock } from '@/components/icons';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ObservableMarketNewsItem } from '@/engine';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatDuration } from '@/utils/format';

interface MarketNewsListProps {
  readonly items: readonly ObservableMarketNewsItem[];
  readonly onPressAsset?: (assetKind: 'stock' | 'crypto', assetId: string) => void;
  readonly emptyText?: string;
}

function MarketNewsListBase({ items, onPressAsset, emptyText }: MarketNewsListProps) {
  const { t, i18n } = useTranslation();

  if (items.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>{emptyText ?? t('investing.news.empty')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {items.map((ev) => {
        const clickable =
          Boolean(onPressAsset) &&
          ev.assetId !== null &&
          (ev.assetKind === 'stock' || ev.assetKind === 'crypto');
        const toneStyle =
          ev.impactTone === 'positive'
            ? styles.dotPositive
            : ev.impactTone === 'negative'
              ? styles.dotNegative
              : styles.dotNeutral;

        return (
          <Pressable
            key={ev.id}
            disabled={!clickable}
            onPress={() => {
              if (
                clickable &&
                onPressAsset &&
                ev.assetId &&
                (ev.assetKind === 'stock' || ev.assetKind === 'crypto')
              ) {
                onPressAsset(ev.assetKind, ev.assetId);
              }
            }}
            style={({ pressed }) => [styles.card, clickable && pressed && styles.pressed]}
          >
            <View style={styles.topRow}>
              <View style={[styles.toneDot, toneStyle]} />
              <Text style={styles.title} numberOfLines={1}>
                {t(ev.titleKey, ev.params)}
              </Text>
              <View style={styles.ageRow}>
                <Clock size={11} color={colors.textMuted} />
                <Text style={styles.ageText}>
                  {ev.ageMs < 60_000
                    ? t('investing.news.justNow')
                    : t('investing.news.ago', { duration: formatDuration(ev.ageMs, i18n.language) })}
                </Text>
              </View>
            </View>
            <Text style={styles.summary} numberOfLines={2}>
              {t(ev.summaryKey, ev.params)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const MarketNewsList = React.memo(MarketNewsListBase);

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    gap: 4,
  },
  pressed: {
    opacity: 0.78,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  toneDot: {
    width: 7,
    height: 7,
    borderRadius: radii.full,
    flexShrink: 0,
  },
  dotPositive: { backgroundColor: colors.successAccent },
  dotNegative: { backgroundColor: colors.dangerAccent },
  dotNeutral: { backgroundColor: colors.information },
  title: {
    ...typography.secondary,
    fontFamily: fontFamilies.semibold,
    color: colors.textPrimary,
    flex: 1,
    minWidth: 0,
  },
  ageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 0,
  },
  ageText: {
    ...typography.micro,
    color: colors.textMuted,
    fontSize: 10.5,
    fontVariant: ['tabular-nums'],
  },
  summary: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  emptyBox: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.md,
    alignItems: 'center',
  },
  emptyText: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
