import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { MapPin } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { findRealEstateSpec } from '@/config/markets';
import { getPropertyCurrentMetrics, gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { getPropertyPhoto } from './propertyPhotos';

export function MyPropertiesScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const ownedProperties = useGameStore((s) => s.gameState.ownedProperties);
  const upgradeRealEstateProperty = useGameStore((s) => s.upgradeRealEstateProperty);
  const sellRealEstateProperty = useGameStore((s) => s.sellRealEstateProperty);

  return (
    <ScreenContainer>
      <PageHeader title={t('investing.myProperties')} />

      {ownedProperties.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>{t('investing.emptyProperties')}</Text>
          <Pressable
            onPress={() => router.replace('/investing/real-estate')}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>{t('investing.realEstateTitle')}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.list}>
          {ownedProperties.map((owned) => {
            const spec = findRealEstateSpec(owned.propertyId);
            const metrics = getPropertyCurrentMetrics(owned);
            if (!spec || !metrics) return null;

            const canUpgrade =
              metrics.nextUpgradeCost !== null &&
              gteMoney(balance, metrics.nextUpgradeCost);

            return (
              <View key={owned.propertyId} style={styles.card}>
                <Image
                  source={getPropertyPhoto(owned.propertyId)}
                  style={styles.cardPhoto}
                  contentFit="cover"
                  transition={150}
                />
                <View style={styles.cardBody}>
                  <View style={styles.meta}>
                    <Text style={styles.propName}>{t(spec.nameKey)}</Text>
                    <View style={styles.cityRow}>
                      <MapPin size={14} color="#2B7FFF" />
                      <Text style={styles.cityText}>
                        {t(spec.cityKey)} •{' '}
                        {t('investing.propertyDetail.upgradeLevel', {
                          level: owned.upgradeLevel,
                        })}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.rentHero}>
                    {t('investing.propertyDetail.rentPerHour', {
                      amount: formatMoney(metrics.hourlyRent, i18n.language, { compact: true }),
                    })}
                  </Text>

                  <View style={styles.actionsRow}>
                    <Pressable
                      onPress={() => upgradeRealEstateProperty(owned.propertyId)}
                      disabled={metrics.nextUpgradeCost === null || !canUpgrade}
                      style={[
                        styles.upgradeBtn,
                        (metrics.nextUpgradeCost === null || !canUpgrade) && styles.disabledBtn,
                      ]}
                    >
                      <Text
                        style={styles.upgradeBtnText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        {metrics.nextUpgradeCost === null
                          ? t('common.maxLevel')
                          : t('investing.propertyDetail.upgradeBtn', {
                              cost: formatMoney(metrics.nextUpgradeCost, i18n.language, {
                                compact: true,
                              }),
                            })}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => sellRealEstateProperty(owned.propertyId)}
                      style={styles.sellBtn}
                    >
                      <Text
                        style={styles.sellBtnText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        {t('investing.propertyDetail.sellBtn', {
                          price: formatMoney(metrics.resaleValue, i18n.language, { compact: true }),
                        })}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.md,
  },
  emptyText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: 12,
  },
  primaryBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  list: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    overflow: 'hidden',
  },
  cardPhoto: {
    width: '100%',
    height: 150,
    backgroundColor: '#E2E8F0',
  },
  cardBody: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  propName: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  cityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cityText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  rentHero: {
    ...typography.h2,
    color: colors.emeraldDark,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    gap: spacing.sm,
  },
  upgradeBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  upgradeBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  sellBtn: {
    backgroundColor: colors.background,
    borderColor: colors.borderAccent,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  sellBtnText: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  disabledBtn: {
    backgroundColor: colors.borderAccent,
    opacity: 0.65,
  },
});
