import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { SegmentedControl } from '@/components/ui';
import { Users } from '@/components/icons';
import { StickyBalanceFooter } from '@/features/businesses/BusinessesScreen';
import { MAX_COOP_COMPANIES } from '@/features/multiplayer/coopPortfolioMetrics';
import { CoopSectorBadgeIcon } from '@/features/multiplayer/coopVisuals';
import type { CooperativeSectorId } from '@/services/multiplayer/contracts/types';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import {
  borderWidths,
  colors,
  fontFamilies,
  opacities,
  radii,
  spacing,
  typography,
} from '@/theme';
import { formatMoney } from '@/utils/format';

import { CoopCreateCompanyModal } from './CoopCreateCompanyModal';
import { CoopDiscoveryAndMatchSection } from './CoopDiscoveryAndMatchSection';
import { coopStyles } from './coopStyles';

const COOP_SECTORS: readonly {
  readonly id: Exclude<CooperativeSectorId, 'clean_manufacturing'>;
  readonly launchCost: string;
  readonly halfShare: string;
}[] = [
  { id: 'artisan_roastery', launchCost: '1000.00', halfShare: '500.00' },
  { id: 'tech_studio', launchCost: '10000.00', halfShare: '5000.00' },
];

export function NewCoopBusinessScreen() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';
  const router = useRouter();

  const walletBalance = useMultiplayerStore((s) => s.walletSnapshot?.balance ?? '0.00');
  const myCompanies = useMultiplayerStore((s) => s.myCompanies);
  const connectionStatus = useMultiplayerStore((s) => s.connectionStatus);
  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const error = useMultiplayerStore((s) => s.error);
  const createCompany = useMultiplayerStore((s) => s.createCompany);

  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [selectedSector, setSelectedSector] = useState<CooperativeSectorId | null>(null);

  const isDisconnected =
    connectionStatus === 'offline' || connectionStatus === 'backend_unavailable';
  const isFull = myCompanies.length >= MAX_COOP_COMPANIES;

  const handleCreated = async (
    input: Parameters<typeof createCompany>[0],
    operationId: string,
  ) => {
    const id = await createCompany(input, operationId);
    if (id) {
      setSelectedSector(null);
      router.replace(`/business/coop/${id}`);
    }
    return id;
  };

  return (
    <View style={styles.screenRoot}>
      <ScreenContainer contentStyle={styles.content}>
        <PageHeader title={t('multiplayer.newScreen.title')} />

        <SegmentedControl
          options={[
            { value: 'create', label: t('multiplayer.newScreen.tabCreate') },
            { value: 'join', label: t('multiplayer.newScreen.tabJoin') },
          ]}
          value={mode}
          onChange={setMode}
        />

        {error ? (
          <View style={styles.errorBox}>
            <Text style={coopStyles.errorText}>
              {t(`multiplayer.errors.${error.code}`, { defaultValue: t('multiplayer.errors.unexpected') })}
            </Text>
          </View>
        ) : null}

        {isFull ? (
          <View style={coopStyles.subCard}>
            <Text style={coopStyles.warningText}>
              {t('multiplayer.newScreen.slotsFullNote', { max: MAX_COOP_COMPANIES })}
            </Text>
          </View>
        ) : null}

        {mode === 'create' ? (
          <>
            <Text style={styles.sectionHint}>{t('multiplayer.newScreen.pickSectorHint')}</Text>
            <View style={styles.grid}>
              {COOP_SECTORS.map(({ id: sectorId, launchCost, halfShare }) => {
                const cardDisabled = isDisconnected || isFull;
                return (
                  <Pressable
                    key={sectorId}
                    testID={`coop-sector-card-${sectorId}`}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: cardDisabled }}
                    disabled={cardDisabled}
                    onPress={() => setSelectedSector(sectorId)}
                    style={({ pressed }) => [
                      styles.gridCard,
                      cardDisabled && styles.disabled,
                      pressed && !cardDisabled && styles.pressed,
                    ]}
                  >
                    <CoopSectorBadgeIcon sectorId={sectorId} size={26} circleSize={52} />
                    <View style={styles.gridCardBody}>
                      <Text style={styles.gridTitle} numberOfLines={2}>
                        {t(`multiplayer.sectors.${sectorId}`)}
                      </Text>
                      <Text style={styles.gridDesc} numberOfLines={3}>
                        {t(`multiplayer.newScreen.sectorHints.${sectorId}`, {
                          cost: formatMoney(launchCost, locale, { compact: true }),
                          half: formatMoney(halfShare, locale, { compact: true }),
                        })}
                      </Text>
                      <View style={styles.gridMetaRow}>
                        <Users size={12} color={colors.textMuted} />
                        <Text style={styles.gridMetaText}>
                          {t('multiplayer.newScreen.sectorMeta')}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <View style={coopStyles.subCard}>
              <Text style={coopStyles.metaText}>{t('multiplayer.newScreen.launchSplitNote')}</Text>
              <Text style={coopStyles.metaText}>
                {t('multiplayer.newScreen.threeCompanyRule', { max: MAX_COOP_COMPANIES })}
              </Text>
              <Text style={coopStyles.metaText}>
                {t('multiplayer.newScreen.slotUsage', {
                  used: myCompanies.length,
                  max: Math.max(MAX_COOP_COMPANIES, myCompanies.length),
                })}
              </Text>
            </View>
          </>
        ) : (
          <CoopDiscoveryAndMatchSection
            isOffline={isDisconnected}
            onJoinedCompany={(companyId) => {
              if (companyId) {
                router.replace(`/business/coop/${companyId}`);
              } else {
                router.back();
              }
            }}
          />
        )}
      </ScreenContainer>

      <StickyBalanceFooter
        balance={walletBalance}
        label={t('multiplayer.portfolio.onlineWalletShort')}
        tone="primary"
      />

      <CoopCreateCompanyModal
        key={selectedSector ?? 'closed'}
        visible={selectedSector !== null}
        initialSectorId={selectedSector ?? 'artisan_roastery'}
        isBusy={isBusy}
        isOffline={isDisconnected}
        onClose={() => setSelectedSector(null)}
        onCreate={handleCreated}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    gap: spacing.md,
  },
  sectionHint: {
    ...typography.secondary,
    color: colors.textSecondary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  gridCard: {
    flexBasis: '46%',
    flexGrow: 1,
    minWidth: 0,
    minHeight: 176,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  gridCardBody: {
    gap: 4,
  },
  gridTitle: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  gridDesc: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  gridMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  gridMetaText: {
    ...typography.micro,
    color: colors.textMuted,
    fontFamily: fontFamilies.medium,
    flexShrink: 1,
  },
  errorBox: {
    backgroundColor: colors.dangerSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.dangerBorder,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  disabled: {
    opacity: opacities.disabled,
  },
  pressed: {
    opacity: opacities.pressed,
    transform: [{ scale: 0.988 }],
  },
});
