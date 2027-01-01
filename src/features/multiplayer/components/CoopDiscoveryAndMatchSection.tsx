import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { RefreshCw, Search, Sparkles, Tag } from '@/components/icons';
import { CoopSectorBadgeIcon } from '@/features/multiplayer/coopVisuals';
import type { CooperativeSectorId, PlayStyle } from '@/services/multiplayer/contracts/types';
import {
  formatOwnershipPercent,
  validateInviteCodeInput,
} from '@/services/multiplayer/contracts/validation';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { colors } from '@/theme';

import { coopStyles } from './coopStyles';

const SECTORS: readonly (CooperativeSectorId | 'any')[] = [
  'any',
  'artisan_roastery',
  'tech_studio',
];
const STYLES: readonly PlayStyle[] = ['casual', 'balanced', 'active'];

export function CoopDiscoveryAndMatchSection({
  isOffline,
  onJoinedCompany,
}: {
  isOffline: boolean;
  onJoinedCompany: (companyId?: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';
  const discoverable = useMultiplayerStore((s) => s.discoverableCompanies);
  const matchmaking = useMultiplayerStore((s) => s.matchmaking);
  const isBusy = useMultiplayerStore((s) => s.isBusy);

  const refreshDiscover = useMultiplayerStore((s) => s.refreshDiscoverCompanies);
  const joinPublicCompany = useMultiplayerStore((s) => s.joinPublicCompany);
  const startMatchmaking = useMultiplayerStore((s) => s.startMatchmaking);
  const acceptProposal = useMultiplayerStore((s) => s.acceptMatchmakingProposal);
  const cancelMatchmaking = useMultiplayerStore((s) => s.cancelMatchmaking);
  const redeemInviteCode = useMultiplayerStore((s) => s.redeemInviteCode);

  const [sector, setSector] = useState<CooperativeSectorId | 'any'>('any');
  const [playStyle, setPlayStyle] = useState<PlayStyle>('balanced');
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  const handleRedeem = async () => {
    const check = validateInviteCodeInput(codeInput);
    if (!check.ok) {
      setCodeError(t('multiplayer.errors.invalid_invite_code'));
      return;
    }
    setCodeError(null);
    const id = await redeemInviteCode(check.normalized);
    if (id) {
      setCodeInput('');
      onJoinedCompany(id);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <View style={coopStyles.card}>
        <View style={coopStyles.row}>
          <Tag size={16} color={colors.primaryAccent} />
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.invitations.redeemTitle')}</Text>
        </View>
        <View style={coopStyles.row}>
          <TextInput
            value={codeInput}
            onChangeText={(val) => {
              setCodeInput(val);
              if (codeError) setCodeError(null);
            }}
            placeholder="CB-XXXX-XXXX-XXXX"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            style={[coopStyles.input, { flex: 1 }]}
            accessibilityLabel={t('multiplayer.invitations.redeemTitle')}
          />
          <Pressable
            accessibilityRole="button"
            disabled={isOffline || isBusy}
            onPress={() => void handleRedeem()}
            style={[coopStyles.primaryButton, (isOffline || isBusy) && coopStyles.disabled]}
          >
            <Text style={coopStyles.primaryButtonText}>{t('multiplayer.actions.join')}</Text>
          </Pressable>
        </View>
        {codeError ? <Text style={coopStyles.errorText}>{codeError}</Text> : null}
      </View>

      <View style={coopStyles.card}>
        <View style={coopStyles.row}>
          <Sparkles size={16} color={colors.primaryAccent} />
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.matchmaking.preferencesTitle')}</Text>
        </View>
        <View style={coopStyles.row}>
          {SECTORS.map((s) => (
            <Pressable
              key={s}
              accessibilityRole="button"
              onPress={() => setSector(s)}
              style={[coopStyles.chip, sector === s && coopStyles.chipActive]}
            >
              <Text style={[coopStyles.chipText, sector === s && coopStyles.chipTextActive]}>
                {t(`multiplayer.sectors.${s}`)}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={coopStyles.row}>
          {STYLES.map((st) => (
            <Pressable
              key={st}
              accessibilityRole="button"
              onPress={() => setPlayStyle(st)}
              style={[coopStyles.chip, playStyle === st && coopStyles.chipActive]}
            >
              <Text style={[coopStyles.chipText, playStyle === st && coopStyles.chipTextActive]}>
                {t(`multiplayer.playStyles.${st}`)}
              </Text>
            </Pressable>
          ))}
        </View>

        {matchmaking.active && matchmaking.status === 'proposal_available' && matchmaking.proposal ? (
          <View style={coopStyles.subCard}>
            <View style={[coopStyles.row, { flexWrap: 'nowrap' }]}>
              <CoopSectorBadgeIcon sectorId={matchmaking.proposal.sectorId} size={18} circleSize={36} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={coopStyles.sectionTitle}>{matchmaking.proposal.companyName}</Text>
                <Text style={coopStyles.metaText}>
                  {t('multiplayer.matchmaking.proposalMeta', {
                    sector: t(`multiplayer.sectors.${matchmaking.proposal.sectorId}`),
                    members: `${matchmaking.proposal.memberCount}/${matchmaking.proposal.maxMembers}`,
                    share: formatOwnershipPercent(matchmaking.proposal.offeredOwnershipBps, locale),
                    score: matchmaking.proposal.compatibilityScore,
                  })}
                </Text>
              </View>
            </View>
            <View style={coopStyles.row}>
              <Pressable
                accessibilityRole="button"
                disabled={isOffline || isBusy}
                onPress={async () => {
                  if (!matchmaking.requestId) return;
                  const id = await acceptProposal(matchmaking.requestId);
                  if (id) onJoinedCompany(id);
                }}
                style={[coopStyles.primaryButton, { flex: 1 }]}
              >
                <Text style={coopStyles.primaryButtonText}>{t('multiplayer.actions.accept')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isOffline}
                onPress={() => matchmaking.requestId && void cancelMatchmaking(matchmaking.requestId)}
                style={coopStyles.secondaryButton}
              >
                <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.cancel')}</Text>
              </Pressable>
            </View>
          </View>
        ) : matchmaking.active && matchmaking.status === 'searching' ? (
          <View style={[coopStyles.rowBetween, { flexWrap: 'wrap' }]}>
            <Text style={[coopStyles.body, { flexShrink: 1 }]}>{t('multiplayer.matchmaking.searching')}</Text>
            <Pressable
              accessibilityRole="button"
              disabled={isOffline}
              onPress={() => matchmaking.requestId && void cancelMatchmaking(matchmaking.requestId)}
              style={coopStyles.secondaryButton}
            >
              <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.cancel')}</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={isOffline || isBusy}
            onPress={() =>
              void startMatchmaking({
                preferredSector: sector,
                preferredDesk: 'any',
                preferredSize: 4,
                preferredLang: locale,
                playStyle,
              })
            }
            style={[coopStyles.primaryButton, (isOffline || isBusy) && coopStyles.disabled]}
          >
            <Search size={15} color={colors.textOnPrimary} />
            <Text style={coopStyles.primaryButtonText}>{t('multiplayer.matchmaking.findPartners')}</Text>
          </Pressable>
        )}
      </View>

      <View style={coopStyles.card}>
        <View style={coopStyles.rowBetween}>
          <Text style={coopStyles.sectionTitle}>{t('multiplayer.discovery.title')}</Text>
          <Pressable
            accessibilityRole="button"
            disabled={isOffline}
            onPress={() => void refreshDiscover(sector, 'any', playStyle)}
            style={coopStyles.secondaryButton}
          >
            <RefreshCw size={14} color={colors.textSecondary} />
            <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.refresh')}</Text>
          </Pressable>
        </View>

        {discoverable.length === 0 ? (
          <Text style={coopStyles.body}>{t('multiplayer.discovery.empty')}</Text>
        ) : (
          discoverable.map((c) => (
            <View key={c.id} style={coopStyles.subCard}>
              <View style={[coopStyles.rowBetween, { flexWrap: 'wrap' }]}>
                <CoopSectorBadgeIcon sectorId={c.sectorId} size={18} circleSize={36} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={coopStyles.value} numberOfLines={1}>{c.name}</Text>
                  <Text style={coopStyles.metaText}>
                    {`${t(`multiplayer.sectors.${c.sectorId}`)} · ${c.memberCount}/${c.maxMembers} · ${t(`multiplayer.playStyles.${c.playStyle}`)}`}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={isOffline || isBusy}
                  onPress={async () => {
                    const ok = await joinPublicCompany(c.id);
                    if (ok) onJoinedCompany(c.id);
                  }}
                  style={coopStyles.primaryButton}
                >
                  <Text style={coopStyles.primaryButtonText}>{t('multiplayer.actions.join')}</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </View>
    </View>
  );
}
