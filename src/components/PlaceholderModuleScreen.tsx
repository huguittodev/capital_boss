import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing, typography } from '@/theme';

import { ScreenContainer } from './ScreenContainer';

export type ModuleScreenKey = 'overview' | 'businesses' | 'investments' | 'assets' | 'profile';

interface PlaceholderModuleScreenProps {
  readonly screenKey: ModuleScreenKey;
  readonly accentColor?: string;
}

export function PlaceholderModuleScreen({
  screenKey,
  accentColor = colors.emerald,
}: PlaceholderModuleScreenProps) {
  const { t } = useTranslation();

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <View style={[styles.badge, { borderColor: accentColor }]}>
          <Text style={[styles.badgeText, { color: accentColor }]}>
            {t('app.phaseBadge')}
          </Text>
        </View>
        <Text style={styles.appName}>{t('app.name')}</Text>
        <Text style={styles.title}>{t(`screens.${screenKey}.title`)}</Text>
        <Text style={styles.subtitle}>{t(`screens.${screenKey}.subtitle`)}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t(`screens.${screenKey}.cardTitle`)}</Text>
        <Text style={styles.cardDescription}>{t(`screens.${screenKey}.cardDescription`)}</Text>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.sm,
  },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
  },
  badgeText: {
    ...typography.caption,
  },
  appName: {
    ...typography.caption,
    color: colors.gold,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginTop: spacing.xs,
  },
  title: {
    ...typography.h1,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  cardDescription: {
    ...typography.body,
    color: colors.textSecondary,
  },
});
