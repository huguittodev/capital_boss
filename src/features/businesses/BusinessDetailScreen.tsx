import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle2, Minus, Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  CHARTER_AIRLINE_CONFIG,
  IT_CONFIG,
  IT_PROJECT_CATALOG,
  TAXI_CAR_CATALOG,
  type ShopPricingMode,
  type TaxiFareMode,
} from '@/config/businesses';
import { findVehicleSpec } from '@/config/items';
import {
  getBusinessHourlyNumbers,
  getBusinessUpgradeCost,
  getTaxiSlotExpansionCost,
  gteMoney,
  isNegative,
  toDecimal,
  type BusinessEntity,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';

import { getTaxiCarPhoto, getVehiclePhoto } from '@/features/items/itemPhotos';

import { SectorBadgeIcon } from './BusinessesScreen';

export function BusinessDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, i18n } = useTranslation();

  const gameState = useGameStore((s) => s.gameState);
  const upgradeBusiness = useGameStore((s) => s.upgradeBusiness);
  const setShopPricingMode = useGameStore((s) => s.setShopPricingMode);
  const buyTaxiCar = useGameStore((s) => s.buyTaxiCar);
  const sellTaxiCar = useGameStore((s) => s.sellTaxiCar);
  const expandTaxiSlots = useGameStore((s) => s.expandTaxiSlots);
  const setTaxiFareMode = useGameStore((s) => s.setTaxiFareMode);
  const hireItStaff = useGameStore((s) => s.hireItStaff);
  const fireItStaff = useGameStore((s) => s.fireItStaff);
  const startItProject = useGameStore((s) => s.startItProject);
  const claimItProject = useGameStore((s) => s.claimItProject);

  const [nowMs, setNowMs] = useState(() => Date.now());

  const business: BusinessEntity | undefined = gameState.businesses.find((b) => b.id === id);

  useEffect(() => {
    if (business?.sectorId !== 'it_company' || !business.itState?.activeProject) {
      return;
    }
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [business?.itState?.activeProject, business?.sectorId]);

  if (!business) {
    return (
      <ScreenContainer>
        <PageHeader title={t('businesses.title')} />
        <Text style={styles.mutedText}>{t('businesses.emptyCompanies')}</Text>
      </ScreenContainer>
    );
  }

  const hourly = getBusinessHourlyNumbers(
    business,
    gameState.economy,
    gameState.lastTickAtMs,
    gameState.ownedItems,
  );
  const negNet = isNegative(hourly.hourlyNetProfit);

  const renderShopSection = () => {
    const upgradeCost = getBusinessUpgradeCost(business);
    const canUpgrade = upgradeCost !== null && gteMoney(gameState.profile.balance, upgradeCost);
    const pricingMode = business.shopPricingMode ?? 'balanced';

    const modes: { id: ShopPricingMode; label: string }[] = [
      { id: 'low', label: t('businesses.detail.pricingLow') },
      { id: 'balanced', label: t('businesses.detail.pricingBalanced') },
      { id: 'high', label: t('businesses.detail.pricingHigh') },
    ];

    return (
      <>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {t('businesses.detail.stageUpgrade', { level: business.level })}
          </Text>
          <Pressable
            onPress={() => upgradeBusiness(business.id)}
            disabled={upgradeCost === null || !canUpgrade}
            style={[styles.primaryBtn, (!canUpgrade || upgradeCost === null) && styles.disabledBtn]}
          >
            <Text style={styles.primaryBtnText}>
              {upgradeCost === null
                ? t('common.maxLevel')
                : t('businesses.detail.upgradeCost', {
                    cost: formatMoney(upgradeCost, i18n.language, { compact: true }),
                  })}
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('businesses.detail.pricingTitle')}</Text>
          <View style={styles.segmentRow}>
            {modes.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => setShopPricingMode(business.id, m.id)}
                style={[styles.segmentBtn, pricingMode === m.id && styles.segmentBtnActive]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    pricingMode === m.id && styles.segmentTextActive,
                  ]}
                >
                  {m.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </>
    );
  };

  const renderTaxiSection = () => {
    const taxi = business.taxiState;
    if (!taxi) return null;

    const expandCost = getTaxiSlotExpansionCost(business);
    const canExpand = gteMoney(gameState.profile.balance, expandCost);
    const slotsFull = taxi.cars.length >= taxi.fleetSlots;

    const fareModes: { id: TaxiFareMode; label: string }[] = [
      { id: 'economy', label: t('businesses.detail.fareEconomy') },
      { id: 'standard', label: t('businesses.detail.fareStandard') },
      { id: 'premium', label: t('businesses.detail.farePremium') },
    ];

    return (
      <>
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>
              {t('businesses.detail.fleetTitle', {
                used: taxi.cars.length,
                max: taxi.fleetSlots,
              })}
            </Text>
          </View>

          <Pressable
            onPress={() => expandTaxiSlots(business.id)}
            disabled={!canExpand}
            style={[styles.secondaryBtn, !canExpand && styles.disabledBtn]}
          >
            <Text style={styles.secondaryBtnText}>
              {t('businesses.detail.expandSlots', {
                cost: formatMoney(expandCost, i18n.language, { compact: true }),
              })}
            </Text>
          </Pressable>

          <Text style={styles.subTitle}>{t('businesses.detail.fareTitle')}</Text>
          <View style={styles.segmentRow}>
            {fareModes.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => setTaxiFareMode(business.id, m.id)}
                style={[styles.segmentBtn, taxi.fareMode === m.id && styles.segmentBtnActive]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    taxi.fareMode === m.id && styles.segmentTextActive,
                  ]}
                >
                  {m.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Active Fleet */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('businesses.detail.activeFleet')}</Text>
          {taxi.cars.length === 0 ? (
            <Text style={styles.mutedText}>{t('businesses.detail.noCars')}</Text>
          ) : (
            taxi.cars.map((car) => {
              const model = TAXI_CAR_CATALOG.find((m) => m.id === car.modelId);
              return (
                <View key={car.id} style={styles.listItemRow}>
                  <Image
                    source={getTaxiCarPhoto(car.modelId)}
                    style={styles.fleetThumb}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                  <View style={styles.listItemMeta}>
                    <Text style={styles.listItemTitle}>
                      {model ? t(model.nameKey) : car.modelId}
                    </Text>
                    <Text style={styles.emeraldCaption}>
                      {model
                        ? `+${formatMoney(
                            toDecimal(model.hourlyRevenue)
                              .minus(toDecimal(model.hourlyExpense))
                              .toFixed(2),
                            i18n.language,
                            { compact: true },
                          )}${t('common.perHour')}`
                        : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => sellTaxiCar(business.id, car.id)}
                    style={styles.sellIconBtn}
                  >
                    <Trash2 size={16} color={colors.danger} />
                  </Pressable>
                </View>
              );
            })
          )}
        </View>

        {/* Buy Cars Catalog */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('businesses.detail.buyTaxiTitle')}</Text>
          {TAXI_CAR_CATALOG.map((model) => {
            const canBuy = !slotsFull && gteMoney(gameState.profile.balance, model.cost);
            const net = toDecimal(model.hourlyRevenue)
              .minus(toDecimal(model.hourlyExpense))
              .toFixed(2);
            return (
              <View key={model.id} style={styles.listItemRow}>
                <Image
                  source={getTaxiCarPhoto(model.id)}
                  style={styles.fleetThumb}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
                <View style={styles.listItemMeta}>
                  <Text style={styles.listItemTitle}>{t(model.nameKey)}</Text>
                  <Text style={styles.emeraldCaption}>
                    +{formatMoney(net, i18n.language, { compact: true })}
                    {t('common.perHour')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => buyTaxiCar(business.id, model.id)}
                  disabled={!canBuy}
                  style={[styles.smallActionBtn, !canBuy && styles.disabledBtn]}
                >
                  <Text style={styles.smallActionText}>
                    {formatMoney(model.cost, i18n.language, { compact: true })}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </>
    );
  };

  const renderItSection = () => {
    const it = business.itState;
    if (!it) return null;

    const activeProj = it.activeProject;
    const activeSpec = activeProj
      ? IT_PROJECT_CATALOG.find((p) => p.id === activeProj.projectId)
      : undefined;
    const remainingMs = activeProj ? Math.max(0, activeProj.endsAtMs - nowMs) : 0;
    const isProjectReady = activeProj !== null && remainingMs === 0;

    return (
      <>
        {/* Team Hiring */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('businesses.detail.itStaffTitle')}</Text>
          <Text style={styles.mutedText}>{t('businesses.detail.salaryNote')}</Text>

          <View style={styles.staffRow}>
            <View style={styles.listItemMeta}>
              <Text style={styles.listItemTitle}>
                {t('businesses.detail.developers')}: {it.developers}
              </Text>
              <Text style={styles.dangerCaption}>
                -{formatMoney(IT_CONFIG.STAFF.developer.hourlySalary, i18n.language, { compact: true })}
                {t('common.perHour')}
              </Text>
            </View>
            <Pressable
              onPress={() => fireItStaff(business.id, 'developer')}
              disabled={it.developers <= 0}
              style={[styles.iconRoundBtn, it.developers <= 0 && styles.disabledBtn]}
            >
              <Minus size={16} color={colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={() => hireItStaff(business.id, 'developer')}
              disabled={!gteMoney(gameState.profile.balance, IT_CONFIG.STAFF.developer.hireCost)}
              style={[
                styles.smallActionBtn,
                !gteMoney(gameState.profile.balance, IT_CONFIG.STAFF.developer.hireCost) &&
                  styles.disabledBtn,
              ]}
            >
              <Plus size={14} color="#FFFFFF" />
              <Text style={styles.smallActionText}>
                {formatMoney(IT_CONFIG.STAFF.developer.hireCost, i18n.language, { compact: true })}
              </Text>
            </Pressable>
          </View>

          <View style={styles.staffRow}>
            <View style={styles.listItemMeta}>
              <Text style={styles.listItemTitle}>
                {t('businesses.detail.designers')}: {it.designers}
              </Text>
              <Text style={styles.dangerCaption}>
                -{formatMoney(IT_CONFIG.STAFF.designer.hourlySalary, i18n.language, { compact: true })}
                {t('common.perHour')}
              </Text>
            </View>
            <Pressable
              onPress={() => fireItStaff(business.id, 'designer')}
              disabled={it.designers <= 0}
              style={[styles.iconRoundBtn, it.designers <= 0 && styles.disabledBtn]}
            >
              <Minus size={16} color={colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={() => hireItStaff(business.id, 'designer')}
              disabled={!gteMoney(gameState.profile.balance, IT_CONFIG.STAFF.designer.hireCost)}
              style={[
                styles.smallActionBtn,
                !gteMoney(gameState.profile.balance, IT_CONFIG.STAFF.designer.hireCost) &&
                  styles.disabledBtn,
              ]}
            >
              <Plus size={14} color="#FFFFFF" />
              <Text style={styles.smallActionText}>
                {formatMoney(IT_CONFIG.STAFF.designer.hireCost, i18n.language, { compact: true })}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Active Project */}
        {activeProj && activeSpec ? (
          <View style={styles.activeProjectCard}>
            <Text style={styles.cardTitle}>{t('businesses.detail.activeProjectTitle')}</Text>
            <Text style={styles.listItemTitle}>{t(activeSpec.nameKey)}</Text>
            {isProjectReady ? (
              <Pressable
                onPress={() => claimItProject(business.id)}
                style={styles.claimBtn}
              >
                <CheckCircle2 size={18} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>
                  {t('businesses.detail.readyToClaim', {
                    payout: formatMoney(activeSpec.payoutReward, i18n.language, { compact: true }),
                  })}
                </Text>
              </Pressable>
            ) : (
              <Text style={styles.countdownText}>
                {t('businesses.detail.timeRemaining', { duration: formatDuration(remainingMs) })}
              </Text>
            )}
          </View>
        ) : null}

        {/* Available Software Contracts */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('businesses.detail.availableProjects')}</Text>
          {IT_PROJECT_CATALOG.map((proj) => {
            const meetsStaff =
              it.developers >= proj.minDevelopers && it.designers >= proj.minDesigners;
            const canStart =
              activeProj === null &&
              meetsStaff &&
              gteMoney(gameState.profile.balance, proj.budgetCost);

            return (
              <View key={proj.id} style={styles.projectRow}>
                <View style={styles.listItemMeta}>
                  <Text style={styles.listItemTitle}>{t(proj.nameKey)}</Text>
                  <Text style={styles.mutedText}>
                    {t('businesses.detail.projectReq', {
                      devs: proj.minDevelopers,
                      des: proj.minDesigners,
                      duration: formatDuration(proj.durationSeconds * 1000),
                    })}
                  </Text>
                  <Text style={styles.emeraldCaption}>
                    +{formatMoney(proj.payoutReward, i18n.language, { compact: true })}
                  </Text>
                </View>

                <Pressable
                  onPress={() => startItProject(business.id, proj.id)}
                  disabled={!canStart}
                  style={[styles.smallActionBtn, !canStart && styles.disabledBtn]}
                >
                  <Text style={styles.smallActionText}>
                    {t('businesses.detail.startProject', {
                      cost: formatMoney(proj.budgetCost, i18n.language, { compact: true }),
                    })}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </>
    );
  };

  const renderCharterSection = () => {
    const ownedAircraft = gameState.ownedItems.filter((item) => item.category === 'aircraft');
    const upgradeCost = getBusinessUpgradeCost(business);
    const canUpgrade = upgradeCost !== null && gteMoney(gameState.profile.balance, upgradeCost);
    const bonusPct = Math.round(
      (business.level - 1) * Number(CHARTER_AIRLINE_CONFIG.REVENUE_BOOST_PER_LEVEL) * 100,
    );

    return (
      <>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {t('businesses.detail.charterBonus', { pct: bonusPct })}
          </Text>
          <Pressable
            onPress={() => upgradeBusiness(business.id)}
            disabled={upgradeCost === null || !canUpgrade}
            style={[styles.primaryBtn, (!canUpgrade || upgradeCost === null) && styles.disabledBtn]}
          >
            <Text style={styles.primaryBtnText}>
              {upgradeCost === null
                ? t('common.maxLevel')
                : t('businesses.detail.upgradeCost', {
                    cost: formatMoney(upgradeCost, i18n.language, { compact: true }),
                  })}
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t('businesses.detail.charterFleetTitle')}</Text>
          {ownedAircraft.length === 0 ? (
            <>
              <Text style={styles.mutedText}>{t('businesses.detail.noAircraft')}</Text>
              <Pressable
                onPress={() => router.push('/items/aircraft_shop')}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>{t('items.shops.aircraft_shop')}</Text>
              </Pressable>
            </>
          ) : (
            ownedAircraft.map((owned) => {
              const spec = findVehicleSpec(owned.itemId);
              return (
                <View key={owned.id} style={styles.listItemRow}>
                  <Image
                    source={getVehiclePhoto(owned.itemId)}
                    style={styles.fleetThumb}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                  <View style={styles.listItemMeta}>
                    <Text style={styles.listItemTitle}>{spec?.name ?? owned.itemId}</Text>
                    <Text style={styles.emeraldCaption}>
                      {spec
                        ? t('items.detail.charterYield', {
                            amount: formatMoney(spec.charterHourlyRevenue, i18n.language, {
                              compact: true,
                            }),
                          })
                        : ''}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>
      </>
    );
  };

  return (
    <ScreenContainer>
      <PageHeader title={business.name} />

      {/* Business Overview Header */}
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <SectorBadgeIcon sectorId={business.sectorId} size={22} />
          <View style={styles.listItemMeta}>
            <Text style={styles.heroNetLabel}>{t('businesses.detail.incomePerHour')}</Text>
            <Text
              style={[
                styles.heroNetValue,
                negNet ? styles.dangerText : styles.emeraldText,
              ]}
            >
              {formatMoney(hourly.hourlyNetProfit, i18n.language, { compact: true })}
              {t('common.perHour')}
            </Text>
          </View>
        </View>

        <View style={styles.statsStrip}>
          <View style={styles.statCell}>
            <Text style={styles.statLabel}>{t('businesses.detail.valuation')}</Text>
            <Text style={styles.statValue}>
              {formatMoney(business.valuation, i18n.language, { compact: true })}
            </Text>
          </View>
          <View style={styles.statCell}>
            <Text style={styles.statLabel}>{t('businesses.detail.employees')}</Text>
            <Text style={styles.statValue}>{business.employees}</Text>
          </View>
          <View style={styles.statCell}>
            <Text style={styles.statLabel}>{t('common.levelShort', { level: business.level })}</Text>
            <Text style={styles.statValue}>Lv. {business.level}</Text>
          </View>
        </View>
      </View>

      {business.sectorId === 'shop' ? renderShopSection() : null}
      {business.sectorId === 'taxi' ? renderTaxiSection() : null}
      {business.sectorId === 'it_company' ? renderItSection() : null}
      {business.sectorId === 'charter_airline' ? renderCharterSection() : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  heroNetLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  heroNetValue: {
    ...typography.h1,
    fontVariant: ['tabular-nums'],
  },
  emeraldText: {
    color: colors.emeraldDark,
  },
  dangerText: {
    color: colors.danger,
  },
  statsStrip: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  statCell: {
    flex: 1,
    gap: 2,
  },
  statLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  statValue: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  activeProjectCard: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  subTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  mutedText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  secondaryBtn: {
    backgroundColor: colors.background,
    borderColor: colors.borderAccent,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingVertical: 11,
    alignItems: 'center',
  },
  secondaryBtnText: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '600',
  },
  claimBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.emerald,
    borderRadius: radii.md,
    paddingVertical: 12,
  },
  disabledBtn: {
    backgroundColor: colors.borderAccent,
    opacity: 0.7,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  segmentBtn: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  segmentText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
    textAlign: 'center',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  listItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  staffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  projectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  listItemMeta: {
    flex: 1,
    gap: 2,
  },
  fleetThumb: {
    width: 68,
    height: 46,
    borderRadius: radii.sm,
    backgroundColor: '#E2E8F0',
  },
  listItemTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  emeraldCaption: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dangerCaption: {
    ...typography.caption,
    color: colors.danger,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  smallActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  smallActionText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  iconRoundBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.full,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellIconBtn: {
    padding: 8,
    borderRadius: radii.md,
    backgroundColor: colors.dangerSoft,
  },
  countdownText: {
    ...typography.h2,
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
});
