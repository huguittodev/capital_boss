import { CheckCircle2, Trash2, Trophy } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { ESPORTS_CLUB_CONFIG } from '@/config/businesses';
import { getEsportsMetrics, gteMoney, type EsportsPlayerTier } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors } from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

const ESPORTS_TIERS: readonly EsportsPlayerTier[] = ['rookie', 'star', 'champion'];

export function EsportsSectorView({
  business,
  balance,
  activeTab,
  setActiveTab,
  nowMs,
  accentColor,
  upgradeCost,
  expectedGrowth,
  canUpgrade,
  showPositiveGrowth,
  onUpgrade,
}: SectorDetailViewProps) {
  const { t, i18n } = useTranslation();
  const signEsportsPlayer = useGameStore((s) => s.signEsportsPlayer);
  const releaseEsportsPlayer = useGameStore((s) => s.releaseEsportsPlayer);
  const startEsportsTournament = useGameStore((s) => s.startEsportsTournament);
  const claimEsportsTournament = useGameStore((s) => s.claimEsportsTournament);

  const esports = business.esportsState;
  if (!esports) return null;

  const metrics = getEsportsMetrics(esports);
  const activeTourn = esports.activeTournament;

  if (activeTab === 'overview') {
    const activeTournSpec = activeTourn
      ? ESPORTS_CLUB_CONFIG.TOURNAMENTS.find((tr) => tr.id === activeTourn.tournamentId)
      : undefined;
    const remainingMs = activeTourn ? Math.max(0, activeTourn.endsAtMs - nowMs) : 0;
    const readyToClaim = activeTourn !== null && remainingMs === 0;

    return (
      <>
        <PrimaryExpansionCard
          sectorId={business.sectorId}
          accentColor={accentColor}
          actionTitle={t('businesses.detail.upgradeArena', { cost: '' }).split(' • ')[0]!}
          upgradeCost={upgradeCost}
          expectedGrowth={expectedGrowth}
          canUpgrade={canUpgrade}
          showPositiveGrowth={showPositiveGrowth}
          onUpgrade={onUpgrade}
        />

        <View style={styles.elevatedCard}>
          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={1}>
                {t('businesses.detail.fansLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                {esports.fans.toLocaleString(i18n.language)}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={1}>
                {t('businesses.detail.trophiesLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                {esports.trophies}
              </Text>
            </View>
          </View>
          <View style={styles.rowBetween}>
            <Text style={[styles.subTitle, styles.flexTitle]}>
              {t('businesses.detail.teamPowerLabel', { power: metrics.teamPower })}
            </Text>
            <Trophy size={18} color={colors.gold} />
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.min(100, metrics.teamPower)}%` }]} />
          </View>
          <Text style={styles.mutedText}>
            {t('businesses.detail.arenaCapacity', {
              seats: metrics.arenaCapacity.toLocaleString(i18n.language),
            })}
          </Text>
        </View>

        {activeTourn && activeTournSpec ? (
          <View style={styles.activeProjectCard}>
            <Text style={styles.cardTitle}>{t('businesses.detail.activeTournamentTitle')}</Text>
            <Text style={styles.listItemTitle}>{t(activeTournSpec.nameKey)}</Text>
            {readyToClaim ? (
              <Pressable onPress={() => claimEsportsTournament(business.id)} style={styles.claimBtn}>
                <CheckCircle2 size={18} color="#FFFFFF" />
                <Text
                  style={styles.primaryBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t('businesses.detail.claimTournamentBtn')}
                </Text>
              </Pressable>
            ) : (
              <Text style={styles.countdownText}>
                {t('businesses.detail.timeRemaining', { duration: formatDuration(remainingMs) })}
              </Text>
            )}
          </View>
        ) : null}

        {esports.lastResult ? (
          <View style={styles.synergyBannerCard}>
            <Trophy size={16} color={colors.emeraldDark} />
            <Text style={styles.synergyText}>
              {t('businesses.detail.lastResultBanner', {
                place: esports.lastResult.placement,
                prize: formatMoney(esports.lastResult.prizeMoney, i18n.language, { compact: true }),
                fans: esports.lastResult.fansGained.toLocaleString(i18n.language),
              })}
            </Text>
          </View>
        ) : null}
      </>
    );
  }

  const rosterFull = esports.roster.length >= ESPORTS_CLUB_CONFIG.MAX_ROSTER_SIZE;

  return (
    <>
      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>
          {t('businesses.detail.rosterTitle', {
            count: esports.roster.length,
            max: ESPORTS_CLUB_CONFIG.MAX_ROSTER_SIZE,
          })}
        </Text>

        {esports.roster.length === 0 ? (
          <Text style={styles.mutedText}>{t('businesses.detail.noRoster')}</Text>
        ) : (
          esports.roster.map((player) => (
            <View key={player.id} style={styles.listItemRow}>
              <View style={styles.listItemMeta}>
                <Text style={styles.listItemTitle}>
                  {player.handle} ({t(`businesses.detail.esportsTiers.${player.tier}`)})
                </Text>
                <Text style={styles.dangerCaption}>
                  +{player.skill} PWR • -
                  {formatMoney(player.hourlySalary, i18n.language, { compact: true })}
                  {t('common.perHour')}
                </Text>
              </View>
              <Pressable
                onPress={() => releaseEsportsPlayer(business.id, player.id)}
                style={styles.sellIconBtn}
              >
                <Trash2 size={16} color={colors.danger} />
              </Pressable>
            </View>
          ))
        )}

        <Text style={styles.subTitle}>{t('businesses.detail.signPlayersTitle')}</Text>
        <View style={styles.chipWrap}>
          {ESPORTS_TIERS.map((tier) => {
            const spec = ESPORTS_CLUB_CONFIG.PLAYER_TIERS[tier];
            const canSign = !rosterFull && gteMoney(balance, spec.signCost);
            return (
              <Pressable
                key={tier}
                onPress={() => signEsportsPlayer(business.id, tier)}
                disabled={!canSign}
                style={[styles.smallSecondaryBtn, !canSign && styles.disabledBtn]}
              >
                <Text style={styles.smallSecondaryText}>
                  {t(spec.nameKey)} (+{spec.skill}) •{' '}
                  {formatMoney(spec.signCost, i18n.language, { compact: true })}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>{t('businesses.detail.tournamentsTitle')}</Text>
        {ESPORTS_CLUB_CONFIG.TOURNAMENTS.map((tr) => {
          const canEnter =
            activeTourn === null &&
            metrics.teamPower >= tr.minTeamPower &&
            gteMoney(balance, tr.entryFee);

          return (
            <View key={tr.id} style={styles.stackedListItem}>
              <View style={styles.listItemMeta}>
                <Text style={styles.listItemTitle}>{t(tr.nameKey)}</Text>
                <Text style={styles.mutedText}>
                  {t('businesses.detail.tournamentReq', {
                    power: tr.minTeamPower,
                    prize: formatMoney(tr.firstPrize, i18n.language, { compact: true }),
                    duration: formatDuration(tr.durationSeconds * 1000),
                  })}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  if (startEsportsTournament(business.id, tr.id)) {
                    setActiveTab('overview');
                  }
                }}
                disabled={!canEnter}
                style={[styles.primaryBtnCompact, !canEnter && styles.disabledBtn]}
              >
                <Text
                  style={styles.primaryBtnCompactText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t('businesses.detail.enterTournament', {
                    cost: formatMoney(tr.entryFee, i18n.language, { compact: true }),
                  })}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </>
  );
}
