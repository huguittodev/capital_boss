import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from 'react-native-svg';

import { colors } from '@/theme';

const STUDIO_LOGO_IMAGE = require('../../assets/images/branding/studio-logo.webp');
const LOADING_SCREEN_IMAGE = require('../../assets/images/branding/loading-screen.webp');

const STUDIO_BACKDROP_COLOR = '#000000';
const MIN_LOADING_PHASE_MS = 1200;

interface AppLoadingScreenProps {
  readonly isAppReady: boolean;
  readonly onReadyToHideNativeSplash: () => void;
  readonly onStudioIntroStart?: () => void;
  readonly onLoadingPhaseStart?: () => void;
  readonly onDismissed: () => void;
}

/**
 * Two-stage branded boot sequence:
 * 1) Pure black studio intro with a cinematic blur-to-sharp fade-in for Wildmind Games.
 * 2) Full-bleed Capital Boss neon loading screen with a purple circular spinner at the bottom.
 */
export function AppLoadingScreen({
  isAppReady,
  onReadyToHideNativeSplash,
  onStudioIntroStart,
  onLoadingPhaseStart,
  onDismissed,
}: AppLoadingScreenProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const [phase, setPhase] = useState<'studio' | 'loading'>('studio');
  const [studioStarted, setStudioStarted] = useState(false);
  const [loadingMinElapsed, setLoadingMinElapsed] = useState(false);

  const [studioBlurOpacity] = useState(() => new Animated.Value(0));
  const [studioSharpOpacity] = useState(() => new Animated.Value(0));
  const [studioScale] = useState(() => new Animated.Value(0.93));
  const [loadingLayerOpacity] = useState(() => new Animated.Value(0));
  const [spinAnim] = useState(() => new Animated.Value(0));
  const [overlayOpacity] = useState(() => new Animated.Value(1));

  const nativeSplashNotifiedRef = useRef(false);
  const studioAudioTriggeredRef = useRef(false);
  const loadingAudioTriggeredRef = useRef(false);
  const dismissedSentRef = useRef(false);

  const startStudioIntro = () => {
    if (!nativeSplashNotifiedRef.current) {
      nativeSplashNotifiedRef.current = true;
      onReadyToHideNativeSplash();
    }
    setStudioStarted(true);
  };

  useEffect(() => {
    const fallbackTimer = setTimeout(() => {
      if (!nativeSplashNotifiedRef.current) {
        nativeSplashNotifiedRef.current = true;
        onReadyToHideNativeSplash();
      }
      setStudioStarted(true);
    }, 150);

    return () => clearTimeout(fallbackTimer);
  }, [onReadyToHideNativeSplash]);

  useEffect(() => {
    if (!studioStarted || phase !== 'studio') {
      return;
    }

    if (!studioAudioTriggeredRef.current) {
      studioAudioTriggeredRef.current = true;
      onStudioIntroStart?.();
    }

    let cancelled = false;

    const introSequence = Animated.parallel([
      Animated.sequence([
        Animated.timing(studioBlurOpacity, {
          toValue: 0.85,
          duration: 340,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(studioBlurOpacity, {
          toValue: 0,
          duration: 520,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.delay(140),
        Animated.timing(studioSharpOpacity, {
          toValue: 1,
          duration: 760,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(800),
        Animated.timing(studioSharpOpacity, {
          toValue: 0,
          duration: 440,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(studioScale, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(studioScale, {
          toValue: 1.02,
          duration: 800,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.timing(studioScale, {
          toValue: 1.05,
          duration: 440,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]);

    introSequence.start(() => {
      if (!cancelled) {
        setPhase('loading');
      }
    });

    return () => {
      cancelled = true;
      introSequence.stop();
    };
  }, [
    onStudioIntroStart,
    phase,
    studioBlurOpacity,
    studioScale,
    studioSharpOpacity,
    studioStarted,
  ]);

  useEffect(() => {
    if (phase !== 'loading') {
      return;
    }

    if (!loadingAudioTriggeredRef.current) {
      loadingAudioTriggeredRef.current = true;
      onLoadingPhaseStart?.();
    }

    const fadeInAnim = Animated.timing(loadingLayerOpacity, {
      toValue: 1,
      duration: 350,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    fadeInAnim.start();

    const spinLoop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    spinLoop.start();

    const minTimer = setTimeout(() => {
      setLoadingMinElapsed(true);
    }, MIN_LOADING_PHASE_MS);

    return () => {
      fadeInAnim.stop();
      spinLoop.stop();
      clearTimeout(minTimer);
    };
  }, [loadingLayerOpacity, onLoadingPhaseStart, phase, spinAnim]);

  const readyToDismiss = phase === 'loading' && isAppReady && loadingMinElapsed;

  useEffect(() => {
    if (!readyToDismiss || dismissedSentRef.current) {
      return;
    }

    const dismissAnim = Animated.timing(overlayOpacity, {
      toValue: 0,
      duration: 320,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });

    dismissAnim.start(() => {
      if (!dismissedSentRef.current) {
        dismissedSentRef.current = true;
        onDismissed();
      }
    });

    return () => dismissAnim.stop();
  }, [onDismissed, overlayOpacity, readyToDismiss]);

  const spinInterpolate = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const bottomOffset = Math.max(insets.bottom + 52, 68);

  return (
    <Animated.View
      style={[
        styles.overlay,
        {
          opacity: overlayOpacity,
        },
      ]}
      pointerEvents={readyToDismiss ? 'none' : 'auto'}
    >
      {phase === 'studio' ? (
        <View style={styles.studioStage}>
          <Animated.View
            style={[
              styles.studioLogoFrame,
              {
                opacity: studioBlurOpacity,
                transform: [{ scale: studioScale }],
              },
            ]}
          >
            <Image
              source={STUDIO_LOGO_IMAGE}
              style={styles.studioLogoImage}
              resizeMode="contain"
              fadeDuration={0}
              blurRadius={Platform.OS === 'android' ? 8 : 14}
            />
          </Animated.View>

          <Animated.View
            style={[
              styles.studioLogoFrame,
              {
                opacity: studioSharpOpacity,
                transform: [{ scale: studioScale }],
              },
            ]}
          >
            <Image
              source={STUDIO_LOGO_IMAGE}
              style={styles.studioLogoImage}
              resizeMode="contain"
              fadeDuration={0}
              onLoadEnd={startStudioIntro}
              onError={startStudioIntro}
            />
          </Animated.View>
        </View>
      ) : null}

      <Animated.View
        style={[
          styles.loadingStage,
          {
            opacity: loadingLayerOpacity,
          },
        ]}
        pointerEvents="none"
      >
        <Image
          source={LOADING_SCREEN_IMAGE}
          style={styles.backgroundImage}
          resizeMode="cover"
          fadeDuration={0}
        />

        <View
          style={[styles.loaderContainer, { bottom: bottomOffset }]}
          accessibilityRole="progressbar"
          accessibilityLabel={t('common.loading')}
        >
          <View style={styles.glowHalo}>
            <Animated.View
              style={[
                styles.spinnerWrap,
                {
                  transform: [{ rotate: spinInterpolate }],
                },
              ]}
            >
              <Svg width={44} height={44} viewBox="0 0 44 44">
                <Defs>
                  <SvgGradient id="cbLoaderGrad" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#D8B4FE" />
                    <Stop offset="0.5" stopColor="#A855F7" />
                    <Stop offset="1" stopColor="#7C3AED" />
                  </SvgGradient>
                </Defs>
                <Circle
                  cx="22"
                  cy="22"
                  r={17}
                  stroke="rgba(168, 85, 247, 0.22)"
                  strokeWidth={3.5}
                  fill="none"
                />
                <Circle
                  cx="22"
                  cy="22"
                  r={17}
                  stroke="url(#cbLoaderGrad)"
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  strokeDasharray="76 110"
                  fill="none"
                />
              </Svg>
            </Animated.View>
          </View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: STUDIO_BACKDROP_COLOR,
    zIndex: 9999,
    elevation: 9999,
  },
  studioStage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: STUDIO_BACKDROP_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioLogoFrame: {
    position: 'absolute',
    width: 260,
    height: 260,
    maxWidth: '72%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioLogoImage: {
    width: '100%',
    height: '100%',
  },
  loadingStage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  backgroundImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  loaderContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowHalo: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(124, 58, 237, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(168, 85, 247, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primaryGlow,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 6,
  },
  spinnerWrap: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
