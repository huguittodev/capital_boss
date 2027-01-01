import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Award, Briefcase, CheckCircle2, Clock } from '@/components/icons';
import { ProgressBar } from '@/components/ui';
import { toDecimal } from '@/engine/money';
import { getContractProgressRatio } from '@/features/multiplayer/businessAdvisor';
import type {
  CompanyBusinessOverview,
  CompanyContractItem,
  CompanyContractsOverview,
  CompanyDashboard,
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
    <View style={{ gap: spacing.sm }}>
      {active ? (
        <View style={styles.activeCard}>
          <View style={coopStyles.rowBetween}>
            <View style={coopStyles.row}>
              <Briefcase size={17} color={colors.primaryAccent} />
              <Text style={coopStyles.sectionTitle}>
                {t(`multiplayer.contracts.archetypes.${active.archetype}`)}
              </Text>
            </View>
            <View style={coopStyles.badge}>
              <Text style={coopStyles.badgeText}>{t('multiplayer.contracts.activeBadge')}</Text>
            </View>
          </View>

          <Text style={styles.rewardText}>
            {t('multiplayer.contracts.rewardLine', {
              reward: formatMoney(active.rewardAmount, locale),
              xp: active.xpReward,
            })}
          </Text>

          <ProgressBar
            ratio={getContractProgressRatio(active)}
            tone={isContractReady(active, overview) ? 'success' : 'primary'}
            height={8}
          />

          <View style={coopStyles.rowBetween}>
            <Text style={coopStyles.metaText}>
              {t('multiplayer.contracts.completionPct', {
                pct: Math.round(getContractProgressRatio(active) * 100),
              })}
            </Text>
            <View style={coopStyles.row}>
              <Clock size={12} color={colors.textMuted} />
              <Text style={coopStyles.metaText}>{`${active.durationHours}h`}</Text>
            </View>
          </View>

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

          <View style={coopStyles.row}>
            <Pressable
              accessibilityRole="button"
              disabled={isOffline || isBusy || !isContractReady(active, overview)}
              onPress={async () => {
                const ok = await claimContractReward(dashboard.company.id, active.id);
                if (ok) {
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                }
              }}
              style={[
                styles.claimBtn,
                { flex: 1 },
                (isOffline || isBusy || !isContractReady(active, overview)) && coopStyles.disabled,
              ]}
            >
              <CheckCircle2 size={16} color={colors.textOnPrimary} />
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
        <View style={coopStyles.card}>
          <Text style={coopStyles.metaText}>{t('multiplayer.contracts.noneActive')}</Text>
        </View>
      )}

      <Text style={styles.sectionHeader}>{t('multiplayer.contracts.availableTitle')}</Text>
      {available.map((ct) => (
        <View key={ct.id} style={coopStyles.card}>
          <View style={coopStyles.rowBetween}>
            <View style={[coopStyles.row, { flex: 1 }]}>
              <Briefcase size={16} color={colors.textSecondary} />
              <Text style={[coopStyles.sectionTitle, { flex: 1 }]} numberOfLines={1}>
                {t(`multiplayer.contracts.archetypes.${ct.archetype}`)}
              </Text>
            </View>
            <View style={styles.rewardPill}>
              <Text style={styles.rewardPillText}>{formatMoney(ct.rewardAmount, locale)}</Text>
            </View>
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
            onPress={async () => {
              const ok = await acceptContract(dashboard.company.id, ct.id);
              if (ok) {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              }
            }}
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
        <View style={coopStyles.card}>
          <View style={coopStyles.row}>
            <Award size={16} color={colors.successAccent} />
            <Text style={coopStyles.sectionTitle}>
              {t('multiplayer.contracts.completedTitle', { count: overview.contractsCompletedCount })}
            </Text>
          </View>
          {completed.slice(0, 5).map((ct) => (
            <View key={ct.id} style={coopStyles.rowBetween}>
              <Text style={coopStyles.metaText}>
                {t(`multiplayer.contracts.archetypes.${ct.archetype}`)}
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
