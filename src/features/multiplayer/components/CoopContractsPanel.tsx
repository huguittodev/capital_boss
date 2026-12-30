import { useTranslation } from 'react-i18next';
import { Alert, Pressable, Text, View } from 'react-native';

import { toDecimal } from '@/engine/money';
import { getContractProgressRatio } from '@/features/multiplayer/businessAdvisor';
import type {
  CompanyBusinessOverview,
  CompanyContractItem,
  CompanyContractsOverview,
  CompanyDashboard,
} from '@/services/multiplayer/contracts/types';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { formatMoney } from '@/utils/format';

import { coopStyles } from './coopStyles';

function isContractReady(
  contract: CompanyContractItem,
  overview: CompanyBusinessOverview,
): boolean {
  if (contract.status !== 'accepted') return false;
  if (contract.progressUnits < contract.targetUnits) return false;
  if (toDecimal(contract.progressRevenue).lt(toDecimal(contract.targetRevenue))) return false;
  if (overview.qualityScore < contract.minQuality) return false;
  if (overview.capacityUnits < contract.minCapacity) return false;
  if (overview.efficiencyScore < contract.minEfficiency) return false;
  return true;
}

export function CoopContractsPanel({
  dashboard,
  overview,
  contracts,
  isOffline,
}: {
  dashboard: CompanyDashboard;
  overview: CompanyBusinessOverview;
  contracts: CompanyContractsOverview | null;
  isOffline: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';

  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const acceptContract = useMultiplayerStore((s) => s.acceptContract);
  const claimContractReward = useMultiplayerStore((s) => s.claimContractReward);
  const cancelContract = useMultiplayerStore((s) => s.cancelContract);

  const active = contracts?.active ?? null;
  const available = contracts?.available ?? [];
  const completed = contracts?.completed ?? [];

  const confirmCancel = (contractId: string) => {
    Alert.alert(
      t('multiplayer.contracts.cancelTitle'),
      t('multiplayer.contracts.cancelBody'),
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

  return (
    <View style={{ gap: 8 }}>
      {active ? (
        <View style={coopStyles.subCard}>
          <View style={coopStyles.rowBetween}>
            <Text style={coopStyles.sectionTitle}>
              {t(`multiplayer.contracts.archetypes.${active.archetype}`)}
            </Text>
            <View style={coopStyles.badge}>
              <Text style={coopStyles.badgeText}>{t('multiplayer.contracts.activeBadge')}</Text>
            </View>
          </View>
          <Text style={coopStyles.metaText}>
            {t('multiplayer.contracts.rewardLine', {
              reward: formatMoney(active.rewardAmount, locale),
              xp: active.xpReward,
            })}
          </Text>
          {active.targetUnits > 0 ? (
            <Text style={coopStyles.metaText}>
              {t('multiplayer.contracts.unitsProgress', {
                current: Math.floor(active.progressUnits),
                target: Math.ceil(active.targetUnits),
              })}
            </Text>
          ) : null}
          {active.minCapacity > 0 ? (
            <Text style={coopStyles.metaText}>
              {t('multiplayer.contracts.minCapacity', {
                current: Math.floor(overview.capacityUnits),
                target: Math.ceil(active.minCapacity),
              })}
            </Text>
          ) : null}
          {active.minQuality > 0 ? (
            <Text style={coopStyles.metaText}>
              {t('multiplayer.contracts.minQuality', {
                current: Math.floor(overview.qualityScore),
                target: Math.ceil(active.minQuality),
              })}
            </Text>
          ) : null}
          <Text style={coopStyles.metaText}>
            {t('multiplayer.contracts.completionPct', {
              pct: Math.round(getContractProgressRatio(active) * 100),
            })}
          </Text>

          <View style={coopStyles.row}>
            <Pressable
              accessibilityRole="button"
              disabled={isOffline || isBusy || !isContractReady(active, overview)}
              onPress={() => void claimContractReward(dashboard.company.id, active.id)}
              style={[
                coopStyles.primaryButton,
                (isOffline || isBusy || !isContractReady(active, overview)) && coopStyles.disabled,
              ]}
            >
              <Text style={coopStyles.primaryButtonText}>
                {t('multiplayer.contracts.claimCta')}
              </Text>
            </Pressable>
            {dashboard.company.canManage ? (
              <Pressable
                accessibilityRole="button"
                disabled={isOffline || isBusy}
                onPress={() => confirmCancel(active.id)}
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
        <Text style={coopStyles.metaText}>{t('multiplayer.contracts.noneActive')}</Text>
      )}

      <Text style={coopStyles.sectionTitle}>{t('multiplayer.contracts.availableTitle')}</Text>
      {available.map((ct) => (
        <View key={ct.id} style={coopStyles.subCard}>
          <View style={coopStyles.rowBetween}>
            <Text style={[coopStyles.value, { flex: 1 }]}>
              {t(`multiplayer.contracts.archetypes.${ct.archetype}`)}
            </Text>
            <Text style={coopStyles.badgeText}>{formatMoney(ct.rewardAmount, locale)}</Text>
          </View>
          <Text style={coopStyles.metaText}>
            {t('multiplayer.contracts.offerMeta', {
              hours: ct.durationHours,
              xp: ct.xpReward,
            })}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={isOffline || isBusy || Boolean(active)}
            onPress={() => void acceptContract(dashboard.company.id, ct.id)}
            style={[
              coopStyles.secondaryButton,
              (isOffline || isBusy || Boolean(active)) && coopStyles.disabled,
            ]}
          >
            <Text style={coopStyles.secondaryButtonText}>
              {t('multiplayer.contracts.acceptCta')}
            </Text>
          </Pressable>
        </View>
      ))}

      {completed.length > 0 ? (
        <View style={coopStyles.subCard}>
          <Text style={coopStyles.sectionTitle}>
            {t('multiplayer.contracts.completedTitle', { count: overview.contractsCompletedCount })}
          </Text>
          {completed.slice(0, 5).map((ct) => (
            <Text key={ct.id} style={coopStyles.metaText}>
              {`${t(`multiplayer.contracts.archetypes.${ct.archetype}`)} · +${formatMoney(ct.rewardAmount, locale)}`}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}
