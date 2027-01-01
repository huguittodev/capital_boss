import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';

import {
  Handshake,
  Search,
  Shield,
  UserCheck,
  Users,
} from '@/components/icons';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { colors } from '@/theme';

import { coopStyles } from './coopStyles';

export function CoopFriendsSection({ isOffline }: { isOffline: boolean }) {
  const { t } = useTranslation();
  const social = useMultiplayerStore((s) => s.social);
  const searchResults = useMultiplayerStore((s) => s.searchResults);
  const myCompanies = useMultiplayerStore((s) => s.myCompanies);
  const isBusy = useMultiplayerStore((s) => s.isBusy);

  const searchPlayers = useMultiplayerStore((s) => s.searchPlayers);
  const sendFriendRequest = useMultiplayerStore((s) => s.sendFriendRequest);
  const respondFriendRequest = useMultiplayerStore((s) => s.respondFriendRequest);
  const cancelFriendRequest = useMultiplayerStore((s) => s.cancelFriendRequest);
  const removeFriend = useMultiplayerStore((s) => s.removeFriend);
  const blockPlayer = useMultiplayerStore((s) => s.blockPlayer);
  const unblockPlayer = useMultiplayerStore((s) => s.unblockPlayer);
  const reportContent = useMultiplayerStore((s) => s.reportContent);
  const sendCompanyInvitation = useMultiplayerStore((s) => s.sendCompanyInvitation);

  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const invitableCompany = myCompanies.find(
    (c) =>
      (c.isFounder || c.myDesks.includes('ceo')) &&
      (c.status === 'recruiting' || c.status === 'ready') &&
      c.memberCount < c.maxMembers,
  );

  const confirmRemove = (friendId: string, handle: string) => {
    Alert.alert(
      t('multiplayer.friends.removeTitle'),
      t('multiplayer.friends.removeBody', { handle }),
      [
        { text: t('multiplayer.actions.cancel'), style: 'cancel' },
        {
          text: t('multiplayer.actions.remove'),
          style: 'destructive',
          onPress: () => void removeFriend(friendId),
        },
      ],
    );
  };

  const confirmBlock = (targetId: string, handle: string) => {
    Alert.alert(
      t('multiplayer.friends.blockTitle'),
      t('multiplayer.friends.blockBody', { handle }),
      [
        { text: t('multiplayer.actions.cancel'), style: 'cancel' },
        {
          text: t('multiplayer.actions.block'),
          style: 'destructive',
          onPress: () => void blockPlayer(targetId),
        },
      ],
    );
  };

  return (
    <View style={{ gap: 10 }}>
      <View style={coopStyles.subCard}>
        <View style={coopStyles.row}>
          <Search size={15} color={colors.primaryAccent} />
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.friends.searchLabel')}</Text>
        </View>
        <View style={coopStyles.row}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('multiplayer.friends.searchPlaceholder')}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[coopStyles.input, { flex: 1 }]}
            accessibilityLabel={t('multiplayer.friends.searchLabel')}
          />
          <Pressable
            accessibilityRole="button"
            disabled={isOffline || isBusy || query.trim().length < 2}
            onPress={() => void searchPlayers(query)}
            style={[
              coopStyles.primaryButton,
              (isOffline || isBusy || query.trim().length < 2) && coopStyles.disabled,
            ]}
          >
            <Text style={coopStyles.primaryButtonText}>{t('multiplayer.actions.search')}</Text>
          </Pressable>
        </View>

        {searchResults.length > 0 ? (
          <View style={{ gap: 6, marginTop: 4 }}>
            <Text style={coopStyles.label}>{t('multiplayer.friends.searchResults')}</Text>
            {searchResults.map((p) => (
              <View key={p.id} style={[coopStyles.rowBetween, { flexWrap: 'wrap' }]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={coopStyles.value} numberOfLines={1}>{p.displayName}</Text>
                  <Text style={coopStyles.metaText} numberOfLines={1}>{`@${p.handle}`}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={isOffline || isBusy}
                  onPress={async () => {
                    const ok = await sendFriendRequest(p.id);
                    if (ok) setFeedback(t('multiplayer.friends.requestSent'));
                  }}
                  style={coopStyles.secondaryButton}
                >
                  <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.friends.add')}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      {feedback ? <Text style={coopStyles.successText}>{feedback}</Text> : null}

      {social.incomingRequests.length > 0 ? (
        <View style={coopStyles.subCard}>
          <View style={coopStyles.row}>
            <UserCheck size={15} color={colors.successAccent} />
            <Text style={coopStyles.sectionTitle}>
              {t('multiplayer.friends.incoming', { count: social.incomingRequests.length })}
            </Text>
          </View>
          {social.incomingRequests.map((req) => (
            <View key={req.requestId} style={[coopStyles.rowBetween, { flexWrap: 'wrap' }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={coopStyles.body} numberOfLines={1}>{req.displayName}</Text>
                <Text style={coopStyles.metaText} numberOfLines={1}>{`@${req.handle}`}</Text>
              </View>
              <View style={coopStyles.row}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isOffline}
                  onPress={() => void respondFriendRequest(req.requestId, true)}
                  style={coopStyles.primaryButton}
                >
                  <Text style={coopStyles.primaryButtonText}>{t('multiplayer.actions.accept')}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={isOffline}
                  onPress={() => void respondFriendRequest(req.requestId, false)}
                  style={coopStyles.secondaryButton}
                >
                  <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.decline')}</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {social.outgoingRequests.length > 0 ? (
        <View style={coopStyles.subCard}>
          <Text style={coopStyles.sectionTitle}>
            {t('multiplayer.friends.outgoing', { count: social.outgoingRequests.length })}
          </Text>
          {social.outgoingRequests.map((req) => (
            <View key={req.requestId} style={coopStyles.rowBetween}>
              <Text style={coopStyles.body}>{`@${req.handle}`}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={isOffline}
                onPress={() => void cancelFriendRequest(req.requestId)}
                style={coopStyles.secondaryButton}
              >
                <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.cancel')}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <View style={coopStyles.row}>
        <Users size={15} color={colors.textSecondary} />
        <Text style={coopStyles.sectionTitle}>
          {t('multiplayer.friends.listTitle', { count: social.friends.length })}
        </Text>
      </View>

      {social.friends.length === 0 ? (
        <Text style={coopStyles.body}>{t('multiplayer.friends.empty')}</Text>
      ) : (
        social.friends.map((f) => (
          <View key={f.id} style={coopStyles.subCard}>
            <View style={[coopStyles.rowBetween, { flexWrap: 'wrap' }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={coopStyles.value} numberOfLines={1}>{f.displayName}</Text>
                <Text style={coopStyles.metaText} numberOfLines={1}>{`@${f.handle}`}</Text>
              </View>
              {invitableCompany ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={isOffline}
                  onPress={async () => {
                    const ok = await sendCompanyInvitation(invitableCompany.id, f.id, []);
                    if (ok) setFeedback(t('multiplayer.invitations.sent'));
                  }}
                  style={coopStyles.primaryButton}
                >
                  <Handshake size={14} color={colors.textOnPrimary} />
                  <Text style={coopStyles.primaryButtonText}>{t('multiplayer.invitations.invite')}</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={coopStyles.row}>
              <Pressable
                accessibilityRole="button"
                disabled={isOffline}
                onPress={() => confirmRemove(f.id, f.handle)}
                style={coopStyles.secondaryButton}
              >
                <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.remove')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isOffline}
                onPress={() => confirmBlock(f.id, f.handle)}
                style={coopStyles.dangerButton}
              >
                <Text style={coopStyles.dangerButtonText}>{t('multiplayer.actions.block')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isOffline}
                onPress={async () => {
                  const ok = await reportContent('profile', f.id, 'offensive_name');
                  if (ok) setFeedback(t('multiplayer.moderation.reported'));
                }}
                style={coopStyles.secondaryButton}
              >
                <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.report')}</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}

      {social.blockedPlayers.length > 0 ? (
        <View style={coopStyles.subCard}>
          <View style={coopStyles.row}>
            <Shield size={15} color={colors.textMuted} />
            <Text style={coopStyles.sectionTitle}>{t('multiplayer.friends.blockedTitle')}</Text>
          </View>
          {social.blockedPlayers.map((b) => (
            <View key={b.id} style={coopStyles.rowBetween}>
              <Text style={coopStyles.body}>{`@${b.handle}`}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={isOffline}
                onPress={() => void unblockPlayer(b.id)}
                style={coopStyles.secondaryButton}
              >
                <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.unblock')}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
