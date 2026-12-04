import { useRouter } from 'expo-router';
import { CheckSquare, Square } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import { BUSINESS_CATEGORIES, MERGER_BLUEPRINTS } from '@/config/businesses';
import { gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { SectorBadgeIcon, StickyBalanceFooter } from './BusinessesScreen';

export function MergersScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const businesses = useGameStore((s) => s.gameState.businesses);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const executeBusinessMerger = useGameStore((s) => s.executeBusinessMerger);

  const handleMerge = (blueprintId: string, defaultNameKey: string) => {
    const ok = executeBusinessMerger(blueprintId, t(defaultNameKey));
    if (ok) {
      router.replace('/businesses');
    }
  };

  return (
    <View style={styles.screenRoot}>
      <ScreenContainer>
        <PageHeader title={t('businesses.mergers.title')} />
        <Text style={styles.subtitle}>{t('businesses.mergers.subtitle')}</Text>

        <View style={styles.list}>
        {MERGER_BLUEPRINTS.map((blueprint) => {
          const allRequirementsMet = blueprint.requirements.every((req) => {
            const matching = businesses.filter(
              (b) => !b.mergerId && b.sectorId === req.sectorId && b.level >= req.minLevel,
            );
            return matching.length >= req.count;
          });
          const canAfford = gteMoney(balance, blueprint.openingInvestment);
          const canMerge = allRequirementsMet && canAfford;

          return (
            <View key={blueprint.id} style={styles.card}>
              <Text style={styles.cardTitle}>{t(blueprint.nameKey)}</Text>
              <Text style={styles.cardDesc}>{t(blueprint.descriptionKey)}</Text>

              <View style={styles.reqList}>
                {blueprint.requirements.map((req) => {
                  const matching = businesses.filter(
                    (b) => !b.mergerId && b.sectorId === req.sectorId && b.level >= req.minLevel,
                  );
                  const met = matching.length >= req.count;
                  const cat = BUSINESS_CATEGORIES.find((c) => c.sectorId === req.sectorId);

                  return (
                    <View key={`${blueprint.id}-${req.sectorId}`} style={styles.reqRow}>
                      <SectorBadgeIcon sectorId={req.sectorId} size={16} />
                      <View style={styles.reqMeta}>
                        <Text style={styles.reqName}>{cat ? t(cat.nameKey) : req.sectorId}</Text>
                        <Text style={styles.reqCount}>
                          {Math.min(matching.length, req.count)}/{req.count} (Lv. {req.minLevel}+)
                        </Text>
                      </View>
                      {met ? (
                        <CheckSquare size={20} color={colors.emeraldDark} />
                      ) : (
                        <Square size={20} color={colors.textMuted} />
                      )}
                    </View>
                  );
                })}
              </View>

              <View style={styles.footerRow}>
                <View style={styles.footerCol}>
                  <Text style={styles.footerLabel}>{t('businesses.mergers.investment')}</Text>
                  <Text
                    style={styles.footerValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {formatMoney(blueprint.openingInvestment, i18n.language, { compact: true })}
                  </Text>
                </View>
                <View style={styles.footerCol}>
                  <Text style={styles.footerLabel}>{t('businesses.mergers.potentialIncome')}</Text>
                  <Text
                    style={[styles.footerValue, styles.emeraldText]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    +{formatMoney(blueprint.potentialHourlyIncome, i18n.language, { compact: true })}
                    {t('common.perHour')}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() => handleMerge(blueprint.id, blueprint.defaultMergedNameKey)}
                disabled={!canMerge}
                style={({ pressed }) => [
                  styles.mergeBtn,
                  !canMerge && styles.mergeBtnDisabled,
                  pressed && canMerge && styles.pressed,
                ]}
              >
                <Text
                  style={styles.mergeBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {allRequirementsMet
                    ? t('businesses.mergers.mergeBtn', {
                        cost: formatMoney(blueprint.openingInvestment, i18n.language, {
                          compact: true,
                        }),
                      })
                    : t('businesses.mergers.requirementsPending')}
                </Text>
              </Pressable>
            </View>
          );
        })}
        </View>
      </ScreenContainer>

      <StickyBalanceFooter balance={balance} />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: colors.background,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
  },
  list: {
    gap: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  cardDesc: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  reqList: {
    gap: spacing.sm,
  },
  reqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  reqMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  reqName: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  reqCount: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerCol: {
    flex: 1,
    minWidth: 0,
  },
  footerLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  footerValue: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  emeraldText: {
    color: colors.emeraldDark,
  },
  mergeBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  mergeBtnDisabled: {
    backgroundColor: colors.borderAccent,
    opacity: 0.7,
  },
  mergeBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    width: '100%',
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
});
