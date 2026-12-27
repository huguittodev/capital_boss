import { ArrowUpDown, Search, X } from '@/components/icons';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  filterAndSortMarketAssets,
  type MarketAssetClassFilter,
  type MarketFilterId,
  type MarketSortId,
  type ObservableAssetViewModel,
} from '@/engine';
import type { DeclineThresholdOption } from '@/stores/useFinancialMarketUiStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';

import { MarketAssetRow } from './MarketAssetRow';

interface MarketAssetListViewProps {
  readonly models: readonly ObservableAssetViewModel[];
  readonly assetClass: MarketAssetClassFilter;
  readonly searchQuery: string;
  readonly onChangeSearchQuery: (next: string) => void;
  readonly filter: MarketFilterId;
  readonly onChangeFilter: (next: MarketFilterId) => void;
  readonly sort: MarketSortId;
  readonly onChangeSort: (next: MarketSortId) => void;
  readonly declineThresholdPct: DeclineThresholdOption;
  readonly onChangeDeclineThresholdPct: (next: DeclineThresholdOption) => void;
  readonly advancedOpen: boolean;
  readonly onToggleAdvancedOpen: () => void;
  readonly language: string;
  readonly onPressAsset: (item: ObservableAssetViewModel) => void;
  readonly onToggleWatchlist: (assetId: string) => void;
  readonly bottomPadding?: number;
  readonly hideFilterControls?: boolean;
}

const DECLINE_THRESHOLDS: readonly DeclineThresholdOption[] = [15, 25, 40];

function Separator() {
  return <View style={styles.separator} />;
}

function MarketAssetListViewBase({
  models,
  assetClass,
  searchQuery,
  onChangeSearchQuery,
  filter,
  onChangeFilter,
  sort,
  onChangeSort,
  declineThresholdPct,
  onChangeDeclineThresholdPct,
  advancedOpen,
  onToggleAdvancedOpen,
  language,
  onPressAsset,
  onToggleWatchlist,
  bottomPadding = spacing.xl,
  hideFilterControls = false,
}: MarketAssetListViewProps) {
  const { t } = useTranslation();

  const advancedFilters: readonly { readonly id: MarketFilterId; readonly label: string }[] =
    useMemo(
      () => [
        { id: 'owned', label: t('investing.filters.owned') },
        { id: 'watchlist', label: t('investing.filters.watchlist') },
        { id: 'stabilizing', label: t('investing.filters.stabilizing') },
        { id: 'momentum', label: t('investing.filters.momentum') },
        { id: 'high_volatility', label: t('investing.filters.highVolatility') },
      ],
      [t],
    );

  const sortChips = useMemo(() => {
    const base: { readonly id: MarketSortId; readonly label: string }[] = [
      { id: 'largest_decline', label: t('investing.sorting.largestDecline') },
      { id: 'largest_gain', label: t('investing.sorting.largestGain') },
      { id: 'volatility_desc', label: t('investing.sorting.volatility') },
      { id: 'price_asc', label: t('investing.sorting.cheapFirst') },
      { id: 'price_desc', label: t('investing.sorting.expensiveFirst') },
      { id: 'alphabetical', label: t('investing.sorting.alphabetical') },
    ];
    if (assetClass !== 'crypto') {
      base.splice(2, 0, { id: 'dividend_desc', label: t('investing.sorting.highestDividend') });
    }
    return base;
  }, [assetClass, t]);

  const items = useMemo(
    () =>
      filterAndSortMarketAssets(models, {
        searchQuery,
        assetClass,
        filter,
        sort,
        declineThresholdPct,
      }),
    [assetClass, declineThresholdPct, filter, models, searchQuery, sort],
  );

  const isPrimaryCryptoGains =
    assetClass === 'crypto' && filter === 'all' && sort === 'largest_gain';
  const isPrimaryAll = filter === 'all' && !isPrimaryCryptoGains;
  const isPrimaryDeclines = filter === 'deep_decline';
  const isPrimaryDividends = assetClass === 'stock' && filter === 'dividends';

  const hasAdvancedActive =
    advancedFilters.some((f) => f.id === filter) ||
    (sort !== 'default' &&
      !isPrimaryCryptoGains &&
      !(isPrimaryDeclines && sort === 'largest_decline') &&
      !(isPrimaryDividends && sort === 'dividend_desc'));

  const showDrawdown = filter === 'deep_decline' || sort === 'largest_decline';

  const emptyMessage =
    filter === 'watchlist'
      ? t('investing.watchlist.empty')
      : filter === 'owned'
        ? t('investing.portfolio.emptyFilter')
        : filter === 'deep_decline'
          ? t('investing.discovery.noDeepDeclines', { pct: declineThresholdPct })
          : searchQuery.trim().length > 0
            ? t('investing.search.noResults')
            : t('investing.discovery.noMatches');

  return (
    <View style={styles.flex}>
      <View style={styles.controlsWrap}>
        <View style={styles.searchRow}>
          <View style={styles.searchBar}>
            <Search size={16} color={colors.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={onChangeSearchQuery}
              placeholder={t('investing.search.placeholder')}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel={t('investing.search.placeholder')}
              style={styles.searchInput}
            />
            {searchQuery.length > 0 ? (
              <Pressable
                onPress={() => onChangeSearchQuery('')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('investing.search.clear')}
              >
                <X size={16} color={colors.textSecondary} />
              </Pressable>
            ) : null}
          </View>

          {!hideFilterControls ? (
            <Pressable
              onPress={onToggleAdvancedOpen}
              accessibilityRole="button"
              accessibilityState={{ expanded: advancedOpen }}
              accessibilityLabel={t('investing.filters.moreFilters')}
              style={[
                styles.filtersToggleBtn,
                (advancedOpen || hasAdvancedActive) && styles.filtersToggleBtnActive,
              ]}
            >
              <ArrowUpDown
                size={15}
                color={
                  advancedOpen || hasAdvancedActive ? colors.primaryAccent : colors.textSecondary
                }
              />
              {hasAdvancedActive ? <View style={styles.activeDot} /> : null}
            </Pressable>
          ) : null}
        </View>

        {!hideFilterControls ? (
          <View style={styles.primaryPillsRow}>
            <Pressable
              onPress={() => {
                onChangeFilter('all');
                onChangeSort('default');
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: isPrimaryAll }}
              style={[styles.primaryPill, isPrimaryAll && styles.primaryPillActive]}
            >
              <Text
                style={[styles.chipText, isPrimaryAll && styles.chipTextActive]}
                numberOfLines={2}
                maxFontSizeMultiplier={1.35}
              >
                {t('investing.filters.all')}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                onChangeFilter('deep_decline');
                onChangeSort('largest_decline');
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: isPrimaryDeclines }}
              style={[styles.primaryPill, isPrimaryDeclines && styles.primaryPillActive]}
            >
              <Text
                style={[styles.chipText, isPrimaryDeclines && styles.chipTextActive]}
                numberOfLines={2}
                maxFontSizeMultiplier={1.35}
              >
                {t('investing.discovery.deepDeclinesShort')}
              </Text>
            </Pressable>

            {assetClass === 'crypto' ? (
              <Pressable
                onPress={() => {
                  onChangeFilter('all');
                  onChangeSort('largest_gain');
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: isPrimaryCryptoGains }}
                style={[styles.primaryPill, isPrimaryCryptoGains && styles.primaryPillActive]}
              >
                <Text
                  style={[styles.chipText, isPrimaryCryptoGains && styles.chipTextActive]}
                  numberOfLines={2}
                  maxFontSizeMultiplier={1.35}
                >
                  {t('investing.discovery.biggestGainsShort')}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => {
                  onChangeFilter('dividends');
                  onChangeSort('dividend_desc');
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: isPrimaryDividends }}
                style={[styles.primaryPill, isPrimaryDividends && styles.primaryPillActive]}
              >
                <Text
                  style={[styles.chipText, isPrimaryDividends && styles.chipTextActive]}
                  numberOfLines={2}
                  maxFontSizeMultiplier={1.35}
                >
                  {t('investing.filters.dividends')}
                </Text>
              </Pressable>
            )}
          </View>
        ) : null}

        {!hideFilterControls && advancedOpen ? (
          <View style={styles.advancedPanel}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {advancedFilters.map((chip) => {
                const active = filter === chip.id;
                return (
                  <Pressable
                    key={chip.id}
                    onPress={() => onChangeFilter(active ? 'all' : chip.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                  >
                    <Text style={[styles.advChipText, active && styles.chipTextActive]}>
                      {chip.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {filter === 'deep_decline' ? (
              <View style={styles.thresholdRow}>
                <Text style={styles.thresholdLabel}>{t('investing.discovery.thresholdLabel')}</Text>
                {DECLINE_THRESHOLDS.map((th) => {
                  const active = declineThresholdPct === th;
                  return (
                    <Pressable
                      key={th}
                      onPress={() => onChangeDeclineThresholdPct(th)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={[styles.thresholdPill, active && styles.thresholdPillActive]}
                    >
                      <Text style={[styles.thresholdText, active && styles.thresholdTextActive]}>
                        -{th}%
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.sortRow}
            >
              <Text style={styles.sortPrefix}>{t('investing.sorting.label')}</Text>
              {sortChips.map((chip) => {
                const active = sort === chip.id;
                return (
                  <Pressable
                    key={chip.id}
                    onPress={() => onChangeSort(active ? 'default' : chip.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.sortChip, active && styles.sortChipActive]}
                  >
                    <Text style={[styles.sortText, active && styles.sortTextActive]}>
                      {chip.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {filter !== 'all' || sort !== 'default' ? (
              <Pressable
                onPress={() => {
                  onChangeFilter('all');
                  onChangeSort('default');
                }}
                style={styles.resetInlineBtn}
              >
                <Text style={styles.resetBtnText}>{t('investing.search.resetFilters')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.assetId}
        renderItem={({ item }) => (
          <MarketAssetRow
            item={item}
            language={language}
            onPress={onPressAsset}
            onToggleWatchlist={onToggleWatchlist}
            showDrawdownInsteadOfPrimary={showDrawdown}
          />
        )}
        ItemSeparatorComponent={Separator}
        contentContainerStyle={[styles.listContent, { paddingBottom: bottomPadding }]}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={7}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyText}>{emptyMessage}</Text>
            {!hideFilterControls && (filter !== 'all' || searchQuery.trim().length > 0) ? (
              <Pressable
                onPress={() => {
                  onChangeFilter('all');
                  onChangeSort('default');
                  onChangeSearchQuery('');
                }}
                style={styles.resetBtn}
              >
                <Text style={styles.resetBtnText}>{t('investing.search.resetFilters')}</Text>
              </Pressable>
            ) : null}
          </View>
        }
      />
    </View>
  );
}

export const MarketAssetListView = React.memo(MarketAssetListViewBase);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  controlsWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    paddingVertical: 6,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    color: colors.textPrimary,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    paddingVertical: 0,
  },
  filtersToggleBtn: {
    minWidth: 40,
    minHeight: 40,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filtersToggleBtnActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  activeDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: radii.full,
    backgroundColor: colors.primaryGlow,
  },
  primaryPillsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 6,
  },
  primaryPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 38,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 8,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPillActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  chipText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
  },
  chipTextActive: {
    color: colors.primaryAccent,
  },
  advancedPanel: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    padding: spacing.sm + 2,
    gap: spacing.sm,
  },
  chipRow: { gap: 6, alignItems: 'center' },
  filterChip: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  filterChipActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  advChipText: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  thresholdRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  thresholdLabel: { ...typography.micro, color: colors.textMuted, marginRight: 2 },
  thresholdPill: {
    borderRadius: radii.xs,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    backgroundColor: colors.surfaceElevated,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  thresholdPillActive: {
    borderColor: colors.dangerBorder,
    backgroundColor: colors.dangerSubtle,
  },
  thresholdText: { ...typography.micro, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  thresholdTextActive: { color: colors.dangerAccent },
  sortRow: { gap: 6, alignItems: 'center' },
  sortPrefix: { ...typography.micro, color: colors.textMuted, marginRight: 2 },
  sortChip: {
    borderRadius: radii.xs,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    backgroundColor: 'transparent',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  sortChipActive: {
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceElevated,
  },
  sortText: { ...typography.micro, color: colors.textMuted, fontSize: 11 },
  sortTextActive: { color: colors.textPrimary },
  resetInlineBtn: { alignSelf: 'flex-start' },
  listContent: { paddingHorizontal: spacing.lg },
  separator: { height: 1, backgroundColor: colors.borderSubtle },
  emptyWrap: { paddingVertical: spacing.xxl, alignItems: 'center', gap: spacing.sm },
  emptyText: { ...typography.secondary, color: colors.textMuted, textAlign: 'center' },
  resetBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.md,
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
  },
  resetBtnText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
});
