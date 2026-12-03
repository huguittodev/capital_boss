import { useRouter } from 'expo-router';
import {
  Building2,
  Car,
  ChevronRight,
  Cpu,
  Plane,
  ShoppingBasket,
} from 'lucide-react-native';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ScreenContainer } from '@/components/ScreenContainer';
import {
  BUSINESS_CATEGORIES,
  SHOP_SUBTYPES,
  type ShopSubtypeId,
} from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  getBusinessHourlyNumbers,
  getBusinessesHourlyNetProfit,
  isNegative,
  type SectorId,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

export function SectorBadgeIcon({
  sectorId,
  size = 20,
}: {
  readonly sectorId: SectorId;
  readonly size?: number;
}) {
  const meta = BUSINESS_CATEGORIES.find((c) => c.sectorId === sectorId);
  const bg = meta?.accentColor ?? colors.primary;

  const renderIcon = () => {
    switch (sectorId) {
      case 'shop':
        return <ShoppingBasket size={size} color="#FFFFFF" />;
      case 'taxi':
        return <Car size={size} color="#FFFFFF" />;
      case 'it_company':
        return <Cpu size={size} color="#FFFFFF" />;
      case 'charter_airline':
        return <Plane size={size} color="#FFFFFF" />;
      default:
        return <Building2 size={size} color="#FFFFFF" />;
    }
  };

  return (
    <View style={[styles.sectorIconCircle, { backgroundColor: bg }]}>{renderIcon()}</View>
  );
}

export function BusinessesScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const businesses = useGameStore((s) => s.gameState.businesses);
  const economy = useGameStore((s) => s.gameState.economy);
  const ownedItems = useGameStore((s) => s.gameState.ownedItems);

  const totalHourlyNet = useMemo(
    () =>
      getBusinessesHourlyNetProfit({
        ...useGameStore.getState().gameState,
        businesses,
        economy,
        ownedItems,
      }),
    [businesses, economy, ownedItems],
  );
  const totalNegative = isNegative(totalHourlyNet);
  const isFull = businesses.length >= ECONOMY_CONFIG.MAX_BUSINESS_SLOTS;

  const resolveBusinessName = (sectorId: SectorId, storedName: string, subtypeId?: string) => {
    if (storedName === sectorId) {
      if (sectorId === 'shop' && subtypeId && SHOP_SUBTYPES[subtypeId as ShopSubtypeId]) {
        return t(SHOP_SUBTYPES[subtypeId as ShopSubtypeId].defaultBusinessNameKey);
      }
      const cat = BUSINESS_CATEGORIES.find((c) => c.sectorId === sectorId);
      if (cat) {
        return t(cat.defaultBusinessNameKey);
      }
    }
    return storedName;
  };

  const resolveSectorLabel = (sectorId: SectorId) => {
    const cat = BUSINESS_CATEGORIES.find((c) => c.sectorId === sectorId);
    return cat ? t(cat.nameKey) : sectorId;
  };

  return (
    <ScreenContainer>
      <Text style={styles.screenTitle}>{t('businesses.title')}</Text>

      {/* Total Income Per Hour Box (Screenshot 4) */}
      <View style={styles.incomeHeroCard}>
        <Text
          style={[
            styles.incomeHeroAmount,
            totalNegative ? styles.dangerText : null,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {formatMoney(totalHourlyNet, i18n.language, { compact: false })}
        </Text>
        <Text
          style={[
            styles.incomeHeroSubtitle,
            totalNegative ? styles.dangerText : styles.emeraldText,
          ]}
        >
          {t('businesses.totalIncomePerHour')}
        </Text>
      </View>

      {/* Dual Action Buttons (Screenshot 4) */}
      <View style={styles.actionRow}>
        <Pressable
          onPress={() => router.push('/business/new')}
          disabled={isFull}
          style={({ pressed }) => [
            styles.primaryBtn,
            isFull && styles.disabledBtn,
            pressed && !isFull && styles.pressed,
          ]}
        >
          <Text style={styles.primaryBtnText}>
            {isFull ? t('businesses.slotsFull') : t('businesses.startBusiness')}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/business/mergers')}
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
        >
          <Text style={styles.secondaryBtnText}>{t('businesses.mergersBtn')}</Text>
        </Pressable>
      </View>

      {/* My Companies Header */}
      <View style={styles.companiesHeader}>
        <Text style={styles.sectionTitle}>{t('businesses.myCompanies')}</Text>
        <Text style={styles.slotCounter}>
          {businesses.length}/{ECONOMY_CONFIG.MAX_BUSINESS_SLOTS}
        </Text>
      </View>

      {/* Companies List */}
      {businesses.length === 0 ? (
        <Text style={styles.emptyText}>{t('businesses.emptyCompanies')}</Text>
      ) : (
        <View style={styles.list}>
          {businesses.map((biz) => {
            const hourly = getBusinessHourlyNumbers(
              biz,
              economy,
              useGameStore.getState().gameState.lastTickAtMs,
              ownedItems,
            );
            const neg = isNegative(hourly.hourlyNetProfit);

            return (
              <Pressable
                key={biz.id}
                onPress={() => router.push(`/business/${biz.id}`)}
                style={({ pressed }) => [styles.companyCard, pressed && styles.pressed]}
              >
                <View style={styles.companyTop}>
                  <SectorBadgeIcon sectorId={biz.sectorId} />
                  <View style={styles.companyMeta}>
                    <Text style={styles.companyName} numberOfLines={1}>
                      {resolveBusinessName(biz.sectorId, biz.name, biz.subtypeId)}
                    </Text>
                    <Text style={styles.companySector}>
                      {resolveSectorLabel(biz.sectorId)} • {t('common.levelShort', { level: biz.level })}
                    </Text>
                  </View>
                  <ChevronRight size={20} color={colors.textMuted} />
                </View>

                <View style={styles.companyBottom}>
                  <Text
                    style={[
                      styles.companyNet,
                      neg ? styles.dangerText : styles.emeraldText,
                    ]}
                  >
                    {formatMoney(hourly.hourlyNetProfit, i18n.language, { compact: true })}
                    {t('common.perHour')}
                  </Text>
                  {biz.sectorId === 'taxi' && biz.taxiState ? (
                    <Text style={styles.subMetric}>
                      {biz.taxiState.cars.length}/{biz.taxiState.fleetSlots}
                    </Text>
                  ) : null}
                  {biz.sectorId === 'it_company' && biz.itState?.activeProject ? (
                    <Text style={styles.activeProjectTag}>
                      {t('businesses.detail.activeProjectTitle')}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screenTitle: {
    ...typography.h1,
    color: colors.textPrimary,
  },
  incomeHeroCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    gap: spacing.xs,
  },
  incomeHeroAmount: {
    ...typography.display,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  incomeHeroSubtitle: {
    ...typography.body,
    fontWeight: '500',
  },
  emeraldText: {
    color: colors.emeraldDark,
  },
  dangerText: {
    color: colors.danger,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radii.lg,
    paddingVertical: 15,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    paddingVertical: 15,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '600',
  },
  disabledBtn: {
    backgroundColor: colors.borderAccent,
  },
  companiesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  sectionTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  slotCounter: {
    ...typography.h2,
    color: colors.textMuted,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  emptyText: {
    ...typography.body,
    color: colors.textSecondary,
  },
  list: {
    gap: spacing.md,
  },
  companyCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  companyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  sectorIconCircle: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  companyMeta: {
    flex: 1,
    gap: 2,
  },
  companyName: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  companySector: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  companyBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingLeft: 54,
  },
  companyNet: {
    ...typography.body,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  subMetric: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  activeProjectTag: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.82,
  },
});
