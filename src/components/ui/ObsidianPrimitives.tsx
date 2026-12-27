import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  borderWidths,
  chartTheme,
  colors,
  financialStyles,
  fontFamilies,
  iconSizes,
  opacities,
  radii,
  shadows,
  spacing,
  typography,
} from '@/theme';

export type SurfaceTone = 'deep' | 'base' | 'surface' | 'elevated' | 'interactive' | 'glass';

const SURFACE_BG: Record<SurfaceTone, string> = {
  deep: colors.backgroundDeep,
  base: colors.background,
  surface: colors.surface,
  elevated: colors.surfaceElevated,
  interactive: colors.surfaceInteractive,
  glass: colors.glassSurface,
};

export interface SurfaceProps {
  readonly children: ReactNode;
  readonly tone?: SurfaceTone;
  readonly bordered?: boolean;
  readonly borderAccent?: 'default' | 'subtle' | 'strong' | 'primary' | 'prestige';
  readonly style?: StyleProp<ViewStyle>;
}

const BORDER_COLOR = {
  default: colors.border,
  subtle: colors.borderSubtle,
  strong: colors.borderStrong,
  primary: colors.primaryBorder,
  prestige: colors.prestigeBorder,
} as const;

export function Surface({
  children,
  tone = 'surface',
  bordered = true,
  borderAccent = 'default',
  style,
}: SurfaceProps) {
  return (
    <View
      style={[
        styles.surfaceBase,
        { backgroundColor: SURFACE_BG[tone] },
        bordered && {
          borderWidth: borderWidths.hairline,
          borderColor: BORDER_COLOR[borderAccent],
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export interface CardProps {
  readonly children: ReactNode;
  readonly elevated?: boolean;
  readonly selected?: boolean;
  readonly prestige?: boolean;
  readonly onPress?: PressableProps['onPress'];
  readonly disabled?: boolean;
  readonly style?: StyleProp<ViewStyle>;
}

export function Card({
  children,
  elevated = false,
  selected = false,
  prestige = false,
  onPress,
  disabled = false,
  style,
}: CardProps) {
  const borderAccent = selected ? 'primary' : prestige ? 'prestige' : 'default';
  const tone: SurfaceTone = elevated ? 'elevated' : 'surface';

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        style={({ pressed }) => [
          styles.cardBase,
          {
            backgroundColor: SURFACE_BG[tone],
            borderColor: BORDER_COLOR[borderAccent],
          },
          elevated && shadows.card,
          pressed && !disabled && styles.pressScaleSubtle,
          disabled && styles.disabledState,
          style,
        ]}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <Surface
      tone={tone}
      borderAccent={borderAccent}
      style={[styles.cardPadding, elevated && shadows.card, style]}
    >
      {children}
    </Surface>
  );
}

export function FinancialCard({
  children,
  selected = false,
  style,
}: {
  readonly children: ReactNode;
  readonly selected?: boolean;
  readonly style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card elevated selected={selected} style={[styles.financialCard, style]}>
      {children}
    </Card>
  );
}

export function MetricCard({
  label,
  value,
  hint,
  tone = 'default',
  icon,
  style,
}: {
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
  readonly tone?: 'default' | 'positive' | 'negative' | 'prestige' | 'primary';
  readonly icon?: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const valueColor =
    tone === 'positive'
      ? colors.successAccent
      : tone === 'negative'
        ? colors.dangerAccent
        : tone === 'prestige'
          ? colors.prestige
          : tone === 'primary'
            ? colors.primaryAccent
            : colors.textPrimary;

  return (
    <Surface tone="surface" borderAccent="subtle" style={[styles.metricCard, style]}>
      <View style={styles.metricHeader}>
        <Text style={styles.metricLabel} numberOfLines={1}>
          {label}
        </Text>
        {icon}
      </View>
      <Text
        style={[styles.metricValue, { color: valueColor }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {value}
      </Text>
      {hint ? (
        <Text style={styles.metricHint} numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </Surface>
  );
}

export function BalanceDisplay({
  label,
  amount,
  subtitle,
  tone = 'default',
  size = 'display',
}: {
  readonly label?: string;
  readonly amount: string;
  readonly subtitle?: string;
  readonly tone?: 'default' | 'positive' | 'negative' | 'prestige';
  readonly size?: 'display' | 'h1' | 'metric';
}) {
  const colorStyle =
    tone === 'positive'
      ? financialStyles.positiveText
      : tone === 'negative'
        ? financialStyles.negativeText
        : tone === 'prestige'
          ? financialStyles.prestigeText
          : { color: colors.textPrimary };

  return (
    <View style={styles.balanceWrap}>
      {label ? (
        <Text style={styles.balanceLabel} numberOfLines={1}>
          {label}
        </Text>
      ) : null}
      <Text
        style={[typography[size], financialStyles.tabularValue, colorStyle]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.62}
      >
        {amount}
      </Text>
      {subtitle ? (
        <Text style={styles.balanceSubtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

export function SectionHeader({
  title,
  meta,
  action,
}: {
  readonly title: string;
  readonly meta?: string;
  readonly action?: ReactNode;
}) {
  return (
    <View style={styles.sectionHeaderRow}>
      <View style={styles.sectionHeaderLeft}>
        <Text style={styles.sectionTitle} numberOfLines={1}>
          {title}
        </Text>
        {meta ? <Text style={styles.sectionMeta}>{meta}</Text> : null}
      </View>
      {action}
    </View>
  );
}

interface ActionButtonProps {
  readonly label: string;
  readonly onPress: PressableProps['onPress'];
  readonly disabled?: boolean;
  readonly icon?: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
}

export function PrimaryButton({ label, onPress, disabled = false, icon, style }: ActionButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btnBase,
        styles.btnPrimary,
        pressed && !disabled && styles.btnPrimaryPressed,
        disabled && styles.disabledState,
        style,
      ]}
    >
      {icon}
      <Text
        style={styles.btnPrimaryText}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.78}
        maxFontSizeMultiplier={1.35}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SecondaryButton({
  label,
  onPress,
  disabled = false,
  icon,
  style,
}: ActionButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btnBase,
        styles.btnSecondary,
        pressed && !disabled && styles.btnSecondaryPressed,
        disabled && styles.disabledState,
        style,
      ]}
    >
      {icon}
      <Text
        style={styles.btnSecondaryText}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.78}
        maxFontSizeMultiplier={1.35}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function GhostButton({ label, onPress, disabled = false, icon, style }: ActionButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btnBase,
        styles.btnGhost,
        pressed && !disabled && styles.pressOpacity,
        disabled && styles.disabledState,
        style,
      ]}
    >
      {icon}
      <Text
        style={styles.btnGhostText}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.78}
        maxFontSizeMultiplier={1.35}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  disabled = false,
  accessibilityLabel,
  style,
}: {
  readonly icon: ReactNode;
  readonly onPress: PressableProps['onPress'];
  readonly disabled?: boolean;
  readonly accessibilityLabel?: string;
  readonly style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.iconBtn,
        pressed && !disabled && styles.btnSecondaryPressed,
        disabled && styles.disabledState,
        style,
      ]}
    >
      {icon}
    </Pressable>
  );
}

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'danger' | 'warning' | 'info' | 'prestige';

const BADGE_PALETTE: Record<
  BadgeTone,
  { readonly bg: string; readonly border: string; readonly text: string }
> = {
  neutral: {
    bg: colors.surfaceElevated,
    border: colors.border,
    text: colors.textSecondary,
  },
  primary: {
    bg: colors.primarySubtle,
    border: colors.primaryBorder,
    text: colors.primaryAccent,
  },
  success: {
    bg: colors.successSubtle,
    border: colors.successBorder,
    text: colors.successAccent,
  },
  danger: {
    bg: colors.dangerSubtle,
    border: colors.dangerBorder,
    text: colors.dangerAccent,
  },
  warning: {
    bg: colors.warningSubtle,
    border: colors.warningBorder,
    text: colors.warning,
  },
  info: {
    bg: colors.infoSubtle,
    border: colors.infoBorder,
    text: colors.information,
  },
  prestige: {
    bg: colors.prestigeSubtle,
    border: colors.prestigeBorder,
    text: colors.prestige,
  },
};

export function StatusBadge({
  label,
  tone = 'neutral',
  icon,
  style,
}: {
  readonly label: string;
  readonly tone?: BadgeTone;
  readonly icon?: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const palette = BADGE_PALETTE[tone];
  return (
    <View
      style={[
        styles.badgePill,
        { backgroundColor: palette.bg, borderColor: palette.border },
        style,
      ]}
    >
      {icon}
      <Text style={[styles.badgeText, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function ProgressBar({
  ratio,
  tone = 'primary',
  height = 6,
  style,
}: {
  readonly ratio: number;
  readonly tone?: 'primary' | 'success' | 'warning' | 'prestige';
  readonly height?: number;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const fillColor =
    tone === 'success'
      ? colors.success
      : tone === 'warning'
        ? colors.warning
        : tone === 'prestige'
          ? colors.prestige
          : colors.primary;

  return (
    <View style={[styles.progressTrack, { height }, style]}>
      <View
        style={[
          styles.progressFill,
          { width: `${Math.round(clamped * 100)}%`, backgroundColor: fillColor },
        ]}
      />
    </View>
  );
}

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  readonly options: readonly SegmentedOption<T>[];
  readonly value: T;
  readonly onChange: (next: T) => void;
  readonly style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.segmentedTrack, style]}>
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => onChange(opt.value)}
            style={({ pressed }) => [
              styles.segmentedBtn,
              selected && styles.segmentedBtnActive,
              pressed && !selected && styles.pressOpacity,
            ]}
          >
            <Text
              style={[styles.segmentedText, selected && styles.segmentedTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
              maxFontSizeMultiplier={1.3}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  onPress,
  showDivider = false,
  style,
}: {
  readonly leading?: ReactNode;
  readonly title: string;
  readonly subtitle?: string;
  readonly trailing?: ReactNode;
  readonly onPress?: PressableProps['onPress'];
  readonly showDivider?: boolean;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const content = (
    <View style={[styles.listRowInner, showDivider && styles.listRowDivider, style]}>
      {leading ? <View style={styles.listRowLeading}>{leading}</View> : null}
      <View style={styles.listRowTextWrap}>
        <Text style={styles.listRowTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.listRowSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing ? <View style={styles.listRowTrailing}>{trailing}</View> : null}
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressOpacity]}
    >
      {content}
    </Pressable>
  );
}

export function AssetCard({
  children,
  selected = false,
  onPress,
  style,
}: {
  readonly children: ReactNode;
  readonly selected?: boolean;
  readonly onPress?: PressableProps['onPress'];
  readonly style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card selected={selected} onPress={onPress} style={style}>
      {children}
    </Card>
  );
}

export function BusinessCard({
  children,
  onPress,
  style,
}: {
  readonly children: ReactNode;
  readonly onPress?: PressableProps['onPress'];
  readonly style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card elevated onPress={onPress} style={style}>
      {children}
    </Card>
  );
}

export function TransactionRow({
  title,
  timestampLabel,
  amountLabel,
  positive,
}: {
  readonly title: string;
  readonly timestampLabel: string;
  readonly amountLabel: string;
  readonly positive: boolean;
}) {
  return (
    <ListRow
      showDivider
      title={title}
      subtitle={timestampLabel}
      trailing={
        <Text
          style={[
            styles.txAmount,
            positive ? financialStyles.positiveText : financialStyles.negativeText,
          ]}
          numberOfLines={1}
        >
          {amountLabel}
        </Text>
      }
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  style,
}: {
  readonly icon?: ReactNode;
  readonly title: string;
  readonly description?: string;
  readonly style?: StyleProp<ViewStyle>;
}) {
  return (
    <Surface tone="surface" borderAccent="subtle" style={[styles.emptyStateBox, style]}>
      {icon ? <View style={styles.emptyIconWrap}>{icon}</View> : null}
      <Text style={styles.emptyTitle}>{title}</Text>
      {description ? <Text style={styles.emptyDesc}>{description}</Text> : null}
    </Surface>
  );
}

export function LoadingState({
  label,
}: {
  readonly label?: string;
}) {
  return (
    <View style={styles.loadingWrap}>
      <ActivityIndicator size={iconSizes.lg} color={colors.primaryAccent} />
      {label ? <Text style={styles.loadingText}>{label}</Text> : null}
    </View>
  );
}

export function ChartContainer({
  title,
  rightSlot,
  children,
  style,
}: {
  readonly title?: string;
  readonly rightSlot?: ReactNode;
  readonly children: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
}) {
  return (
    <Surface
      tone="surface"
      borderAccent="default"
      style={[styles.chartContainer, { backgroundColor: chartTheme.background }, style]}
    >
      {title || rightSlot ? (
        <View style={styles.chartHeader}>
          {title ? <Text style={styles.chartTitle}>{title}</Text> : <View />}
          {rightSlot}
        </View>
      ) : null}
      {children}
    </Surface>
  );
}

export function ObsidianModal({
  visible,
  onRequestClose,
  children,
}: {
  readonly visible: boolean;
  readonly onRequestClose?: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onRequestClose}>
      <KeyboardAvoidingView
        style={styles.modalBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={[styles.modalCard, shadows.modal]}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.modalScrollContent}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function BottomSheet({
  visible,
  onRequestClose,
  children,
}: {
  readonly visible: boolean;
  readonly onRequestClose?: () => void;
  readonly children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onRequestClose}>
      <KeyboardAvoidingView
        style={styles.sheetBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View
          style={[
            styles.sheetCard,
            shadows.modal,
            { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) },
          ]}
        >
          <View style={styles.sheetHandle} />
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.sheetScrollContent}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  surfaceBase: {
    borderRadius: radii.lg,
  },
  cardBase: {
    borderRadius: radii.xl,
    borderWidth: borderWidths.hairline,
    padding: spacing.lg,
  },
  cardPadding: {
    borderRadius: radii.xl,
    padding: spacing.lg,
  },
  financialCard: {
    gap: spacing.md,
  },
  metricCard: {
    padding: spacing.md,
    gap: spacing.xs,
    flex: 1,
    minWidth: 0,
  },
  metricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  metricLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
    minWidth: 0,
  },
  metricValue: {
    ...typography.metric,
  },
  metricHint: {
    ...typography.micro,
    color: colors.textMuted,
  },
  balanceWrap: {
    gap: spacing.xs,
  },
  balanceLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  balanceSubtitle: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  sectionTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  sectionMeta: {
    ...typography.caption,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  btnBase: {
    minHeight: 48,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  btnPrimary: {
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
  },
  btnPrimaryPressed: {
    backgroundColor: colors.primaryPressed,
    transform: [{ scale: 0.985 }],
  },
  btnPrimaryText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.semibold,
    textAlign: 'center',
  },
  btnSecondary: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
  },
  btnSecondaryPressed: {
    backgroundColor: colors.surfaceInteractive,
    transform: [{ scale: 0.985 }],
  },
  btnSecondaryText: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    textAlign: 'center',
  },
  btnGhost: {
    backgroundColor: 'transparent',
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
  btnGhostText: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    textAlign: 'center',
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radii.sm,
    borderWidth: borderWidths.hairline,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    maxWidth: '100%',
    flexShrink: 1,
  },
  badgeText: {
    ...typography.micro,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  progressTrack: {
    width: '100%',
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  segmentedTrack: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.xs,
    gap: spacing.xs,
  },
  segmentedBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  segmentedBtnActive: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
  },
  segmentedText: {
    ...typography.secondary,
    color: colors.textMuted,
    fontFamily: fontFamilies.semibold,
    textAlign: 'center',
  },
  segmentedTextActive: {
    color: colors.textPrimary,
  },
  listRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingVertical: spacing.md,
  },
  listRowDivider: {
    borderBottomWidth: borderWidths.hairline,
    borderBottomColor: colors.borderSubtle,
  },
  listRowLeading: {
    flexShrink: 0,
  },
  listRowTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: spacing.xxs,
  },
  listRowTitle: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  listRowSubtitle: {
    ...typography.caption,
    color: colors.textMuted,
  },
  listRowTrailing: {
    flexShrink: 0,
  },
  txAmount: {
    ...typography.bodyMedium,
    fontFamily: fontFamilies.semibold,
  },
  emptyStateBox: {
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  emptyIconWrap: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  emptyDesc: {
    ...typography.secondary,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  loadingWrap: {
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  loadingText: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  chartContainer: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  chartTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '88%',
    backgroundColor: colors.glassElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.xxl,
    overflow: 'hidden',
  },
  modalScrollContent: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'flex-end',
  },
  sheetCard: {
    maxHeight: '88%',
    backgroundColor: colors.glassElevated,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    borderTopWidth: borderWidths.hairline,
    borderLeftWidth: borderWidths.hairline,
    borderRightWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  sheetScrollContent: {
    gap: spacing.md,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: radii.full,
    backgroundColor: colors.borderStrong,
    marginBottom: spacing.xs,
  },
  pressScaleSubtle: {
    opacity: opacities.pressed,
    transform: [{ scale: 0.985 }],
  },
  pressOpacity: {
    opacity: opacities.pressed,
  },
  disabledState: {
    opacity: opacities.disabled,
  },
});
