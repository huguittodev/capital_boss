import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { ArrowRight, Award, Briefcase, CheckCircle2, Clock, Lock } from '@/components/icons';
import { ProgressBar } from '@/components/ui';
import { toDecimal } from '@/engine/money';
import { getContractProgressRatio } from '@/features/multiplayer/businessAdvisor';
import { formatCountdownCompact } from '@/features/multiplayer/liveEarningsProjection';
import type {
  CompanyBusinessOverview,
  CompanyContractItem,
  CompanyContractsOverview,
  CompanyDashboard,
  CooperativeDesk,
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

import { coopStyles } from './coopStyles';

function resolveContractTitleKey(ct: CompanyContractItem): string {
  const code = ct.templateCode;
  if (code === 'cafe_starter_office_3') return 'multiplayer.contracts.offers.cafe_starter_office_3';
  if (code.startsWith('cafe_steady_')) return 'multiplayer.contracts.offers.cafe_steady_office';
  if (code.startsWith('cafe_rush_')) return 'multiplayer.contracts.offers.cafe_rush_catering';
  if (code.startsWith('cafe_artisan_')) return 'multiplayer.contracts.offers.cafe_artisan_blend';
  if (code === 'tech_starter_gym_booking') return 'multiplayer.contracts.offers.tech_starter_gym_booking';
  if (code.startsWith('tech_quick_')) return 'multiplayer.contracts.offers.tech_quick_restaurant';
  if (code.startsWith('tech_premium_')) return 'multiplayer.contracts.offers.tech_premium_store';
  if (code.startsWith('tech_enterprise_')) return 'multiplayer.contracts.offers.tech_enterprise_saas';
  return `multiplayer.contracts.archetypes.${ct.archetype}`;
}

export function CoopContractsPanel({
  dashboard,
  overview,
  contracts,
  liveProgressUnits,
  liveProgressRevenue,
  contractExpiresInMs,
  isOffline,
  onJumpToDesk,
}: {
  dashboard: CompanyDashboard;
  overview: CompanyBusinessOverview;
  contracts: CompanyContractsOverview | null;
  liveProgressUnits?: number;
  liveProgressRevenue?: string;
  contractExpiresInMs?: number | null;
  isOffline: boolean;
  onJumpToDesk?: (desk: CooperativeDesk) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';
  const [pendingContractId, setPendingContractId] = useState<string | null>(null);

  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const acceptContract = useMultiplayerStore((s) => s.acceptContract);
  const claimContractReward = useMultiplayerStore((s) => s.claimContractReward);
  const cancelContract = useMultiplayerStore((s) => s.cancelContract);

  const isTech = dashboard.company.sectorId === 'tech_studio';
  const isCafe = dashboard.company.sectorId === 'artisan_roastery';
  const staffWord = isTech
    ? 'developers'
    : isCafe
      ? 'baristas'
      : 'staff';

  const active = contracts?.active ?? null;
  const available = contracts?.available ?? [];
  const completed = contracts?.completed ?? [];
  const dailyDone = contracts?.dailyCompletedCount ?? 0;
  const dailyCap = contracts?.dailyCap ?? 5;
  const permCap = overview.permanentCapacityUnits ?? overview.capacityUnits;
  const currentStaff = overview.staffCount ?? 1 + overview.levels.opsCap;
  const capAction = overview.actionStates?.find((a) => a.code === 'ops_expand_capacity');
  const qualAction = overview.actionStates?.find((a) => a.code === 'ops_improve_quality');
  const effAction = overview.actionStates?.find((a) => a.code === 'ops_boost_efficiency');

  const displayActive: CompanyContractItem | null = active
    ? {
        ...active,
        progressUnits: liveProgressUnits ?? active.progressUnits,
        progressRevenue: liveProgressRevenue ?? active.progressRevenue,
      }
    : null;

  // Claim CTA is strictly unlocked by server `isClaimable === true` (never client estimates!)
  const serverClaimReady = Boolean(active?.isClaimable);

  const confirmCancel = (contractId: string) => {
    Alert.alert(
      t('multiplayer.contracts.cancelTitle'),
      `${t('multiplayer.contracts.cancelBody')}\n\n${t('multiplayer.contracts.cancelWarning')}`,
      [
        { text: t('multiplayer.actions.cancel'), style: 'cancel' },
        {
          text: t('multiplayer.contracts.cancelConfirm'),
          style: 'destructive',
          onPress: () => void cancelContract(dashboard.company.id, contractId),
        },
      ],
    );
  };

  const formatBlockedReason = (reason: string, ct: CompanyContractItem): string => {
    const req = ct.requirements;
    const reqStaff = req?.requiredStaff ?? currentStaff;
    const curStaff = req?.currentStaff ?? currentStaff;
    const missingStaff = Math.max(1, reqStaff - curStaff);
    switch (reason) {
      case 'active_contract_exists':
        return t('multiplayer.contracts.busyExplain');
      case 'contract_cooldown_active':
        return t('multiplayer.contracts.lockedReasons.cooldown');
      case 'daily_cap_reached':
        return t('multiplayer.contracts.lockedReasons.dailyCap', { done: dailyDone, cap: dailyCap });
      case 'level_too_low':
        return t('multiplayer.contracts.lockedReasons.level', {
          current: req?.currentCompanyLevel ?? overview.companyLevel,
          required: req?.minCompanyLevel ?? 1,
        });
      case 'missing_capacity':
        return t(`multiplayer.contracts.lockedReasons.missingStaff.${staffWord}`, {
          count: missingStaff,
          current: curStaff,
          required: reqStaff,
        });
      case 'missing_quality':
        return t('multiplayer.contracts.lockedReasons.quality', {
          current: Math.floor(req?.currentQuality ?? overview.qualityScore),
          required: Math.ceil(req?.requiredQuality ?? ct.minQuality),
        });
      case 'missing_efficiency':
        return t('multiplayer.contracts.lockedReasons.efficiency', {
          current: Math.floor(req?.currentEfficiency ?? overview.efficiencyScore),
          required: Math.ceil(req?.requiredEfficiency ?? ct.minEfficiency),
        });
      default:
        return reason;
    }
  };

  const getUnlockShortcut = (
    reasons: readonly string[],
  ): { label: string; desk: CooperativeDesk } | null => {
    if (!onJumpToDesk) return null;
    if (reasons.includes('missing_capacity')) {
      return {
        label: t(`multiplayer.contracts.unlockCta.hire.${staffWord}`, {
          cost: formatMoney(capAction?.cost ?? '260.00', locale, { compact: true }),
        }),
        desk: 'operations',
      };
    }
    if (reasons.includes('missing_quality')) {
      return {
        label: t('multiplayer.contracts.unlockCta.quality', {
          cost: formatMoney(qualAction?.cost ?? '280.00', locale, { compact: true }),
        }),
        desk: 'operations',
      };
    }
    if (reasons.includes('missing_efficiency')) {
      return {
        label: t('multiplayer.contracts.unlockCta.efficiency', {
          cost: formatMoney(effAction?.cost ?? '240.00', locale, { compact: true }),
        }),
        desk: 'operations',
      };
    }
    return null;
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={[coopStyles.rowBetween, { flexWrap: 'wrap' }]}>
        <Text style={[styles.sectionHeader, { flexShrink: 1 }]}>
          {isTech
            ? t('multiplayer.contracts.currentClientProjectTitle')
            : t('multiplayer.contracts.currentProjectTitle')}
        </Text>
        <Text style={[coopStyles.metaText, { flexShrink: 0 }]}>
          {t('multiplayer.contracts.dailyLimitLine', { done: dailyDone, cap: dailyCap })}
        </Text>
      </View>

      {displayActive ? (
        <View style={styles.activeCard}>
          <View style={coopStyles.rowBetween}>
            <View style={[coopStyles.row, { flex: 1, minWidth: 0, flexWrap: 'nowrap' }]}>
              <Briefcase size={17} color={colors.primaryAccent} />
              <Text style={[coopStyles.sectionTitle, { flex: 1, minWidth: 0 }]} numberOfLines={2}>
                {t(resolveContractTitleKey(displayActive))}
              </Text>
            </View>
            <View style={[coopStyles.badge, { flexShrink: 0 }]}>
              <Text style={coopStyles.badgeText}>{t('multiplayer.contracts.activeBadge')}</Text>
            </View>
          </View>

          <Text style={styles.rewardText}>
            {t('multiplayer.contracts.rewardLine', {
              reward: formatMoney(displayActive.rewardAmount, locale),
              xp: displayActive.xpReward,
            })}
          </Text>

          {isTech &&
          typeof displayActive.meta?.retainer_hourly === 'string' &&
          toDecimal(displayActive.meta.retainer_hourly).gt(0) ? (
            <Text style={coopStyles.successText}>
              {t('multiplayer.contracts.retainerBonusLine', {
                amount: formatMoney(displayActive.meta.retainer_hourly, locale, { compact: false }),
              })}
            </Text>
          ) : null}

          {displayActive.completedBeforeExpiry && serverClaimReady ? (
            <Text style={coopStyles.successText}>
              {t('multiplayer.contracts.completedOfflineReady')}
            </Text>
          ) : null}

          <ProgressBar
            ratio={getContractProgressRatio(displayActive)}
            tone={serverClaimReady ? 'success' : 'primary'}
            height={8}
          />

          <View style={coopStyles.rowBetween}>
            <Text style={coopStyles.metaText}>
              {t('multiplayer.contracts.completionPct', {
                pct: Math.round(getContractProgressRatio(displayActive) * 100),
              })}
            </Text>
            <View style={coopStyles.row}>
              <Clock size={12} color={colors.textMuted} />
              <Text style={coopStyles.metaText}>
                {contractExpiresInMs !== undefined && contractExpiresInMs !== null
                  ? t('multiplayer.contracts.timeLeft', { time: formatCountdownCompact(contractExpiresInMs) })
                  : `${displayActive.durationHours}h`}
              </Text>
            </View>
          </View>

          {displayActive.targetUnits > 0 ? (
            <Text style={coopStyles.metaText}>
              {t('multiplayer.contracts.unitsProgress', {
                current: Math.floor(displayActive.progressUnits),
                target: Math.ceil(displayActive.targetUnits),
              })}
            </Text>
          ) : null}

          {toDecimal(displayActive.targetRevenue).gt(0) ? (
            <Text style={coopStyles.metaText}>
              {t('multiplayer.contracts.billedRevenueProgress', {
                current: formatMoney(displayActive.progressRevenue, locale, { compact: false }),
                target: formatMoney(displayActive.targetRevenue, locale, { compact: false }),
              })}
            </Text>
          ) : null}

          {displayActive.minCapacity > 0 ? (
            <Text style={permCap >= displayActive.minCapacity ? coopStyles.successText : coopStyles.warningText}>
              {permCap >= displayActive.minCapacity
                ? t('multiplayer.contracts.capacityReqDone', {
                    current: Math.floor(permCap),
                    target: Math.ceil(displayActive.minCapacity),
                  })
                : t('multiplayer.contracts.capacityReqMissing', {
                    current: Math.floor(permCap),
                    target: Math.ceil(displayActive.minCapacity),
                  })}
            </Text>
          ) : null}

          {displayActive.minQuality > 0 ? (
            <View style={[coopStyles.rowBetween, { flexWrap: 'wrap' }]}>
              <Text
                style={[
                  overview.qualityScore >= displayActive.minQuality ? coopStyles.successText : coopStyles.warningText,
                  { flexShrink: 1 },
                ]}
              >
                {overview.qualityScore >= displayActive.minQuality
                  ? t('multiplayer.contracts.qualityReqDone', {
                      current: Math.floor(overview.qualityScore),
                      target: Math.ceil(displayActive.minQuality),
                    })
                  : t('multiplayer.contracts.qualityReqMissing', {
                      current: Math.floor(overview.qualityScore),
                      target: Math.ceil(displayActive.minQuality),
                    })}
              </Text>
              {overview.qualityScore < displayActive.minQuality && onJumpToDesk ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onJumpToDesk('operations')}
                  style={styles.upgradeLink}
                >
                  <Text style={styles.upgradeLinkText} numberOfLines={1}>
                    {t('multiplayer.contracts.unlockCta.quality', {
                      cost: formatMoney(qualAction?.cost ?? '280.00', locale, { compact: true }),
                    })}
                  </Text>
                  <ArrowRight size={13} color={colors.primaryAccent} />
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View style={coopStyles.row}>
            <Pressable
              testID="coop-contract-claim-btn"
              accessibilityRole="button"
              accessibilityState={{ disabled: isOffline || isBusy || !serverClaimReady }}
              disabled={isOffline || isBusy || !serverClaimReady}
              onPress={async () => {
                setPendingContractId(displayActive.id);
                try {
                  const ok = await claimContractReward(dashboard.company.id, displayActive.id);
                  if (ok) {
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  }
                } finally {
                  setPendingContractId(null);
                }
              }}
              style={[
                styles.claimBtn,
                { flex: 1 },
                (isOffline || isBusy || !serverClaimReady) && coopStyles.disabled,
              ]}
            >
              {pendingContractId === displayActive.id ? (
                <ActivityIndicator size="small" color={colors.textOnPrimary} />
              ) : (
                <>
                  <CheckCircle2 size={16} color={colors.textOnPrimary} />
                  <Text style={coopStyles.primaryButtonText}>
                    {t('multiplayer.contracts.claimCta')}
                  </Text>
                </>
              )}
            </Pressable>
            {dashboard.company.canManage ? (
              <Pressable
                accessibilityRole="button"
                disabled={isOffline || isBusy}
                onPress={() => confirmCancel(displayActive.id)}
                style={coopStyles.dangerButton}
              >
                <Text style={coopStyles.dangerButtonText}>
                  {t('multiplayer.actions.cancel')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : (
        <View style={coopStyles.card}>
          <Text style={coopStyles.metaText}>
            {isTech
              ? t('multiplayer.contracts.noneActiveTech')
              : t('multiplayer.contracts.noneActive')}
          </Text>
        </View>
      )}

      <Text style={styles.sectionHeader}>
        {isTech
          ? t('multiplayer.contracts.availableTechTitle')
          : t('multiplayer.contracts.nextOpportunitiesTitle')}
      </Text>
      {displayActive ? (
        <Text style={coopStyles.metaText}>{t('multiplayer.contracts.busyExplain')}</Text>
      ) : null}

      {available.map((ct) => {
        const isStarter = Boolean(ct.meta?.starter);
        const req = ct.requirements;
        const retainerStr =
          req?.retainerHourly ??
          (typeof ct.meta?.retainer_hourly === 'string' ? ct.meta.retainer_hourly : '0.00');
        const hasRetainer = isTech && toDecimal(retainerStr).gt(0);

        // Compute fallback blocked reasons strictly for display if server didn't send them (legacy v2/v3)
        const reasons: string[] = ct.blockedReasons
          ? [...ct.blockedReasons]
          : (() => {
              const out: string[] = [];
              if (displayActive) out.push('active_contract_exists');
              if (dailyDone >= dailyCap) out.push('daily_cap_reached');
              if (ct.minCapacity > permCap) out.push('missing_capacity');
              if (ct.minQuality > overview.qualityScore) out.push('missing_quality');
              if (ct.minEfficiency > overview.efficiencyScore) out.push('missing_efficiency');
              return out;
            })();

        const canAcceptNow = ct.canAccept !== undefined ? ct.canAccept : reasons.length === 0;
        const disabled = isOffline || isBusy || !canAcceptNow;
        const unlockAction = !canAcceptNow && !displayActive ? getUnlockShortcut(reasons) : null;

        return (
          <View key={ct.id} style={[coopStyles.card, !canAcceptNow && styles.lockedCard]}>
            <View style={coopStyles.rowBetween}>
              <View style={[coopStyles.row, { flex: 1, minWidth: 0, flexWrap: 'nowrap' }]}>
                {canAcceptNow ? (
                  <Briefcase size={16} color={colors.textSecondary} />
                ) : (
                  <Lock size={15} color={colors.warning} />
                )}
                <Text style={[coopStyles.sectionTitle, { flex: 1, minWidth: 0 }]} numberOfLines={2}>
                  {t(resolveContractTitleKey(ct))}
                </Text>
              </View>
              <View style={[styles.rewardPill, { flexShrink: 0 }]}>
                <Text style={styles.rewardPillText}>{formatMoney(ct.rewardAmount, locale)}</Text>
              </View>
            </View>

            <View style={styles.badgesRow}>
              {isStarter ? (
                <View style={coopStyles.badge}>
                  <Text style={coopStyles.badgeText}>{t('multiplayer.contracts.starterBadge')}</Text>
                </View>
              ) : null}
              <View style={styles.metaPill}>
                <Text style={coopStyles.metaText}>
                  {t(`multiplayer.contracts.archetypes.${ct.archetype}`)}
                </Text>
              </View>
              {hasRetainer ? (
                <View style={styles.retainerPill}>
                  <Text style={styles.retainerPillText}>
                    {t('multiplayer.contracts.retainerPill', {
                      amount: formatMoney(retainerStr, locale, { compact: true }),
                    })}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={coopStyles.metaText}>
              {t('multiplayer.contracts.offerMeta', {
                hours: ct.durationHours,
                xp: ct.xpReward,
              })}
            </Text>

            {/* Explicit Requirements Summary */}
            <View style={styles.reqBox}>
              {req && req.requiredStaff > req.currentStaff ? (
                <Text style={coopStyles.warningText}>
                  {t(`multiplayer.contracts.reqStaff.${staffWord}`, {
                    current: req.currentStaff,
                    required: req.requiredStaff,
                  })}
                </Text>
              ) : ct.minCapacity > 0 ? (
                <Text style={permCap >= ct.minCapacity ? coopStyles.successText : coopStyles.warningText}>
                  {t(`multiplayer.contracts.reqStaff.${staffWord}`, {
                    current: currentStaff,
                    required: req?.requiredStaff ?? currentStaff,
                  })}
                </Text>
              ) : null}

              {ct.minQuality > 0 ? (
                <Text style={overview.qualityScore >= ct.minQuality ? coopStyles.successText : coopStyles.warningText}>
                  {overview.qualityScore >= ct.minQuality
                    ? t('multiplayer.contracts.qualityReqDone', {
                        current: Math.floor(overview.qualityScore),
                        target: Math.ceil(ct.minQuality),
                      })
                    : t('multiplayer.contracts.qualityReqMissing', {
                        current: Math.floor(overview.qualityScore),
                        target: Math.ceil(ct.minQuality),
                      })}
                </Text>
              ) : null}

              {ct.minEfficiency > 0 ? (
                <Text style={overview.efficiencyScore >= ct.minEfficiency ? coopStyles.successText : coopStyles.warningText}>
                  {t('multiplayer.contracts.efficiencyReq', {
                    current: Math.floor(overview.efficiencyScore),
                    target: Math.ceil(ct.minEfficiency),
                  })}
                </Text>
              ) : null}

              {req && req.minCompanyLevel > 1 ? (
                <Text style={overview.companyLevel >= req.minCompanyLevel ? coopStyles.successText : coopStyles.warningText}>
                  {t('multiplayer.contracts.levelReq', {
                    current: overview.companyLevel,
                    target: req.minCompanyLevel,
                  })}
                </Text>
              ) : null}

              {ct.targetUnits > 0 ? (
                <Text style={coopStyles.metaText}>
                  {t(
                    isTech
                      ? 'multiplayer.contracts.targetUnitsTechLabel'
                      : 'multiplayer.contracts.targetUnitsLabel',
                    { target: Math.ceil(ct.targetUnits) },
                  )}
                </Text>
              ) : null}
              {toDecimal(ct.targetRevenue).gt(0) ? (
                <Text style={coopStyles.metaText}>
                  {t('multiplayer.contracts.targetRevenueLabel', {
                    target: formatMoney(ct.targetRevenue, locale, { compact: false }),
                  })}
                </Text>
              ) : null}
            </View>

            {/* Locked Reason & One-Tap Unlock Shortcut */}
            {!canAcceptNow && reasons.length > 0 ? (
              <View style={styles.lockedBanner}>
                <Lock size={13} color={colors.warning} />
                <Text style={[coopStyles.warningText, { flex: 1 }]}>
                  {reasons.map((r) => formatBlockedReason(r, ct)).join(' · ')}
                </Text>
              </View>
            ) : null}

            <View style={coopStyles.row}>
              <Pressable
                testID={`coop-contract-accept-${ct.templateCode}`}
                accessibilityRole="button"
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={async () => {
                  setPendingContractId(ct.id);
                  try {
                    const ok = await acceptContract(dashboard.company.id, ct.id);
                    if (ok) {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                    }
                  } finally {
                    setPendingContractId(null);
                  }
                }}
                style={[
                  coopStyles.secondaryButton,
                  { flex: 1, minWidth: 110 },
                  disabled && coopStyles.disabled,
                ]}
              >
                {pendingContractId === ct.id ? (
                  <ActivityIndicator size="small" color={colors.textPrimary} />
                ) : (
                  <Text style={coopStyles.secondaryButtonText}>
                    {canAcceptNow
                      ? t('multiplayer.contracts.acceptCta')
                      : t('multiplayer.contracts.lockedCta')}
                  </Text>
                )}
              </Pressable>

              {unlockAction ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onJumpToDesk?.(unlockAction.desk)}
                  style={styles.unlockBtn}
                >
                  <Text
                    style={styles.unlockBtnText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    {unlockAction.label}
                  </Text>
                  <ArrowRight size={13} color={colors.primaryAccent} />
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}

      {completed.length > 0 ? (
        <View style={coopStyles.card}>
          <View style={coopStyles.row}>
            <Award size={16} color={colors.successAccent} />
            <Text style={coopStyles.sectionTitle}>
              {t('multiplayer.contracts.completedTitle', { count: overview.contractsCompletedCount })}
            </Text>
          </View>
          {completed.slice(0, 5).map((ct) => (
            <View key={ct.id} style={coopStyles.rowBetween}>
              <Text style={[coopStyles.metaText, { flex: 1 }]} numberOfLines={1}>
                {t(resolveContractTitleKey(ct))}
              </Text>
              <Text style={coopStyles.successText}>
                {`+${formatMoney(ct.rewardAmount, locale)}`}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  activeCard: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryBorder,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  lockedCard: {
    borderColor: colors.borderStrong,
  },
  sectionHeader: {
    ...typography.h3,
    color: colors.textPrimary,
    marginTop: 2,
  },
  rewardText: {
    ...typography.secondary,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  rewardPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.full,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
  },
  rewardPillText: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceElevated,
  },
  retainerPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
  },
  retainerPillText: {
    ...typography.micro,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
  },
  reqBox: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: 3,
  },
  lockedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  unlockBtn: {
    minHeight: 40,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.primarySoft,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
  },
  unlockBtnText: {
    ...typography.micro,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
  },
  upgradeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
  },
  upgradeLinkText: {
    ...typography.micro,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
  },
  claimBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.success,
    borderRadius: radii.md,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
  },
});
