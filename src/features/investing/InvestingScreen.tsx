import { Briefcase, Building, ChevronRight, Coins, Scale } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ScreenContainer } from '@/components/ScreenContainer';
import { ZERO_MONEY } from '@/engine';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

type InvestingTab = 'shares' | 'realEstate' | 'crypto';

export function InvestingScreen() {
  const { t, i18n } = useTranslation();
  const [activeTab, setActiveTab] = useState<InvestingTab>('shares');

  const tabs: { id: InvestingTab; label: string }[] = [
    { id: 'shares', label: t('investing.tabs.shares') },
    { id: 'realEstate', label: t('investing.tabs.realEstate') },
    { id: 'crypto', label: t('investing.tabs.crypto') },
  ];

  return (
    <ScreenContainer>
      <Text style={styles.screenTitle}>{t('investing.title')}</Text>

      {/* Top Sub-tabs (Shares | Real Estate | Cryptocurrency) */}
      <View style={styles.subTabBar}>
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              onPress={() => setActiveTab(tab.id)}
              style={[styles.subTab, isActive && styles.subTabActive]}
            >
              <Text style={[styles.subTabText, isActive && styles.subTabTextActive]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {activeTab === 'shares' ? (
        <>
          <View style={styles.portfolioCard}>
            <View style={styles.portfolioTopBar}>
              <View style={styles.portfolioTopLeft}>
                <Briefcase size={18} color="#FFFFFF" />
                <Text style={styles.portfolioTopTitle}>{t('investing.portfolioTitle')}</Text>
              </View>
              <ChevronRight size={18} color="#FFFFFF" />
            </View>

            <View style={styles.portfolioBody}>
              <Text style={styles.mutedLabel}>{t('investing.portfolioValue')}</Text>
              <Text style={styles.heroAmount}>
                {formatMoney(ZERO_MONEY, i18n.language, { compact: false })}
              </Text>
              <Text style={styles.mutedLabel}>{t('investing.estimatedYield')}</Text>
              <Text style={styles.subAmount}>
                {formatMoney(ZERO_MONEY, i18n.language, { compact: false })}
              </Text>
            </View>
          </View>

          <View style={styles.blueBanner}>
            <View>
              <Text style={styles.blueBannerTitle}>{t('investing.stockMarket')}</Text>
              <Text style={styles.blueBannerSub}>{t('investing.stockMarketSub')}</Text>
            </View>
            <View style={styles.phasePill}>
              <Text style={styles.phasePillText}>{t('common.comingPhase2')}</Text>
            </View>
          </View>

          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeader}>
              <Scale size={20} color={colors.primary} />
              <Text style={styles.sectionTitle}>{t('investing.stableIncome')}</Text>
            </View>
            <Text style={styles.mutedLabel}>{t('investing.stableIncomeSub')}</Text>
          </View>
        </>
      ) : activeTab === 'realEstate' ? (
        <View style={styles.previewCard}>
          <Building size={32} color={colors.primary} />
          <Text style={styles.sectionTitle}>{t('investing.realEstateTitle')}</Text>
          <Text style={styles.previewBody}>{t('investing.realEstateSub')}</Text>
          <View style={styles.phasePillLight}>
            <Text style={styles.phasePillLightText}>{t('common.comingPhase2')}</Text>
          </View>
        </View>
      ) : (
        <View style={styles.previewCard}>
          <Coins size={32} color={colors.emeraldDark} />
          <Text style={styles.sectionTitle}>{t('investing.cryptoTitle')}</Text>
          <Text style={styles.previewBody}>{t('investing.cryptoSub')}</Text>
          <View style={styles.phasePillLight}>
            <Text style={styles.phasePillLightText}>{t('common.comingPhase2')}</Text>
          </View>
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screenTitle: {
    ...typography.h1,
    color: colors.textPrimary,
  },
  subTabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  subTab: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  subTabActive: {
    borderBottomColor: colors.primary,
  },
  subTabText: {
    ...typography.body,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  subTabTextActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  portfolioCard: {
    borderRadius: radii.xl,
    overflow: 'hidden',
    backgroundColor: colors.primarySoft,
  },
  portfolioTopBar: {
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  portfolioTopLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  portfolioTopTitle: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  portfolioBody: {
    padding: spacing.lg,
    gap: spacing.xs,
  },
  mutedLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  heroAmount: {
    ...typography.display,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    marginBottom: spacing.xs,
  },
  subAmount: {
    ...typography.h2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  blueBanner: {
    backgroundColor: colors.primary,
    borderRadius: radii.xl,
    padding: spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  blueBannerTitle: {
    ...typography.h2,
    color: '#FFFFFF',
  },
  blueBannerSub: {
    ...typography.caption,
    color: '#DBEAFE',
  },
  phasePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  phasePillText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sectionBlock: {
    gap: spacing.xs,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sectionTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  previewCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
  },
  previewBody: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  phasePillLight: {
    backgroundColor: colors.primarySoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  phasePillLightText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
  },
});
