import { ArrowLeft, Info } from '@/components/icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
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
import { formatAssetPrice, formatMoney } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

import { getPriceDeltaInfo } from './marketFormatters';

export interface QuickPresetChip {
  readonly key: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}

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
  readonly initialQuotedPrice?: MoneyString;
  readonly quantityLabel: string;
  readonly quantityText: string;
  readonly onChangeQuantityText: (next: string) => void;
  readonly maxLabel: string;
  readonly onPressMax: () => void;
  readonly quickChips?: readonly QuickPresetChip[];
  readonly availableLabel: string;
  readonly subtotalLabel?: string;
  readonly subtotalMoney?: MoneyString;
  readonly feeLabel?: string;
  readonly feeMoney?: MoneyString;
  readonly summaryLabel: string;
  readonly summaryMoney: MoneyString;
  readonly secondaryInfoLabel?: string;
  readonly secondaryInfoValue?: string;
  readonly secondaryInfoTone?: 'pos' | 'neg' | 'neutral';
  readonly tertiaryInfoLabel?: string;
  readonly tertiaryInfoValue?: string;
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
  initialQuotedPrice,
  quantityLabel,
  quantityText,
  onChangeQuantityText,
  maxLabel,
  onPressMax,
  quickChips,
  availableLabel,
  subtotalLabel,
  subtotalMoney,
  feeLabel,
  feeMoney,
  summaryLabel,
  summaryMoney,
  secondaryInfoLabel,
  secondaryInfoValue,
  secondaryInfoTone = 'neutral',
  tertiaryInfoLabel,
  tertiaryInfoValue,
  ctaLabel,
  canSubmit,
  insufficientFundsHint,
  onSubmit,
  onBack,
  allowDecimal,
  language,
}: AssetTradeViewProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const safeTop = useSafeTopInset();
  const submittingRef = useRef(false);

  const delta = getPriceDeltaInfo(currentPrice, previousPrice, language);
  const priceChangedSinceOpen =
    initialQuotedPrice !== undefined && initialQuotedPrice !== currentPrice;

  const handleSafeSubmit = () => {
    if (!canSubmit || submittingRef.current) return;
    submittingRef.current = true;
    try {
      onSubmit();
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingTop: safeTop + spacing.sm, paddingBottom: insets.bottom + 84 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={onBack}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={styles.backBtn}
        >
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
              {formatAssetPrice(currentPrice, language)}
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
              {delta.signChar} {formatAssetPrice(delta.absDeltaMoney, language)} (
              {delta.pctText})
            </Text>
          </View>
        </View>

        {priceChangedSinceOpen ? (
          <View style={styles.priceNotice}>
            <Info size={14} color={colors.warning} />
            <Text style={styles.priceNoticeText}>
              {t('investing.trade.priceUpdatedNotice', {
                price: formatAssetPrice(currentPrice, language),
              })}
            </Text>
          </View>
        ) : null}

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
            accessibilityLabel={quantityLabel}
            style={styles.input}
          />
          <Pressable
            onPress={onPressMax}
            hitSlop={8}
            accessibilityRole="button"
            style={({ pressed }) => [styles.maxBtn, pressed && styles.pressed]}
          >
            <Text style={styles.maxBtnText}>{maxLabel}</Text>
          </Pressable>
        </View>

        {quickChips && quickChips.length > 0 ? (
          <View style={styles.chipsRow}>
            {quickChips.map((chip) => (
              <Pressable
                key={chip.key}
                disabled={chip.disabled}
                onPress={chip.onPress}
                accessibilityRole="button"
                accessibilityState={{ disabled: Boolean(chip.disabled) }}
                style={({ pressed }) => [
                  styles.quickChip,
                  chip.disabled && styles.quickChipDisabled,
                  pressed && !chip.disabled && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.quickChipText,
                    chip.disabled && styles.quickChipTextDisabled,
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={styles.availableText}>{availableLabel}</Text>

        <View style={styles.quoteBox}>
          {subtotalLabel && subtotalMoney !== undefined ? (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel} numberOfLines={1}>
                {subtotalLabel}
              </Text>
              <Text style={styles.breakdownValue} numberOfLines={1}>
                {formatMoney(subtotalMoney, language, { compact: false })}
              </Text>
            </View>
          ) : null}

          {feeLabel && feeMoney !== undefined ? (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel} numberOfLines={1}>
                {feeLabel}
              </Text>
              <Text style={styles.breakdownValue} numberOfLines={1}>
                {formatMoney(feeMoney, language, { compact: false })}
              </Text>
            </View>
          ) : null}

          <View style={styles.summaryDivider} />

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

          {secondaryInfoLabel && secondaryInfoValue ? (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel} numberOfLines={1}>
                {secondaryInfoLabel}
              </Text>
              <Text
                style={[
                  styles.breakdownValue,
                  secondaryInfoTone === 'pos' && styles.posText,
                  secondaryInfoTone === 'neg' && styles.negText,
                ]}
                numberOfLines={1}
              >
                {secondaryInfoValue}
              </Text>
            </View>
          ) : null}

          {tertiaryInfoLabel && tertiaryInfoValue ? (
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel} numberOfLines={1}>
                {tertiaryInfoLabel}
              </Text>
              <Text style={styles.breakdownValue} numberOfLines={1}>
                {tertiaryInfoValue}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.executionDisclaimer}>
          {t('investing.trade.executionDisclaimer')}
        </Text>

        {insufficientFundsHint ? (
          <Text style={styles.errorHint}>{insufficientFundsHint}</Text>
        ) : null}

        <Pressable
          onPress={handleSafeSubmit}
          disabled={!canSubmit}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSubmit }}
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
  flex: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg },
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
    fontSize: 26,
    marginBottom: spacing.sm,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  balanceCaption: {
    ...typography.secondary,
    color: colors.textSecondary,
    flexShrink: 0,
  },
  balanceValue: {
    ...typography.h3,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    flex: 1,
    minWidth: 0,
  },
  hairline: { height: 1, backgroundColor: colors.borderSubtle },
  assetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  assetMeta: { flex: 1, minWidth: 0, gap: 2 },
  assetName: { ...typography.body, fontFamily: fontFamilies.bold, color: colors.textPrimary },
  assetSub: { ...typography.caption, color: colors.textSecondary },
  assetPriceCol: { alignItems: 'flex-end', flexShrink: 0, maxWidth: '48%', gap: 2 },
  assetPrice: {
    ...typography.body,
    fontFamily: fontFamilies.bold,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  assetDelta: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  priceNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    backgroundColor: colors.warningSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.warningBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
    marginBottom: spacing.sm,
  },
  priceNoticeText: {
    ...typography.micro,
    color: colors.warning,
    flex: 1,
  },
  fieldLabel: {
    ...typography.secondary,
    color: colors.textSecondary,
    marginTop: spacing.lg,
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
    fontSize: 13.5,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing.xs + 2,
    marginTop: spacing.sm,
  },
  quickChip: {
    flex: 1,
    minWidth: 0,
    minHeight: 36,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingVertical: 7,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipDisabled: {
    opacity: 0.4,
  },
  quickChipText: {
    ...typography.micro,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  quickChipTextDisabled: {
    color: colors.textDisabled,
  },
  availableText: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.xs + 2,
  },
  quoteBox: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    padding: spacing.md,
    marginTop: spacing.md,
    gap: spacing.xs + 2,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  breakdownLabel: { ...typography.caption, color: colors.textSecondary, flexShrink: 1 },
  breakdownValue: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  summaryDivider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginVertical: 2,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  summaryLabel: { ...typography.bodyMedium, color: colors.textPrimary, flexShrink: 0 },
  summaryValue: {
    ...typography.h3,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    flex: 1,
    minWidth: 0,
  },
  executionDisclaimer: {
    ...typography.micro,
    color: colors.textMuted,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
    lineHeight: 15,
  },
  errorHint: {
    ...typography.caption,
    color: colors.dangerAccent,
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
  submitBtnText: { color: colors.textOnPrimary, fontFamily: fontFamilies.bold, fontSize: 16 },
  submitBtnTextDisabled: { color: colors.textDisabled },
  posText: { color: colors.successAccent },
  negText: { color: colors.dangerAccent },
  pressed: { opacity: 0.85 },
});
