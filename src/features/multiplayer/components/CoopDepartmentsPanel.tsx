import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { CheckCircle2, Lock, Zap } from '@/components/icons';
import { ProgressBar } from '@/components/ui';
import { toDecimal } from '@/engine/money';
import {
  EXECUTIVE_ACTION_CATALOG,
  estimateActionCost,
  getActionCurrentLevel,
} from '@/features/multiplayer/businessAdvisor';
import { COOP_DESK_COLORS, CoopDeskIcon } from '@/features/multiplayer/coopVisuals';
import {
  formatCountdownCompact,
  mergeClientActionAvailability,
} from '@/features/multiplayer/liveEarningsProjection';
import type {
  ActionBlockedReason,
  CompanyBusinessOverview,
  CompanyDashboard,
  CooperativeDesk,
} from '@/services/multiplayer/contracts/types';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import {
  borderWidths,
  colors,
  financialStyles,
  fontFamilies,
  opacities,
  radii,
  spacing,
  typography,
} from '@/theme';
import { formatMoney } from '@/utils/format';

import { coopStyles } from './coopStyles';

const DESK_TABS: readonly CooperativeDesk[] = ['operations', 'marketing', 'finance', 'ceo'];

function resolveSectorActionKey(sectorId: string, actionCode: string, field: 'title' | 'desc'): string {
  if (sectorId === 'artisan_roastery' || sectorId === 'tech_studio') {
    return `multiplayer.sectorActions.${sectorId}.${actionCode}.${field}`;
  }
  return `multiplayer.executiveActions.${actionCode}.${field}`;
}

export function CoopDepartmentsPanel({
  dashboard,
  overview,
  liveOperatingBalance,
  estimatedServerNowMs,
  isOffline,
  initialDesk = 'operations',
}: {
  dashboard: CompanyDashboard;
  overview: CompanyBusinessOverview;
  liveOperatingBalance?: string;
  estimatedServerNowMs?: number;
  isOffline: boolean;
  initialDesk?: CooperativeDesk;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';
  const [selectedDesk, setSelectedDesk] = useState<CooperativeDesk>(initialDesk);
  const [lastCompletedCode, setLastCompletedCode] = useState<string | null>(null);
  const [pendingActionCode, setPendingActionCode] = useState<string | null>(null);
  const [expandedBlockers, setExpandedBlockers] = useState<Record<string, boolean>>({});

  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const myUserId = useMultiplayerStore((s) => s.session.userId);
  const executeExecutiveAction = useMultiplayerStore((s) => s.executeExecutiveAction);
  const sendStructuredMessage = useMultiplayerStore((s) => s.sendStructuredMessage);

  const effCash = liveOperatingBalance ?? overview.operatingBalance;
  const nowMs = estimatedServerNowMs ?? (overview.serverNow ? Date.parse(overview.serverNow) : 0);

  const me = dashboard.members.find((m) => m.userId === myUserId);
  const isCeoOrFounder = Boolean(me?.isFounder || me?.leadDesks.includes('ceo'));
  const deskOwners = dashboard.members.filter((m) => m.leadDesks.includes(selectedDesk));
  const deskAssigned = deskOwners.length > 0;
  const canLeadDesk = Boolean(
    me && (me.leadDesks.includes(selectedDesk) || (!deskAssigned && isCeoOrFounder)),
  );

  const actions = EXECUTIVE_ACTION_CATALOG.filter((a) => a.desk === selectedDesk);
  const bucketKey =
    selectedDesk === 'operations' ? 'ops' : selectedDesk === 'marketing' ? 'mkt' : 'ceo';
  const budgetCap = overview.budgets[bucketKey];
  const budgetSpent =
    bucketKey === 'ops'
      ? overview.budgets.spentOps
      : bucketKey === 'mkt'
        ? overview.budgets.spentMkt
        : overview.budgets.spentCeo;
  const deskColor = COOP_DESK_COLORS[selectedDesk];

  const formatReason = (
    reason: ActionBlockedReason,
    shortfall: string,
    minLevel: number,
    activeUntil: string | null,
    cooldownUntil: string | null,
    budgetRem: string | null,
    handles: readonly string[],
  ): string => {
    switch (reason) {
      case 'offline':
        return t('multiplayer.sync.offline');
      case 'busy':
        return t('multiplayer.sync.syncing');
      case 'max_level_reached':
        return t('multiplayer.departments.maxReached');
      case 'level_too_low':
        return t('multiplayer.departments.requiresLevel', { level: minLevel });
      case 'wrong_desk':
        return handles[0]
          ? t('multiplayer.departments.wrongDeskOwner', { handle: handles[0] })
          : t('multiplayer.departments.wrongDeskGeneric');
      case 'campaign_already_active':
      case 'already_active': {
        const rem = activeUntil ? Math.max(0, Date.parse(activeUntil) - nowMs) : 0;
        return t('multiplayer.departments.activeRemaining', {
          time: formatCountdownCompact(rem),
        });
      }
      case 'action_on_cooldown': {
        const rem = cooldownUntil ? Math.max(0, Date.parse(cooldownUntil) - nowMs) : 0;
        return t('multiplayer.departments.cooldownRemaining', {
          time: formatCountdownCompact(rem),
        });
      }
      case 'department_budget_exceeded':
        return t('multiplayer.departments.budgetExceeded', {
          remaining: formatMoney(budgetRem ?? '0.00', locale, { compact: true }),
        });
      case 'insufficient_funds':
        return t('multiplayer.departments.needMore', {
          amount: formatMoney(shortfall, locale, { compact: false }),
        });
      default:
        return '';
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      {/* Visual 4-Desk Selector with Icons */}
      <View style={styles.deskGrid}>
        {DESK_TABS.map((desk) => {
          const active = selectedDesk === desk;
          const color = COOP_DESK_COLORS[desk];
          const isMine = Boolean(me?.leadDesks.includes(desk));
          return (
            <Pressable
              key={desk}
              accessibilityRole="button"
              onPress={() => {
                setSelectedDesk(desk);
                setLastCompletedCode(null);
              }}
              style={({ pressed }) => [
                styles.deskPill,
                active && { backgroundColor: colors.surfaceInteractive, borderColor: color },
                pressed && styles.pressed,
              ]}
            >
              <CoopDeskIcon desk={desk} size={15} color={active ? color : colors.textMuted} />
              <Text
                style={[styles.deskPillText, active && { color: colors.textPrimary, fontFamily: fontFamilies.bold }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t(`multiplayer.desksShort.${desk}`)}
              </Text>
              {isMine ? <View style={[styles.mineDot, { backgroundColor: color }]} /> : null}
            </Pressable>
          );
        })}
      </View>

      {/* Current Desk Lead / Budget Context */}
      <View style={coopStyles.subCard}>
        <View style={coopStyles.rowBetween}>
          <View style={coopStyles.row}>
            <CoopDeskIcon desk={selectedDesk} size={15} color={deskColor} />
            <Text style={coopStyles.sectionTitle}>{t(`multiplayer.desks.${selectedDesk}`)}</Text>
          </View>
          <Text style={coopStyles.metaText}>
            {deskAssigned
              ? deskOwners.map((o) => `@${o.handle}`).join(', ')
              : t('multiplayer.departments.unassignedLead')}
          </Text>
        </View>
        {budgetCap !== '0.00' ? (
          <Text style={coopStyles.metaText}>
            {t('multiplayer.departments.budgetUsage', {
              spent: formatMoney(budgetSpent, locale),
              limit: formatMoney(budgetCap, locale),
            })}
          </Text>
        ) : null}
        {!canLeadDesk && deskAssigned ? (
          <View style={coopStyles.rowBetween}>
            <View style={[coopStyles.row, { flex: 1 }]}>
              <Lock size={13} color={colors.warning} />
              <Text style={[coopStyles.warningText, { flex: 1 }]}>
                {t('multiplayer.departments.wrongDeskOwner', { handle: deskOwners[0]?.handle ?? '' })}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={isOffline || isBusy}
              onPress={() =>
                void sendStructuredMessage(
                  dashboard.company.id,
                  selectedDesk === 'marketing' ? 'focus_sales' : 'focus_production',
                )
              }
              style={coopStyles.chip}
            >
              <Text style={coopStyles.chipText}>{t('multiplayer.departments.askPartner')}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {lastCompletedCode ? (
        <View style={styles.successBanner}>
          <CheckCircle2 size={15} color={colors.successAccent} />
          <Text style={coopStyles.successText}>
            {t('multiplayer.departments.actionCompletedToast', {
              action: t(resolveSectorActionKey(dashboard.company.sectorId, lastCompletedCode, 'title'), {
                defaultValue: t(`multiplayer.executiveActions.${lastCompletedCode}.title`),
              }),
            })}
          </Text>
        </View>
      ) : null}

      {/* Authoritative Action Cards */}
      {actions.map((action) => {
        const srv = overview.actionStates?.find((a) => a.code === action.code);
        const currentLvl = srv?.currentLevel ?? getActionCurrentLevel(action, overview);
        const maxLvl = srv?.maxLevel ?? action.maxLevel ?? null;
        const costStr = srv?.cost ?? estimateActionCost(action, overview);
        const isMaxed = Boolean(maxLvl && currentLvl >= maxLvl);
        const isActiveNow =
          (action.isCampaign && overview.activeCampaignCode === action.code) ||
          (action.isFocus && overview.strategicFocus === action.code.replace('ceo_focus_', ''));

        const availability = srv
          ? mergeClientActionAvailability(srv, effCash, isOffline, isBusy)
          : {
              enabled:
                !isOffline &&
                !isBusy &&
                canLeadDesk &&
                !isMaxed &&
                overview.companyLevel >= action.minCompanyLevel &&
                toDecimal(effCash).gte(toDecimal(costStr)),
              shortfall: toDecimal(costStr).gt(toDecimal(effCash))
                ? toDecimal(costStr).minus(toDecimal(effCash)).toFixed(2)
                : '0.00',
              primaryReason: isOffline
                ? ('offline' as ActionBlockedReason)
                : isBusy
                  ? ('busy' as ActionBlockedReason)
                  : isMaxed
                    ? ('max_level_reached' as ActionBlockedReason)
                    : !canLeadDesk
                      ? ('wrong_desk' as ActionBlockedReason)
                      : toDecimal(effCash).lt(toDecimal(costStr))
                        ? ('insufficient_funds' as ActionBlockedReason)
                        : null,
              extraReasons: [] as readonly ActionBlockedReason[],
            };

        const isCapZeroGain =
          action.code === 'ops_expand_capacity' &&
          srv !== undefined &&
          srv.estimatedDeltaOrders === 0 &&
          toDecimal(srv.estimatedDeltaHourlyNet).lte(0);
        const showExtra = Boolean(expandedBlockers[action.code]);
        const disabled = !availability.enabled;

        return (
          <View key={action.code} style={styles.actionCard}>
            <View style={styles.actionTopRow}>
              <View style={[styles.actionIconBox, { backgroundColor: `${deskColor}1F`, borderColor: `${deskColor}4D` }]}>
                <CoopDeskIcon desk={action.desk} size={18} color={deskColor} />
              </View>
              <View style={styles.actionTextWrap}>
                <Text style={coopStyles.sectionTitle} numberOfLines={2}>
                  {t(resolveSectorActionKey(dashboard.company.sectorId, action.code, 'title'), {
                    defaultValue: t(`multiplayer.executiveActions.${action.code}.title`),
                  })}
                </Text>
                <Text style={coopStyles.metaText}>
                  {t(resolveSectorActionKey(dashboard.company.sectorId, action.code, 'desc'), {
                    defaultValue: t(`multiplayer.executiveActions.${action.code}.desc`),
                  })}
                </Text>
                {srv && !isMaxed ? (
                  <Text style={isCapZeroGain ? coopStyles.warningText : styles.impactText}>
                    {isCapZeroGain
                      ? t('multiplayer.departments.zeroGainTag')
                      : t('multiplayer.departments.gainPreview', {
                          orders: `${srv.estimatedDeltaOrders >= 0 ? '+' : ''}${srv.estimatedDeltaOrders}`,
                          net: `${toDecimal(srv.estimatedDeltaHourlyNet).gte(0) ? '+' : ''}${formatMoney(srv.estimatedDeltaHourlyNet, locale, { compact: true })}`,
                        })}
                  </Text>
                ) : null}
              </View>
            </View>

            {maxLvl ? (
              <ProgressBar
                ratio={Math.min(1, currentLvl / maxLvl)}
                tone={isMaxed ? 'success' : 'primary'}
                height={6}
              />
            ) : null}

            <View style={styles.actionFooter}>
              <View style={styles.reasonCol}>
                <View style={coopStyles.row}>
                  {isMaxed ? (
                    <CheckCircle2 size={14} color={colors.successAccent} />
                  ) : isActiveNow ? (
                    <Zap size={14} color={colors.successAccent} />
                  ) : null}
                  <Text
                    style={[
                      availability.primaryReason
                        ? coopStyles.warningText
                        : isMaxed || isActiveNow
                          ? coopStyles.successText
                          : coopStyles.metaText,
                      { flexShrink: 1 },
                    ]}
                    numberOfLines={2}
                  >
                    {availability.primaryReason
                      ? formatReason(
                          availability.primaryReason,
                          availability.shortfall,
                          srv?.minCompanyLevel ?? action.minCompanyLevel,
                          srv?.activeUntil ?? overview.marketingEndsAt,
                          srv?.cooldownUntil ?? overview.campaignCooldownUntil,
                          srv?.budgetRemaining ?? null,
                          srv?.responsibleHandles ?? deskOwners.map((o) => o.handle),
                        )
                      : maxLvl
                        ? t('multiplayer.departments.levelLabel', {
                            current: currentLvl,
                            max: maxLvl,
                          })
                        : t('multiplayer.departments.readyLabel')}
                  </Text>
                </View>

                {availability.extraReasons.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      setExpandedBlockers((prev) => ({ ...prev, [action.code]: !prev[action.code] }))
                    }
                  >
                    <Text style={styles.moreLink}>
                      {showExtra
                        ? availability.extraReasons
                            .map((r) =>
                              formatReason(
                                r,
                                availability.shortfall,
                                srv?.minCompanyLevel ?? action.minCompanyLevel,
                                srv?.activeUntil ?? null,
                                srv?.cooldownUntil ?? null,
                                srv?.budgetRemaining ?? null,
                                srv?.responsibleHandles ?? [],
                              ),
                            )
                            .join(' · ')
                        : t('multiplayer.departments.moreBlockers', {
                            count: availability.extraReasons.length,
                          })}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                testID={`coop-action-btn-${action.code}`}
                accessibilityRole="button"
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={async () => {
                  setPendingActionCode(action.code);
                  try {
                    const ok = await executeExecutiveAction(dashboard.company.id, action.code);
                    if (ok) {
                      setLastCompletedCode(action.code);
                      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                    }
                  } finally {
                    setPendingActionCode(null);
                  }
                }}
                style={({ pressed }) => [
                  styles.priceBtn,
                  disabled && styles.priceBtnDisabled,
                  pressed && !disabled && styles.pressed,
                ]}
              >
                {pendingActionCode === action.code ? (
                  <ActivityIndicator size="small" color={colors.textOnPrimary} />
                ) : (
                  <Text
                    style={[styles.priceBtnText, disabled && styles.priceBtnTextDisabled]}
                    numberOfLines={1}
                  >
                    {formatMoney(costStr, locale)}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  deskGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  deskPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    gap: 3,
    position: 'relative',
  },
  deskPillText: {
    ...typography.micro,
    fontSize: 10.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  mineDot: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  actionCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.sm,
  },
  actionTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  actionIconBox: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  actionTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  impactText: {
    ...typography.micro,
    color: colors.successAccent,
    fontFamily: fontFamilies.medium,
  },
  actionFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  reasonCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  moreLink: {
    ...typography.micro,
    color: colors.primaryAccent,
  },
  priceBtn: {
    minHeight: 40,
    minWidth: 96,
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  priceBtnDisabled: {
    backgroundColor: colors.surfaceInteractive,
    borderColor: colors.border,
  },
  priceBtnText: {
    ...typography.caption,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  priceBtnTextDisabled: {
    color: colors.textSecondary,
  },
  pressed: {
    opacity: opacities.pressed,
    transform: [{ scale: 0.988 }],
  },
});
