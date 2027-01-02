import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Anchor,
  Flame,
  Lock,
  Minus,
  Plus,
  Ship,
  Users,
  Wrench,
} from '@/components/icons';
import { ProgressBar, SegmentedControl } from '@/components/ui';
import { MARITIME_SHIP_ORDER } from '@/config/maritimeCoop';
import { gteMoney, toDecimal } from '@/engine/money';
import { formatCountdownCompact } from '@/features/multiplayer/liveEarningsProjection';
import type {
  CompanyBusinessOverview,
  CompanyDashboard,
  MaritimeShipClass,
} from '@/services/multiplayer/contracts/types';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import {
  borderWidths,
  colors,
  financialStyles,
  fontFamilies,
  radii,
  spacing,
  typography,
} from '@/theme';
import { formatMoney } from '@/utils/format';

import { CoopFinanceGovernancePanel } from './CoopFinanceGovernancePanel';
import { MaritimeRouteMap } from './MaritimeRouteMap';
import { coopStyles } from './coopStyles';

type MaritimeTab = 'map' | 'fleet' | 'finance';

function formatSecondsCompact(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

export function MaritimeFleetCoopView({
  dashboard,
  overview,
  liveOperatingBalance,
  liveDistributableEarnings,
  nextAutoPayoutInMs,
  soloBalance,
  onApplySoloContribution,
  isOffline,
}: {
  dashboard: CompanyDashboard;
  overview: CompanyBusinessOverview;
  liveOperatingBalance?: string;
  liveDistributableEarnings?: string;
  nextAutoPayoutInMs?: number | null;
  soloBalance?: string;
  onApplySoloContribution?: (operationId: string, amount: string) => boolean;
  isOffline: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';
  const companyId = dashboard.company.id;

  const maritime = useMultiplayerStore((s) => s.maritimeOverviewByCompanyId[companyId] ?? null);
  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const loadMaritimeOverview = useMultiplayerStore((s) => s.loadMaritimeOverview);
  const maritimeUnlockRegion = useMultiplayerStore((s) => s.maritimeUnlockRegion);
  const maritimeBuyShip = useMultiplayerStore((s) => s.maritimeBuyShip);
  const maritimeAssignShip = useMultiplayerStore((s) => s.maritimeAssignShip);
  const maritimeMaintainFleet = useMultiplayerStore((s) => s.maritimeMaintainFleet);
  const maritimeLaunchConvoy = useMultiplayerStore((s) => s.maritimeLaunchConvoy);
  const maritimeJoinConvoy = useMultiplayerStore((s) => s.maritimeJoinConvoy);
  const maritimeClaimConvoy = useMultiplayerStore((s) => s.maritimeClaimConvoy);

  const [tab, setTab] = useState<MaritimeTab>('map');
  const [selectedRouteId, setSelectedRouteId] = useState<string>('med_gibraltar');
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isOffline) {
      void loadMaritimeOverview(companyId);
    }
  }, [companyId, isOffline, loadMaritimeOverview]);

  useEffect(() => {
    if (isOffline) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [isOffline]);

  if (!maritime) {
    return (
      <View style={coopStyles.card}>
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={colors.primaryAccent} />
          <Text style={coopStyles.metaText}>{t('multiplayer.maritime.loading')}</Text>
        </View>
      </View>
    );
  }

  const effCash = liveOperatingBalance ?? maritime.operatingBalance;
  const selectedRoute =
    maritime.routes.find((r) => r.id === selectedRouteId) ?? maritime.routes[0] ?? null;
  const selectedRegion = selectedRoute
    ? maritime.regions.find((rg) => rg.id === selectedRoute.regionId) ?? null
    : null;
  const routeShipsCount = selectedRoute
    ? Object.values(selectedRoute.assigned).reduce((acc, v) => acc + Math.max(0, Number(v) || 0), 0)
    : 0;
  const activeConvoy = maritime.activeConvoy;
  const convoyRemainingMs = activeConvoy
    ? Math.max(0, Date.parse(activeConvoy.completesAt) - nowMs)
    : 0;
  const convoyReady = Boolean(activeConvoy && (activeConvoy.isReady || convoyRemainingMs === 0));
  const condPct = Math.round(maritime.conditionBps / 100);
  const canMaintain =
    maritime.conditionBps < 10000 &&
    gteMoney(effCash, maritime.maintenanceCost) &&
    !isOffline &&
    !isBusy;

  const runAction = async (key: string, fn: () => Promise<boolean>) => {
    setPendingKey(key);
    try {
      const ok = await fn();
      if (ok) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
    } finally {
      setPendingKey(null);
    }
  };

  return (
    <View style={styles.root} testID="coop-maritime-root">
      {/* Bespoke 3-Tab Maritime Bar */}
      <SegmentedControl
        options={[
          { value: 'map', label: t('multiplayer.maritime.tabs.map') },
          { value: 'fleet', label: t('multiplayer.maritime.tabs.fleet') },
          { value: 'finance', label: t('multiplayer.maritime.tabs.finance') },
        ]}
        value={tab}
        onChange={setTab}
      />

      {/* Always-visible Active Co-op Convoy Banner when sailing */}
      {activeConvoy ? (
        <View style={styles.convoyBanner} testID="coop-maritime-convoy-banner">
          <View style={coopStyles.rowBetween}>
            <View style={styles.iconLabelRow}>
              <Ship size={16} color={styles.goldAccent.color} />
              <Text style={[styles.convoyTitle, { flexShrink: 1 }]} numberOfLines={1}>
                {t('multiplayer.maritime.convoy.activeTitle', {
                  route: t(`multiplayer.maritime.routes.${activeConvoy.routeId}`),
                })}
              </Text>
            </View>
            <Text style={styles.synergyPill} numberOfLines={1}>
              {`×${Number(activeConvoy.synergyMult).toFixed(2)}`}
            </Text>
          </View>
          <Text style={coopStyles.metaText}>
            {activeConvoy.joinedByHandle
              ? t('multiplayer.maritime.convoy.joinedStatus', {
                  a: activeConvoy.launchedByHandle,
                  b: activeConvoy.joinedByHandle,
                  payout: formatMoney(activeConvoy.estimatedPayout, locale, { compact: false }),
                })
              : t('multiplayer.maritime.convoy.waitingPartner', {
                  a: activeConvoy.launchedByHandle,
                  payout: formatMoney(activeConvoy.estimatedPayout, locale, { compact: false }),
                })}
          </Text>
          <View style={styles.convoyActionRow}>
            {convoyReady ? (
              <Pressable
                accessibilityRole="button"
                disabled={isOffline || isBusy}
                onPress={() =>
                  void runAction('claim_convoy', () =>
                    maritimeClaimConvoy(companyId, activeConvoy.id),
                  )
                }
                style={[styles.goldBtn, (isOffline || isBusy) && coopStyles.disabled]}
              >
                {pendingKey === 'claim_convoy' ? (
                  <ActivityIndicator size="small" color="#0F172A" />
                ) : (
                  <Text style={styles.goldBtnText} numberOfLines={1}>
                    {t('multiplayer.maritime.convoy.claimCta', {
                      payout: formatMoney(activeConvoy.estimatedPayout, locale, { compact: false }),
                    })}
                  </Text>
                )}
              </Pressable>
            ) : activeConvoy.canJoin ? (
              <Pressable
                accessibilityRole="button"
                disabled={isOffline || isBusy}
                onPress={() =>
                  void runAction('join_convoy', () =>
                    maritimeJoinConvoy(companyId, activeConvoy.id),
                  )
                }
                style={[styles.cyanBtn, (isOffline || isBusy) && coopStyles.disabled]}
              >
                {pendingKey === 'join_convoy' ? (
                  <ActivityIndicator size="small" color="#042F2E" />
                ) : (
                  <Text style={styles.cyanBtnText} numberOfLines={1}>
                    {t('multiplayer.maritime.convoy.joinCta')}
                  </Text>
                )}
              </Pressable>
            ) : (
              <Text style={styles.countdownText} numberOfLines={1}>
                {t('multiplayer.maritime.convoy.arrivesIn', {
                  time: formatCountdownCompact(convoyRemainingMs),
                })}
              </Text>
            )}
          </View>
        </View>
      ) : null}

      {tab === 'map' ? (
        <View style={styles.sectionGap}>
          {/* Interactive World Sea Map */}
          <View style={coopStyles.card}>
            <View style={coopStyles.rowBetween}>
              <View style={styles.iconLabelRow}>
                <Anchor size={16} color={styles.cyanAccent.color} />
                <Text style={coopStyles.sectionTitle}>
                  {t('multiplayer.maritime.mapTitle')}
                </Text>
              </View>
              <Text style={styles.surgePill} numberOfLines={1}>
                {t('multiplayer.maritime.surgeTimer', {
                  time: formatSecondsCompact(maritime.nextSurgeInSec),
                })}
              </Text>
            </View>

            <MaritimeRouteMap
              unlockedRegions={maritime.unlockedRegions}
              routes={maritime.routes}
              selectedRouteId={selectedRoute?.id ?? 'med_gibraltar'}
              activeConvoy={activeConvoy}
              onSelectRoute={setSelectedRouteId}
            />

            {/* Quick Route Chips */}
            <View style={styles.routeChipWrap}>
              {maritime.routes.map((rt) => {
                const active = rt.id === selectedRoute?.id;
                return (
                  <Pressable
                    key={rt.id}
                    accessibilityRole="button"
                    onPress={() => setSelectedRouteId(rt.id)}
                    style={[
                      styles.routeChip,
                      active && styles.routeChipActive,
                      rt.isHot && rt.unlocked && styles.routeChipHot,
                    ]}
                  >
                    {!rt.unlocked ? (
                      <Lock size={11} color={colors.textMuted} />
                    ) : rt.isHot ? (
                      <Flame size={11} color="#F59E0B" />
                    ) : null}
                    <Text
                      style={[
                        styles.routeChipText,
                        active && styles.routeChipTextActive,
                        !rt.unlocked && styles.mutedText,
                      ]}
                      numberOfLines={1}
                    >
                      {`${t(`multiplayer.maritime.routesShort.${rt.id}`)} ×${Number(rt.demandMult).toFixed(1)}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Selected Route / Region Inspector */}
          {selectedRoute && selectedRegion ? (
            <View style={coopStyles.card}>
              <View style={coopStyles.rowBetween}>
                <Text style={[coopStyles.sectionTitle, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
                  {t(`multiplayer.maritime.routes.${selectedRoute.id}`)}
                </Text>
                <Text
                  style={[
                    styles.multBadge,
                    selectedRoute.isHot ? styles.multBadgeHot : null,
                  ]}
                  numberOfLines={1}
                >
                  {selectedRoute.isHot
                    ? t('multiplayer.maritime.hotBadge', { mult: Number(selectedRoute.demandMult).toFixed(2) })
                    : `×${Number(selectedRoute.demandMult).toFixed(2)}`}
                </Text>
              </View>
              <Text style={coopStyles.metaText}>
                {t('multiplayer.maritime.routeRegionMeta', {
                  region: t(`multiplayer.maritime.regions.${selectedRegion.id}`),
                  baseMult: Number(selectedRoute.baseMult).toFixed(2),
                  rev: formatMoney(selectedRoute.hourlyRev, locale, { compact: true }),
                })}
              </Text>

              {!selectedRegion.unlocked ? (
                (() => {
                  const canAfford =
                    gteMoney(effCash, selectedRegion.effectiveCost) &&
                    maritime.unlockedRegions.length >= selectedRegion.minRegions &&
                    !isOffline &&
                    !isBusy;
                  const discounted = toDecimal(selectedRegion.effectiveCost).lt(selectedRegion.baseCost);
                  return (
                    <View style={styles.unlockBox}>
                      <Text style={coopStyles.metaText}>
                        {maritime.unlockedRegions.length < selectedRegion.minRegions
                          ? t('multiplayer.maritime.unlockReqRegions', {
                              count: selectedRegion.minRegions,
                            })
                          : discounted
                            ? t('multiplayer.maritime.navigatorDiscountHint')
                            : t('multiplayer.maritime.unlockReadyHint')}
                      </Text>
                      <Pressable
                        testID="coop-maritime-unlock-region"
                        accessibilityRole="button"
                        disabled={!canAfford}
                        onPress={() =>
                          void runAction(`unlock_${selectedRegion.id}`, () =>
                            maritimeUnlockRegion(companyId, selectedRegion.id),
                          )
                        }
                        style={[styles.cyanBtn, !canAfford && coopStyles.disabled]}
                      >
                        {pendingKey === `unlock_${selectedRegion.id}` ? (
                          <ActivityIndicator size="small" color="#042F2E" />
                        ) : (
                          <Text style={styles.cyanBtnText} numberOfLines={1}>
                            {t('multiplayer.maritime.unlockRegionCta', {
                              cost: formatMoney(selectedRegion.effectiveCost, locale, { compact: false }),
                            })}
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  );
                })()
              ) : (
                <>
                  {/* Ship Assignment Controls */}
                  <View style={styles.assignBox}>
                    {MARITIME_SHIP_ORDER.map((shipId: MaritimeShipClass) => {
                      const ship = maritime.ships.find((s) => s.id === shipId);
                      if (!ship || ship.owned <= 0) return null;
                      const onRoute = Number(selectedRoute.assigned[shipId] ?? 0);
                      const canAdd = ship.idle > 0 && !isOffline && !isBusy;
                      const canRem = onRoute > 0 && !isOffline && !isBusy;
                      return (
                        <View key={shipId} style={styles.assignRow}>
                          <View style={styles.flex1}>
                            <Text style={styles.shipRowTitle} numberOfLines={1}>
                              {t(`multiplayer.maritime.ships.${shipId}`)}
                            </Text>
                            <Text style={coopStyles.metaText} numberOfLines={1}>
                              {t('multiplayer.maritime.idleCount', { count: ship.idle })}
                            </Text>
                          </View>
                          <View style={styles.stepperRow}>
                            <Pressable
                              accessibilityRole="button"
                              disabled={!canRem}
                              onPress={() =>
                                void runAction(`rem_${shipId}`, () =>
                                  maritimeAssignShip(companyId, selectedRoute.id, shipId, -1),
                                )
                              }
                              style={[styles.stepBtn, !canRem && coopStyles.disabled]}
                            >
                              <Minus size={14} color={colors.textPrimary} />
                            </Pressable>
                            <Text style={styles.stepVal}>{onRoute}</Text>
                            <Pressable
                              accessibilityRole="button"
                              disabled={!canAdd}
                              onPress={() =>
                                void runAction(`add_${shipId}`, () =>
                                  maritimeAssignShip(companyId, selectedRoute.id, shipId, 1),
                                )
                              }
                              style={[styles.stepBtn, !canAdd && coopStyles.disabled]}
                            >
                              <Plus size={14} color={colors.textPrimary} />
                            </Pressable>
                          </View>
                        </View>
                      );
                    })}
                  </View>

                  {/* Launch Co-op Convoy Button */}
                  <Pressable
                    testID="coop-maritime-launch-convoy"
                    accessibilityRole="button"
                    disabled={isOffline || isBusy || Boolean(activeConvoy) || routeShipsCount <= 0}
                    onPress={() =>
                      void runAction('launch_convoy', () =>
                        maritimeLaunchConvoy(companyId, selectedRoute.id),
                      )
                    }
                    style={[
                      styles.goldBtn,
                      (isOffline || isBusy || Boolean(activeConvoy) || routeShipsCount <= 0) &&
                        coopStyles.disabled,
                    ]}
                  >
                    {pendingKey === 'launch_convoy' ? (
                      <ActivityIndicator size="small" color="#0F172A" />
                    ) : (
                      <Text style={styles.goldBtnText} numberOfLines={1}>
                        {activeConvoy
                          ? t('multiplayer.maritime.convoy.alreadyActiveCta')
                          : routeShipsCount <= 0
                            ? t('multiplayer.maritime.convoy.assignFirstCta')
                            : t('multiplayer.maritime.convoy.launchCta')}
                      </Text>
                    )}
                  </Pressable>
                </>
              )}
            </View>
          ) : null}
        </View>
      ) : tab === 'fleet' ? (
        <View style={styles.sectionGap}>
          {/* Hull Condition & Maintenance Card */}
          <View style={coopStyles.card}>
            <View style={coopStyles.rowBetween}>
              <View style={styles.iconLabelRow}>
                <Wrench size={16} color={condPct < 80 ? colors.warning : colors.successAccent} />
                <Text style={coopStyles.sectionTitle}>
                  {t('multiplayer.maritime.conditionTitle')}
                </Text>
              </View>
              <Text style={[coopStyles.value, condPct < 80 ? coopStyles.warningText : coopStyles.successText]}>
                {`${condPct}%`}
              </Text>
            </View>
            <ProgressBar ratio={condPct / 100} tone={condPct < 80 ? 'warning' : 'success'} />
            <Pressable
              accessibilityRole="button"
              disabled={!canMaintain}
              onPress={() =>
                void runAction('maintain', () => maritimeMaintainFleet(companyId))
              }
              style={[coopStyles.secondaryButton, !canMaintain && coopStyles.disabled]}
            >
              {pendingKey === 'maintain' ? (
                <ActivityIndicator size="small" color={colors.primaryAccent} />
              ) : (
                <Text style={coopStyles.secondaryButtonText} numberOfLines={1}>
                  {maritime.conditionBps >= 10000
                    ? t('multiplayer.maritime.conditionFull')
                    : t('multiplayer.maritime.maintainCta', {
                        cost: formatMoney(maritime.maintenanceCost, locale, { compact: false }),
                      })}
                </Text>
              )}
            </Pressable>
          </View>

          {/* 4-Class Shipyard Catalog */}
          <View style={coopStyles.card}>
            <View style={styles.iconLabelRow}>
              <Ship size={16} color={styles.cyanAccent.color} />
              <Text style={coopStyles.sectionTitle}>{t('multiplayer.maritime.shipyardTitle')}</Text>
            </View>
            {maritime.ships.map((ship) => {
              const canBuy =
                ship.unlocked && gteMoney(effCash, ship.effectiveCost) && !isOffline && !isBusy;
              const discounted = toDecimal(ship.effectiveCost).lt(ship.baseCost);
              return (
                <View key={ship.id} style={styles.shipCard}>
                  <View style={coopStyles.rowBetween}>
                    <View style={styles.flex1}>
                      <Text style={styles.shipRowTitle} numberOfLines={1}>
                        {t(`multiplayer.maritime.ships.${ship.id}`)}
                      </Text>
                      <Text style={coopStyles.metaText} numberOfLines={1}>
                        {t('multiplayer.maritime.shipStats', {
                          rev: formatMoney(ship.hourlyRev, locale, { compact: true }),
                          opex: formatMoney(ship.hourlyOpex, locale, { compact: true }),
                          teu: ship.teu,
                        })}
                      </Text>
                    </View>
                    <Text style={styles.ownedPill}>{`×${ship.owned}`}</Text>
                  </View>
                  <Pressable
                    testID={`coop-maritime-buy-${ship.id}`}
                    accessibilityRole="button"
                    disabled={!canBuy}
                    onPress={() =>
                      void runAction(`buy_${ship.id}`, () =>
                        maritimeBuyShip(companyId, ship.id),
                      )
                    }
                    style={[styles.cyanBtn, !canBuy && coopStyles.disabled]}
                  >
                    {pendingKey === `buy_${ship.id}` ? (
                      <ActivityIndicator size="small" color="#042F2E" />
                    ) : (
                      <Text style={styles.cyanBtnText} numberOfLines={1}>
                        {!ship.unlocked
                          ? t('multiplayer.maritime.shipReqRegions', { count: ship.minRegions })
                          : discounted
                            ? t('multiplayer.maritime.buyShipDiscountCta', {
                                cost: formatMoney(ship.effectiveCost, locale, { compact: false }),
                              })
                            : t('multiplayer.maritime.buyShipCta', {
                                cost: formatMoney(ship.effectiveCost, locale, { compact: false }),
                              })}
                      </Text>
                    )}
                  </Pressable>
                </View>
              );
            })}
          </View>

          {/* Recent Completed Co-op Convoys */}
          {maritime.recentConvoys.length > 0 ? (
            <View style={coopStyles.card}>
              <View style={styles.iconLabelRow}>
                <Users size={16} color={colors.successAccent} />
                <Text style={coopStyles.sectionTitle}>
                  {t('multiplayer.maritime.convoy.recentTitle', {
                    count: maritime.totalConvoysCompleted,
                  })}
                </Text>
              </View>
              {maritime.recentConvoys.map((cv) => (
                <View key={cv.id} style={coopStyles.rowBetween}>
                  <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
                    {cv.joinedByHandle
                      ? `${t(`multiplayer.maritime.routesShort.${cv.routeId}`)} · @${cv.launchedByHandle} + @${cv.joinedByHandle}`
                      : `${t(`multiplayer.maritime.routesShort.${cv.routeId}`)} · @${cv.launchedByHandle}`}
                  </Text>
                  <Text style={[coopStyles.successText, { flexShrink: 0 }]}>
                    {formatMoney(cv.payout, locale, { compact: true })}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : (
        <CoopFinanceGovernancePanel
          dashboard={dashboard}
          overview={overview}
          liveOperatingBalance={liveOperatingBalance}
          liveDistributableEarnings={liveDistributableEarnings}
          nextAutoPayoutInMs={nextAutoPayoutInMs}
          soloBalance={soloBalance}
          onApplySoloContribution={onApplySoloContribution}
          isOffline={isOffline}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.sm,
  },
  sectionGap: {
    gap: spacing.sm,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
  iconLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  cyanAccent: {
    color: '#22D3EE',
  },
  goldAccent: {
    color: '#FBBF24',
  },
  surgePill: {
    ...typography.micro,
    color: '#F59E0B',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: borderWidths.hairline,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 3,
    overflow: 'hidden',
    flexShrink: 0,
  },
  routeChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  routeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
  },
  routeChipActive: {
    borderColor: '#22D3EE',
    backgroundColor: 'rgba(6, 182, 212, 0.14)',
  },
  routeChipHot: {
    borderColor: 'rgba(245, 158, 11, 0.65)',
  },
  routeChipText: {
    ...typography.micro,
    color: colors.textPrimary,
    fontFamily: fontFamilies.medium,
  },
  routeChipTextActive: {
    color: '#22D3EE',
    fontFamily: fontFamilies.bold,
  },
  mutedText: {
    color: colors.textMuted,
  },
  multBadge: {
    ...typography.micro,
    color: '#22D3EE',
    backgroundColor: 'rgba(6, 182, 212, 0.14)',
    borderWidth: borderWidths.hairline,
    borderColor: 'rgba(6, 182, 212, 0.35)',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 3,
    overflow: 'hidden',
    flexShrink: 0,
  },
  multBadgeHot: {
    color: '#FBBF24',
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  unlockBox: {
    gap: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  assignBox: {
    gap: spacing.xs,
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  assignRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  shipRowTitle: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 0,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepVal: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    minWidth: 22,
    textAlign: 'center',
    ...financialStyles.tabularValue,
  },
  cyanBtn: {
    minHeight: 44,
    borderRadius: radii.md,
    backgroundColor: '#22D3EE',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  cyanBtnText: {
    ...typography.bodyMedium,
    color: '#042F2E',
    fontFamily: fontFamilies.bold,
  },
  goldBtn: {
    minHeight: 44,
    borderRadius: radii.md,
    backgroundColor: '#FBBF24',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  goldBtnText: {
    ...typography.bodyMedium,
    color: '#0F172A',
    fontFamily: fontFamilies.bold,
  },
  convoyBanner: {
    backgroundColor: 'rgba(245, 158, 11, 0.10)',
    borderWidth: borderWidths.hairline,
    borderColor: 'rgba(245, 158, 11, 0.42)',
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  convoyTitle: {
    ...typography.bodyMedium,
    color: '#FBBF24',
    fontFamily: fontFamilies.bold,
  },
  synergyPill: {
    ...typography.micro,
    color: '#0F172A',
    backgroundColor: '#FBBF24',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    overflow: 'hidden',
    flexShrink: 0,
  },
  convoyActionRow: {
    marginTop: 2,
  },
  countdownText: {
    ...typography.caption,
    color: '#FBBF24',
    fontFamily: fontFamilies.bold,
    textAlign: 'center',
    ...financialStyles.tabularValue,
  },
  shipCard: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  ownedPill: {
    ...typography.caption,
    color: '#22D3EE',
    backgroundColor: 'rgba(6, 182, 212, 0.14)',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 3,
    overflow: 'hidden',
    flexShrink: 0,
    ...financialStyles.tabularValue,
  },
});
