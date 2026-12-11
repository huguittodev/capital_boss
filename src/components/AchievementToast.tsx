import { useRouter } from 'expo-router';
import { Award, CreditCard, X } from '@/components/icons';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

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
import { useSafeTopInset } from '@/utils/safeArea';

const DISPLAY_DURATION_MS = 3200;

/**
 * Vertical clearance below the top safe area so the notification toast NEVER overlaps
 * screen titles, back navigation arrows, or header balance pills, while remaining completely
 * clear of the bottom tab bar and AdMob banner.
 */
export const ACHIEVEMENT_TOAST_HEADER_CLEARANCE = 64;

export function AchievementToast() {
  const { t } = useTranslation();
  const router = useRouter();
  const safeTop = useSafeTopInset();
  const pendingToast = useGameStore((s) => s.pendingAchievementToast);
  const dismissToast = useGameStore((s) => s.dismissAchievementToast);

  const [translateY] = useState(() => new Animated.Value(-24));
  const [opacity] = useState(() => new Animated.Value(0));
  const [pulseScale] = useState(() => new Animated.Value(1));
  const activeAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (!pendingToast) {
      return;
    }

    activeAnimRef.current?.stop();

    const primaryId =
      pendingToast.kind === 'single'
        ? pendingToast.achievementId
        : pendingToast.primaryAchievementId;
    const spec = findAchievementSpec(primaryId);
    const isPrestigeRarity =
      spec?.rarity === 'legendary' || spec?.rarity === 'mythic';

    translateY.setValue(-24);
    opacity.setValue(0);
    pulseScale.setValue(1);

    const enterAnims: Animated.CompositeAnimation[] = [
      Animated.timing(translateY, {
        toValue: 0,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
    ];

    if (isPrestigeRarity) {
      enterAnims.push(
        Animated.sequence([
          Animated.timing(pulseScale, {
            toValue: 1.025,
            duration: 160,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(pulseScale, {
            toValue: 1,
            duration: 200,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      );
    }

    const enterGroup = Animated.parallel(enterAnims);
    activeAnimRef.current = enterGroup;
    enterGroup.start();

    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      const exitGroup = Animated.parallel([
        Animated.timing(translateY, {
          toValue: -20,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 160,
          useNativeDriver: true,
        }),
      ]);
      activeAnimRef.current = exitGroup;
      exitGroup.start(({ finished }) => {
        if (!cancelled && finished) {
          dismissToast();
        }
      });
    }, DISPLAY_DURATION_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      activeAnimRef.current?.stop();
    };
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
    activeAnimRef.current?.stop();
    dismissToast();
    router.push(rewardCard && pendingToast.kind === 'single' ? '/cards' : '/achievements');
  };

  const handleQuickDismiss = () => {
    activeAnimRef.current?.stop();
    dismissToast();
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
          top: safeTop + ACHIEVEMENT_TOAST_HEADER_CLEARANCE,
          opacity,
          transform: [{ translateY }, { scale: pulseScale }],
        },
      ]}
    >
      <View style={[styles.banner, shadows.elevated, { borderColor: rarityTheme.border }]}>
        <Pressable onPress={handlePress} style={styles.bannerMain}>
          <View
            style={[
              styles.iconBox,
              { backgroundColor: rarityTheme.bg, borderColor: rarityTheme.border },
            ]}
          >
            {rewardCard ? (
              <CreditCard size={16} color={rarityTheme.color} />
            ) : (
              <Award size={16} color={rarityTheme.color} />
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
                <Text
                  style={[styles.rarityChipText, { color: rarityTheme.color }]}
                  numberOfLines={1}
                >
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
        <Pressable
          onPress={handleQuickDismiss}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          style={styles.dismissBtn}
        >
          <X size={15} color={colors.textMuted} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    zIndex: 1200,
    alignItems: 'center',
  },
  banner: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: colors.glassElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    borderRadius: radii.xl,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  bannerMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: radii.md,
    backgroundColor: colors.prestigeSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.prestigeBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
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
    ...typography.secondary,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  cardSub: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
  },
  dismissBtn: {
    width: 30,
    height: 30,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
