import {
  Globe,
  Lock,
  Minus,
  Plane,
  Plus,
  ShieldCheck,
  UserCheck,
  Wrench,
} from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  GLOBAL_AIRLINE_CONFIG,
  canAircraftFlyRoute,
  findAirlineAirportSpec,
  findAirlineRouteSpec,
  findAirlineServiceModelSpec,
} from '@/config/globalAirline';
import {
  getAirlineMetrics,
  getIdleFleetCounts,
  getRouteHourlyEconomics,
  gteMoney,
  isNegative,
  toDecimal,
  toMoneyString,
  type AirlineRegionId,
  type AirlineServiceModelId,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { AirlineRouteMap } from '../components/AirlineRouteMap';
import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

type AirlineTab = 'routes' | 'fleet' | 'hubs';
const AIRLINE_TABS: readonly AirlineTab[] = ['routes', 'fleet', 'hubs'];
const SERVICE_MODELS: readonly AirlineServiceModelId[] = ['low_cost', 'executive', 'cargo'];

export function GlobalAirlineSectorView({
  business,
  balance,
  accentColor,
  upgradeCost,
  expectedGrowth,
  canUpgrade,
  showPositiveGrowth,
  onUpgrade,
}: SectorDetailViewProps) {
  const { t, i18n } = useTranslation();

  const unlockAirlineRegion = useGameStore((s) => s.unlockAirlineRegion);
  const buyAirlineAircraftBatch = useGameStore((s) => s.buyAirlineAircraftBatch);
  const openAirlineRoute = useGameStore((s) => s.openAirlineRoute);
  const assignAircraftToRoute = useGameStore((s) => s.assignAircraftToRoute);
  const setAirlineRouteModel = useGameStore((s) => s.setAirlineRouteModel);
  const maintainAirlineFleet = useGameStore((s) => s.maintainAirlineFleet);
  const hireAirlineOpsDirector = useGameStore((s) => s.hireAirlineOpsDirector);
  const toggleAirlineOpsDirectorAuto = useGameStore((s) => s.toggleAirlineOpsDirectorAuto);

  const [tab, setTab] = useState<AirlineTab>('routes');
  const [regionFilter, setRegionFilter] = useState<'all' | AirlineRegionId>('all');

  const airline = business.airlineState;
  if (!airline) return null;

  const metrics = getAirlineMetrics(airline);
  const idleFleet = getIdleFleetCounts(airline);
  const openRouteIds = new Set(airline.activeRoutes.map((r) => r.routeId));
  const unlockedSet = new Set(airline.unlockedRegions);

  const availableRoutes = GLOBAL_AIRLINE_CONFIG.ROUTES.filter((r) => {
    if (openRouteIds.has(r.id)) return false;
    if (regionFilter !== 'all' && !r.requiredRegions.includes(regionFilter)) return false;
    return true;
  });

  const canMaintain =
    airline.fleetHealthPct < 100 && gteMoney(balance, metrics.maintenanceCost);
  const opsUnlocked = airline.hubLevel >= GLOBAL_AIRLINE_CONFIG.OPS_DIRECTOR_UNLOCK_LEVEL;
  const canHireOps =
    opsUnlocked &&
    !airline.opsDirectorHired &&
    gteMoney(balance, GLOBAL_AIRLINE_CONFIG.OPS_DIRECTOR_HIRE_COST);

  return (
    <>
      {/* 3-Tab Executive Bar */}
      <View style={styles.sectorTabBar}>
        {AIRLINE_TABS.map((tId) => {
          const active = tab === tId;
          const label =
            tId === 'routes'
              ? t('businesses.detail.airline.tabRoutes', { count: metrics.activeRoutesCount })
              : tId === 'fleet'
                ? t('businesses.detail.airline.tabFleet', {
                    owned: metrics.totalAircraft,
                    cap: metrics.fleetCapacity,
                  })
                : t('businesses.detail.airline.tabHubs', {
                    count: metrics.unlockedRegionsCount,
                  });

          return (
            <Pressable
              key={tId}
              onPress={() => setTab(tId)}
              style={[
                styles.sectorTabPill,
                active && { backgroundColor: accentColor },
              ]}
            >
              <Text
                style={[styles.sectorTabText, active && { color: '#FFFFFF' }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.76}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* TAB 1: NETWORK & ROUTES */}
      {tab === 'routes' ? (
        <>
          <View style={styles.elevatedCard}>
            <AirlineRouteMap
              unlockedRegions={airline.unlockedRegions}
              activeRoutes={airline.activeRoutes}
            />

            <View style={styles.statsStrip}>
              <View style={styles.statCell}>
                <Text style={styles.statLabel} numberOfLines={2}>
                  {t('businesses.detail.airline.healthLabel')}
                </Text>
                <Text
                  style={[
                    styles.statValue,
                    airline.fleetHealthPct >= 85 ? styles.emeraldText : localStyles.amberText,
                  ]}
                  numberOfLines={1}
                >
                  {airline.fleetHealthPct}%
                </Text>
              </View>
              <View style={styles.statCell}>
                <Text style={styles.statLabel} numberOfLines={2}>
                  {t('businesses.detail.airline.fleetFlyLabel')}
                </Text>
                <Text style={styles.statValue} numberOfLines={1}>
                  {metrics.assignedAircraft}/{metrics.totalAircraft}
                </Text>
              </View>
              <View style={styles.statCell}>
                <Text style={styles.statLabel} numberOfLines={2}>
                  {t('businesses.detail.airline.idleLabel')}
                </Text>
                <Text style={styles.statValue} numberOfLines={1}>
                  {metrics.idleAircraft}
                </Text>
              </View>
            </View>

            {airline.fleetHealthPct < 100 ? (
              <Pressable
                disabled={!canMaintain}
                onPress={() => maintainAirlineFleet(business.id)}
                style={[
                  localStyles.maintBtn,
                  !canMaintain && styles.disabledBtn,
                ]}
              >
                <Wrench size={14} color="#FFFFFF" />
                <Text style={localStyles.maintBtnText}>
                  {t('businesses.detail.airline.maintainBtn', {
                    cost: formatMoney(metrics.maintenanceCost, i18n.language, { compact: true }),
                  })}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {/* Active Routes & Fleet Assignment */}
          <Text style={localStyles.sectionTitle}>
            {t('businesses.detail.airline.activeRoutesTitle', { count: airline.activeRoutes.length })}
          </Text>

          {airline.activeRoutes.map((route) => {
            const spec = findAirlineRouteSpec(route.routeId);
            if (!spec) return null;
            const fromAirport = findAirlineAirportSpec(spec.fromAirportId);
            const toAirport = findAirlineAirportSpec(spec.toAirportId);
            const econ = getRouteHourlyEconomics(route, airline);
            const routeNeg = isNegative(econ.hourlyNetProfit);

            return (
              <View key={route.routeId} style={styles.elevatedCard}>
                <View style={styles.rowBetween}>
                  <View style={styles.flexTitle}>
                    <Text style={styles.cardTitle}>
                      {fromAirport.id} → {toAirport.id}
                    </Text>
                    <Text style={styles.mutedText} numberOfLines={1}>
                      {t(fromAirport.cityKey)} – {t(toAirport.cityKey)} •{' '}
                      {t(`businesses.detail.airlineDistances.${spec.distanceTier}`)}
                    </Text>
                  </View>
                  <View style={styles.phaseBadge}>
                    <Text style={styles.phaseBadgeText}>
                      {econ.assignedCount}/{econ.maxAircraft}
                    </Text>
                  </View>
                </View>

                <Text
                  style={[
                    localStyles.routeNetText,
                    routeNeg ? styles.dangerText : styles.emeraldText,
                  ]}
                >
                  {formatMoney(econ.hourlyNetProfit, i18n.language, { compact: true })}
                  {t('common.perHour')}
                </Text>

                {/* Service Model Selector */}
                <View style={styles.actionWrapRow}>
                  {SERVICE_MODELS.map((modelId) => {
                    const modelSpec = findAirlineServiceModelSpec(modelId);
                    const selected = route.serviceModel === modelId;
                    return (
                      <Pressable
                        key={modelId}
                        onPress={() => setAirlineRouteModel(business.id, route.routeId, modelId)}
                        style={[
                          localStyles.optionPill,
                          selected && {
                            backgroundColor: `${modelSpec.accentColor}1A`,
                            borderColor: modelSpec.accentColor,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            localStyles.optionPillText,
                            selected && { color: modelSpec.accentColor, fontFamily: fontFamilies.bold },
                          ]}
                        >
                          {t(modelSpec.nameKey)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* Assign Compatible Aircraft in Batches */}
                {GLOBAL_AIRLINE_CONFIG.AIRCRAFT_CLASSES.map((acSpec) => {
                  const compatible = canAircraftFlyRoute(acSpec.id, spec.distanceTier);
                  const assigned = route.assignedFleet[acSpec.id] ?? 0;
                  const idle = idleFleet[acSpec.id] ?? 0;
                  if (!compatible || (assigned === 0 && (airline.ownedFleet[acSpec.id] ?? 0) === 0)) {
                    return null;
                  }

                  const freeRouteSlots = Math.max(0, econ.maxAircraft - econ.assignedCount);
                  const canAdd1 = idle >= 1 && freeRouteSlots >= 1;
                  const canAdd5 = idle >= 5 && freeRouteSlots >= 5;
                  const canRemove1 = assigned >= 1;

                  return (
                    <View key={acSpec.id} style={localStyles.assignRow}>
                      <View style={styles.flexTitle}>
                        <Text style={styles.subTitle}>{t(acSpec.nameKey)}</Text>
                        <Text style={styles.mutedText}>
                          {t('businesses.detail.airline.assignedIdleHint', {
                            assigned,
                            idle,
                          })}
                        </Text>
                      </View>
                      <View style={localStyles.batchBtns}>
                        <Pressable
                          disabled={!canRemove1}
                          onPress={() => assignAircraftToRoute(business.id, route.routeId, acSpec.id, -1)}
                          style={[localStyles.stepBtn, !canRemove1 && styles.disabledBtn]}
                        >
                          <Minus size={14} color={colors.textPrimary} />
                        </Pressable>
                        <Pressable
                          disabled={!canAdd1}
                          onPress={() => assignAircraftToRoute(business.id, route.routeId, acSpec.id, 1)}
                          style={[
                            localStyles.stepBtn,
                            { backgroundColor: colors.primarySoft },
                            !canAdd1 && styles.disabledBtn,
                          ]}
                        >
                          <Plus size={14} color={colors.primaryAccent} />
                        </Pressable>
                        <Pressable
                          disabled={!canAdd5}
                          onPress={() => assignAircraftToRoute(business.id, route.routeId, acSpec.id, 5)}
                          style={[
                            localStyles.batchSmallBtn,
                            { backgroundColor: colors.primarySoft },
                            !canAdd5 && styles.disabledBtn,
                          ]}
                        >
                          <Text style={localStyles.batchSmallText}>+5</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            );
          })}

          {/* Open New Routes */}
          <Text style={localStyles.sectionTitle}>
            {t('businesses.detail.airline.openRoutesTitle')}
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={localStyles.filterRow}
          >
            <Pressable
              onPress={() => setRegionFilter('all')}
              style={[
                localStyles.optionPill,
                regionFilter === 'all' && {
                  backgroundColor: `${accentColor}1A`,
                  borderColor: accentColor,
                },
              ]}
            >
              <Text
                style={[
                  localStyles.optionPillText,
                  regionFilter === 'all' && { color: accentColor, fontFamily: fontFamilies.bold },
                ]}
              >
                {t('businesses.detail.airline.filterAllRegions')}
              </Text>
            </Pressable>
            {GLOBAL_AIRLINE_CONFIG.REGIONS.map((reg) => {
              const selected = regionFilter === reg.id;
              return (
                <Pressable
                  key={reg.id}
                  onPress={() => setRegionFilter(reg.id)}
                  style={[
                    localStyles.optionPill,
                    selected && {
                      backgroundColor: `${reg.accentColor}1A`,
                      borderColor: reg.accentColor,
                    },
                  ]}
                >
                  <Text
                    style={[
                      localStyles.optionPillText,
                      selected && { color: reg.accentColor, fontFamily: fontFamilies.bold },
                    ]}
                  >
                    {t(reg.nameKey)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {availableRoutes.map((routeSpec) => {
            const fromAirport = findAirlineAirportSpec(routeSpec.fromAirportId);
            const toAirport = findAirlineAirportSpec(routeSpec.toAirportId);
            const regionsReady = routeSpec.requiredRegions.every((r) => unlockedSet.has(r));
            const canOpen = regionsReady && gteMoney(balance, routeSpec.openCost);
            const demandBoostPct = Math.round((routeSpec.demandMultiplier - 1) * 100);

            return (
              <View key={routeSpec.id} style={styles.elevatedCard}>
                <View style={styles.rowBetween}>
                  <View style={styles.flexTitle}>
                    <Text style={styles.subTitle}>
                      {fromAirport.id} → {toAirport.id} ({t(fromAirport.cityKey)} – {t(toAirport.cityKey)})
                    </Text>
                    <Text style={styles.mutedText}>
                      {t(`businesses.detail.airlineDistances.${routeSpec.distanceTier}`)} • +{demandBoostPct}%{' '}
                      {t('businesses.detail.airline.demandLabel')} •{' '}
                      {t('businesses.detail.airline.maxPlanesMeta', { max: routeSpec.maxAircraft })}
                    </Text>
                  </View>
                </View>

                {!regionsReady ? (
                  <View style={styles.reqChipMiss}>
                    <Text style={styles.reqChipMissText}>
                      {t('businesses.detail.airline.needsRegionsHint', {
                        regions: routeSpec.requiredRegions
                          .map((rId) => t(`businesses.detail.airlineRegions.${rId}`))
                          .join(' + '),
                      })}
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    disabled={!canOpen}
                    onPress={() => openAirlineRoute(business.id, routeSpec.id, 'low_cost')}
                    style={[
                      localStyles.primaryActionBtn,
                      { backgroundColor: accentColor },
                      !canOpen && styles.disabledBtn,
                    ]}
                  >
                    <Plane size={14} color="#FFFFFF" />
                    <Text style={localStyles.primaryActionText}>
                      {t('businesses.detail.airline.openRouteBtn', {
                        cost: formatMoney(routeSpec.openCost, i18n.language, { compact: true }),
                      })}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </>
      ) : null}

      {/* TAB 2: FLEET & OPERATIONS DIRECTOR */}
      {tab === 'fleet' ? (
        <>
          <View style={styles.elevatedCard}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, styles.flexTitle]}>
                {t('businesses.detail.airline.fleetCapacityTitle', {
                  used: metrics.totalAircraft,
                  cap: metrics.fleetCapacity,
                })}
              </Text>
              <Plane size={18} color={accentColor} />
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(100, Math.round((metrics.totalAircraft / Math.max(1, metrics.fleetCapacity)) * 100))}%`,
                    backgroundColor: accentColor,
                  },
                ]}
              />
            </View>
            <Text style={styles.mutedText}>
              {t('businesses.detail.airline.fleetCapacityHint')}
            </Text>
          </View>

          {/* Operations Director Automation Card */}
          <View style={styles.elevatedCard}>
            <View style={styles.rowBetween}>
              <View style={styles.headerTitleRow}>
                <UserCheck size={18} color={accentColor} />
                <Text style={[styles.cardTitle, styles.flexTitle]}>
                  {t('businesses.detail.airline.opsDirectorTitle')}
                </Text>
              </View>
              {airline.opsDirectorHired ? (
                <Pressable
                  onPress={() =>
                    toggleAirlineOpsDirectorAuto(business.id, !airline.opsDirectorAutoMaintain)
                  }
                  style={[
                    localStyles.togglePill,
                    airline.opsDirectorAutoMaintain
                      ? { backgroundColor: colors.success }
                      : { backgroundColor: colors.surfaceInteractive },
                  ]}
                >
                  <Text style={localStyles.togglePillText}>
                    {t(
                      airline.opsDirectorAutoMaintain
                        ? 'businesses.detail.airline.opsActive'
                        : 'businesses.detail.airline.opsPaused',
                    )}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {airline.opsDirectorHired ? (
              <Text style={styles.mutedText}>
                {t('businesses.detail.airline.opsDirectorActiveDesc', {
                  threshold: GLOBAL_AIRLINE_CONFIG.OPS_DIRECTOR_MAINTAIN_THRESHOLD_PCT,
                })}
              </Text>
            ) : opsUnlocked ? (
              <>
                <Text style={styles.mutedText}>
                  {t('businesses.detail.airline.opsDirectorReadyDesc', {
                    threshold: GLOBAL_AIRLINE_CONFIG.OPS_DIRECTOR_MAINTAIN_THRESHOLD_PCT,
                  })}
                </Text>
                <Pressable
                  disabled={!canHireOps}
                  onPress={() => hireAirlineOpsDirector(business.id)}
                  style={[
                    localStyles.primaryActionBtn,
                    { backgroundColor: accentColor },
                    !canHireOps && styles.disabledBtn,
                  ]}
                >
                  <ShieldCheck size={15} color="#FFFFFF" />
                  <Text style={localStyles.primaryActionText}>
                    {t('businesses.detail.airline.hireOpsBtn', {
                      cost: formatMoney(GLOBAL_AIRLINE_CONFIG.OPS_DIRECTOR_HIRE_COST, i18n.language, {
                        compact: true,
                      }),
                    })}
                  </Text>
                </Pressable>
              </>
            ) : (
              <Text style={styles.mutedText}>
                {t('businesses.detail.airline.opsDirectorLockedDesc', {
                  level: GLOBAL_AIRLINE_CONFIG.OPS_DIRECTOR_UNLOCK_LEVEL,
                })}
              </Text>
            )}
          </View>

          {/* Batch Aircraft Acquisition Cards */}
          {GLOBAL_AIRLINE_CONFIG.AIRCRAFT_CLASSES.map((acSpec) => {
            const unlocked = airline.hubLevel >= acSpec.unlockHubLevel;
            const ownedCount = airline.ownedFleet[acSpec.id] ?? 0;
            const idleCount = idleFleet[acSpec.id] ?? 0;
            const baseNetPerPlane = toMoneyString(
              toDecimal(acSpec.hourlyRevenue).minus(toDecimal(acSpec.hourlyCost)),
            );
            const freeCap = Math.max(0, metrics.fleetCapacity - metrics.totalAircraft);

            return (
              <View key={acSpec.id} style={styles.elevatedCard}>
                <View style={styles.rowBetween}>
                  <View style={styles.flexTitle}>
                    <Text style={styles.cardTitle}>{t(acSpec.nameKey)}</Text>
                    <Text style={styles.mutedText}>
                      {t(`businesses.detail.airlineDistances.${acSpec.maxDistanceTier}`)} •{' '}
                      {t('businesses.detail.airline.seatsLabel', { seats: acSpec.seats })} • +
                      {formatMoney(baseNetPerPlane, i18n.language, { compact: true })}
                      {t('common.perHour')}
                    </Text>
                  </View>
                  <View style={styles.phaseBadge}>
                    <Text style={styles.phaseBadgeText}>
                      {ownedCount} ({idleCount} {t('businesses.detail.airline.idleShort')})
                    </Text>
                  </View>
                </View>

                {!unlocked ? (
                  <View style={localStyles.lockedRow}>
                    <Lock size={14} color={colors.danger} />
                    <Text style={styles.reqChipMissText}>
                      {t('businesses.detail.airline.unlockAtHub', {
                        level: acSpec.unlockHubLevel,
                      })}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.actionWrapRow}>
                    {GLOBAL_AIRLINE_CONFIG.BATCH_BUY_QUANTITIES.map((qty) => {
                      const batchCost = toMoneyString(toDecimal(acSpec.unitCost).times(qty));
                      const canBuy = freeCap >= qty && gteMoney(balance, batchCost);
                      return (
                        <Pressable
                          key={qty}
                          disabled={!canBuy}
                          onPress={() => buyAirlineAircraftBatch(business.id, acSpec.id, qty)}
                          style={[
                            localStyles.buyBatchBtn,
                            { backgroundColor: accentColor },
                            !canBuy && styles.disabledBtn,
                          ]}
                        >
                          <Text style={localStyles.primaryActionText}>
                            +{qty} • {formatMoney(batchCost, i18n.language, { compact: true })}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>
            );
          })}
        </>
      ) : null}

      {/* TAB 3: REGIONS & HUB */}
      {tab === 'hubs' ? (
        <>
          <PrimaryExpansionCard
            sectorId={business.sectorId}
            accentColor={accentColor}
            actionTitle={t('businesses.detail.airline.upgradeHubBtn')}
            upgradeCost={upgradeCost}
            expectedGrowth={expectedGrowth}
            canUpgrade={canUpgrade}
            showPositiveGrowth={showPositiveGrowth}
            onUpgrade={onUpgrade}
          />

          <View style={styles.elevatedCard}>
            <View style={styles.headerTitleRow}>
              <Globe size={18} color={accentColor} />
              <Text style={[styles.cardTitle, styles.flexTitle]}>
                {t('businesses.detail.airline.regionsTitle', {
                  count: airline.unlockedRegions.length,
                  total: GLOBAL_AIRLINE_CONFIG.REGIONS.length,
                })}
              </Text>
            </View>

            {GLOBAL_AIRLINE_CONFIG.REGIONS.map((region) => {
              const unlocked = unlockedSet.has(region.id);
              const hubMet = airline.hubLevel >= region.minHubLevel;
              const affordable = gteMoney(balance, region.licenseCost);
              const canUnlock = !unlocked && hubMet && affordable;
              const airportsStr = GLOBAL_AIRLINE_CONFIG.AIRPORTS.filter(
                (a) => a.regionId === region.id,
              )
                .map((a) => `${a.id} (${t(a.cityKey)})`)
                .join(' • ');

              return (
                <View key={region.id} style={localStyles.regionCard}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.subTitle, styles.flexTitle]}>{t(region.nameKey)}</Text>
                    {unlocked ? (
                      <View style={styles.reqChipOk}>
                        <Text style={styles.reqChipOkText}>{t('businesses.detail.unlockedBadge')}</Text>
                      </View>
                    ) : (
                      <View style={styles.reqChipMiss}>
                        <Text style={styles.reqChipMissText}>
                          Hub Lv {region.minHubLevel}
                        </Text>
                      </View>
                    )}
                  </View>

                  <Text style={styles.mutedText}>{airportsStr}</Text>

                  {!unlocked ? (
                    <Pressable
                      disabled={!canUnlock}
                      onPress={() => unlockAirlineRegion(business.id, region.id)}
                      style={[
                        localStyles.primaryActionBtn,
                        { backgroundColor: region.accentColor },
                        !canUnlock && styles.disabledBtn,
                      ]}
                    >
                      {hubMet ? (
                        <Globe size={14} color="#FFFFFF" />
                      ) : (
                        <Lock size={14} color="#FFFFFF" />
                      )}
                      <Text style={localStyles.primaryActionText}>
                        {t('businesses.detail.airline.unlockRegionBtn', {
                          cost: formatMoney(region.licenseCost, i18n.language, { compact: true }),
                        })}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </>
  );
}

const localStyles = StyleSheet.create({
  sectionTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    marginTop: spacing.xs,
  },
  amberText: {
    color: colors.warning,
  },
  maintBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#B45309',
    borderRadius: radii.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  maintBtnText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
  routeNetText: {
    ...typography.h2,
    fontVariant: ['tabular-nums'],
  },
  assignRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  batchBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBtn: {
    minWidth: 38,
    minHeight: 38,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  batchSmallBtn: {
    paddingHorizontal: 12,
    minHeight: 38,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  batchSmallText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
  },
  filterRow: {
    gap: spacing.xs,
    paddingVertical: 2,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radii.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  primaryActionText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
  togglePill: {
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  togglePillText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
  lockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  buyBatchBtn: {
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
  },
  regionCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionPill: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    backgroundColor: colors.surfaceElevated,
  },
  optionPillText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
});
