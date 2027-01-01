import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from '@expo-google-fonts/inter/useFonts';
import { NavigationBar } from 'expo-navigation-bar';
import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, AppState, Platform, View } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { AchievementToast } from '@/components/AchievementToast';
import { AdBannerSlot } from '@/components/AdBannerSlot';
import { AppLoadingScreen } from '@/components/AppLoadingScreen';
import { FeedbackModal } from '@/components/FeedbackModal';
import { OfflineEarningsModal } from '@/components/OfflineEarningsModal';
import { OnboardingTutorialModal } from '@/components/OnboardingTutorialModal';
import { useCoopSoloDividendBridge } from '@/hooks/useCoopSoloDividendBridge';
import { useGameLoop } from '@/hooks/useGameLoop';
import { initI18n } from '@/locales/i18n';
import { bootstrapAdsAndConsent, refreshAdsIfNeeded } from '@/services/ads';
import { preloadAppAssets } from '@/services/assetPreloader';
import { playGamesSyncCoordinator } from '@/services/playGamesSyncCoordinator';
import { soundService } from '@/services/sound';
import { useGameStore } from '@/stores/useGameStore';
import { usePlayGamesAuthStore } from '@/stores/usePlayGamesAuthStore';
import { colors } from '@/theme';

const MAX_BOOT_WAIT_MS = 9000;

initI18n();
void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  useGameLoop();
  useCoopSoloDividendBridge();
  const { t } = useTranslation();
  const adErrorCode = useGameStore((s) => s.adErrorCode);
  const clearAdError = useGameStore((s) => s.clearAdError);
  const isHydrated = useGameStore((s) => s.isHydrated);

  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const [bootTimeoutReached, setBootTimeoutReached] = useState(false);
  const [loadingScreenDismissed, setLoadingScreenDismissed] = useState(false);
  const nativeSplashHiddenRef = useRef(false);

  const hideNativeSplash = useCallback(() => {
    if (nativeSplashHiddenRef.current) {
      return;
    }
    nativeSplashHiddenRef.current = true;
    void SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    const splashSafetyTimer = setTimeout(hideNativeSplash, 1500);
    const bootSafetyTimer = setTimeout(() => setBootTimeoutReached(true), MAX_BOOT_WAIT_MS);

    return () => {
      clearTimeout(splashSafetyTimer);
      clearTimeout(bootSafetyTimer);
    };
  }, [hideNativeSplash]);

  const fontsReady = fontsLoaded || Boolean(fontError) || bootTimeoutReached;
  const isAppReady = (fontsReady && isHydrated) || bootTimeoutReached;

  useEffect(() => {
    void preloadAppAssets();
    void bootstrapAdsAndConsent();
    void usePlayGamesAuthStore
      .getState()
      .checkSignInStatus()
      .then(() => playGamesSyncCoordinator.handleAuthOrResume('auth'));

    const sub = AppState.addEventListener('change', (nextState) => {
      soundService.handleAppStateChange(nextState);
      if (nextState === 'active') {
        void refreshAdsIfNeeded();
        void usePlayGamesAuthStore
          .getState()
          .checkSignInStatus()
          .then(() => playGamesSyncCoordinator.handleAuthOrResume('resume'));
      }
    });

    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!adErrorCode) {
      return;
    }
    Alert.alert(
      t('ads.errorTitle'),
      t(`ads.errors.${adErrorCode}`),
      [{ text: t('common.ok'), onPress: clearAdError }],
      { cancelable: true, onDismiss: clearAdError },
    );
  }, [adErrorCode, clearAdError, t]);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }

    const applyImmersiveBar = () => {
      try {
        NavigationBar.setStyle('dark');
        NavigationBar.setHidden(true);
      } catch {
        // Ignore on unsupported runtimes.
      }
    };

    applyImmersiveBar();
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        try {
          NavigationBar.setHidden(true);
        } catch {
          // Ignore on unsupported runtimes.
        }
      }
    });

    return () => sub.remove();
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <NavigationBar hidden style="dark" />
        <StatusBar style="light" />
        {fontsReady ? (
          <>
            <Stack
              screenOptions={{
                headerShown: false,
                presentation: 'transparentModal',
                animation: 'none',
                contentStyle: { backgroundColor: 'transparent' },
                freezeOnBlur: true,
              }}
            >
              <Stack.Screen
                name="(tabs)"
                options={{
                  headerShown: false,
                  presentation: 'card',
                  contentStyle: { backgroundColor: colors.background },
                }}
              />
              <Stack.Screen name="cards" />
              <Stack.Screen name="contracts" />
              <Stack.Screen name="achievements" />
              <Stack.Screen name="forbs" />
              <Stack.Screen name="newspaper" />
              <Stack.Screen name="residence" />
              <Stack.Screen name="residence/[assetId]" />
              <Stack.Screen name="business/new" />
              <Stack.Screen name="business/coop/new" />
              <Stack.Screen name="business/coop/[id]" />
              <Stack.Screen name="business/mergers" />
              <Stack.Screen name="business/holding/[id]" />
              <Stack.Screen name="business/[id]" />
              <Stack.Screen name="items/[category]" />
              <Stack.Screen name="investing/stocks" />
              <Stack.Screen name="investing/stock/[id]" />
              <Stack.Screen name="investing/real-estate" />
              <Stack.Screen name="investing/my-properties" />
              <Stack.Screen name="investing/crypto" />
              <Stack.Screen name="investing/crypto/[id]" />
            </Stack>
            <AdBannerSlot />
          </>
        ) : null}
        {fontsReady && loadingScreenDismissed ? (
          <>
            <AchievementToast />
            <OfflineEarningsModal />
            <OnboardingTutorialModal />
            <FeedbackModal />
          </>
        ) : null}
        {!loadingScreenDismissed ? (
          <AppLoadingScreen
            isAppReady={isAppReady}
            onReadyToHideNativeSplash={hideNativeSplash}
            onStudioIntroStart={() => {
              void soundService.init().then(() => soundService.playBrandIntro());
            }}
            onLoadingPhaseStart={() => {
              void soundService.init().then(() => soundService.startMusic());
            }}
            onDismissed={() => setLoadingScreenDismissed(true)}
          />
        ) : null}
      </SafeAreaProvider>
    </View>
  );
}
