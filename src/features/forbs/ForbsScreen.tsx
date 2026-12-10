import { LinearGradient } from 'expo-linear-gradient';
import { Trophy } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { getForbsLeaderboard } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

export function ForbsScreen() {
  const { t, i18n } = useTranslation();
  const gameState = useGameStore((s) => s.gameState);

  const { entries } = getForbsLeaderboard(gameState);
  const topThree = entries.slice(0, 3);

  return (
    <ScreenContainer>
      <PageHeader title={t('forbs.title')} />

      {/* Top 3 Podium Banner */}
      <LinearGradient colors={['#121216', '#1C1C21']} style={styles.podiumCard}>
        <View style={styles.podiumRow}>
          {topThree.map((entry) => (
            <View
              key={entry.id}
              style={[
                styles.podiumCol,
                entry.rank === 1 && styles.podiumFirst,
              ]}
            >
              <Trophy
                size={entry.rank === 1 ? 26 : 20}
                color={entry.rank === 1 ? colors.prestige : colors.textSecondary}
              />
              <Text style={[styles.podiumRank, entry.rank === 1 && styles.podiumRankFirst]}>
                {entry.rank}°
              </Text>
              <Text style={styles.podiumName} numberOfLines={1}>
                {entry.name}
              </Text>
              <Text
                style={styles.podiumFortune}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatMoney(entry.fortune, i18n.language, { compact: true })}
              </Text>
            </View>
          ))}
        </View>
      </LinearGradient>

      {/* Full Leaderboard */}
      <View style={styles.list}>
        {entries.map((entry) => (
          <View
            key={entry.id}
            style={[styles.rowCard, entry.isPlayer && styles.playerRowCard]}
          >
            <Text style={[styles.rankNum, entry.isPlayer && styles.playerRankText]}>
              {entry.rank}°
            </Text>
            <View style={styles.rowMeta}>
              <View style={styles.nameRow}>
                <Text style={styles.nameText} numberOfLines={1}>
                  {entry.name}
                </Text>
                {entry.isPlayer ? (
                  <View style={styles.youPill}>
                    <Text style={styles.youPillText}>{t('forbs.youBadge')}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.industryText}>{t(entry.industryKey)}</Text>
            </View>
            <Text
              style={styles.fortuneText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {formatMoney(entry.fortune, i18n.language, { compact: true })}
            </Text>
          </View>
        ))}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  podiumCard: {
    borderRadius: radii.xl,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    padding: spacing.lg,
  },
  podiumRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-end',
  },
  podiumCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: 4,
  },
  podiumFirst: {
    backgroundColor: colors.prestigeSubtle,
    borderColor: colors.prestigeBorder,
    paddingVertical: spacing.lg,
  },
  podiumRank: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
  },
  podiumRankFirst: {
    color: colors.prestige,
  },
  podiumName: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  podiumFortune: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  list: {
    gap: spacing.sm,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  playerRowCard: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
    borderWidth: borderWidths.hairline,
  },
  rankNum: {
    width: 34,
    ...typography.body,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  playerRankText: {
    color: colors.primaryAccent,
  },
  rowMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    gap: spacing.xs,
  },
  nameText: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
  },
  youPill: {
    flexShrink: 0,
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  youPillText: {
    fontSize: 10,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
  },
  industryText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  fortuneText: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
});
