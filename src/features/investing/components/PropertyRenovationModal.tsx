import { Check, TrendingUp, Wrench, X } from '@/components/icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ECONOMY_CONFIG } from '@/config/economy';
import { findRealEstateSpec } from '@/config/markets';
import {
  quoteRealEstateRenovation,
  type PropertyRenovationTrack,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, shadows, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

export function PropertyRenovationModal({
  propertyId,
  onClose,
  onConfirm,
}: {
  readonly propertyId: string | null;
  readonly onClose: () => void;
  readonly onConfirm: (propertyId: string, track: PropertyRenovationTrack) => void;
}) {
  const { t, i18n } = useTranslation();
  const gameState = useGameStore((s) => s.gameState);
  const [selectedTrack, setSelectedTrack] = useState<PropertyRenovationTrack>('rental');
  const submittingRef = useRef(false);

  useEffect(() => {
    submittingRef.current = false;
  }, [propertyId]);

  const spec = propertyId ? findRealEstateSpec(propertyId) : undefined;
  const rentalQuote = useMemo(
    () => (propertyId ? quoteRealEstateRenovation(gameState, propertyId, 'rental') : null),
    [gameState, propertyId],
  );
  const valueQuote = useMemo(
    () => (propertyId ? quoteRealEstateRenovation(gameState, propertyId, 'value') : null),
    [gameState, propertyId],
  );

  if (!propertyId || !spec || !rentalQuote || !valueQuote) {
    return null;
  }

  const isValueUnavailable =
    !valueQuote.isEligible && valueQuote.reason === 'value_renovation_cap_reached';
  const activeQuote = selectedTrack === 'value' ? valueQuote : rentalQuote;
  const isMaxLevel = activeQuote.currentLevel >= ECONOMY_CONFIG.REAL_ESTATE_MAX_UPGRADES;
  const canConfirm = activeQuote.ok && activeQuote.isEligible && !isMaxLevel;

  const handleConfirm = () => {
    if (!canConfirm || submittingRef.current) return;
    submittingRef.current = true;
    onConfirm(propertyId, selectedTrack);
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
            <View style={styles.headerRow}>
              <View style={styles.titleCol}>
                <Text style={styles.title}>{t('investing.realEstate.renovation.title')}</Text>
                <Text style={styles.subtitle}>{t(spec.nameKey)}</Text>
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('investing.realEstate.renovation.cancelCta')}
                style={styles.closeBtn}
              >
                <X size={18} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.levelBadge}>
              <Text style={styles.levelBadgeText}>
                {t('investing.realEstate.renovation.levelTransition', {
                  current: activeQuote.currentLevel,
                  next: activeQuote.nextLevel,
                })}
              </Text>
            </View>

            <Text style={styles.prompt}>{t('investing.realEstate.renovation.choosePrompt')}</Text>

            <Pressable
              onPress={() => setSelectedTrack('rental')}
              accessibilityRole="radio"
              accessibilityState={{ selected: selectedTrack === 'rental' }}
              style={[
                styles.trackCard,
                selectedTrack === 'rental' && styles.trackCardSelected,
              ]}
            >
              <View style={styles.trackHeader}>
                <View style={styles.trackTitleRow}>
                  <TrendingUp
                    size={16}
                    color={selectedTrack === 'rental' ? colors.primaryAccent : colors.textSecondary}
                  />
                  <Text style={styles.trackTitle}>
                    {t('investing.realEstate.renovation.trackRentalTitle')}
                  </Text>
                </View>
                {selectedTrack === 'rental' ? (
                  <View style={styles.checkPill}>
                    <Check size={13} color={colors.textOnPrimary} />
                  </View>
                ) : null}
              </View>
              <Text style={styles.trackPositive}>
                {t('investing.realEstate.renovation.trackRentalDelta', {
                  amount: formatMoney(rentalQuote.addedHourlyRent, i18n.language, { compact: true }),
                })}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                if (!isValueUnavailable) {
                  setSelectedTrack('value');
                }
              }}
              disabled={isValueUnavailable}
              accessibilityRole="radio"
              accessibilityState={{
                selected: selectedTrack === 'value' && !isValueUnavailable,
                disabled: isValueUnavailable,
              }}
              style={[
                styles.trackCard,
                selectedTrack === 'value' && !isValueUnavailable && styles.trackCardSelected,
                isValueUnavailable && styles.trackCardDisabled,
              ]}
            >
              <View style={styles.trackHeader}>
                <View style={styles.trackTitleRow}>
                  <Wrench
                    size={16}
                    color={
                      isValueUnavailable
                        ? colors.textDisabled
                        : selectedTrack === 'value'
                          ? colors.primaryAccent
                          : colors.textSecondary
                    }
                  />
                  <Text style={[styles.trackTitle, isValueUnavailable && styles.trackTitleDisabled]}>
                    {t('investing.realEstate.renovation.trackValueTitle')}
                  </Text>
                </View>
                {selectedTrack === 'value' && !isValueUnavailable ? (
                  <View style={styles.checkPill}>
                    <Check size={13} color={colors.textOnPrimary} />
                  </View>
                ) : null}
              </View>
              {isValueUnavailable ? (
                <Text style={styles.trackUnavailableText}>
                  {t('investing.realEstate.renovation.valueCapReached')}
                </Text>
              ) : (
                <>
                  <Text style={styles.trackPositive}>
                    {t('investing.realEstate.renovation.trackValueRentDelta', {
                      amount: formatMoney(valueQuote.addedHourlyRent, i18n.language, {
                        compact: true,
                      }),
                    })}
                  </Text>
                  <Text style={styles.trackSecondary}>
                    {t('investing.realEstate.renovation.trackValueResaleDelta', {
                      amount: formatMoney(valueQuote.addedResaleValue, i18n.language, {
                        compact: true,
                      }),
                    })}
                  </Text>
                </>
              )}
            </Pressable>

            <View style={styles.previewBox}>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>
                  {t('investing.realEstate.renovation.currentRentLabel')}
                </Text>
                <Text style={styles.previewVal}>
                  {formatMoney(activeQuote.currentHourlyRent, i18n.language, { compact: true })}
                </Text>
              </View>
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>
                  {t('investing.realEstate.renovation.newRentLabel')}
                </Text>
                <Text style={[styles.previewVal, styles.previewValHighlight]}>
                  {formatMoney(activeQuote.expectedHourlyRent, i18n.language, { compact: true })}
                </Text>
              </View>
              <View style={[styles.previewRow, styles.costDivider]}>
                <Text style={styles.costLabel}>
                  {t('investing.realEstate.renovation.costLabel')}
                </Text>
                <Text style={styles.costVal}>
                  {formatMoney(activeQuote.cost, i18n.language, { compact: true })}
                </Text>
              </View>
            </View>

            {!activeQuote.canAfford && !isMaxLevel ? (
              <Text style={styles.errorText}>
                {t('investing.realEstate.renovation.insufficientFunds')}
              </Text>
            ) : null}

            <View style={styles.actionsRow}>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t('investing.realEstate.renovation.cancelCta')}
                style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
              >
                <Text style={styles.cancelBtnText} maxFontSizeMultiplier={1.3}>
                  {t('investing.realEstate.renovation.cancelCta')}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleConfirm}
                disabled={!canConfirm}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canConfirm }}
                style={({ pressed }) => [
                  styles.confirmBtn,
                  !canConfirm && styles.confirmBtnDisabled,
                  pressed && canConfirm && styles.pressed,
                ]}
              >
                <Text
                  style={[styles.confirmBtnText, !canConfirm && styles.confirmBtnTextDisabled]}
                  maxFontSizeMultiplier={1.3}
                >
                  {t('investing.realEstate.renovation.confirmCta')}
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
    maxWidth: 400,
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
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  closeBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    backgroundColor: colors.surface,
  },
  levelBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  levelBadgeText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  prompt: {
    ...typography.body,
    color: colors.textSecondary,
  },
  trackCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: 4,
    minHeight: 68,
  },
  trackCardSelected: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryGlow,
  },
  trackCardDisabled: {
    backgroundColor: colors.surfaceInteractive,
    borderColor: colors.borderSubtle,
    opacity: 0.72,
  },
  trackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  trackTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
    minWidth: 0,
  },
  trackTitle: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
  },
  trackTitleDisabled: {
    color: colors.textDisabled,
  },
  trackUnavailableText: {
    ...typography.caption,
    color: colors.textMuted,
  },
  checkPill: {
    width: 22,
    height: 22,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  trackPositive: {
    ...typography.bodyMedium,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  trackSecondary: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  previewBox: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  previewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  previewLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  previewVal: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  previewValHighlight: {
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  costDivider: {
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.border,
    paddingTop: spacing.xs,
    marginTop: 2,
  },
  costLabel: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  costVal: {
    ...typography.h2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  errorText: {
    ...typography.caption,
    color: colors.dangerAccent,
    textAlign: 'center',
  },
  actionsRow: {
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
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnDisabled: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
  confirmBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    textAlign: 'center',
  },
  confirmBtnTextDisabled: {
    color: colors.textDisabled,
  },
  pressed: {
    opacity: 0.85,
  },
});
