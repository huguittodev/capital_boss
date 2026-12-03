import { useRouter } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  BUSINESS_CATEGORIES,
  SHOP_SUBTYPE_LIST,
  type ActiveBusinessSectorId,
  type BusinessCategoryMeta,
  type ShopSubtypeSpec,
} from '@/config/businesses';
import { gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { SectorBadgeIcon } from './BusinessesScreen';

export function NewBusinessScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const ownedFacilities = useGameStore((s) => s.gameState.ownedFacilities);
  const buyBusiness = useGameStore((s) => s.buyBusiness);

  const [step, setStep] = useState<'category' | 'shop_subtype'>('category');
  const [confirmSector, setConfirmSector] = useState<ActiveBusinessSectorId | null>(null);
  const [confirmSubtype, setConfirmSubtype] = useState<ShopSubtypeSpec | null>(null);
  const [companyName, setCompanyName] = useState('');

  const handleCategorySelect = (cat: BusinessCategoryMeta) => {
    if (cat.requiresFacility && !ownedFacilities.includes(cat.requiresFacility)) {
      router.push('/items');
      return;
    }

    if (cat.sectorId === 'shop') {
      setStep('shop_subtype');
      return;
    }

    setConfirmSector(cat.sectorId);
    setConfirmSubtype(null);
    setCompanyName(t(cat.defaultBusinessNameKey));
  };

  const handleSubtypeSelect = (sub: ShopSubtypeSpec) => {
    setConfirmSector('shop');
    setConfirmSubtype(sub);
    setCompanyName(t(sub.defaultBusinessNameKey));
  };

  const resolveLaunchCost = (): string => {
    if (confirmSubtype) return confirmSubtype.openingCost;
    const cat = BUSINESS_CATEGORIES.find((c) => c.sectorId === confirmSector);
    return cat?.fromCost ?? '0.00';
  };

  const handleConfirmLaunch = () => {
    if (!confirmSector) return;
    const ok = buyBusiness(confirmSector, companyName, confirmSubtype?.id);
    if (ok) {
      setConfirmSector(null);
      setConfirmSubtype(null);
      router.replace('/businesses');
    }
  };

  const launchCost = resolveLaunchCost();
  const canAffordLaunch = gteMoney(balance, launchCost);

  return (
    <ScreenContainer>
      {step === 'category' ? (
        <>
          <PageHeader title={t('businesses.chooseCategory')} />

          <View style={styles.grid}>
            {BUSINESS_CATEGORIES.map((cat) => {
              const facilityLocked =
                cat.requiresFacility !== undefined &&
                !ownedFacilities.includes(cat.requiresFacility);

              return (
                <Pressable
                  key={cat.sectorId}
                  onPress={() => handleCategorySelect(cat)}
                  style={({ pressed }) => [styles.gridCard, pressed && styles.pressed]}
                >
                  <SectorBadgeIcon sectorId={cat.sectorId} size={22} />

                  <View style={styles.gridCardBody}>
                    <Text style={styles.gridTitle}>{t(cat.nameKey)}</Text>
                    {facilityLocked ? (
                      <View style={styles.lockedRow}>
                        <Lock size={12} color={colors.gold} />
                        <Text style={styles.lockedText}>{t('businesses.requiresHangar')}</Text>
                      </View>
                    ) : (
                      <Text style={styles.gridPrice}>
                        {t('businesses.fromPrice', {
                          price: formatMoney(cat.fromCost, i18n.language, { compact: true }),
                        })}
                      </Text>
                    )}
                    <Text style={styles.gridDesc}>{t(cat.descriptionKey)}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <>
          <PageHeader title={t('businesses.chooseShopType')} />

          <View style={styles.subtypeList}>
            {SHOP_SUBTYPE_LIST.map((sub, idx) => (
              <Pressable
                key={sub.id}
                onPress={() => handleSubtypeSelect(sub)}
                style={({ pressed }) => [styles.subtypeCard, pressed && styles.pressed]}
              >
                <View style={styles.subtypeBadge}>
                  <Text style={styles.subtypeBadgeText}>{'$'.repeat(idx + 1)}</Text>
                </View>
                <View style={styles.subtypeMeta}>
                  <Text style={styles.subtypeName}>{t(sub.nameKey)}</Text>
                  <Text style={styles.subtypeCost}>
                    {t('businesses.openingCosts', {
                      price: formatMoney(sub.openingCost, i18n.language, { compact: false }),
                    })}
                  </Text>
                </View>
              </Pressable>
            ))}

            <Pressable onPress={() => setStep('category')} style={styles.backTextBtn}>
              <Text style={styles.backText}>{t('common.back')}</Text>
            </Pressable>
          </View>
        </>
      )}

      {/* Name & Confirm Launch Modal */}
      <Modal
        visible={confirmSector !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmSector(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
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
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  gridCard: {
    width: '48%',
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  gridCardBody: {
    gap: 4,
  },
  gridTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  gridPrice: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  gridDesc: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  lockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  lockedText: {
    ...typography.caption,
    color: colors.gold,
    fontWeight: '700',
  },
  subtypeList: {
    gap: spacing.md,
  },
  subtypeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
  },
  subtypeBadge: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    backgroundColor: colors.borderAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtypeBadgeText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  subtypeMeta: {
    flex: 1,
    gap: 2,
  },
  subtypeName: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  subtypeCost: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  backTextBtn: {
    alignSelf: 'center',
    paddingVertical: spacing.sm,
  },
  backText: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.82,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    backgroundColor: colors.background,
    borderRadius: radii.xl,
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
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  balanceHintLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  balanceHintValue: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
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
    fontWeight: '600',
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
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
