import { Tabs } from 'expo-router';
import {
  Building2,
  DollarSign,
  LayoutGrid,
  TrendingUp,
  UserCircle2,
} from '@/components/icons';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { type ColorValue, StyleSheet, Text, View } from 'react-native';

import { findEmpireRankSpec } from '@/config/ranks';
import {
  getBusinessActionableCount,
  getDailyContractsActionableCount,
  hasAffordableNewBusiness,
  hasAffordableNewProperty,
  resolveBusinessesTabBadge,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { borderWidths, colors, fontFamilies, navTheme, radii, typography } from '@/theme';

function ObsidianTabIcon({
  focused,
  children,
}: {
  readonly focused: boolean;
  readonly children: ReactNode;
}) {
  return (
    <View style={styles.iconWrap}>
      {focused ? <View style={styles.activeIndicator} /> : null}
      {children}
    </View>
  );
}

function InvestingTabIcon({
  color,
  size,
  focused,
}: {
  readonly color: ColorValue;
  readonly size: number;
  readonly focused: boolean;
}) {
  const { t } = useTranslation();
  const ownedProperties = useGameStore((s) => s.gameState.ownedProperties);
  const ownedPropertyHistory = useGameStore((s) => s.gameState.ownedPropertyHistory);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const showNewProperty = useMemo(
    () => hasAffordableNewProperty(ownedProperties, balance, ownedPropertyHistory),
    [ownedProperties, balance, ownedPropertyHistory],
  );

  return (
    <ObsidianTabIcon focused={focused}>
      <TrendingUp color={color} size={size} strokeWidth={focused ? 2.1 : 1.8} />
      {showNewProperty ? (
        <View style={styles.newBadgePill}>
          <Text style={styles.newBadgeText} numberOfLines={1}>
            {t('common.newBadge')}
          </Text>
        </View>
      ) : null}
    </ObsidianTabIcon>
  );
}

function BusinessesTabIcon({
  color,
  size,
  focused,
}: {
  readonly color: ColorValue;
  readonly size: number;
  readonly focused: boolean;
}) {
  const { t } = useTranslation();
  const businesses = useGameStore((s) => s.gameState.businesses);
  const ownedSectorHistory = useGameStore((s) => s.gameState.ownedSectorHistory);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const empireProgression = useGameStore((s) => s.gameState.empireProgression);
  const lastTickAtMs = useGameStore((s) => s.gameState.lastTickAtMs);

  const badge = useMemo(() => {
    const businessesCount = businesses.length;
    const maxSlots = empireProgression
      ? Math.max(
          findEmpireRankSpec(empireProgression.unlockedRankId).maxBusinessSlots,
          empireProgression.preservedSlotCapacity,
          businessesCount,
        )
      : Math.max(findEmpireRankSpec('entrepreneur').maxBusinessSlots, businessesCount);
    const canOpenNew = hasAffordableNewBusiness(
      businesses,
      balance,
      maxSlots,
      ownedSectorHistory,
    );
    let total = 0;
    for (let i = 0; i < businessesCount; i += 1) {
      total += getBusinessActionableCount(businesses[i]!, balance, lastTickAtMs);
    }
    return resolveBusinessesTabBadge(canOpenNew, total);
  }, [businesses, ownedSectorHistory, balance, empireProgression, lastTickAtMs]);

  return (
    <ObsidianTabIcon focused={focused}>
      <Building2 color={color} size={size} strokeWidth={focused ? 2.1 : 1.8} />
      {badge.kind === 'count' ? (
        <>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>
              {badge.count > 9 ? '9+' : String(badge.count)}
            </Text>
          </View>
          {badge.showDiscoveryDot ? <View style={styles.discoveryDotBadge} /> : null}
        </>
      ) : badge.kind === 'new' ? (
        <View style={styles.newBadgePill}>
          <Text style={styles.newBadgeText} numberOfLines={1}>
            {t('common.newBadge')}
          </Text>
        </View>
      ) : null}
    </ObsidianTabIcon>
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
        <DollarSign
          color={focused ? colors.textOnPrimary : colors.textSecondary}
          size={17}
          strokeWidth={2.4}
        />
      </View>
    </View>
  );
}

function ProfileTabIcon({
  color,
  size,
  focused,
}: {
  readonly color: ColorValue;
  readonly size: number;
  readonly focused: boolean;
}) {
  const actionable = useGameStore((s) => getDailyContractsActionableCount(s.gameState));
  return (
    <ObsidianTabIcon focused={focused}>
      <UserCircle2 color={color} size={size} strokeWidth={focused ? 2.1 : 1.8} />
      {actionable > 0 ? <View style={styles.profileDotBadge} /> : null}
    </ObsidianTabIcon>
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
        tabBarActiveTintColor: navTheme.active,
        tabBarInactiveTintColor: navTheme.inactive,
        tabBarStyle: {
          backgroundColor: colors.backgroundDeep,
          borderTopColor: navTheme.border,
          borderTopWidth: borderWidths.hairline,
          minHeight: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontFamily: typography.micro.fontFamily,
          fontSize: 11,
          width: '100%',
          textAlign: 'center',
        },
      }}
    >
      <Tabs.Screen
        name="investing"
        options={{
          title: t('tabs.investing'),
          tabBarIcon: ({ color, size, focused }) => (
            <InvestingTabIcon color={color} size={size} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="businesses"
        options={{
          title: t('tabs.business'),
          tabBarIcon: ({ color, size, focused }) => (
            <BusinessesTabIcon color={color} size={size} focused={focused} />
          ),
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
          tabBarIcon: ({ color, size, focused }) => (
            <ObsidianTabIcon focused={focused}>
              <LayoutGrid color={color} size={size} strokeWidth={focused ? 2.1 : 1.8} />
            </ObsidianTabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarIcon: ({ color, size, focused }) => (
            <ProfileTabIcon color={color} size={size} focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    position: 'relative',
    minWidth: 48,
    overflow: 'visible',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeIndicator: {
    position: 'absolute',
    top: -8,
    width: 18,
    height: 2,
    borderRadius: radii.full,
    backgroundColor: colors.primaryGlow,
  },
  centerBadge: {
    width: 32,
    height: 32,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: borderWidths.hairline,
  },
  centerBadgeActive: {
    backgroundColor: navTheme.centerEmblemActive,
    borderColor: colors.primaryBorder,
  },
  centerBadgeInactive: {
    backgroundColor: navTheme.centerEmblemInactive,
    borderColor: colors.borderStrong,
  },
  newBadgePill: {
    position: 'absolute',
    top: -6,
    right: -8,
    backgroundColor: colors.primary,
    borderRadius: radii.xs,
    paddingHorizontal: 3.5,
    paddingVertical: 0.5,
    borderWidth: 1,
    borderColor: colors.backgroundDeep,
    zIndex: 2,
  },
  newBadgeText: {
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontSize: 8,
    lineHeight: 9.5,
  },
  countBadge: {
    position: 'absolute',
    top: -4,
    right: 4,
    minWidth: 17,
    height: 17,
    borderRadius: radii.full,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: colors.backgroundDeep,
  },
  countBadgeText: {
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontSize: 10,
    lineHeight: 12,
  },
  discoveryDotBadge: {
    position: 'absolute',
    top: -1,
    left: 6,
    width: 7,
    height: 7,
    borderRadius: radii.full,
    backgroundColor: colors.primaryGlow,
    borderWidth: 1,
    borderColor: colors.backgroundDeep,
  },
  profileDotBadge: {
    position: 'absolute',
    top: -1,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.primaryGlow,
    borderWidth: 1.5,
    borderColor: colors.backgroundDeep,
  },
});
