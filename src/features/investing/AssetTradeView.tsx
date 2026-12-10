import { ArrowLeft } from 'lucide-react-native';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandLogo, type BrandAssetKind } from '@/components/BrandLogo';
import type { MoneyString } from '@/engine';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

import { getPriceDeltaInfo } from './marketFormatters';

interface AssetTradeViewProps {
  readonly kind: BrandAssetKind;
  readonly assetId: string;
  readonly title: string;
  readonly assetName: string;
  readonly assetSubtitle: string;
  readonly fallbackColor: string;
  readonly fallbackLabel: string;
  readonly balance: MoneyString;
  readonly balanceLabel: string;
  readonly currentPrice: MoneyString;
  readonly previousPrice: MoneyString;
  readonly quantityLabel: string;
  readonly quantityText: string;
  readonly onChangeQuantityText: (next: string) => void;
  readonly maxLabel: string;
  readonly onPressMax: () => void;
  readonly availableLabel: string;
  readonly summaryLabel: string;
  readonly summaryMoney: MoneyString;
  readonly ctaLabel: string;
  readonly canSubmit: boolean;
  readonly insufficientFundsHint?: string | null;
  readonly onSubmit: () => void;
  readonly onBack: () => void;
  readonly allowDecimal: boolean;
  readonly language: string;
}

export function AssetTradeView({
  kind,
  assetId,
  title,
  assetName,
  assetSubtitle,
  fallbackColor,
  fallbackLabel,
  balance,
  balanceLabel,
  currentPrice,
  previousPrice,
  quantityLabel,
  quantityText,
  onChangeQuantityText,
  maxLabel,
  onPressMax,
  availableLabel,
  summaryLabel,
  summaryMoney,
  ctaLabel,
  canSubmit,
  insufficientFundsHint,
  onSubmit,
  onBack,
  allowDecimal,
  language,
}: AssetTradeViewProps) {
  const insets = useSafeAreaInsets();
  const safeTop = useSafeTopInset();
  const delta = getPriceDeltaInfo(currentPrice, previousPrice);

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingTop: safeTop + spacing.sm, paddingBottom: insets.bottom + spacing.xl },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={onBack} hitSlop={12} style={styles.backBtn}>
          <ArrowLeft size={24} color={colors.textPrimary} />
        </Pressable>

        <Text style={styles.screenTitle}>{title}</Text>

        <View style={styles.balanceRow}>
          <Text style={styles.balanceCaption} numberOfLines={1}>
            {balanceLabel}
          </Text>
          <Text
            style={styles.balanceValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
          >
            {formatMoney(balance, language, { compact: false })}
          </Text>
        </View>

        <View style={styles.hairline} />

        <View style={styles.assetRow}>
          <BrandLogo
            id={assetId}
            kind={kind}
            size={44}
            fallbackColor={fallbackColor}
            fallbackLabel={fallbackLabel}
          />
          <View style={styles.assetMeta}>
            <Text style={styles.assetName} numberOfLines={1}>
              {assetName}
            </Text>
            <Text style={styles.assetSub} numberOfLines={1}>
              {assetSubtitle}
            </Text>
          </View>
          <View style={styles.assetPriceCol}>
            <Text
              style={styles.assetPrice}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {formatMoney(currentPrice, language, { compact: false })}
            </Text>
            <Text
              style={[
                styles.assetDelta,
                { color: delta.isUp ? colors.successAccent : colors.dangerAccent },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {delta.signChar} {formatMoney(delta.absDeltaMoney, language, { compact: false })} (
              {delta.pctText})
            </Text>
          </View>
        </View>

        <View style={styles.hairline} />

        <Text style={styles.fieldLabel}>{quantityLabel}</Text>

        <View style={styles.inputRow}>
          <TextInput
            value={quantityText}
            onChangeText={onChangeQuantityText}
            keyboardType={allowDecimal ? 'decimal-pad' : 'number-pad'}
            placeholder="0"
            placeholderTextColor={colors.textMuted}
            selectTextOnFocus
            style={styles.input}
          />
          <Pressable
            onPress={onPressMax}
            hitSlop={8}
            style={({ pressed }) => [styles.maxBtn, pressed && styles.pressed]}
          >
            <Text style={styles.maxBtnText}>{maxLabel}</Text>
          </Pressable>
        </View>

        <Text style={styles.availableText}>{availableLabel}</Text>

        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel} numberOfLines={1}>
            {summaryLabel}
          </Text>
          <Text
            style={styles.summaryValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
          >
            {formatMoney(summaryMoney, language, { compact: false })}
          </Text>
        </View>

        {insufficientFundsHint ? (
          <Text style={styles.errorHint}>{insufficientFundsHint}</Text>
        ) : null}

        <Pressable
          onPress={onSubmit}
          disabled={!canSubmit}
          style={({ pressed }) => [
            styles.submitBtn,
            !canSubmit && styles.submitBtnDisabled,
            pressed && canSubmit && styles.pressed,
          ]}
        >
          <Text
            style={[styles.submitBtnText, !canSubmit && styles.submitBtnTextDisabled]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            {ctaLabel}
          </Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: spacing.lg,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  screenTitle: {
    ...typography.h1,
    color: colors.textPrimary,
    fontSize: 28,
    marginBottom: spacing.md,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  balanceCaption: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 16,
    flexShrink: 0,
  },
  balanceValue: {
    ...typography.h2,
    color: colors.textPrimary,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
    flex: 1,
    minWidth: 0,
  },
  hairline: {
    height: 1,
    backgroundColor: colors.border,
  },
  assetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  assetMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  assetName: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
    fontSize: 16,
    color: colors.textPrimary,
  },
  assetSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  assetPriceCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
    maxWidth: '48%',
    gap: 2,
  },
  assetPrice: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
    fontSize: 16,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  assetDelta: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  fieldLabel: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 16,
    marginTop: spacing.xl,
    marginBottom: spacing.xs,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: colors.primary,
    paddingBottom: spacing.xs,
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    fontSize: 22,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
    paddingVertical: 4,
    fontVariant: ['tabular-nums'],
  },
  maxBtn: {
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radii.sm,
  },
  maxBtnText: {
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  availableText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    fontSize: 13,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
  },
  summaryLabel: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 16,
    flexShrink: 0,
  },
  summaryValue: {
    ...typography.h2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    flex: 1,
    minWidth: 0,
  },
  errorHint: {
    ...typography.caption,
    color: colors.danger,
    marginBottom: spacing.sm,
    fontFamily: fontFamilies.semibold,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    opacity: 0.72,
  },
  submitBtnText: {
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    fontSize: 16,
  },
  submitBtnTextDisabled: {
    color: colors.textDisabled,
  },
  pressed: {
    opacity: 0.85,
  },
});
