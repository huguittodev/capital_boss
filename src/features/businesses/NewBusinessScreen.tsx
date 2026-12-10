import { useRouter } from 'expo-router';
import { useState } from 'react';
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
import { gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { SectorBadgeIcon, StickyBalanceFooter } from './BusinessesScreen';

export function NewBusinessScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const buyBusiness = useGameStore((s) => s.buyBusiness);

  const [confirmSector, setConfirmSector] = useState<ActiveBusinessSectorId | null>(null);
  const [companyName, setCompanyName] = useState('');

  const handleCategorySelect = (cat: BusinessCategoryMeta) => {
    setConfirmSector(cat.sectorId);
    setCompanyName(t(cat.defaultBusinessNameKey));
  };

  const resolveLaunchCost = (): string => {
    const cat = BUSINESS_CATEGORIES.find((c) => c.sectorId === confirmSector);
    return cat?.fromCost ?? '0.00';
  };

  const handleConfirmLaunch = () => {
    if (!confirmSector) return;
    const ok = buyBusiness(confirmSector, companyName);
    if (ok) {
      setConfirmSector(null);
      router.replace('/businesses');
    }
  };

  const launchCost = resolveLaunchCost();
  const canAffordLaunch = gteMoney(balance, launchCost);

  return (
    <View style={styles.screenRoot}>
      <ScreenContainer>
        <PageHeader title={t('businesses.chooseCategory')} />

        <View style={styles.grid}>
          {BUSINESS_CATEGORIES.map((cat) => (
            <Pressable
              key={cat.sectorId}
              onPress={() => handleCategorySelect(cat)}
              style={({ pressed }) => [styles.gridCard, pressed && styles.pressed]}
            >
              <SectorBadgeIcon sectorId={cat.sectorId} size={22} />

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
                <Text style={styles.gridDesc}>{t(cat.descriptionKey)}</Text>
              </View>
            </Pressable>
          ))}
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
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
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
  gridDesc: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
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
