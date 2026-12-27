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
import { findEmpireRankSpec } from '@/config/ranks';
import { getEligibleNewBusinessSectorIds, gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { SectorBadgeIcon, StickyBalanceFooter } from './BusinessesScreen';

export function NewBusinessScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const businesses = useGameStore((s) => s.gameState.businesses);
  const empireProgression = useGameStore((s) => s.gameState.empireProgression);
  const ownedSectorHistory = useGameStore((s) => s.gameState.ownedSectorHistory);
  const buyBusiness = useGameStore((s) => s.buyBusiness);

  const [confirmSector, setConfirmSector] = useState<ActiveBusinessSectorId | null>(null);
  const [companyName, setCompanyName] = useState('');

  const eligibleNewSet = useMemo(() => {
    const rankSlots = empireProgression
      ? Math.max(
          findEmpireRankSpec(empireProgression.unlockedRankId).maxBusinessSlots,
          empireProgression.preservedSlotCapacity,
        )
      : findEmpireRankSpec('entrepreneur').maxBusinessSlots;
    const maxSlots = Math.max(rankSlots, businesses.length);
    return new Set(
      getEligibleNewBusinessSectorIds(businesses, balance, maxSlots, ownedSectorHistory),
    );
  }, [businesses, balance, empireProgression, ownedSectorHistory]);

  const handleCategorySelect = (cat: BusinessCategoryMeta) => {
    setConfirmSector(cat.sectorId);
    setCompanyName(t(cat.defaultBusinessNameKey));
  };

  const selectedCategory = confirmSector
    ? BUSINESS_CATEGORIES.find((cat) => cat.sectorId === confirmSector) ?? null
    : null;
  const launchCost = selectedCategory?.fromCost ?? '0.00';
  const canAffordLaunch = selectedCategory !== null && gteMoney(balance, launchCost);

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
            const isNew = eligibleNewSet.has(cat.sectorId);
            return (
              <Pressable
                key={cat.sectorId}
                onPress={() => handleCategorySelect(cat)}
                style={({ pressed }) => [styles.gridCard, pressed && styles.pressed]}
              >
                {isNew ? (
                  <View style={styles.newCardBadge}>
                    <Text style={styles.newCardBadgeText} numberOfLines={1}>
                      {t('common.newBadge')}
                    </Text>
                  </View>
                ) : null}
                <SectorBadgeIcon sectorId={cat.sectorId} size={26} circleSize={52} />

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
                    minimumFontScale={0.82}
                  >
                    {t('businesses.fromPrice', {
                      price: formatMoney(cat.fromCost, i18n.language, { compact: true }),
                    })}
                  </Text>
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
              <View style={styles.modalHeader}>
                {selectedCategory ? (
                  <SectorBadgeIcon sectorId={selectedCategory.sectorId} size={22} circleSize={44} />
                ) : null}
                <Text style={styles.modalTitle} numberOfLines={2}>
                  {t('businesses.launchTitle')}
                </Text>
              </View>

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
    minHeight: 152,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    justifyContent: 'space-between',
    gap: spacing.lg,
    position: 'relative',
  },
  newCardBadge: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radii.xs,
    paddingHorizontal: 7,
    paddingVertical: 3,
    zIndex: 2,
  },
  newCardBadgeText: {
    ...typography.caption,
    fontSize: 10.5,
    color: colors.textOnPrimary,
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
    color: colors.textSecondary,
    fontFamily: fontFamilies.medium,
    fontVariant: ['tabular-nums'],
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
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  modalTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    flex: 1,
    minWidth: 0,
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
