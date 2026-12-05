import { NavigationBar } from 'expo-navigation-bar';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AdBannerSlot } from '@/components/AdBannerSlot';
import { OfflineEarningsModal } from '@/components/OfflineEarningsModal';
import { useGameLoop } from '@/hooks/useGameLoop';
import { initI18n } from '@/locales/i18n';
import { preloadAppAssets } from '@/services/assetPreloader';
import { colors } from '@/theme';

initI18n();

export default function RootLayout() {
  useGameLoop();

  useEffect(() => {
    void preloadAppAssets();
  }, []);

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
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaProvider>
        <NavigationBar hidden style="dark" />
        <StatusBar style="dark" />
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
          <Stack.Screen name="forbs" />
          <Stack.Screen name="newspaper" />
          <Stack.Screen name="residence" />
          <Stack.Screen name="residence/[assetId]" />
          <Stack.Screen name="business/new" />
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
        <OfflineEarningsModal />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
