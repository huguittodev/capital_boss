import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Award, CheckCircle2, Lock } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BankCardTeaserVisual, BankCardVisual } from '@/components/BankCardVisual';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { findAchievementSpec } from '@/config/achievements';
import { BANK_CARDS, type BankCardSpec } from '@/config/cards';
import { isBankCardUnlockedForState } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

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
            <BankCardVisual
              card={card}
              balance={gameState.profile.balance}
              variant="showcase"
            />
          ) : isNextTeaser ? (
            <BankCardTeaserVisual card={card} requiredFortune={card.requiredFortune} />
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
    marginTop: spacing.xs,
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
    gap: spacing.md,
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
    gap: spacing.xs,
    flex: 1,
    minWidth: 0,
  },
  groupTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  equippedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    flexShrink: 0,
  },
  equippedText: {
    ...typography.micro,
    color: colors.successAccent,
  },
  equipHint: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    flexShrink: 0,
  },
  mysteryLockedCard: {
    minHeight: 146,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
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
    ...typography.h2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  lockedAchievementName: {
    ...typography.bodyMedium,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  pressed: {
    opacity: 0.9,
  },
});
