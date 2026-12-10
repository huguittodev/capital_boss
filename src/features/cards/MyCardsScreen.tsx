import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Award, CheckCircle2, Lock } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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

  const renderCardEntry = (card: BankCardSpec) => {
    const unlocked = isBankCardUnlockedForState(gameState, card);
    const isEquipped = gameState.selectedCardId === card.id;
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
          ) : (
            <View style={styles.lockedCard}>
              <Lock size={36} color={colors.textSecondary} />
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
            </View>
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
    borderRadius: radii.lg,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    padding: spacing.xl,
    gap: spacing.lg,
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
  lockedCard: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  lockedMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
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
