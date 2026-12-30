import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import type {
  CompanyBusinessOverview,
  CompanyDashboard,
} from '@/services/multiplayer/contracts/types';
import { formatOwnershipPercent } from '@/services/multiplayer/contracts/validation';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';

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

  return (
    <View style={coopStyles.subCard}>
      <Text style={coopStyles.sectionTitle}>{t('multiplayer.activation.title')}</Text>
      <Text style={coopStyles.body}>{t('multiplayer.activation.subtitle')}</Text>

      <Text style={coopStyles.metaText}>
        {t('multiplayer.activation.progress', {
          accepted: acceptedCount,
          total: company.memberCount,
        })}
      </Text>

      {members.map((m) => {
        const done = acceptedSet.has(m.userId);
        return (
          <View key={m.userId} style={coopStyles.rowBetween}>
            <Text style={coopStyles.metaText}>
              {`@${m.handle} · ${formatOwnershipPercent(m.ownershipBps, locale)}`}
            </Text>
            <Text style={done ? coopStyles.successText : coopStyles.warningText}>
              {done
                ? t('multiplayer.activation.agreed')
                : t('multiplayer.activation.waiting')}
            </Text>
          </View>
        );
      })}

      <Text style={coopStyles.metaText}>{t('multiplayer.activation.lockNotice')}</Text>

      {!iAccepted ? (
        <Pressable
          accessibilityRole="button"
          disabled={isOffline || isBusy}
          onPress={() => void acceptActivationConsent(company.id)}
          style={[coopStyles.primaryButton, (isOffline || isBusy) && coopStyles.disabled]}
        >
          <Text style={coopStyles.primaryButtonText}>{t('multiplayer.activation.agreeCta')}</Text>
        </Pressable>
      ) : null}

      {overview.activation.unanimousReady ? (
        <Pressable
          accessibilityRole="button"
          disabled={isOffline || isBusy}
          onPress={() => void activateCompany(company.id)}
          style={[coopStyles.primaryButton, (isOffline || isBusy) && coopStyles.disabled]}
        >
          <Text style={coopStyles.primaryButtonText}>{t('multiplayer.activation.launchCta')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
