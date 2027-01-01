import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CheckCircle2, Clock, Rocket, Wallet } from '@/components/icons';
import { ProgressBar } from '@/components/ui';
import { toDecimal } from '@/engine/money';
import type {
  CompanyBusinessOverview,
  CompanyDashboard,
} from '@/services/multiplayer/contracts/types';
import { formatOwnershipPercent } from '@/services/multiplayer/contracts/validation';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { colors, financialStyles, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { coopStyles } from './coopStyles';

export function CoopActivationPanel({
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

  const myUserId = useMultiplayerStore((s) => s.session.userId);
  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const acceptActivationConsent = useMultiplayerStore((s) => s.acceptActivationConsent);
  const activateCompany = useMultiplayerStore((s) => s.activateCompany);

  const { company, members } = dashboard;
  const acceptedSet = new Set(overview.activation.acceptedUserIds);
  const acceptedCount = members.filter((m) => acceptedSet.has(m.userId)).length;
  const iAccepted = myUserId ? acceptedSet.has(myUserId) : false;
  const ratio = company.memberCount > 0 ? acceptedCount / company.memberCount : 0;

  const me = members.find((m) => m.userId === myUserId);
  const launchTotal = overview.activation.launchCostTotal ?? '0.00';
  const myShare = overview.activation.myLaunchShare ?? '0.00';
  const hasLaunchCost = toDecimal(launchTotal).gt(0);
  const defaultPayoutPct = Math.round((overview.activation.defaultAutoPayoutBps ?? 5000) / 100);
  const fundingMap = new Map(
    (overview.activation.membersFundingReady ?? []).map((f) => [f.userId, f.ready]),
  );
  const allFunded = members.every((m) => fundingMap.get(m.userId) ?? true);

  return (
    <View style={styles.card}>
      <View style={coopStyles.row}>
        <Rocket size={18} color={colors.primaryAccent} />
        <Text style={coopStyles.sectionTitle}>{t('multiplayer.activation.title')}</Text>
      </View>
      <Text style={coopStyles.body}>{t('multiplayer.activation.subtitle')}</Text>

      {hasLaunchCost ? (
        <View style={styles.termsBox}>
          <View style={coopStyles.rowBetween}>
            <Text style={coopStyles.metaText}>{t('multiplayer.activation.launchCostRow')}</Text>
            <Text style={styles.moneyStrong}>{formatMoney(launchTotal, locale)}</Text>
          </View>
          <View style={coopStyles.rowBetween}>
            <Text style={coopStyles.metaText}>
              {t('multiplayer.activation.myShareRow', {
                pct: formatOwnershipPercent(me?.ownershipBps ?? 5000, locale),
              })}
            </Text>
            <Text style={styles.moneyAccent}>{formatMoney(myShare, locale)}</Text>
          </View>
          <Text style={coopStyles.metaText}>
            {t('multiplayer.activation.capitalSplitRow', {
              wc: formatMoney(overview.activation.workingCapitalFunded ?? '0.00', locale, { compact: true }),
              res: formatMoney(overview.activation.restrictedReserveFunded ?? '0.00', locale, { compact: true }),
            })}
          </Text>
          <Text style={coopStyles.metaText}>
            {t('multiplayer.activation.payoutRuleRow', {
              pct: defaultPayoutPct,
              keep: 100 - defaultPayoutPct,
            })}
          </Text>
        </View>
      ) : null}

      <ProgressBar ratio={ratio} tone={overview.activation.unanimousReady ? 'success' : 'primary'} height={8} />

      <Text style={coopStyles.metaText}>
        {t('multiplayer.activation.progress', {
          accepted: acceptedCount,
          total: company.memberCount,
        })}
      </Text>

      <View style={{ gap: 6 }}>
        {members.map((m) => {
          const done = acceptedSet.has(m.userId);
          const funded = fundingMap.get(m.userId) ?? true;
          return (
            <View key={m.userId} style={[coopStyles.rowBetween, { flexWrap: 'wrap' }]}>
              <View style={[coopStyles.row, { flex: 1, minWidth: 0, flexWrap: 'nowrap' }]}>
                {done ? (
                  <CheckCircle2 size={15} color={colors.successAccent} />
                ) : (
                  <Clock size={15} color={colors.warning} />
                )}
                <Text style={[coopStyles.metaText, { flexShrink: 1 }]} numberOfLines={1}>
                  {`${m.displayName} · ${formatOwnershipPercent(m.ownershipBps, locale)}`}
                </Text>
              </View>
              <View style={[coopStyles.row, { flexShrink: 0 }]}>
                {hasLaunchCost ? (
                  <View style={styles.fundingPill}>
                    <Wallet size={11} color={funded ? colors.successAccent : colors.warning} />
                    <Text style={funded ? styles.fundingOk : styles.fundingWait}>
                      {funded
                        ? t('multiplayer.activation.fundingReady')
                        : t('multiplayer.activation.fundingPending')}
                    </Text>
                  </View>
                ) : null}
                <Text style={done ? coopStyles.successText : coopStyles.warningText}>
                  {done
                    ? t('multiplayer.activation.agreed')
                    : t('multiplayer.activation.waiting')}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      <Text style={coopStyles.metaText}>
        {hasLaunchCost
          ? t('multiplayer.activation.freeDraftNote')
          : t('multiplayer.activation.lockNotice')}
      </Text>

      {!iAccepted ? (
        <Pressable
          accessibilityRole="button"
          disabled={isOffline || isBusy}
          onPress={async () => {
            const ok = await acceptActivationConsent(company.id);
            if (ok) {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            }
          }}
          style={[coopStyles.primaryButton, (isOffline || isBusy) && coopStyles.disabled]}
        >
          <CheckCircle2 size={16} color={colors.textOnPrimary} />
          <Text style={coopStyles.primaryButtonText}>{t('multiplayer.activation.agreeCta')}</Text>
        </Pressable>
      ) : null}

      {overview.activation.unanimousReady ? (
        <Pressable
          testID="coop-launch-company-btn"
          accessibilityRole="button"
          accessibilityState={{ disabled: isOffline || isBusy || (hasLaunchCost && !allFunded) }}
          disabled={isOffline || isBusy || (hasLaunchCost && !allFunded)}
          onPress={async () => {
            const ok = await activateCompany(company.id);
            if (ok) {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            }
          }}
          style={[
            coopStyles.primaryButton,
            (isOffline || isBusy || (hasLaunchCost && !allFunded)) && coopStyles.disabled,
          ]}
        >
          <Rocket size={16} color={colors.textOnPrimary} />
          <Text style={coopStyles.primaryButtonText}>{t('multiplayer.activation.launchCta')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  termsBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: 4,
  },
  moneyStrong: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  moneyAccent: {
    ...typography.bodyMedium,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  fundingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
  },
  fundingOk: {
    ...typography.micro,
    color: colors.successAccent,
  },
  fundingWait: {
    ...typography.micro,
    color: colors.warning,
  },
});
