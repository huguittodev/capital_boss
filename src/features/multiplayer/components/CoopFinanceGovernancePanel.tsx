import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { toDecimal } from '@/engine/money';
import type {
  CompanyBusinessOverview,
  CompanyDashboard,
} from '@/services/multiplayer/contracts/types';
import { formatOwnershipPercent } from '@/services/multiplayer/contracts/validation';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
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

  const proposeDividend = (ratio: string) => {
    const amount = distributable.mul(toDecimal(ratio)).toDecimalPlaces(2);
    if (amount.lte(0)) return;
    void createProposal(dashboard.company.id, 'dividend_distribution', {
      amount: amount.toFixed(2),
    });
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={coopStyles.subCard}>
        <Text style={coopStyles.sectionTitle}>{t('multiplayer.finance.treasuryTitle')}</Text>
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
        <View style={coopStyles.rowBetween}>
          <Text style={coopStyles.metaText}>{t('multiplayer.finance.distributableLabel')}</Text>
          <Text style={coopStyles.successText}>
            {formatMoney(overview.distributableEarnings, locale)}
          </Text>
        </View>
        <View style={coopStyles.rowBetween}>
          <Text style={coopStyles.metaText}>{t('multiplayer.finance.hourlyNetLabel')}</Text>
          <Text style={toDecimal(overview.hourlyNet).gte(0) ? coopStyles.successText : coopStyles.errorText}>
            {`${formatMoney(overview.hourlyNet, locale)}/h`}
          </Text>
        </View>
        <Text style={coopStyles.metaText}>{t('multiplayer.finance.starterCapitalProtected')}</Text>
      </View>

      {canSetBudget ? (
        <View style={coopStyles.subCard}>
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

      <View style={coopStyles.subCard}>
        <Text style={coopStyles.sectionTitle}>{t('multiplayer.governance.proposeDividendTitle')}</Text>
        <Text style={coopStyles.metaText}>{t('multiplayer.governance.proposeDividendHint')}</Text>
        <View style={coopStyles.row}>
          {DIVIDEND_PRESETS.map((preset) => (
            <Pressable
              key={preset.key}
              accessibilityRole="button"
              disabled={isOffline || isBusy || !canProposeDividend}
              onPress={() => proposeDividend(preset.pct)}
              style={[
                coopStyles.secondaryButton,
                (isOffline || isBusy || !canProposeDividend) && coopStyles.disabled,
              ]}
            >
              <Text style={coopStyles.secondaryButtonText}>
                {t('multiplayer.governance.dividendPreset', { pct: preset.key })}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Text style={coopStyles.sectionTitle}>
        {t('multiplayer.governance.proposalsTitle', { count: overview.proposals.length })}
      </Text>
      {overview.proposals.length === 0 ? (
        <Text style={coopStyles.metaText}>{t('multiplayer.governance.noProposals')}</Text>
      ) : null}
      {overview.proposals.map((prop) => {
        const amountStr =
          typeof prop.payload.amount === 'string'
            ? formatMoney(prop.payload.amount, locale)
            : null;
        return (
          <View key={prop.id} style={coopStyles.subCard}>
            <View style={coopStyles.rowBetween}>
              <Text style={[coopStyles.value, { flex: 1 }]}>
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
                  onPress={() => void voteProposal(dashboard.company.id, prop.id, true)}
                  style={[coopStyles.primaryButton, (isOffline || isBusy) && coopStyles.disabled]}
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
                onPress={() => void executeProposal(dashboard.company.id, prop.id)}
                style={[coopStyles.primaryButton, (isOffline || isBusy) && coopStyles.disabled]}
              >
                <Text style={coopStyles.primaryButtonText}>
                  {t('multiplayer.governance.executeCta')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
