import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CheckCircle2, Clock, Rocket } from '@/components/icons';
import { ProgressBar } from '@/components/ui';
import type {
  CompanyBusinessOverview,
  CompanyDashboard,
} from '@/services/multiplayer/contracts/types';
import { formatOwnershipPercent } from '@/services/multiplayer/contracts/validation';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { colors, radii, spacing } from '@/theme';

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

  return (
    <View style={styles.card}>
      <View style={coopStyles.row}>
        <Rocket size={18} color={colors.primaryAccent} />
        <Text style={coopStyles.sectionTitle}>{t('multiplayer.activation.title')}</Text>
      </View>
      <Text style={coopStyles.body}>{t('multiplayer.activation.subtitle')}</Text>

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
          return (
            <View key={m.userId} style={coopStyles.rowBetween}>
              <View style={coopStyles.row}>
                {done ? (
                  <CheckCircle2 size={15} color={colors.successAccent} />
                ) : (
                  <Clock size={15} color={colors.warning} />
                )}
                <Text style={coopStyles.metaText}>
                  {`${m.displayName} · ${formatOwnershipPercent(m.ownershipBps, locale)}`}
                </Text>
              </View>
              <Text style={done ? coopStyles.successText : coopStyles.warningText}>
                {done
                  ? t('multiplayer.activation.agreed')
                  : t('multiplayer.activation.waiting')}
              </Text>
            </View>
          );
        })}
      </View>

      <Text style={coopStyles.metaText}>{t('multiplayer.activation.lockNotice')}</Text>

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
          disabled={isOffline || isBusy}
          onPress={async () => {
            const ok = await activateCompany(company.id);
            if (ok) {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            }
          }}
          style={[coopStyles.primaryButton, (isOffline || isBusy) && coopStyles.disabled]}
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
});
