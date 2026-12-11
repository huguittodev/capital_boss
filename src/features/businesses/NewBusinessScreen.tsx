import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  BUSINESS_CATEGORIES,
  type ActiveBusinessSectorId,
  type BusinessCategoryMeta,
} from '@/config/businesses';
import {
  getSectorOpeningPreview,
  gtMoney,
  gteMoney,
  subMoney,
  type SectorOpeningPreview,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { SectorBadgeIcon, StickyBalanceFooter } from './BusinessesScreen';

export function NewBusinessScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const economy = useGameStore((s) => s.gameState.economy);
  const buyBusiness = useGameStore((s) => s.buyBusiness);

  const [confirmSector, setConfirmSector] = useState<ActiveBusinessSectorId | null>(null);
  const [companyName, setCompanyName] = useState('');

  const previewsBySector = useMemo(() => {
    const map = new Map<ActiveBusinessSectorId, SectorOpeningPreview>();
    for (const cat of BUSINESS_CATEGORIES) {
      map.set(cat.sectorId, getSectorOpeningPreview(cat.sectorId, economy, economy.lastUpdatedAtMs));
    }
    return map;
  }, [economy]);

  const handleCategorySelect = (cat: BusinessCategoryMeta) => {
    setConfirmSector(cat.sectorId);
    setCompanyName(t(cat.defaultBusinessNameKey));
  };

  const selectedPreview = confirmSector ? previewsBySector.get(confirmSector) ?? null : null;
  const launchCost = selectedPreview?.cost ?? '0.00';
  const canAffordLaunch = gteMoney(balance, launchCost);
  const launchRemaining = canAffordLaunch ? '0.00' : subMoney(launchCost, balance);

  const handleConfirmLaunch = () => {
    if (!confirmSector) return;
    const ok = buyBusiness(confirmSector, companyName);
    if (ok) {
      setConfirmSector(null);
      router.replace('/businesses');
    }
  };

  return (
    <View style={styles.screenRoot}>
      <ScreenContainer>
        <PageHeader title={t('businesses.chooseCategory')} />

        <View style={styles.grid}>
          {BUSINESS_CATEGORIES.map((cat) => {
            const preview = previewsBySector.get(cat.sectorId)!;
            const affordable = gteMoney(balance, preview.cost);
            const missing = affordable ? '0.00' : subMoney(preview.cost, balance);
            const hasPassiveNet = gtMoney(preview.hourlyNetProfit, '0.00');

            return (
              <Pressable
                key={cat.sectorId}
                onPress={() => handleCategorySelect(cat)}
                style={({ pressed }) => [
                  styles.gridCard,
                  affordable && styles.gridCardAffordable,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.gridCardHeader}>
                  <SectorBadgeIcon sectorId={cat.sectorId} size={22} />
                  <View style={[styles.statusBadge, affordable && styles.statusBadgeReady]}>
                    <Text
                      style={[styles.statusBadgeText, affordable && styles.statusBadgeTextReady]}
                      numberOfLines={1}
                    >
                      {affordable
                        ? t('businesses.preview.readyBadge')
                        : t('businesses.preview.remainingShort', {
                            amount: formatMoney(missing, i18n.language, { compact: true }),
                          })}
                    </Text>
                  </View>
                </View>

                <View style={styles.gridCardBody}>
                  <Text
                    style={styles.gridTitle}
                    numberOfLines={2}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    {t(cat.nameKey)}
                  </Text>
                  <Text
                    style={styles.gridPrice}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {t('businesses.fromPrice', {
                      price: formatMoney(cat.fromCost, i18n.language, { compact: true }),
                    })}
                  </Text>
                  <Text style={styles.gridNetHint} numberOfLines={1}>
                    {hasPassiveNet
                      ? t('businesses.preview.estNetShort', {
                          amount: formatMoney(preview.hourlyNetProfit, i18n.language, {
                            compact: true,
                          }),
                        })
                      : t('businesses.preview.projectDriven')}
                  </Text>
                  <Text style={styles.gridDesc}>{t(cat.descriptionKey)}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScreenContainer>

      <StickyBalanceFooter balance={balance} />

      {/* Name & Confirm Launch Modal */}
      <Modal
        visible={confirmSector !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmSector(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalCard}>
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalScrollContent}
            >
              <Text style={styles.modalTitle}>{t('businesses.launchTitle')}</Text>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>{t('businesses.nameLabel')}</Text>
                <TextInput
                  value={companyName}
                  onChangeText={setCompanyName}
                  placeholder={t('businesses.namePlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  maxLength={32}
                  style={styles.textInput}
                />
              </View>

              {selectedPreview ? (
                <View style={styles.previewBox}>
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>{t('businesses.preview.revenueLabel')}</Text>
                    <Text style={styles.previewVal}>
                      {formatMoney(selectedPreview.hourlyRevenue, i18n.language, { compact: true })}
                      {t('common.perHour')}
                    </Text>
                  </View>
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>{t('businesses.preview.expenseLabel')}</Text>
                    <Text style={styles.previewValMuted}>
                      -{formatMoney(selectedPreview.hourlyExpense, i18n.language, { compact: true })}
                      {t('common.perHour')}
                    </Text>
                  </View>
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>{t('businesses.preview.netLabel')}</Text>
                    <Text style={styles.previewValNet}>
                      {gtMoney(selectedPreview.hourlyNetProfit, '0.00')
                        ? `+${formatMoney(selectedPreview.hourlyNetProfit, i18n.language, { compact: true })}${t('common.perHour')}`
                        : t('businesses.preview.projectDriven')}
                    </Text>
                  </View>
                </View>
              ) : null}

              <View style={styles.balanceHintRow}>
                <Text style={styles.balanceHintLabel}>{t('earnings.balanceLabel')}</Text>
                <Text
                  style={[
                    styles.balanceHintValue,
                    !canAffordLaunch && styles.balanceHintInsufficient,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {formatMoney(balance, i18n.language, { compact: true })}
                </Text>
              </View>

              {!canAffordLaunch ? (
                <Text style={styles.missingHintText}>
                  {t('businesses.preview.remainingFull', {
                    amount: formatMoney(launchRemaining, i18n.language, { compact: true }),
                  })}
                </Text>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  onPress={handleConfirmLaunch}
                  disabled={!canAffordLaunch}
                  style={({ pressed }) => [
                    styles.confirmBtn,
                    !canAffordLaunch && styles.confirmBtnDisabled,
                    pressed && canAffordLaunch && styles.pressed,
                  ]}
                >
                  <Text
                    style={styles.confirmBtnText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {t('businesses.launchBtn', {
                      cost: formatMoney(launchCost, i18n.language, { compact: true }),
                    })}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setConfirmSector(null)}
                  style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.cancelBtnText}>{t('common.cancel')}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: colors.background,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  gridCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  gridCardAffordable: {
    borderColor: colors.successBorder,
  },
  gridCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  statusBadge: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexShrink: 1,
  },
  statusBadgeReady: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  statusBadgeText: {
    ...typography.micro,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  statusBadgeTextReady: {
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  gridCardBody: {
    gap: 4,
  },
  gridTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  gridPrice: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  gridNetHint: {
    ...typography.micro,
    color: colors.successAccent,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  gridDesc: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  previewBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 6,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  previewLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  previewVal: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  previewValMuted: {
    ...typography.caption,
    color: colors.textMuted,
    fontFamily: fontFamilies.semibold,
    fontVariant: ['tabular-nums'],
  },
  previewValNet: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  missingHintText: {
    ...typography.caption,
    color: colors.warning,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.84,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    maxHeight: '88%',
    backgroundColor: colors.glassElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.xxl,
    overflow: 'hidden',
  },
  modalScrollContent: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  modalTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  inputGroup: {
    gap: spacing.xs,
  },
  inputLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  textInput: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    color: colors.textPrimary,
    ...typography.body,
  },
  balanceHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  balanceHintLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
    flexShrink: 0,
  },
  balanceHintValue: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  balanceHintInsufficient: {
    color: colors.danger,
  },
  modalActions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  cancelBtn: {
    width: '100%',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelBtnText: {
    ...typography.body,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  confirmBtn: {
    width: '100%',
    borderRadius: radii.md,
    backgroundColor: colors.primary,
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
  },
  confirmBtnDisabled: {
    backgroundColor: colors.borderAccent,
  },
  confirmBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    width: '100%',
    textAlign: 'center',
  },
});
