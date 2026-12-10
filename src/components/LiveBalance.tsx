import { Wallet } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { gteMoney, toDecimal, type MoneyString } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

/**
 * Primitive boolean selector so affordance buttons only re-render on the exact
 * tick affordability crosses `cost`, never on every 1-second balance change.
 */
export function useCanAfford(cost: MoneyString | null): boolean {
  return useGameStore((s) => cost !== null && gteMoney(s.gameState.profile.balance, cost));
}

export interface LiveBalanceLineProps {
  readonly style?: StyleProp<TextStyle>;
  readonly valueStyle?: StyleProp<TextStyle>;
  readonly compact?: boolean;
}

export const LiveBalanceLine = memo(function LiveBalanceLine({
  style,
  valueStyle,
  compact = false,
}: LiveBalanceLineProps) {
  const { t, i18n } = useTranslation();
  const balance = useGameStore((s) => s.gameState.profile.balance);

  return (
    <Text style={style} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>
      {t('earnings.balanceLabel')}{' '}
      <Text style={valueStyle}>{formatMoney(balance, i18n.language, { compact })}</Text>
    </Text>
  );
});

export const LiveStickyBalanceFooter = memo(function LiveStickyBalanceFooter() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const balance = useGameStore((s) => s.gameState.profile.balance);

  const useCompact = toDecimal(balance).abs().gte('1000000000000');

  return (
    <View style={[styles.stickyBalanceBar, { paddingBottom: Math.max(spacing.md, insets.bottom) }]}>
      <View style={styles.stickyBalanceLeft}>
        <Wallet size={16} color={colors.successAccent} />
        <Text style={styles.stickyBalanceLabel} numberOfLines={1}>
          {t('businesses.balanceLabel')}:
        </Text>
      </View>
      <Text
        style={styles.stickyBalanceValue}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.62}
      >
        {formatMoney(balance, i18n.language, { compact: useCompact })}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  stickyBalanceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.glassSurface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  stickyBalanceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
  },
  stickyBalanceLabel: {
    ...typography.body,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  stickyBalanceValue: {
    ...typography.bodyMedium,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    minWidth: 0,
  },
});
