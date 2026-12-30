import { useTranslation } from 'react-i18next';
import { Alert, Pressable, Text, View } from 'react-native';

import type {
  CooperativeDesk,
  StructuredMessageCode,
} from '@/services/multiplayer/contracts/types';
import { formatOwnershipPercent } from '@/services/multiplayer/contracts/validation';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { formatMoney } from '@/utils/format';

import { coopStyles } from './coopStyles';

const DESKS: readonly CooperativeDesk[] = ['ceo', 'operations', 'marketing', 'finance'];
const QUICK_MESSAGES: readonly StructuredMessageCode[] = [
  'ready_to_start',
  'focus_production',
  'focus_sales',
  'good_work',
  'away_temporarily',
];

export function CoopCompanyDashboard({
  isOffline,
  onBack,
}: {
  isOffline: boolean;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';

  const dashboard = useMultiplayerStore((s) => s.activeDashboard);
  const lastCreatedCode = useMultiplayerStore((s) => s.lastCreatedInviteCode);
  const assignCompanyDesks = useMultiplayerStore((s) => s.assignCompanyDesks);
  const createInviteCode = useMultiplayerStore((s) => s.createInviteCode);
  const revokeInviteCode = useMultiplayerStore((s) => s.revokeInviteCode);
  const sendStructuredMessage = useMultiplayerStore((s) => s.sendStructuredMessage);
  const leaveRecruitingCompany = useMultiplayerStore((s) => s.leaveRecruitingCompany);
  const clearLastCreatedCode = useMultiplayerStore((s) => s.clearLastCreatedInviteCode);

  if (!dashboard) {
    return null;
  }

  const { company, members, activeInviteCodes, activity, messages } = dashboard;

  const toggleDesk = (userId: string, currentDesks: readonly CooperativeDesk[], desk: CooperativeDesk) => {
    const next = currentDesks.includes(desk)
      ? currentDesks.filter((d) => d !== desk)
      : [...currentDesks, desk];
    void assignCompanyDesks(company.id, userId, next);
  };

  const confirmLeave = () => {
    Alert.alert(
      t('multiplayer.company.leaveTitle'),
      t('multiplayer.company.leaveBody'),
      [
        { text: t('multiplayer.actions.cancel'), style: 'cancel' },
        {
          text: t('multiplayer.actions.leave'),
          style: 'destructive',
          onPress: () => void leaveRecruitingCompany(company.id),
        },
      ],
    );
  };

  return (
    <View style={coopStyles.card}>
      <View style={coopStyles.rowBetween}>
        <Text style={coopStyles.title}>{company.name}</Text>
        <Pressable accessibilityRole="button" onPress={onBack} style={coopStyles.secondaryButton}>
          <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.back')}</Text>
        </Pressable>
      </View>

      <View style={coopStyles.row}>
        <View style={coopStyles.badge}>
          <Text style={coopStyles.badgeText}>{t(`multiplayer.status.${company.status}`)}</Text>
        </View>
        <Text style={coopStyles.metaText}>
          {`${t(`multiplayer.sectors.${company.sectorId}`)} · ${company.memberCount}/${company.maxMembers}`}
        </Text>
      </View>

      <View style={coopStyles.subCard}>
        <Text style={coopStyles.label}>{t('multiplayer.company.walletLabel')}</Text>
        <Text style={coopStyles.value}>{formatMoney(company.operatingBalance, locale)}</Text>
        <Text style={coopStyles.metaText}>{t('multiplayer.company.recruitingOnlyNotice')}</Text>
      </View>

      <Text style={coopStyles.sectionTitle}>
        {t('multiplayer.company.membersTitle', {
          count: members.length,
          max: company.maxMembers,
        })}
      </Text>
      {members.map((m) => (
        <View key={m.userId} style={coopStyles.subCard}>
          <View style={coopStyles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={coopStyles.value}>
                {`${m.displayName} ${m.isFounder ? '★' : ''}`.trim()}
              </Text>
              <Text style={coopStyles.metaText}>{`@${m.handle}`}</Text>
            </View>
            <Text style={coopStyles.value}>{formatOwnershipPercent(m.ownershipBps, locale)}</Text>
          </View>
          <View style={coopStyles.row}>
            {DESKS.map((desk) => {
              const active = m.leadDesks.includes(desk);
              if (!company.canManage && !active) return null;
              return (
                <Pressable
                  key={desk}
                  accessibilityRole="button"
                  disabled={!company.canManage || isOffline}
                  onPress={() => toggleDesk(m.userId, m.leadDesks, desk)}
                  style={[coopStyles.chip, active && coopStyles.chipActive]}
                >
                  <Text style={[coopStyles.chipText, active && coopStyles.chipTextActive]}>
                    {t(`multiplayer.desks.${desk}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}

      {company.canManage && (company.status === 'recruiting' || company.status === 'ready') ? (
        <View style={coopStyles.subCard}>
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.invitations.codesTitle')}</Text>
          {lastCreatedCode ? (
            <View style={coopStyles.subCard}>
              <Text style={coopStyles.value} selectable>
                {lastCreatedCode.inviteCode}
              </Text>
              <Text style={coopStyles.metaText}>{t('multiplayer.invitations.codeShownOnce')}</Text>
              <Pressable accessibilityRole="button" onPress={clearLastCreatedCode} style={coopStyles.secondaryButton}>
                <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.dismiss')}</Text>
              </Pressable>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={isOffline}
            onPress={() => void createInviteCode(company.id, 1)}
            style={coopStyles.primaryButton}
          >
            <Text style={coopStyles.primaryButtonText}>{t('multiplayer.invitations.generateCode')}</Text>
          </Pressable>
          {activeInviteCodes.map((ic) => (
            <View key={ic.id} style={coopStyles.rowBetween}>
              <Text style={coopStyles.metaText}>{`••••-${ic.codeHint} (${ic.usesCount}/${ic.maxUses})`}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={isOffline}
                onPress={() => void revokeInviteCode(ic.id, company.id)}
                style={coopStyles.dangerButton}
              >
                <Text style={coopStyles.dangerButtonText}>{t('multiplayer.actions.revoke')}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <View style={coopStyles.subCard}>
        <Text style={coopStyles.sectionTitle}>{t('multiplayer.messages.title')}</Text>
        <View style={coopStyles.row}>
          {QUICK_MESSAGES.map((code) => (
            <Pressable
              key={code}
              accessibilityRole="button"
              disabled={isOffline}
              onPress={() => void sendStructuredMessage(company.id, code)}
              style={coopStyles.chip}
            >
              <Text style={coopStyles.chipText}>{t(`multiplayer.messages.codes.${code}`)}</Text>
            </Pressable>
          ))}
        </View>
        {messages.slice(0, 5).map((msg) => (
          <Text key={msg.id} style={coopStyles.metaText}>
            {`@${msg.senderHandle}: ${t(`multiplayer.messages.codes.${msg.messageCode}`)}`}
          </Text>
        ))}
      </View>

      {activity.length > 0 ? (
        <View style={coopStyles.subCard}>
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.activity.title')}</Text>
          {activity.slice(0, 6).map((a) => (
            <Text key={a.id} style={coopStyles.metaText}>
              {`${a.actorHandle ? `@${a.actorHandle} · ` : ''}${t(`multiplayer.activity.events.${a.eventCode}`)}`}
            </Text>
          ))}
        </View>
      ) : null}

      {(company.status === 'recruiting' || company.status === 'ready') && !company.ownershipFinalized ? (
        <Pressable
          accessibilityRole="button"
          disabled={isOffline}
          onPress={confirmLeave}
          style={coopStyles.dangerButton}
        >
          <Text style={coopStyles.dangerButtonText}>{t('multiplayer.company.leaveAction')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
