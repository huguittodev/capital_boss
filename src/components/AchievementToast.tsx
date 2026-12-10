import { useRouter } from 'expo-router';
import { Award, CreditCard } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { findAchievementSpec } from '@/config/achievements';
import { findBankCardSpec } from '@/config/cards';
import type { AchievementRarityId } from '@/engine/types';
import { useGameStore } from '@/stores/useGameStore';
import {
  borderWidths,
  colors,
  fontFamilies,
  radii,
  shadows,
  spacing,
  typography,
} from '@/theme';

const DISPLAY_DURATION_MS = 3800;

export function AchievementToast() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const pendingToast = useGameStore((s) => s.pendingAchievementToast);
  const dismissToast = useGameStore((s) => s.dismissAchievementToast);

  const [translateY] = useState(() => new Animated.Value(-110));
  const [opacity] = useState(() => new Animated.Value(0));
  const [pulseScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!pendingToast) {
      return;
    }

    const primaryId =
      pendingToast.kind === 'single'
        ? pendingToast.achievementId
        : pendingToast.primaryAchievementId;
    const spec = findAchievementSpec(primaryId);
    const isPrestigeRarity =
      spec?.rarity === 'legendary' || spec?.rarity === 'mythic';

    translateY.setValue(-110);
    opacity.setValue(0);
    pulseScale.setValue(1);

    const enterAnims = [
      Animated.timing(translateY, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ];

    if (isPrestigeRarity) {
      enterAnims.push(
        Animated.sequence([
          Animated.timing(pulseScale, {
            toValue: 1.03,
            duration: 180,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(pulseScale, {
            toValue: 1,
            duration: 220,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      );
    }

    Animated.parallel(enterAnims).start();

    const timer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: -110,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start(() => {
        dismissToast();
      });
    }, DISPLAY_DURATION_MS);

    return () => clearTimeout(timer);
  }, [dismissToast, opacity, pendingToast, pulseScale, translateY]);

  if (!pendingToast) {
    return null;
  }

  const primaryId =
    pendingToast.kind === 'single'
      ? pendingToast.achievementId
      : pendingToast.primaryAchievementId;
  const spec = findAchievementSpec(primaryId);
  if (!spec) {
    return null;
  }

  const rarity: AchievementRarityId = spec.rarity;
  const rarityTheme = colors.rarity[rarity];
  const rewardCard = pendingToast.unlockedCardId
    ? findBankCardSpec(pendingToast.unlockedCardId)
    : undefined;

  const handlePress = () => {
    dismissToast();
    router.push(rewardCard && pendingToast.kind === 'single' ? '/cards' : '/achievements');
  };

  const eyebrowText =
    pendingToast.kind === 'batch'
      ? t('achievements.toastBatchUnlocked', { count: pendingToast.count })
      : rewardCard
        ? t('achievements.toastCardUnlocked')
        : t('achievements.toastUnlocked');

  const titleText =
    pendingToast.kind === 'batch'
      ? t('achievements.toastBatchSubtitle', {
          title: t(spec.titleKey),
          extra: Math.max(0, pendingToast.count - 1),
        })
      : t(spec.titleKey);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          top: insets.top + spacing.sm,
          opacity,
          transform: [{ translateY }, { scale: pulseScale }],
        },
      ]}
    >
      <Pressable
        onPress={handlePress}
        style={[
          styles.banner,
          shadows.elevated,
          { borderColor: rarityTheme.border },
        ]}
      >
        <View
          style={[
            styles.iconBox,
            { backgroundColor: rarityTheme.bg, borderColor: rarityTheme.border },
          ]}
        >
          {rewardCard ? (
            <CreditCard size={18} color={rarityTheme.color} />
          ) : (
            <Award size={18} color={rarityTheme.color} />
          )}
        </View>
        <View style={styles.textWrap}>
          <View style={styles.eyebrowRow}>
            <Text style={[styles.eyebrow, { color: rarityTheme.color }]} numberOfLines={1}>
              {eyebrowText}
            </Text>
            <View
              style={[
                styles.rarityChip,
                { backgroundColor: rarityTheme.bg, borderColor: rarityTheme.border },
              ]}
            >
              <Text style={[styles.rarityChipText, { color: rarityTheme.color }]} numberOfLines={1}>
                {t(`achievements.rarities.${rarity}`)}
              </Text>
            </View>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {titleText}
          </Text>
          {rewardCard ? (
            <Text style={styles.cardSub} numberOfLines={1}>
              {t('achievements.cardRewardTag', { card: t(rewardCard.nameKey) })}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 1200,
  },
  banner: {
    backgroundColor: colors.glassElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    borderRadius: radii.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.prestigeSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  eyebrow: {
    ...typography.micro,
    color: colors.prestige,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  rarityChip: {
    borderWidth: borderWidths.hairline,
    borderRadius: radii.xs,
    paddingHorizontal: 5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  rarityChipText: {
    ...typography.micro,
    fontFamily: fontFamilies.bold,
  },
  title: {
    ...typography.cardTitle,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  cardSub: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
});
