import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import { colors, spacing, typography } from '@/theme';

import { CoopCompanyDashboard } from './CoopCompanyDashboard';

export function CoopCompanyDetailScreen({
  soloBalance,
  onApplySoloContribution,
}: {
  readonly soloBalance?: string;
  readonly onApplySoloContribution?: (operationId: string, amount: string) => boolean;
} = {}) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation();

  const activeDashboard = useMultiplayerStore((s) => s.activeDashboard);
  const connectionStatus = useMultiplayerStore((s) => s.connectionStatus);
  const loadCompanyDashboard = useMultiplayerStore((s) => s.loadCompanyDashboard);
  const loadBusinessOverview = useMultiplayerStore((s) => s.loadBusinessOverview);

  const isOffline =
    connectionStatus === 'offline' || connectionStatus === 'backend_unavailable';
  const loadedMatches = Boolean(id && activeDashboard?.company.id === id);

  useEffect(() => {
    if (!id) return;
    if (activeDashboard?.company.id !== id) {
      void loadCompanyDashboard(id);
      void loadBusinessOverview(id);
    }
  }, [activeDashboard?.company.id, id, loadBusinessOverview, loadCompanyDashboard]);

  if (!loadedMatches) {
    return (
      <ScreenContainer>
        <PageHeader title={t('multiplayer.title')} />
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color={colors.primaryAccent} />
          <Text style={styles.loadingText}>{t('multiplayer.detail.loadingCompany')}</Text>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <CoopCompanyDashboard
      isOffline={isOffline}
      soloBalance={soloBalance}
      onApplySoloContribution={onApplySoloContribution}
      onBack={() => {
        router.back();
      }}
    />
  );
}

const styles = StyleSheet.create({
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xxl,
  },
  loadingText: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
});
