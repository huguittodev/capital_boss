import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Award, CheckCircle2, Lock } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { findAchievementSpec } from '@/config/achievements';
import { BANK_CARDS, type BankCardSpec } from '@/config/cards';
import { isBankCardUnlockedForState } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

/** Subtle decorative background pattern for unlocked cards. */
function UnlockedCardPattern({ accentColor }: { readonly accentColor: string }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 320 156" preserveAspectRatio="none">
        <Circle cx="268" cy="36" r="64" fill={accentColor} opacity={0.07} />
        <Circle cx="295" cy="116" r="48" fill={accentColor} opacity={0.05} />
        <Path
          d="M0 112 C90 76 185 138 320 82 L320 156 L0 156 Z"
          fill={accentColor}
          opacity={0.06}
        />
      </Svg>
    </View>
  );
}

/**
 * Metallic wave peek overlay used ONLY on the very next locked card
 * to tease its finish and build player curiosity without revealing the full card.
 */
function NextCardTeaserArtwork({ card }: { readonly card: BankCardSpec }) {
  const gradId = `teaserWave_${card.id}`;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 320 156" preserveAspectRatio="none">
        <Defs>
          <SvgGradient id={gradId} x1="0" y1="0" x2="1" y2="0.4">
            <Stop offset="0" stopColor={card.gradient[0]} stopOpacity="0.95" />
            <Stop offset="0.45" stopColor={card.labelColor} stopOpacity="0.58" />
            <Stop offset="0.72" stopColor={card.accentText} stopOpacity="0.34" />
            <Stop offset="1" stopColor={card.gradient[1]} stopOpacity="0.95" />
          </SvgGradient>
        </Defs>
        {/* Brushed metallic upper wave ribbon peeking into view */}
        <Path
          d="M0 0 L320 0 L320 68 C252 38 196 86 122 68 C72 56 38 22 0 12 Z"
          fill={`url(#${gradId})`}
        />
        {/* Subtle secondary contour curve */}
        <Path
          d="M0 12 C38 22 72 56 122 68 C196 86 252 38 320 68"
          fill="none"
          stroke={card.labelColor}
          strokeOpacity={0.45}
          strokeWidth="1.5"
        />
        <Path
          d="M0 132 C85 96 205 148 320 104 L320 156 L0 156 Z"
          fill="#000000"
          opacity={0.28}
        />
      </Svg>
    </View>
  );
}

export function MyCardsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const gameState = useGameStore((s) => s.gameState);
  const selectBankCard = useGameStore((s) => s.selectBankCard);

  const wealthCards = BANK_CARDS.filter((c) => c.unlockType === 'fortune');
  const exclusiveCards = BANK_CARDS.filter((c) => c.unlockType === 'achievement');

  // Identify the single next locked wealth card so ONLY it shows a metallic teaser peek,
  // while all further tiers remain completely concealed behind a mystery lock card.
  const nextLockedWealthId = wealthCards.find(
    (c) => !isBankCardUnlockedForState(gameState, c),
  )?.id;

  const renderCardEntry = (card: BankCardSpec) => {
    const unlocked = isBankCardUnlockedForState(gameState, card);
    const isEquipped = gameState.selectedCardId === card.id;
    const isNextTeaser = !unlocked && card.id === nextLockedWealthId;
    const reqAch = card.requiredAchievementId
      ? findAchievementSpec(card.requiredAchievementId)
      : undefined;

    return (
      <View key={card.id} style={styles.cardGroup}>
        <View style={styles.groupHeader}>
          <View style={styles.groupTitleRow}>
            {!unlocked ? (
              <Lock size={16} color={colors.textSecondary} />
            ) : card.unlockType === 'achievement' ? (
              <Award size={16} color={colors.prestige} />
            ) : null}
            <Text style={styles.groupTitle} numberOfLines={1}>
              {t(card.nameKey)}
            </Text>
          </View>
          {isEquipped ? (
            <View style={styles.equippedPill}>
              <CheckCircle2 size={14} color={colors.successAccent} />
              <Text style={styles.equippedText}>{t('cards.equipped')}</Text>
            </View>
          ) : unlocked ? (
            <Text style={styles.equipHint}>{t('cards.tapToEquip')}</Text>
          ) : null}
        </View>

        <Pressable
          onPress={() => {
            if (unlocked) {
              selectBankCard(card.id);
            } else if (card.unlockType === 'achievement') {
              router.push('/achievements');
            }
          }}
          disabled={!unlocked && card.unlockType !== 'achievement'}
          style={({ pressed }) => [
            pressed && (unlocked || card.unlockType === 'achievement') && styles.pressed,
          ]}
        >
          {unlocked ? (
            <LinearGradient
              colors={[...card.gradient]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.visualCard}
            >
              <UnlockedCardPattern accentColor={card.labelColor} />
              <View style={styles.cardTopRow}>
                <Text style={[styles.cardMeta, { color: card.labelColor }]}>
                  {t('earnings.cardNumber')}
                </Text>
                <Text style={[styles.cardMeta, { color: card.labelColor }]}>
                  {t('earnings.cardExpiry')}
                </Text>
              </View>
              <View>
                <Text style={[styles.cardBalanceLabel, { color: card.labelColor }]}>
                  {t('earnings.balanceLabel')}
                </Text>
                <Text
                  style={[styles.cardBalanceValue, { color: card.accentText }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                >
                  {formatMoney(gameState.profile.balance, i18n.language, { compact: false })}
                </Text>
              </View>
            </LinearGradient>
          ) : isNextTeaser ? (
            <View style={styles.teaserCard}>
              <NextCardTeaserArtwork card={card} />
              <View style={styles.cardTopRow}>
                <Text style={styles.teaserCardMeta}>{t('earnings.cardNumber')}</Text>
                <Text style={styles.teaserCardMeta}>{t('earnings.cardExpiry')}</Text>
              </View>
              <View style={styles.teaserBottom}>
                <Text style={styles.teaserReqLabel}>{t('cards.requiredFortune')}</Text>
                <Text
                  style={styles.teaserReqValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {formatMoney(card.requiredFortune, i18n.language, { compact: false })}
                </Text>
              </View>
            </View>
          ) : (
            <LinearGradient
              colors={['#1F222C', '#14161D']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.mysteryLockedCard}
            >
              <View style={styles.mysteryLockWrap}>
                <Lock size={44} color={colors.textMuted} strokeWidth={1.8} />
              </View>
              <View style={styles.lockedMeta}>
                <Text style={styles.lockedLabel}>
                  {card.unlockType === 'achievement'
                    ? t('cards.requiredAchievement')
                    : t('cards.requiredFortune')}
                </Text>
                {card.unlockType === 'achievement' && reqAch ? (
                  <Text style={styles.lockedAchievementName} numberOfLines={2}>
                    {t(reqAch.titleKey)}
                  </Text>
                ) : (
                  <Text
                    style={styles.lockedValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {formatMoney(card.requiredFortune, i18n.language, { compact: true })}
                  </Text>
                )}
              </View>
            </LinearGradient>
          )}
        </Pressable>
      </View>
    );
  };

  return (
    <ScreenContainer>
      <PageHeader title={t('cards.title')} />

      <Text style={styles.sectionHeading}>{t('cards.wealthSection')}</Text>
      <View style={styles.list}>{wealthCards.map(renderCardEntry)}</View>

      <Text style={styles.sectionHeading}>{t('cards.exclusiveSection')}</Text>
      <View style={styles.list}>{exclusiveCards.map(renderCardEntry)}</View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionHeading: {
    ...typography.caption,
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    fontFamily: fontFamilies.semibold,
  },
  list: {
    gap: spacing.lg,
  },
  cardGroup: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.sm,
  },
  groupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  groupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: spacing.xs,
  },
  groupTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  equippedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  equippedText: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  equipHint: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    flexShrink: 0,
  },
  visualCard: {
    minHeight: 152,
    borderRadius: radii.lg,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    padding: spacing.xl,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  teaserCard: {
    minHeight: 152,
    backgroundColor: '#15161B',
    borderRadius: radii.lg,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    padding: spacing.xl,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  teaserCardMeta: {
    ...typography.caption,
    color: 'rgba(255, 255, 255, 0.52)',
    fontFamily: fontFamilies.semibold,
    letterSpacing: 1.1,
  },
  teaserBottom: {
    gap: 3,
  },
  teaserReqLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  teaserReqValue: {
    ...typography.h1,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cardMeta: {
    ...typography.caption,
    fontFamily: fontFamilies.semibold,
    letterSpacing: 1.1,
  },
  cardBalanceLabel: {
    ...typography.caption,
  },
  cardBalanceValue: {
    ...typography.display,
    fontVariant: ['tabular-nums'],
  },
  mysteryLockedCard: {
    minHeight: 146,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xl,
    overflow: 'hidden',
  },
  mysteryLockWrap: {
    width: 64,
    height: 64,
    borderRadius: radii.lg,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: borderWidths.hairline,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  lockedMeta: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  lockedLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  lockedValue: {
    ...typography.h1,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  lockedAchievementName: {
    ...typography.h3,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  pressed: {
    opacity: 0.9,
  },
});
