import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Landmark,
  Scale,
} from '@/components/icons';
import { ProgressBar } from '@/components/ui';
import { PARTNER_SPECIALTIES } from '@/config/maritimeCoop';
import { gteMoney, toDecimal, toMoneyString } from '@/engine/money';
import {
  computeDividendPreview,
  formatCountdownCompact,
} from '@/features/multiplayer/liveEarningsProjection';
import type {
  CompanyBusinessOverview,
  CompanyDashboard,
  PartnerSpecialty,
} from '@/services/multiplayer/contracts/types';
import {
  createOperationId,
  formatOwnershipPercent,
} from '@/services/multiplayer/contracts/validation';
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

const DIVIDEND_PCTS: readonly (25 | 50 | 100)[] = [25, 50, 100];
const POLICY_OPTIONS: readonly number[] = [0, 2500, 5000, 7500];

export function CoopFinanceGovernancePanel({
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
  const [selectedPct, setSelectedPct] = useState<25 | 50 | 100>(50);
  const [contribPreset, setContribPreset] = useState<25 | 50 | 100>(50);
  const [contribNotice, setContribNotice] = useState<string | null>(null);
  const [contribError, setContribError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showManagement, setShowManagement] = useState(false);

  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const myUserId = useMultiplayerStore((s) => s.session.userId);
  const capitalStatus = useMultiplayerStore(
    (s) => s.capitalBridgeStatusByCompanyId[dashboard.company.id] ?? null,
  );
  const contributeSoloCapital = useMultiplayerStore((s) => s.contributeSoloCapital);
  const setMySpecialty = useMultiplayerStore((s) => s.setMySpecialty);
  const createProposal = useMultiplayerStore((s) => s.createProposal);
  const voteProposal = useMultiplayerStore((s) => s.voteProposal);
  const executeProposal = useMultiplayerStore((s) => s.executeProposal);
  const setDepartmentBudgets = useMultiplayerStore((s) => s.setDepartmentBudgets);

  const me = dashboard.members.find((m) => m.userId === myUserId);
  const canSetBudget = Boolean(
    me && (me.leadDesks.includes('finance') || me.isFounder || me.leadDesks.includes('ceo')),
  );

  const effCash = liveOperatingBalance ?? overview.operatingBalance;
  const effDist = liveDistributableEarnings ?? overview.distributableEarnings;
  const distributable = toDecimal(effDist);
  const autoBps = overview.autoPayoutBps ?? 0;
  const autoPct = Math.round(autoBps / 100);
  const intervalMin = overview.autoPayoutIntervalMinutes ?? 15;

  // Prefer server preview when cash hasn't moved since snapshot; else exact decimal.js largest-remainder preview
  const serverPreview = overview.dividendPreviews?.find((p) => p.pct === selectedPct);
  const preview =
    serverPreview && !liveOperatingBalance && !liveDistributableEarnings
      ? serverPreview
      : computeDividendPreview(effDist, effCash, selectedPct, dashboard.members, myUserId);
  const allocRows =
    preview.allocations && preview.allocations.length > 0
      ? preview.allocations
      : computeDividendPreview(effDist, effCash, selectedPct, dashboard.members, myUserId).allocations ?? [];
  const canProposeDividend = toDecimal(preview.totalAmount).gte(1);

  const activeProposals = overview.proposals.filter(
    (p) => p.status === 'open' || p.status === 'approved',
  );
  const resolvedProposals = overview.proposals.filter(
    (p) => p.status !== 'open' && p.status !== 'approved',
  );

  const handleProposeDividend = async () => {
    if (!canProposeDividend) return;
    setPendingAction('propose_div');
    try {
      const ok = await createProposal(dashboard.company.id, 'dividend_distribution', {
        amount: preview.totalAmount,
      });
      if (ok) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
    } finally {
      setPendingAction(null);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      {/* Company Treasury Card */}
      <View style={coopStyles.card}>
        <View style={coopStyles.row}>
          <Landmark size={17} color={colors.successAccent} />
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.finance.treasuryTitle')}</Text>
        </View>
        <View style={styles.divider} />
        <View style={coopStyles.rowBetween}>
          <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>{t('multiplayer.finance.operatingLabel')}</Text>
          <Text style={[coopStyles.value, { flexShrink: 0 }]}>{formatMoney(effCash, locale)}</Text>
        </View>
        <View style={coopStyles.rowBetween}>
          <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>{t('multiplayer.finance.restrictedLabel')}</Text>
          <Text style={[coopStyles.metaText, { flexShrink: 0 }]}>{formatMoney(overview.restrictedBalance, locale)}</Text>
        </View>
        <View style={coopStyles.rowBetween}>
          <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>{t('multiplayer.finance.reserveLabel')}</Text>
          <Text style={[coopStyles.metaText, { flexShrink: 0 }]}>{formatMoney(overview.requiredReserve, locale)}</Text>
        </View>
        <View style={styles.divider} />
        <View style={coopStyles.rowBetween}>
          <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>{t('multiplayer.finance.distributableLabel')}</Text>
          <Text style={[styles.emeraldVal, { flexShrink: 0 }]}>{formatMoney(effDist, locale)}</Text>
        </View>
        <Text style={coopStyles.metaText}>{t('multiplayer.finance.starterCapitalProtected')}</Text>
      </View>

      {/* Hybrid Partner Specialty & Governance Mode Card */}
      {capitalStatus?.mySpecialty ? (
        <View style={coopStyles.card} testID="coop-specialty-card">
          <View style={coopStyles.rowBetween}>
            <Text style={[coopStyles.sectionTitle, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
              {t('multiplayer.specialties.title')}
            </Text>
            {capitalStatus.governanceMode ? (
              <Text style={styles.tierPill} numberOfLines={1}>
                {t(`multiplayer.governanceModes.${capitalStatus.governanceMode}`)}
              </Text>
            ) : null}
          </View>
          <Text style={coopStyles.metaText}>
            {t('multiplayer.specialties.subtitle')}
          </Text>
          <View style={styles.specGrid}>
            {PARTNER_SPECIALTIES.map((spec: PartnerSpecialty) => {
              const selected = capitalStatus.mySpecialty === spec;
              return (
                <Pressable
                  key={spec}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  disabled={isOffline || isBusy || selected}
                  onPress={async () => {
                    setPendingAction(`spec_${spec}`);
                    try {
                      const ok = await setMySpecialty(dashboard.company.id, spec);
                      if (ok) {
                        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      }
                    } finally {
                      setPendingAction(null);
                    }
                  }}
                  style={[
                    styles.specBtn,
                    selected && styles.specBtnActive,
                    (isOffline || isBusy) && !selected && coopStyles.disabled,
                  ]}
                >
                  {pendingAction === `spec_${spec}` ? (
                    <ActivityIndicator size="small" color={colors.primaryAccent} />
                  ) : (
                    <>
                      <Text
                        style={[styles.specTitle, selected && styles.specTitleActive]}
                        numberOfLines={1}
                      >
                        {t(`multiplayer.specialties.items.${spec}.label`)}
                      </Text>
                      <Text style={styles.specBonus} numberOfLines={1}>
                        {t(`multiplayer.specialties.items.${spec}.bonus`)}
                      </Text>
                    </>
                  )}
                </Pressable>
              );
            })}
          </View>
          {capitalStatus.memberSpecialties && capitalStatus.memberSpecialties.length > 0 ? (
            <View style={styles.previewBox}>
              {capitalStatus.memberSpecialties.map((m) => (
                <View key={m.userId} style={coopStyles.rowBetween}>
                  <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
                    {`@${m.handle}`}
                  </Text>
                  <Text style={[coopStyles.value, { flexShrink: 0 }]} numberOfLines={1}>
                    {t(`multiplayer.specialties.items.${m.specialty}.label`)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Scaled Solo -> Co-op Daily Partner Contribution Card (Phase 2.5A) */}
      {capitalStatus ? (() => {
        const capDec = toDecimal(capitalStatus.dailyCap);
        const usedDec = toDecimal(capitalStatus.usedToday);
        const remDec = toDecimal(capitalStatus.remainingToday);
        const minDec = toDecimal(capitalStatus.minContribution);
        const soloDec = toDecimal(soloBalance ?? '0.00');
        const maxInvestDec = remDec.lt(soloDec) ? remDec : soloDec;
        const selectedRaw = maxInvestDec.mul(contribPreset).div(100);
        const investAmountStr = toMoneyString(selectedRaw);
        const investDec = toDecimal(investAmountStr);
        const progressRatio = capDec.gt(0)
          ? Math.max(0, Math.min(1, usedDec.div(capDec).toNumber()))
          : 0;
        const canInvest =
          capitalStatus.enabled &&
          !isOffline &&
          !isBusy &&
          remDec.gte(minDec) &&
          soloDec.gte(minDec) &&
          investDec.gte(minDec) &&
          gteMoney(soloBalance ?? '0.00', investAmountStr);

        const handleInvest = async () => {
          if (!canInvest) return;
          setPendingAction('solo_contrib');
          setContribNotice(null);
          setContribError(null);
          const opId = createOperationId();
          try {
            const res = await contributeSoloCapital(
              dashboard.company.id,
              investAmountStr,
              opId,
            );
            if (!res.ok) {
              setContribError(
                t(`multiplayer.errors.${useMultiplayerStore.getState().error?.code ?? 'unexpected'}`, {
                  defaultValue: t('multiplayer.errors.unexpected'),
                }),
              );
              return;
            }
            const appliedAmt = res.amount ?? investAmountStr;
            if (onApplySoloContribution) {
              onApplySoloContribution(opId, appliedAmt);
            }
            setContribNotice(
              t('multiplayer.finance.soloContribSuccess', {
                amount: formatMoney(appliedAmt, locale, { compact: false }),
              }),
            );
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          } finally {
            setPendingAction(null);
          }
        };

        return (
          <View style={coopStyles.card} testID="coop-solo-contrib-card">
            <View style={coopStyles.rowBetween}>
              <View style={styles.contribTitleRow}>
                <Coins size={17} color={colors.primaryAccent} />
                <Text style={[coopStyles.sectionTitle, { flexShrink: 1 }]} numberOfLines={1}>
                  {t('multiplayer.finance.soloContribTitle')}
                </Text>
              </View>
              <Text style={styles.tierPill} numberOfLines={1}>
                {t('multiplayer.finance.soloContribTierBadge', {
                  tier: capitalStatus.scaleTier,
                  companyLvl: capitalStatus.companyLevel,
                  partnerLvl: capitalStatus.partnerLevel,
                })}
              </Text>
            </View>

            <View style={styles.previewBox}>
              <View style={coopStyles.rowBetween}>
                <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
                  {t('multiplayer.finance.soloContribLimitLabel')}
                </Text>
                <Text style={[coopStyles.value, { flexShrink: 0 }]} numberOfLines={1}>
                  {t('multiplayer.finance.soloContribProgress', {
                    used: formatMoney(capitalStatus.usedToday, locale, { compact: true }),
                    cap: formatMoney(capitalStatus.dailyCap, locale, { compact: true }),
                  })}
                </Text>
              </View>
              <ProgressBar ratio={progressRatio} tone="primary" />
              <View style={coopStyles.rowBetween}>
                <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
                  {t('multiplayer.finance.soloContribRemainingLabel')}
                </Text>
                <Text style={styles.remainingVal} numberOfLines={1}>
                  {formatMoney(capitalStatus.remainingToday, locale, { compact: true })}
                </Text>
              </View>
              <View style={styles.divider} />
              {soloBalance !== undefined ? (
                <View style={coopStyles.rowBetween}>
                  <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
                    {t('multiplayer.finance.soloContribSoloBalanceLabel')}
                  </Text>
                  <Text style={[coopStyles.metaText, { flexShrink: 0 }]} numberOfLines={1}>
                    {formatMoney(soloBalance, locale, { compact: false })}
                  </Text>
                </View>
              ) : null}
              <View style={coopStyles.rowBetween}>
                <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
                  {t('multiplayer.finance.soloContribScalingLabel')}
                </Text>
                <Text style={[coopStyles.metaText, { flexShrink: 0 }]} numberOfLines={1}>
                  {t('multiplayer.finance.soloContribMultipliers', {
                    companyMult: Number(capitalStatus.companyMult).toFixed(2),
                    partnerMult: Number(capitalStatus.partnerMult).toFixed(2),
                  })}
                </Text>
              </View>
            </View>

            <View style={styles.presetRow}>
              {([25, 50, 100] as const).map((pct) => {
                const selected = contribPreset === pct;
                return (
                  <Pressable
                    key={pct}
                    testID={`coop-contrib-pct-${pct}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setContribPreset(pct)}
                    style={[styles.presetBtn, selected && styles.presetBtnActive]}
                  >
                    <Text style={[styles.presetPct, selected && styles.presetPctActive]}>
                      {pct === 100 ? t('multiplayer.finance.soloContribPresetMax') : `${pct}%`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.centeredNote}>
              {!capitalStatus.enabled
                ? t('multiplayer.finance.soloContribDisabled')
                : remDec.lt(minDec)
                  ? t('multiplayer.finance.soloContribCapReached')
                  : soloDec.lt(minDec)
                    ? t('multiplayer.finance.soloContribInsufficientSolo')
                    : t('multiplayer.finance.soloContribSubtitle')}
            </Text>

            {contribError ? (
              <View style={styles.contribErrorPill}>
                <Text style={styles.contribErrorText}>{contribError}</Text>
              </View>
            ) : null}
            {contribNotice ? (
              <View style={styles.contribSuccessPill}>
                <Text style={styles.contribSuccessText}>{contribNotice}</Text>
              </View>
            ) : null}

            <Pressable
              testID="coop-solo-contrib-submit"
              accessibilityRole="button"
              accessibilityState={{ disabled: !canInvest }}
              disabled={!canInvest}
              onPress={() => void handleInvest()}
              style={[coopStyles.primaryButton, !canInvest && coopStyles.disabled]}
            >
              {pendingAction === 'solo_contrib' ? (
                <ActivityIndicator size="small" color={colors.textOnPrimary} />
              ) : (
                <Text style={coopStyles.primaryButtonText} numberOfLines={1}>
                  {t('multiplayer.finance.soloContribCta', {
                    amount: formatMoney(investAmountStr, locale, { compact: false }),
                  })}
                </Text>
              )}
            </Pressable>
          </View>
        );
      })() : null}

      {/* Equal-Width Automatic Payout Policy Card */}
      <View style={coopStyles.card}>
        <Text style={coopStyles.sectionTitle}>{t('multiplayer.finance.autoPolicyTitle')}</Text>
        <Text style={autoBps > 0 ? coopStyles.successText : coopStyles.metaText}>
          {autoBps > 0
            ? t('multiplayer.finance.autoPolicyActive', {
                pct: autoPct,
                mins: intervalMin,
                keep: 100 - autoPct,
              })
            : t('multiplayer.finance.autoPolicyManual')}
        </Text>
        {autoBps > 0 && nextAutoPayoutInMs !== undefined && nextAutoPayoutInMs !== null ? (
          <Text style={coopStyles.metaText}>
            {t('multiplayer.finance.nextAutoPayout', { time: formatCountdownCompact(nextAutoPayoutInMs) })}
          </Text>
        ) : null}
        {overview.lastAutoPayoutAmount && toDecimal(overview.lastAutoPayoutAmount).gt(0) ? (
          <Text style={coopStyles.metaText}>
            {t('multiplayer.finance.lastAutoPayout', {
              amount: formatMoney(overview.lastAutoPayoutAmount, locale),
            })}
          </Text>
        ) : null}
        <View style={styles.policyGrid}>
          {POLICY_OPTIONS.map((bps) => {
            const isCurrent = bps === autoBps;
            const key = `policy_${bps}`;
            return (
              <Pressable
                key={bps}
                accessibilityRole="button"
                accessibilityState={{ selected: isCurrent, disabled: isOffline || isBusy || isCurrent }}
                disabled={isOffline || isBusy || isCurrent}
                onPress={async () => {
                  setPendingAction(key);
                  try {
                    const ok = await createProposal(dashboard.company.id, 'set_payout_policy', {
                      auto_payout_bps: bps,
                    });
                    if (ok) {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    }
                  } finally {
                    setPendingAction(null);
                  }
                }}
                style={[
                  styles.policyBtn,
                  isCurrent && styles.policyBtnActive,
                  (isOffline || isBusy) && !isCurrent && coopStyles.disabled,
                ]}
              >
                {pendingAction === key ? (
                  <ActivityIndicator size="small" color={colors.primaryAccent} />
                ) : (
                  <Text
                    style={[styles.policyBtnText, isCurrent && styles.policyBtnTextActive]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {bps === 0
                      ? t('multiplayer.finance.policyOptionManual')
                      : t('multiplayer.finance.policyOptionPct', { pct: Math.round(bps / 100) })}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Clean Centered Share Profits Card with Per-Partner Allocations */}
      <View style={coopStyles.card}>
        <View style={styles.centeredHeader}>
          <Coins size={18} color={colors.primaryAccent} />
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.governance.proposeDividendTitle')}</Text>
        </View>

        <View style={styles.presetRow}>
          {DIVIDEND_PCTS.map((pct) => {
            const selected = selectedPct === pct;
            return (
              <Pressable
                key={pct}
                testID={`coop-dividend-pct-${pct}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setSelectedPct(pct)}
                style={[styles.presetBtn, selected && styles.presetBtnActive]}
              >
                <Text style={[styles.presetPct, selected && styles.presetPctActive]}>
                  {`${pct}%`}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.previewBox}>
          <View style={coopStyles.rowBetween}>
            <Text style={coopStyles.metaText}>{t('multiplayer.governance.previewTotal')}</Text>
            <Text style={styles.emeraldVal}>{formatMoney(preview.totalAmount, locale)}</Text>
          </View>
          <View style={styles.divider} />
          {allocRows.map((a) => {
            const isMe = a.userId === myUserId;
            return (
              <View key={a.userId} style={coopStyles.rowBetween}>
                <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }, isMe && styles.meLabel]} numberOfLines={1}>
                  {t('multiplayer.governance.partnerShareRow', {
                    handle: a.handle,
                    pct: formatOwnershipPercent(a.ownershipBps, locale),
                  })}
                </Text>
                <Text style={[isMe ? coopStyles.value : coopStyles.metaText, { flexShrink: 0 }]}>
                  {formatMoney(a.amount, locale)}
                </Text>
              </View>
            );
          })}
          <View style={styles.divider} />
          <View style={coopStyles.rowBetween}>
            <Text style={coopStyles.metaText}>{t('multiplayer.governance.previewRemaining')}</Text>
            <Text style={coopStyles.metaText}>{formatMoney(preview.remainingCash, locale)}</Text>
          </View>
        </View>

        <Text style={styles.centeredNote}>
          {distributable.lt(1)
            ? t('multiplayer.governance.minDividendNote')
            : t('multiplayer.governance.needsVoteNote')}
        </Text>

        <Pressable
          testID="coop-propose-dividend-btn"
          accessibilityRole="button"
          accessibilityState={{ disabled: isOffline || isBusy || !canProposeDividend || distributable.lt(1) }}
          disabled={isOffline || isBusy || !canProposeDividend || distributable.lt(1)}
          onPress={() => void handleProposeDividend()}
          style={[
            coopStyles.primaryButton,
            (isOffline || isBusy || !canProposeDividend || distributable.lt(1)) && coopStyles.disabled,
          ]}
        >
          {pendingAction === 'propose_div' ? (
            <ActivityIndicator size="small" color={colors.textOnPrimary} />
          ) : (
            <Text style={coopStyles.primaryButtonText}>
              {t('multiplayer.governance.proposeSingleCta', {
                amount: formatMoney(preview.totalAmount, locale),
              })}
            </Text>
          )}
        </Pressable>
      </View>

      {/* Active Proposals & Votes */}
      <View style={coopStyles.row}>
        <Scale size={16} color={colors.textSecondary} />
        <Text style={styles.sectionHeader}>
          {t('multiplayer.governance.proposalsTitle', { count: activeProposals.length })}
        </Text>
      </View>

      {activeProposals.length === 0 ? (
        <View style={coopStyles.card}>
          <Text style={coopStyles.metaText}>{t('multiplayer.governance.noProposals')}</Text>
        </View>
      ) : null}

      {activeProposals.map((prop) => {
        const amountStr =
          typeof prop.payload.amount === 'string'
            ? formatMoney(prop.payload.amount, locale)
            : typeof prop.payload.auto_payout_bps === 'number'
              ? `${Math.round(prop.payload.auto_payout_bps / 100)}%`
              : null;
        const voteRatio = prop.requiredBps > 0 ? Math.min(1, prop.yesBps / prop.requiredBps) : 0;
        return (
          <View key={prop.id} style={coopStyles.card}>
            <View style={coopStyles.rowBetween}>
              <Text style={[coopStyles.sectionTitle, { flex: 1, minWidth: 0 }]}>
                {amountStr
                  ? `${t(`multiplayer.governance.types.${prop.proposalType}`)} · ${amountStr}`
                  : t(`multiplayer.governance.types.${prop.proposalType}`)}
              </Text>
              <View style={[coopStyles.badge, { flexShrink: 0 }]}>
                <Text style={coopStyles.badgeText}>
                  {t(`multiplayer.governance.status.${prop.status}`)}
                </Text>
              </View>
            </View>

            <ProgressBar
              ratio={voteRatio}
              tone={prop.status === 'approved' ? 'success' : 'primary'}
              height={7}
            />

            <Text style={coopStyles.metaText}>
              {t('multiplayer.governance.votesProgress', {
                yesPct: formatOwnershipPercent(prop.yesBps, locale),
                reqPct: formatOwnershipPercent(prop.requiredBps, locale),
                voters: prop.yesVoters,
                reqVoters: prop.requiredVoters,
              })}
            </Text>

            {prop.status === 'open' && prop.myVote === null ? (
              <View style={coopStyles.row}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isOffline || isBusy}
                  onPress={async () => {
                    setPendingAction(`yes_${prop.id}`);
                    try {
                      const ok = await voteProposal(dashboard.company.id, prop.id, true);
                      if (ok) {
                        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                      }
                    } finally {
                      setPendingAction(null);
                    }
                  }}
                  style={[coopStyles.primaryButton, { flex: 1 }, (isOffline || isBusy) && coopStyles.disabled]}
                >
                  {pendingAction === `yes_${prop.id}` ? (
                    <ActivityIndicator size="small" color={colors.textOnPrimary} />
                  ) : (
                    <Text style={coopStyles.primaryButtonText}>
                      {t('multiplayer.governance.voteYes')}
                    </Text>
                  )}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={isOffline || isBusy}
                  onPress={() => void voteProposal(dashboard.company.id, prop.id, false)}
                  style={[coopStyles.dangerButton, (isOffline || isBusy) && coopStyles.disabled]}
                >
                  <Text style={coopStyles.dangerButtonText}>
                    {t('multiplayer.governance.voteNo')}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {prop.status === 'approved' ? (
              <Pressable
                accessibilityRole="button"
                disabled={isOffline || isBusy}
                onPress={async () => {
                  setPendingAction(`exec_${prop.id}`);
                  try {
                    const ok = await executeProposal(dashboard.company.id, prop.id);
                    if (ok) {
                      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                    }
                  } finally {
                    setPendingAction(null);
                  }
                }}
                style={[styles.executeBtn, (isOffline || isBusy) && coopStyles.disabled]}
              >
                {pendingAction === `exec_${prop.id}` ? (
                  <ActivityIndicator size="small" color={colors.textOnPrimary} />
                ) : (
                  <>
                    <CheckCircle2 size={16} color={colors.textOnPrimary} />
                    <Text style={coopStyles.primaryButtonText}>
                      {t('multiplayer.governance.executeCta')}
                    </Text>
                  </>
                )}
              </Pressable>
            ) : null}
          </View>
        );
      })}

      {/* Collapsible Resolved History */}
      {resolvedProposals.length > 0 ? (
        <View style={coopStyles.card}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowHistory((v) => !v)}
            style={coopStyles.rowBetween}
          >
            <Text style={coopStyles.sectionTitle}>
              {t('multiplayer.governance.historyToggle', { count: resolvedProposals.length })}
            </Text>
            {showHistory ? (
              <ChevronUp size={18} color={colors.textSecondary} />
            ) : (
              <ChevronDown size={18} color={colors.textSecondary} />
            )}
          </Pressable>
          {showHistory
            ? resolvedProposals.map((prop) => {
                const amountStr =
                  typeof prop.payload.amount === 'string'
                    ? formatMoney(prop.payload.amount, locale)
                    : null;
                return (
                  <View key={prop.id} style={coopStyles.rowBetween}>
                    <Text style={[coopStyles.metaText, { flex: 1, minWidth: 0 }]} numberOfLines={1}>
                      {amountStr
                        ? `${t(`multiplayer.governance.types.${prop.proposalType}`)} · ${amountStr}`
                        : t(`multiplayer.governance.types.${prop.proposalType}`)}
                    </Text>
                    <Text style={[coopStyles.metaText, { flexShrink: 0 }]}>
                      {t(`multiplayer.governance.status.${prop.status}`)}
                    </Text>
                  </View>
                );
              })
            : null}
        </View>
      ) : null}

      {/* Collapsible Department Budgets (Management) */}
      {canSetBudget ? (
        <View style={coopStyles.card}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowManagement((v) => !v)}
            style={coopStyles.rowBetween}
          >
            <Text style={coopStyles.sectionTitle}>{t('multiplayer.finance.budgetsTitle')}</Text>
            {showManagement ? (
              <ChevronUp size={18} color={colors.textSecondary} />
            ) : (
              <ChevronDown size={18} color={colors.textSecondary} />
            )}
          </Pressable>
          {showManagement ? (
            <>
              <Text style={coopStyles.metaText}>
                {t('multiplayer.finance.budgetsCurrent', {
                  ops: formatMoney(overview.budgets.ops, locale),
                  mkt: formatMoney(overview.budgets.mkt, locale),
                  ceo: formatMoney(overview.budgets.ceo, locale),
                })}
              </Text>
              <View style={coopStyles.row}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isOffline || isBusy}
                  onPress={() =>
                    void setDepartmentBudgets(dashboard.company.id, '0.00', '0.00', '0.00')
                  }
                  style={[coopStyles.chip, (isOffline || isBusy) && coopStyles.disabled]}
                >
                  <Text style={coopStyles.chipText}>{t('multiplayer.finance.budgetNoCap')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={isOffline || isBusy}
                  onPress={() =>
                    void setDepartmentBudgets(dashboard.company.id, '1000.00', '600.00', '800.00')
                  }
                  style={[coopStyles.chip, (isOffline || isBusy) && coopStyles.disabled]}
                >
                  <Text style={coopStyles.chipText}>{t('multiplayer.finance.budgetStandard')}</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderSubtle,
  },
  centeredHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  centeredNote: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emeraldVal: {
    ...typography.bodyMedium,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  remainingVal: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
    flexShrink: 0,
  },
  contribTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  contribSuccessPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: radii.sm,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
  },
  contribSuccessText: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.medium,
    textAlign: 'center',
  },
  contribErrorPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.danger,
  },
  contribErrorText: {
    ...typography.caption,
    color: colors.danger,
    fontFamily: fontFamilies.medium,
    textAlign: 'center',
  },
  tierPill: {
    ...typography.micro,
    color: colors.primaryAccent,
    backgroundColor: colors.primarySoft,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 3,
    overflow: 'hidden',
    flexShrink: 0,
  },
  specGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  specBtn: {
    width: '48.8%',
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    justifyContent: 'center',
    gap: 2,
  },
  specBtnActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryAccent,
  },
  specTitle: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  specTitleActive: {
    color: colors.primaryAccent,
  },
  specBonus: {
    ...typography.micro,
    color: colors.textSecondary,
  },
  meLabel: {
    color: colors.textPrimary,
    fontFamily: fontFamilies.medium,
  },
  policyGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  policyBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  policyBtnActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryAccent,
  },
  policyBtnText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.medium,
    textAlign: 'center',
  },
  policyBtnTextActive: {
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
  },
  presetRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  presetBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetBtnActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryAccent,
  },
  presetPct: {
    ...typography.bodyMedium,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
    textAlign: 'center',
  },
  presetPctActive: {
    color: colors.primaryAccent,
  },
  previewBox: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 6,
  },
  sectionHeader: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  executeBtn: {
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
