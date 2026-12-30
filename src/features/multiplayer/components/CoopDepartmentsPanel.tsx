import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import {
  EXECUTIVE_ACTION_CATALOG,
  estimateActionCost,
  getActionCurrentLevel,
} from '@/features/multiplayer/businessAdvisor';
import type {
  CompanyBusinessOverview,
  CompanyDashboard,
  CooperativeDesk,
} from '@/services/multiplayer/contracts/types';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { formatMoney } from '@/utils/format';

import { coopStyles } from './coopStyles';

const DESK_TABS: readonly CooperativeDesk[] = ['operations', 'marketing', 'finance', 'ceo'];

export function CoopDepartmentsPanel({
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
  const [selectedDesk, setSelectedDesk] = useState<CooperativeDesk>('operations');

  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const myUserId = useMultiplayerStore((s) => s.session.userId);
  const executeExecutiveAction = useMultiplayerStore((s) => s.executeExecutiveAction);

  const me = dashboard.members.find((m) => m.userId === myUserId);
  const isCeoOrFounder = Boolean(me?.isFounder || me?.leadDesks.includes('ceo'));
  const deskAssigned = dashboard.members.some((m) => m.leadDesks.includes(selectedDesk));
  const canLeadDesk = Boolean(
    me && (me.leadDesks.includes(selectedDesk) || (!deskAssigned && isCeoOrFounder)),
  );

  const actions = EXECUTIVE_ACTION_CATALOG.filter((a) => a.desk === selectedDesk);
  const bucketKey = selectedDesk === 'operations' ? 'ops' : selectedDesk === 'marketing' ? 'mkt' : 'ceo';
  const budgetCap = overview.budgets[bucketKey];
  const budgetSpent =
    bucketKey === 'ops'
      ? overview.budgets.spentOps
      : bucketKey === 'mkt'
        ? overview.budgets.spentMkt
        : overview.budgets.spentCeo;

  return (
    <View style={{ gap: 8 }}>
      <View style={coopStyles.row}>
        {DESK_TABS.map((desk) => (
          <Pressable
            key={desk}
            accessibilityRole="button"
            onPress={() => setSelectedDesk(desk)}
            style={[coopStyles.chip, selectedDesk === desk && coopStyles.chipActive]}
          >
            <Text style={[coopStyles.chipText, selectedDesk === desk && coopStyles.chipTextActive]}>
              {t(`multiplayer.desks.${desk}`)}
            </Text>
          </Pressable>
        ))}
      </View>

      {budgetCap !== '0.00' ? (
        <Text style={coopStyles.metaText}>
          {t('multiplayer.departments.budgetUsage', {
            spent: formatMoney(budgetSpent, locale),
            limit: formatMoney(budgetCap, locale),
          })}
        </Text>
      ) : null}

      {!canLeadDesk ? (
        <Text style={coopStyles.metaText}>
          {t('multiplayer.departments.deskViewOnly', {
            desk: t(`multiplayer.desks.${selectedDesk}`),
          })}
        </Text>
      ) : null}

      {actions.map((action) => {
        const currentLvl = getActionCurrentLevel(action, overview);
        const isMaxed = Boolean(action.maxLevel && currentLvl >= action.maxLevel);
        const levelLocked = overview.companyLevel < action.minCompanyLevel;
        const estCost = estimateActionCost(action, overview);
        const disabled = isOffline || isBusy || !canLeadDesk || isMaxed || levelLocked;

        return (
          <View key={action.code} style={coopStyles.subCard}>
            <View style={coopStyles.rowBetween}>
              <Text style={[coopStyles.value, { flex: 1 }]}>
                {t(`multiplayer.executiveActions.${action.code}.title`)}
              </Text>
              <Text style={coopStyles.badgeText}>{formatMoney(estCost, locale)}</Text>
            </View>
            <Text style={coopStyles.metaText}>
              {t(`multiplayer.executiveActions.${action.code}.desc`)}
            </Text>
            <View style={coopStyles.rowBetween}>
              <Text style={coopStyles.metaText}>
                {isMaxed
                  ? t('multiplayer.departments.maxReached')
                  : levelLocked
                    ? t('multiplayer.departments.requiresLevel', { level: action.minCompanyLevel })
                    : action.maxLevel
                      ? t('multiplayer.departments.levelLabel', {
                          current: currentLvl,
                          max: action.maxLevel,
                        })
                      : action.isCampaign && overview.activeCampaignCode === action.code
                        ? t('multiplayer.departments.activeNow')
                        : action.isFocus &&
                            overview.strategicFocus === action.code.replace('ceo_focus_', '')
                          ? t('multiplayer.departments.activeNow')
                          : t('multiplayer.departments.readyLabel')}
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={disabled}
                onPress={() => void executeExecutiveAction(dashboard.company.id, action.code)}
                style={[coopStyles.primaryButton, disabled && coopStyles.disabled]}
              >
                <Text style={coopStyles.primaryButtonText}>
                  {t('multiplayer.departments.runAction')}
                </Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}
