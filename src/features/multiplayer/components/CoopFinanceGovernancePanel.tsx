import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  CheckCircle2,
  Coins,
  Landmark,
  Scale,
} from '@/components/icons';
import { ProgressBar } from '@/components/ui';
import { toDecimal } from '@/engine/money';
import type {
  CompanyBusinessOverview,
  CompanyDashboard,
} from '@/services/multiplayer/contracts/types';
import { formatOwnershipPercent } from '@/services/multiplayer/contracts/validation';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import {
  colors,
  financialStyles,
  fontFamilies,
  radii,
  spacing,
  typography,
} from '@/theme';
import { formatMoney } from '@/utils/format';

import { coopStyles } from './coopStyles';

const DIVIDEND_PRESETS: readonly { readonly key: string; readonly pct: string }[] = [
  { key: '25', pct: '0.25' },
  { key: '50', pct: '0.50' },
  { key: '100', pct: '1.00' },
];

export function CoopFinanceGovernancePanel({
  dashboard,
  overview,
  isOffline,
}: {
  dashboard: CompanyDashboard;
  overview: CompanyBusinessOverview;
  isOffline: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';

  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const myUserId = useMultiplayerStore((s) => s.session.userId);
  const createProposal = useMultiplayerStore((s) => s.createProposal);
  const voteProposal = useMultiplayerStore((s) => s.voteProposal);
  const executeProposal = useMultiplayerStore((s) => s.executeProposal);
  const setDepartmentBudgets = useMultiplayerStore((s) => s.setDepartmentBudgets);

  const me = dashboard.members.find((m) => m.userId === myUserId);
  const canSetBudget = Boolean(
    me && (me.leadDesks.includes('finance') || me.isFounder || me.leadDesks.includes('ceo')),
  );
  const distributable = toDecimal(overview.distributableEarnings);
  const canProposeDividend = distributable.gte(1);

  const proposeDividend = async (ratio: string) => {
    const amount = distributable.mul(toDecimal(ratio)).toDecimalPlaces(2);
    if (amount.lte(0)) return;
    const ok = await createProposal(dashboard.company.id, 'dividend_distribution', {
      amount: amount.toFixed(2),
    });
    if (ok) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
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
          <Text style={coopStyles.metaText}>{t('multiplayer.finance.operatingLabel')}</Text>
          <Text style={coopStyles.value}>{formatMoney(overview.operatingBalance, locale)}</Text>
        </View>
        <View style={coopStyles.rowBetween}>
          <Text style={coopStyles.metaText}>{t('multiplayer.finance.restrictedLabel')}</Text>
          <Text style={coopStyles.metaText}>{formatMoney(overview.restrictedBalance, locale)}</Text>
        </View>
        <View style={coopStyles.rowBetween}>
          <Text style={coopStyles.metaText}>{t('multiplayer.finance.reserveLabel')}</Text>
          <Text style={coopStyles.metaText}>{formatMoney(overview.requiredReserve, locale)}</Text>
        </View>
        <View style={styles.divider} />
        <View style={coopStyles.rowBetween}>
          <Text style={coopStyles.metaText}>{t('multiplayer.finance.distributableLabel')}</Text>
          <Text style={styles.emeraldVal}>
            {formatMoney(overview.distributableEarnings, locale)}
          </Text>
        </View>
        <View style={coopStyles.rowBetween}>
          <Text style={coopStyles.metaText}>{t('multiplayer.finance.hourlyNetLabel')}</Text>
          <Text
            style={
              toDecimal(overview.hourlyNet).gte(0) ? styles.emeraldVal : coopStyles.errorText
            }
          >
            {`${formatMoney(overview.hourlyNet, locale)}/h`}
          </Text>
        </View>
        <Text style={coopStyles.metaText}>{t('multiplayer.finance.starterCapitalProtected')}</Text>
      </View>

      {/* Dividend Proposal Presets with Exact Amounts */}
      <View style={coopStyles.card}>
        <View style={coopStyles.row}>
          <Coins size={17} color={colors.primaryAccent} />
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.governance.proposeDividendTitle')}</Text>
        </View>
        <Text style={coopStyles.metaText}>{t('multiplayer.governance.proposeDividendHint')}</Text>
        <View style={styles.presetRow}>
          {DIVIDEND_PRESETS.map((preset) => {
            const presetAmt = distributable.mul(toDecimal(preset.pct)).toDecimalPlaces(2).toFixed(2);
            return (
              <Pressable
                key={preset.key}
                accessibilityRole="button"
                disabled={isOffline || isBusy || !canProposeDividend}
                onPress={() => void proposeDividend(preset.pct)}
                style={[
                  styles.presetBtn,
                  (isOffline || isBusy || !canProposeDividend) && coopStyles.disabled,
                ]}
              >
                <Text style={styles.presetPct}>
                  {t('multiplayer.governance.dividendPreset', { pct: preset.key })}
                </Text>
                <Text style={styles.presetAmt} numberOfLines={1}>
                  {formatMoney(presetAmt, locale, { compact: true })}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Governance Proposals & Votes */}
      <View style={coopStyles.row}>
        <Scale size={16} color={colors.textSecondary} />
        <Text style={styles.sectionHeader}>
          {t('multiplayer.governance.proposalsTitle', { count: overview.proposals.length })}
        </Text>
      </View>

      {overview.proposals.length === 0 ? (
        <View style={coopStyles.card}>
          <Text style={coopStyles.metaText}>{t('multiplayer.governance.noProposals')}</Text>
        </View>
      ) : null}

      {overview.proposals.map((prop) => {
        const amountStr =
          typeof prop.payload.amount === 'string'
            ? formatMoney(prop.payload.amount, locale)
            : null;
        const voteRatio = prop.requiredBps > 0 ? Math.min(1, prop.yesBps / prop.requiredBps) : 0;
        return (
          <View key={prop.id} style={coopStyles.card}>
            <View style={coopStyles.rowBetween}>
              <Text style={[coopStyles.sectionTitle, { flex: 1 }]}>
                {amountStr
                  ? `${t(`multiplayer.governance.types.${prop.proposalType}`)} · ${amountStr}`
                  : t(`multiplayer.governance.types.${prop.proposalType}`)}
              </Text>
              <View style={coopStyles.badge}>
                <Text style={coopStyles.badgeText}>
                  {t(`multiplayer.governance.status.${prop.status}`)}
                </Text>
              </View>
            </View>

            <ProgressBar
              ratio={voteRatio}
              tone={prop.status === 'approved' || prop.status === 'executed' ? 'success' : 'primary'}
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
                    const ok = await voteProposal(dashboard.company.id, prop.id, true);
                    if (ok) {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                    }
                  }}
                  style={[coopStyles.primaryButton, { flex: 1 }, (isOffline || isBusy) && coopStyles.disabled]}
                >
                  <Text style={coopStyles.primaryButtonText}>
                    {t('multiplayer.governance.voteYes')}
                  </Text>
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
                  const ok = await executeProposal(dashboard.company.id, prop.id);
                  if (ok) {
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  }
                }}
                style={[styles.executeBtn, (isOffline || isBusy) && coopStyles.disabled]}
              >
                <CheckCircle2 size={16} color={colors.textOnPrimary} />
                <Text style={coopStyles.primaryButtonText}>
                  {t('multiplayer.governance.executeCta')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}

      {/* Department Budgets */}
      {canSetBudget ? (
        <View style={coopStyles.card}>
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.finance.budgetsTitle')}</Text>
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
  emeraldVal: {
    ...typography.bodyMedium,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  presetRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  presetBtn: {
    flex: 1,
    minHeight: 54,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
    gap: 2,
  },
  presetPct: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  presetAmt: {
    ...typography.micro,
    color: colors.successAccent,
    ...financialStyles.tabularValue,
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
