import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { CircleDollarSign, Hand, Lock, PlaySquare, Sparkles } from 'lucide-react-native';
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
import { SafeAreaView } from 'react-native-safe-area-context';

import { AD_BOOST_CONFIG } from '@/config/ads';
import { findBankCardSpec } from '@/config/cards';
import { ECONOMY_CONFIG } from '@/config/economy';
import { getTapReward, getTapUpgradeCost, gteMoney, toDecimal, toMoneyString } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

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
      duration: 650,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (finished) {
        onDone(particle.id);
      }
    });
    const fallbackTimer = setTimeout(() => onDone(particle.id), 720);
    return () => {
      clearTimeout(fallbackTimer);
      anim.stop();
    };
  }, [onDone, particle.id, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -84],
  });
  const scale = progress.interpolate({
    inputRange: [0, 0.18, 1],
    outputRange: [0.65, 1.18, 0.52],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.25, 1],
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
      <CircleDollarSign size={16} color={colors.emeraldDark} />
      <Text style={styles.particleText}>{particle.label}</Text>
    </Animated.View>
  );
}

export function EarningsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const balance = useGameStore((s) => s.gameState.profile.balance);
  const tapLevel = useGameStore((s) => s.gameState.profile.tapLevel);
  const selectedCardId = useGameStore((s) => s.gameState.selectedCardId);
  const adBoosts = useGameStore((s) => s.gameState.adBoosts);
  const lastTickAtMs = useGameStore((s) => s.gameState.lastTickAtMs);
  const adWatchingPlacement = useGameStore((s) => s.adWatchingPlacement);
  const tap = useGameStore((s) => s.tap);
  const upgradeTap = useGameStore((s) => s.upgradeTap);
  const watchAdForTapBoost = useGameStore((s) => s.watchAdForTapBoost);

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
  const tapBoostSec = tapBoostActive && adBoosts
    ? Math.max(1, Math.ceil((adBoosts.tapBoostEndsAtMs - lastTickAtMs) / 1000))
    : 0;
  const currentReward = tapBoostActive && adBoosts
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
        ? changed.slice(0, 4)
        : [event.nativeEvent];

    const { width, height } = zoneSizeRef.current;
    const maxX = Math.max(20, width - 104);
    const maxY = Math.max(16, height - 48);

    const spawned: FloatingCoinParticle[] = [];

    for (const touch of touches) {
      const earned = tap();
      const rawX = Number.isFinite(touch.locationX) ? touch.locationX : width / 2;
      const rawY = Number.isFinite(touch.locationY) ? touch.locationY : height / 2;
      const clampedX = Math.min(maxX, Math.max(20, rawX - 44));
      const clampedY = Math.min(maxY, Math.max(16, rawY - 22));

      const formatted = formatMoney(earned, i18n.language, { compact: true, showSign: true });
      const id = nextParticleIdRef.current;
      nextParticleIdRef.current += 1;
      spawned.push({ id, x: clampedX, y: clampedY, label: formatted });
    }

    if (spawned.length > 0) {
      setParticles((prev) => [...prev, ...spawned].slice(-12));
    }

    glowOpacity.stopAnimation();
    Animated.sequence([
      Animated.timing(glowOpacity, {
        toValue: 1,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(glowOpacity, {
        toValue: 0,
        duration: 360,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();

    handScale.stopAnimation();
    Animated.sequence([
      Animated.timing(handScale, {
        toValue: 0.88,
        duration: 55,
        useNativeDriver: true,
      }),
      Animated.timing(handScale, {
        toValue: 1.04,
        duration: 90,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(handScale, {
        toValue: 1,
        duration: 90,
        useNativeDriver: true,
      }),
    ]).start();
  };

  return (
    <View style={styles.root}>
      {/* Top Executive Hero Gradient */}
      <LinearGradient colors={[...colors.heroGradient]} style={styles.heroContainer}>
        <SafeAreaView edges={['top', 'left', 'right']} style={styles.heroSafe}>
          {/* Tappable Bank Card -> My Cards */}
          <Pressable
            onPress={() => router.push('/cards')}
            style={({ pressed }) => [pressed && styles.cardPressed]}
          >
            <LinearGradient
              colors={[...cardSpec.gradient]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.bankCard}
            >
              <View style={styles.bankCardTop}>
                <Text style={[styles.cardMeta, { color: cardSpec.labelColor }]}>
                  {t('earnings.cardNumber')}
                </Text>
                <Text style={[styles.cardMeta, { color: cardSpec.labelColor }]}>
                  {t('earnings.cardExpiry')}
                </Text>
              </View>

              <View style={styles.balanceWrap}>
                <Text style={[styles.balanceLabel, { color: cardSpec.labelColor }]}>
                  {t('earnings.balanceLabel')}
                </Text>
                <Text
                  style={[styles.balanceValue, { color: cardSpec.accentText }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.6}
                >
                  {formatMoney(balance, i18n.language, { compact: false })}
                </Text>
              </View>
            </LinearGradient>
          </Pressable>

          {/* Clicker Level Progress Panel */}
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
                {tapLevel} {t('common.level')}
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
                  <Sparkles size={15} color={colors.textOnDark} />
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
                  <Lock size={12} color={colors.textOnDarkMuted} />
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
        </SafeAreaView>
      </LinearGradient>

      {/* Rewarded Ad 30s Tap Boost Bar (non-stackable; hides during post-boost cooldown) */}
      {!tapBoostInCooldown ? (
        <Pressable
          onPress={() => {
            void watchAdForTapBoost();
          }}
          disabled={adWatchingPlacement !== null || tapBoostActive}
          style={({ pressed }) => [
            styles.adBoostPill,
            tapBoostActive && styles.adBoostPillActive,
            pressed && !tapBoostActive && styles.cardPressed,
          ]}
        >
          <View style={styles.adBoostLeft}>
            <PlaySquare size={18} color={colors.emeraldDark} />
            <Text style={styles.adBoostBadge}>{t('ads.adLabel')}</Text>
          </View>
          <View style={styles.adBoostDivider} />
          <CircleDollarSign size={22} color={colors.emeraldDark} />
          <View style={styles.adBoostMeta}>
            <Text style={styles.adBoostAmount} numberOfLines={1}>
              {formatMoney(boostedPreview, i18n.language, { compact: true })}
            </Text>
            <Text style={styles.adBoostCaption} numberOfLines={1}>
              {adWatchingPlacement === 'tap_boost_30s'
                ? t('ads.loadingAd')
                : tapBoostActive
                  ? t('earnings.tapBoostActive', { seconds: tapBoostSec })
                  : t('earnings.tapBoostDesc')}
            </Text>
          </View>
        </Pressable>
      ) : null}

      {/* Dedicated Multi-Touch White Tap Zone with Feathered Gradient Vignette */}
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
          <LinearGradient
            colors={['rgba(16, 185, 129, 0.42)', 'rgba(16, 185, 129, 0.14)', 'rgba(16, 185, 129, 0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.vignetteLeft}
          />
          <LinearGradient
            colors={['rgba(16, 185, 129, 0)', 'rgba(16, 185, 129, 0.14)', 'rgba(16, 185, 129, 0.42)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.vignetteRight}
          />
          <LinearGradient
            colors={['rgba(16, 185, 129, 0.22)', 'rgba(16, 185, 129, 0)']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.vignetteTop}
          />
          <LinearGradient
            colors={['rgba(16, 185, 129, 0)', 'rgba(16, 185, 129, 0.14)', 'rgba(16, 185, 129, 0.42)']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.vignetteBottom}
          />
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={[styles.tapCenterContent, { transform: [{ scale: handScale }] }]}
        >
          <Hand size={62} strokeWidth={1.6} color="#334155" />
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
    borderBottomLeftRadius: radii.xxl,
    borderBottomRightRadius: radii.xxl,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
  },
  heroSafe: {
    gap: spacing.md,
    paddingTop: spacing.sm,
  },
  cardPressed: {
    opacity: 0.9,
  },
  bankCard: {
    borderRadius: radii.xl,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    gap: spacing.md,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  bankCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardMeta: {
    ...typography.caption,
    fontWeight: '600',
    letterSpacing: 1.1,
  },
  balanceWrap: {
    gap: 2,
  },
  balanceLabel: {
    ...typography.caption,
    fontWeight: '500',
  },
  balanceValue: {
    ...typography.display,
    fontSize: 34,
    lineHeight: 40,
    fontVariant: ['tabular-nums'],
  },
  levelPanel: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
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
    fontSize: 20,
    fontWeight: '700',
    color: colors.textOnDark,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  perClickSuffix: {
    ...typography.caption,
    color: colors.textOnDarkMuted,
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
    color: colors.textOnDark,
    fontWeight: '700',
    flexShrink: 0,
  },
  nextBonusText: {
    ...typography.caption,
    color: '#6EE7B7',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  progressTrack: {
    height: 6,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#34D399',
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
    color: colors.textOnDarkMuted,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  levelUpBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.emerald,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  levelUpBtnText: {
    ...typography.body,
    color: colors.textOnDark,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  tapZone: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  vignetteLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 58,
  },
  vignetteRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 58,
  },
  vignetteTop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 36,
  },
  vignetteBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 54,
  },
  tapCenterContent: {
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  tapHint: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  particlePill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.emeraldSoft,
    borderColor: colors.emerald,
    borderWidth: 1,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    shadowColor: colors.emerald,
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  particleText: {
    ...typography.body,
    color: colors.emeraldDark,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  adBoostPill: {
    marginHorizontal: spacing.xl,
    marginTop: -spacing.md,
    zIndex: 4,
    backgroundColor: '#D1FAE5',
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  adBoostPillActive: {
    backgroundColor: '#A7F3D0',
    borderWidth: 1,
    borderColor: colors.emerald,
  },
  adBoostLeft: {
    alignItems: 'center',
    gap: 2,
  },
  adBoostBadge: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '800',
  },
  adBoostDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(6, 95, 70, 0.2)',
  },
  adBoostMeta: {
    flex: 1,
    minWidth: 0,
  },
  adBoostAmount: {
    ...typography.h2,
    color: colors.textPrimary,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  adBoostCaption: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '600',
  },
});
