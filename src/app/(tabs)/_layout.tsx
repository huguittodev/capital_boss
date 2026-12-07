import { Tabs } from 'expo-router';
import {
  Building2,
  DollarSign,
  LayoutGrid,
  TrendingUp,
  UserCircle2,
} from 'lucide-react-native';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { type ColorValue, StyleSheet, Text, View } from 'react-native';

import { findEmpireRankSpec } from '@/config/ranks';
import {
  getBusinessActionableCount,
  hasAffordableNewBusiness,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors } from '@/theme';

function BusinessesTabIcon({ color, size }: { readonly color: ColorValue; readonly size: number }) {
  const { t } = useTranslation();
  const businesses = useGameStore((s) => s.gameState.businesses);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const empireProgression = useGameStore((s) => s.gameState.empireProgression);
  const lastTickAtMs = useGameStore((s) => s.gameState.lastTickAtMs);

  const { showNew, actionableTotal } = useMemo(() => {
    const businessesCount = businesses.length;
    const maxSlots = empireProgression
      ? Math.max(
          findEmpireRankSpec(empireProgression.unlockedRankId).maxBusinessSlots,
          empireProgression.preservedSlotCapacity,
          businessesCount,
        )
      : Math.max(findEmpireRankSpec('entrepreneur').maxBusinessSlots, businessesCount);
    const canOpenNew = hasAffordableNewBusiness(businesses, balance, maxSlots);
    let total = 0;
    for (let i = 0; i < businessesCount; i += 1) {
      total += getBusinessActionableCount(businesses[i]!, balance, lastTickAtMs);
    }
    return { showNew: canOpenNew, actionableTotal: total };
  }, [businesses, balance, empireProgression, lastTickAtMs]);

  return (
    <View style={styles.iconWrap}>
      <Building2 color={color} size={size} />
      {showNew ? (
        <View style={styles.newBadgePill}>
          <Text style={styles.newBadgeText} numberOfLines={1}>
            {t('common.newBadge')}
          </Text>
        </View>
      ) : actionableTotal > 0 ? (
        <View style={styles.countBadge}>
          <Text style={styles.countBadgeText}>{actionableTotal}</Text>
        </View>
      ) : null}
    </View>
  );
}

function EarningsTabIcon({ focused }: { readonly focused: boolean }) {
  return (
    <View style={styles.iconWrap}>
      <View
        style={[
          styles.centerBadge,
          focused ? styles.centerBadgeActive : styles.centerBadgeInactive,
        ]}
      >
        <DollarSign color="#FFFFFF" size={18} strokeWidth={2.5} />
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { t } = useTranslation();

  return (
    <Tabs
      detachInactiveScreens={false}
      screenOptions={{
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
        animation: 'none',
        tabBarAllowFontScaling: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="investing"
        options={{
          title: t('tabs.investing'),
          tabBarIcon: ({ color, size }) => <TrendingUp color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="businesses"
        options={{
          title: t('tabs.business'),
          tabBarIcon: ({ color, size }) => <BusinessesTabIcon color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.earnings'),
          tabBarIcon: ({ focused }) => <EarningsTabIcon focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="items"
        options={{
          title: t('tabs.items'),
          tabBarIcon: ({ color, size }) => <LayoutGrid color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, size }) => <UserCircle2 color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    position: 'relative',
    minWidth: 56,
    overflow: 'visible',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBadgeActive: {
    backgroundColor: colors.primary,
  },
  centerBadgeInactive: {
    backgroundColor: colors.textMuted,
  },
  newBadgePill: {
    position: 'absolute',
    top: -6,
    right: -2,
    backgroundColor: '#7C3AED',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  newBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    lineHeight: 11,
  },
  countBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#E11D48',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  countBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
  },
});
