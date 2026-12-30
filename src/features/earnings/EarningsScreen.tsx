import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { CircleDollarSign, Gift, Hand, Lock, PlaySquare, Sparkles } from '@/components/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated,
  Easing,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { AD_BOOST_CONFIG, resolveAdGracePeriodMs } from '@/config/ads';
import { BankCardVisual } from '@/components/BankCardVisual';
import { DailyContractsSummaryCard } from '@/components/DailyContractsSummaryCard';
import { findBankCardSpec } from '@/config/cards';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  getTapReward,
  getTapUpgradeCost,
  gteMoney,
  hasClaimedDailyFreeBoostToday,
  isAdsUnlockedForPlayer,
  isDailyFreeBoostAvailable,
  toDecimal,
  toMoneyString,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import {
  borderWidths,
  colors,
  financialStyles,
  opacities,
  radii,
  shadows,
  spacing,
  typography,
} from '@/theme';
import { formatMoney } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

interface FloatingCoinParticle {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly label: string;
}

function FloatingTapParticle({
  particle,
  onDone,
}: {
  readonly particle: FloatingCoinParticle;
  readonly onDone: (id: number) => void;
}) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 620,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished) {
        onDone(particle.id);
      }
    });
    const fallbackTimer = setTimeout(() => onDone(particle.id), 700);
    return () => {
      clearTimeout(fallbackTimer);
      anim.stop();
    };
  }, [onDone, particle.id, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -78],
  });
  const scale = progress.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: [0.76, 1.08, 0.72],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: [0, 1, 0],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.particlePill,
        { left: particle.x, top: particle.y },
        {
          opacity,
          transform: [{ translateY }, { scale }],
        },
      ]}
    >
      <CircleDollarSign size={14} color={colors.successAccent} />
      <Text style={styles.particleText}>{particle.label}</Text>
    </Animated.View>
  );
}

export function EarningsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const safeTop = useSafeTopInset();

  const balance = useGameStore((s) => s.gameState.profile.balance);
  const tapLevel = useGameStore((s) => s.gameState.profile.tapLevel);
  const selectedCardId = useGameStore((s) => s.gameState.selectedCardId);
  const adBoosts = useGameStore((s) => s.gameState.adBoosts);
  const adMonetization = useGameStore((s) => s.gameState.adMonetization);
  const claimedRewardIds = useGameStore((s) => s.gameState.profile.claimedRewardIds);
  const lastTickAtMs = useGameStore((s) => s.gameState.lastTickAtMs);
  const adWatchingPlacement = useGameStore((s) => s.adWatchingPlacement);
  const tapBatch = useGameStore((s) => s.tapBatch);
  const upgradeTap = useGameStore((s) => s.upgradeTap);
  const watchAdForTapBoost = useGameStore((s) => s.watchAdForTapBoost);
  const claimDailyFreeTapBoost = useGameStore((s) => s.claimDailyFreeTapBoost);

  const [particles, setParticles] = useState<readonly FloatingCoinParticle[]>([]);
  const nextParticleIdRef = useRef(1);
  const zoneSizeRef = useRef({ width: 320, height: 320 });

  const [glowOpacity] = useState(() => new Animated.Value(0));
  const [handScale] = useState(() => new Animated.Value(1));

  const baseReward = getTapReward(tapLevel);
  const tapBoostActive = Boolean(adBoosts && lastTickAtMs < adBoosts.tapBoostEndsAtMs);
  const tapBoostInCooldown = Boolean(
    !tapBoostActive && adBoosts && lastTickAtMs < (adBoosts.tapBoostCooldownEndsAtMs ?? 0),
  );
  const adsUnlocked = isAdsUnlockedForPlayer({ adMonetization }, resolveAdGracePeriodMs());
  const boostSlice = {
    adMonetization,
    adBoosts,
    profile: { claimedRewardIds },
  } as const;
  const dailyFreeAvailable = isDailyFreeBoostAvailable(boostSlice, lastTickAtMs);
  const dailyFreeClaimedToday = hasClaimedDailyFreeBoostToday(boostSlice, lastTickAtMs);
  const tapBoostSec =
    tapBoostActive && adBoosts
      ? Math.max(1, Math.ceil((adBoosts.tapBoostEndsAtMs - lastTickAtMs) / 1000))
      : 0;
  const currentReward =
    tapBoostActive && adBoosts
      ? toMoneyString(toDecimal(baseReward).times(adBoosts.tapBoostMultiplier))
      : baseReward;
  const boostedPreview = toMoneyString(
    toDecimal(baseReward).times(AD_BOOST_CONFIG.TAP_BOOST_MULTIPLIER),
  );
  const isMaxLevel = tapLevel >= ECONOMY_CONFIG.MAX_TAP_LEVEL;
  const upgradeCost = getTapUpgradeCost(tapLevel);
  const nextReward = getTapReward(tapLevel + 1);
  const deltaGain = formatMoney(
    toDecimal(nextReward).minus(toDecimal(baseReward)).toFixed(2),
    i18n.language,
    { compact: true },
  );
  const canUpgrade = !isMaxLevel && gteMoney(balance, upgradeCost);

  const progressRatio = isMaxLevel
    ? 1
    : Math.min(
        1,
        Math.max(
          0,
          toDecimal(balance).dividedBy(toDecimal(upgradeCost)).toNumber(),
        ),
      );

  const cardSpec = findBankCardSpec(selectedCardId);

  const removeParticle = useCallback((id: number) => {
    setParticles((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleZoneLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      zoneSizeRef.current = { width, height };
    }
  };

  const handleTouchStart = (event: GestureResponderEvent) => {
    const changed = event.nativeEvent.changedTouches;
    const touches =
      Array.isArray(changed) && changed.length > 0
        ? changed.slice(0, ECONOMY_CONFIG.TAP_BURST_CAPACITY)
        : [event.nativeEvent];

    const earnedList = tapBatch(touches.length);
    if (earnedList.length === 0) {
      return;
    }

    const { width, height } = zoneSizeRef.current;
    const maxX = Math.max(20, width - 104);
    const maxY = Math.max(16, height - 48);

    const spawned: FloatingCoinParticle[] = [];

    for (let i = 0; i < earnedList.length; i += 1) {
      const touch = touches[i] ?? event.nativeEvent;
      const earned = earnedList[i]!;
      const rawX = Number.isFinite(touch.locationX) ? touch.locationX : width / 2;
      const rawY = Number.isFinite(touch.locationY) ? touch.locationY : height / 2;
      const clampedX = Math.min(maxX, Math.max(20, rawX - 44));
      const clampedY = Math.min(maxY, Math.max(16, rawY - 22));

      const formatted = formatMoney(earned, i18n.language, { compact: true, showSign: true });
      const id = nextParticleIdRef.current;
      nextParticleIdRef.current += 1;
      spawned.push({ id, x: clampedX, y: clampedY, label: formatted });
    }

    setParticles((prev) => [...prev, ...spawned].slice(-12));

    glowOpacity.stopAnimation();
    Animated.sequence([
      Animated.timing(glowOpacity, {
        toValue: 1,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(glowOpacity, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();

    handScale.stopAnimation();
    Animated.sequence([
      Animated.timing(handScale, {
        toValue: 0.92,
        duration: 55,
        useNativeDriver: true,
      }),
      Animated.timing(handScale, {
        toValue: 1.03,
        duration: 85,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(handScale, {
        toValue: 1,
        duration: 85,
        useNativeDriver: true,
      }),
    ]).start();
  };

  return (
    <View style={styles.root}>
      {/* Executive Obsidian Terminal Header */}
      <LinearGradient colors={[...colors.heroGradient]} style={styles.heroContainer}>
        <View
          style={[
            styles.heroSafe,
            {
              paddingTop: safeTop + spacing.sm,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
          ]}
        >
          {/* Tappable Executive Bank Card -> My Cards */}
          <Pressable
            onPress={() => router.push('/cards')}
            style={({ pressed }) => [pressed && styles.cardPressed]}
          >
            <BankCardVisual card={cardSpec} balance={balance} variant="earnings" />
          </Pressable>

          {/* Clicker Level Progression Panel */}
          <View style={styles.levelPanel}>
            <View style={styles.perClickRow}>
              <Text
                style={styles.perClickAmount}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatMoney(currentReward, i18n.language, { compact: true })}
              </Text>
              <Text style={styles.perClickSuffix} numberOfLines={1}>
                {t('common.perClick')}
              </Text>
            </View>

            <View style={styles.levelMetaRow}>
              <Text style={styles.levelText} numberOfLines={1}>
                {t('earnings.tapLevelLabel', { level: tapLevel })}
              </Text>
              {!isMaxLevel ? (
                <Text
                  style={styles.nextBonusText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  ▲ {deltaGain} {t('common.perClick')}
                </Text>
              ) : (
                <Text style={styles.nextBonusText} numberOfLines={1}>
                  {t('common.maxLevel')}
                </Text>
              )}
            </View>

            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.round(progressRatio * 100)}%` }]} />
            </View>

            <View style={styles.levelFooterRow}>
              {isMaxLevel ? (
                <Text style={styles.targetText}>{t('earnings.maxTapLevel')}</Text>
              ) : canUpgrade ? (
                <Pressable
                  onPress={upgradeTap}
                  style={({ pressed }) => [styles.levelUpBtn, pressed && styles.cardPressed]}
                >
                  <Sparkles size={15} color={colors.textOnPrimary} />
                  <Text
                    style={styles.levelUpBtnText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {t('earnings.levelUpBtn', {
                      cost: formatMoney(upgradeCost, i18n.language, { compact: true }),
                    })}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.targetCostRow}>
                  <Lock size={12} color={colors.textMuted} />
                  <Text
                    style={styles.targetText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {formatMoney(upgradeCost, i18n.language, { compact: false })}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </LinearGradient>

      {/* Daily Free Boost (available during grace period) OR Voluntary Rewarded Ad Boost (after grace period) */}
      {tapBoostActive ? (
        <View style={[styles.adBoostPill, styles.adBoostPillActive]}>
          <View style={styles.adBoostLeft}>
            <Sparkles size={16} color={colors.successAccent} />
            <Text style={[styles.adBoostBadge, styles.adBoostBadgeActive]}>
              {t('earnings.boostActiveLabel')}
            </Text>
          </View>
          <View style={styles.adBoostDivider} />
          <CircleDollarSign size={18} color={colors.successAccent} />
          <View style={styles.adBoostMeta}>
            <Text style={styles.adBoostAmount} numberOfLines={1}>
              {formatMoney(boostedPreview, i18n.language, { compact: true })}
            </Text>
            <Text style={[styles.adBoostCaption, styles.adBoostCaptionActive]} numberOfLines={1}>
              {t('earnings.tapBoostActive', { seconds: tapBoostSec })}
            </Text>
          </View>
        </View>
      ) : dailyFreeAvailable ? (
        <Pressable
          onPress={() => {
            claimDailyFreeTapBoost();
          }}
          style={({ pressed }) => [
            styles.adBoostPill,
            styles.freeBoostPill,
            pressed && styles.cardPressed,
          ]}
        >
          <View style={styles.adBoostLeft}>
            <Gift size={16} color={colors.primaryAccent} />
            <Text style={[styles.adBoostBadge, styles.freeBoostBadge]}>
              {t('earnings.freeLabel')}
            </Text>
          </View>
          <View style={styles.adBoostDivider} />
          <CircleDollarSign size={18} color={colors.primaryAccent} />
          <View style={styles.adBoostMeta}>
            <Text style={styles.adBoostAmount} numberOfLines={1}>
              {formatMoney(boostedPreview, i18n.language, { compact: true })}
            </Text>
            <Text style={styles.freeBoostCaption} numberOfLines={1}>
              {t('earnings.dailyFreeBoostDesc')}
            </Text>
          </View>
          <View style={styles.freeClaimChip}>
            <Text style={styles.freeClaimChipText} numberOfLines={1}>
              {t('earnings.claimFreeBtn')}
            </Text>
          </View>
        </Pressable>
      ) : adsUnlocked && !tapBoostInCooldown ? (
        <Pressable
          onPress={() => {
            void watchAdForTapBoost();
          }}
          disabled={adWatchingPlacement !== null}
          style={({ pressed }) => [styles.adBoostPill, pressed && styles.cardPressed]}
        >
          <View style={styles.adBoostLeft}>
            <PlaySquare size={16} color={colors.textSecondary} />
            <Text style={styles.adBoostBadge}>{t('ads.adLabel')}</Text>
          </View>
          <View style={styles.adBoostDivider} />
          <CircleDollarSign size={18} color={colors.textSecondary} />
          <View style={styles.adBoostMeta}>
            <Text style={styles.adBoostAmount} numberOfLines={1}>
              {formatMoney(boostedPreview, i18n.language, { compact: true })}
            </Text>
            <Text style={styles.adBoostCaption} numberOfLines={1}>
              {adWatchingPlacement === 'tap_boost_30s'
                ? t('ads.loadingAd')
                : dailyFreeClaimedToday
                  ? t('earnings.watchAdBoostClaimedNote')
                  : t('earnings.watchAdBoostDesc')}
            </Text>
          </View>
        </Pressable>
      ) : null}

      {/* Compact Daily Contracts Discoverability Card (isolated outside multi-touch tapZone) */}
      <DailyContractsSummaryCard />

      {/* Obsidian Multi-Touch Revenue Pad */}
      <View
        onLayout={handleZoneLayout}
        onTouchStart={handleTouchStart}
        accessible
        accessibilityRole="button"
        accessibilityLabel={t('earnings.tapZoneAria')}
        style={styles.tapZone}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { opacity: glowOpacity }]}
        >
          <Svg width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <RadialGradient id="tapPulseGlow" cx="50%" cy="50%" rx="52%" ry="50%">
                <Stop
                  offset="0%"
                  stopColor={tapBoostActive ? colors.success : colors.primaryGlow}
                  stopOpacity="0.22"
                />
                <Stop
                  offset="48%"
                  stopColor={tapBoostActive ? colors.success : colors.primary}
                  stopOpacity="0.08"
                />
                <Stop offset="100%" stopColor={colors.background} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#tapPulseGlow)" />
          </Svg>
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={[styles.tapCenterContent, { transform: [{ scale: handScale }] }]}
        >
          <View style={styles.tapEmblem}>
            <Hand size={42} strokeWidth={1.6} color={colors.textSecondary} />
          </View>
          <Text style={styles.tapHint}>{t('earnings.tapAreaHint')}</Text>
        </Animated.View>

        {particles.map((particle) => (
          <FloatingTapParticle
            key={particle.id}
            particle={particle}
            onDone={removeParticle}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  heroContainer: {
    borderBottomLeftRadius: radii.xl,
    borderBottomRightRadius: radii.xl,
    borderBottomWidth: borderWidths.hairline,
    borderBottomColor: colors.borderSubtle,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  heroSafe: {
    gap: spacing.md,
    paddingTop: spacing.sm,
  },
  cardPressed: {
    opacity: opacities.pressed,
    transform: [{ scale: 0.985 }],
  },
  levelPanel: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  perClickRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  perClickAmount: {
    ...typography.metric,
    fontSize: 20,
    lineHeight: 25,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  perClickSuffix: {
    ...typography.caption,
    color: colors.textSecondary,
    flexShrink: 0,
  },
  levelMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  levelText: {
    ...typography.caption,
    color: colors.textSecondary,
    flexShrink: 0,
  },
  nextBonusText: {
    ...typography.caption,
    ...financialStyles.positiveText,
    flexShrink: 1,
  },
  progressTrack: {
    height: 4,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceInteractive,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
  },
  levelFooterRow: {
    alignItems: 'flex-end',
  },
  targetCostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
    gap: 4,
  },
  targetText: {
    ...typography.caption,
    color: colors.textMuted,
    ...financialStyles.tabularValue,
    flexShrink: 1,
  },
  levelUpBtn: {
    width: '100%',
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  levelUpBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    ...financialStyles.tabularValue,
    flexShrink: 1,
  },
  tapZone: {
    flex: 1,
    marginTop: spacing.md,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
    paddingBottom: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  tapCenterContent: {
    width: '100%',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  tapEmblem: {
    width: 78,
    height: 78,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tapHint: {
    ...typography.caption,
    width: '100%',
    color: colors.textMuted,
    opacity: 0.82,
    textAlign: 'center',
  },
  particlePill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.successBorder,
    borderWidth: borderWidths.hairline,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    ...shadows.card,
  },
  particleText: {
    ...typography.bodyMedium,
    ...financialStyles.positiveText,
  },
  adBoostPill: {
    marginHorizontal: spacing.lg,
    marginTop: -spacing.md,
    marginBottom: spacing.sm,
    zIndex: 4,
    minHeight: 50,
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    ...shadows.elevated,
  },
  adBoostPillActive: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  freeBoostPill: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  freeBoostBadge: {
    color: colors.primaryAccent,
  },
  freeBoostCaption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  freeClaimChip: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    flexShrink: 0,
  },
  freeClaimChipText: {
    ...typography.caption,
    color: colors.textOnPrimary,
  },
  adBoostLeft: {
    alignItems: 'center',
    gap: 2,
  },
  adBoostBadge: {
    ...typography.micro,
    color: colors.textMuted,
  },
  adBoostBadgeActive: {
    color: colors.successAccent,
  },
  adBoostDivider: {
    width: 1,
    height: 26,
    backgroundColor: colors.borderSubtle,
  },
  adBoostMeta: {
    flex: 1,
    minWidth: 0,
  },
  adBoostAmount: {
    ...typography.h3,
    color: colors.textPrimary,
    ...financialStyles.tabularValue,
  },
  adBoostCaption: {
    ...typography.caption,
    color: colors.textMuted,
  },
  adBoostCaptionActive: {
    color: colors.successAccent,
  },
});
