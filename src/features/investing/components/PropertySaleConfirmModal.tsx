import { AlertTriangle } from '@/components/icons';
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { findRealEstateSpec } from '@/config/markets';
import { quoteRealEstateSale } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, shadows, spacing, typography } from '@/theme';
import { formatDecimalNumber, formatMoney } from '@/utils/format';

export function PropertySaleConfirmModal({
  propertyId,
  onClose,
  onConfirm,
}: {
  readonly propertyId: string | null;
  readonly onClose: () => void;
  readonly onConfirm: (propertyId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const gameState = useGameStore((s) => s.gameState);
  const submittingRef = useRef(false);

  useEffect(() => {
    submittingRef.current = false;
  }, [propertyId]);

  const spec = propertyId ? findRealEstateSpec(propertyId) : undefined;
  const quote = useMemo(
    () => (propertyId ? quoteRealEstateSale(gameState, propertyId) : null),
    [gameState, propertyId],
  );

  if (!propertyId || !spec || !quote) {
    return null;
  }

  const propertyName = t(spec.nameKey);
  const proceedsText = formatMoney(quote.resaleValue, i18n.language, { compact: false });
  const lostRentText = formatMoney(quote.lostHourlyRent, i18n.language, { compact: true });
  const recoveryPctText = formatDecimalNumber(quote.resaleRecoveryPct, i18n.language, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });

  const handleConfirm = () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    onConfirm(propertyId);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.iconCircle}>
              <AlertTriangle size={22} color={colors.dangerAccent} />
            </View>

            <Text style={styles.title}>{t('investing.realEstate.sale.title')}</Text>
            <Text style={styles.propName}>{propertyName}</Text>

            <View style={styles.summaryBox}>
              <View style={styles.row}>
                <Text style={styles.label}>{t('investing.realEstate.sale.proceedsLabel')}</Text>
                <Text
                  style={styles.proceedsVal}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                >
                  {proceedsText}
                </Text>
              </View>
              <Text style={styles.recoveryNote}>
                {t('investing.realEstate.sale.recoveryNote', { pct: recoveryPctText })}
              </Text>

              <View style={styles.divider} />

              <View style={styles.row}>
                <Text style={styles.label}>{t('investing.realEstate.sale.lostRentLabel')}</Text>
                <Text style={styles.lostRentVal}>
                  {t('investing.realEstate.sale.lostRentValue', { amount: lostRentText })}
                </Text>
              </View>
            </View>

            <View style={styles.actionsRow}>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t('investing.realEstate.sale.cancelA11y', { name: propertyName })}
                style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
              >
                <Text style={styles.cancelBtnText} maxFontSizeMultiplier={1.3}>
                  {t('investing.realEstate.sale.cancelCta')}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleConfirm}
                accessibilityRole="button"
                accessibilityLabel={t('investing.realEstate.sale.confirmA11y', {
                  name: propertyName,
                  price: proceedsText,
                })}
                style={({ pressed }) => [styles.confirmBtn, pressed && styles.pressed]}
              >
                <Text style={styles.confirmBtnText} maxFontSizeMultiplier={1.3}>
                  {t('investing.realEstate.sale.confirmCta')}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '88%',
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.xl,
    overflow: 'hidden',
    ...shadows.elevated,
  },
  scrollContent: {
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: 'center',
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: radii.full,
    backgroundColor: colors.dangerSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.dangerBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typography.h2,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  propName: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  summaryBox: {
    width: '100%',
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  label: {
    ...typography.body,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  proceedsVal: {
    ...typography.h2,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  recoveryNote: {
    ...typography.caption,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: borderWidths.hairline,
    backgroundColor: colors.borderSubtle,
    marginVertical: spacing.xs,
  },
  lostRentVal: {
    ...typography.bodyMedium,
    color: colors.dangerAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  cancelBtn: {
    flex: 1,
    minWidth: 112,
    minHeight: 46,
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    textAlign: 'center',
  },
  confirmBtn: {
    flex: 1,
    minWidth: 112,
    minHeight: 46,
    backgroundColor: colors.danger,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
});
