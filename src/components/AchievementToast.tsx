import { useRouter } from 'expo-router';
import { Award, CreditCard } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { findAchievementSpec } from '@/config/achievements';
import { findBankCardSpec } from '@/config/cards';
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

  useEffect(() => {
    if (!pendingToast) {
      return;
    }

    translateY.setValue(-110);
    opacity.setValue(0);

    Animated.parallel([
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
    ]).start();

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
  }, [dismissToast, opacity, pendingToast, translateY]);

  if (!pendingToast) {
    return null;
  }

  const spec = findAchievementSpec(pendingToast.achievementId);
  if (!spec) {
    return null;
  }
  const rewardCard = pendingToast.unlockedCardId
    ? findBankCardSpec(pendingToast.unlockedCardId)
    : undefined;

  const handlePress = () => {
    dismissToast();
    router.push(rewardCard ? '/cards' : '/achievements');
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          top: insets.top + spacing.sm,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <Pressable onPress={handlePress} style={[styles.banner, shadows.elevated]}>
        <View style={styles.iconBox}>
          {rewardCard ? (
            <CreditCard size={18} color={colors.prestige} />
          ) : (
            <Award size={18} color={colors.prestige} />
          )}
        </View>
        <View style={styles.textWrap}>
          <Text style={styles.eyebrow} numberOfLines={1}>
            {rewardCard ? t('achievements.toastCardUnlocked') : t('achievements.toastUnlocked')}
          </Text>
          <Text style={styles.title} numberOfLines={1}>
            {t(spec.titleKey)}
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
  eyebrow: {
    ...typography.micro,
    color: colors.prestige,
    textTransform: 'uppercase',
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
