import { CheckCircle2, MapPin } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { StableImage } from '@/components/StableImage';
import { findRealEstateSpec } from '@/config/markets';
import type { MoneyString } from '@/engine';
import { borderWidths, colors, fontFamilies, radii, shadows, spacing, typography } from '@/theme';
import { formatMoney, formatRealEstateRentRange } from '@/utils/format';

import { getPropertyPhoto } from '../propertyPhotos';

export interface PropertyAcquiredModalData {
  readonly propertyId: string;
  readonly actualHourlyRent: MoneyString;
  readonly estimatedMinRent: MoneyString;
  readonly estimatedMaxRent: MoneyString;
  readonly totalHourlyRentAfter: MoneyString;
}

export function PropertyAcquiredModal({
  data,
  onClose,
}: {
  readonly data: PropertyAcquiredModalData | null;
  readonly onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  if (!data) return null;

  const spec = findRealEstateSpec(data.propertyId);
  if (!spec) return null;

  const propertyName = t(spec.nameKey);
  const actualRentText = formatMoney(data.actualHourlyRent, i18n.language, { compact: true });
  const totalRentText = formatMoney(data.totalHourlyRentAfter, i18n.language, { compact: true });
  const estimateRange = formatRealEstateRentRange(
    data.estimatedMinRent,
    data.estimatedMaxRent,
    i18n.language,
  );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.headerBadge}>
              <CheckCircle2 size={16} color={colors.successAccent} />
              <Text style={styles.headerBadgeText}>{t('investing.realEstate.acquired.title')}</Text>
            </View>

            <View style={styles.photoRow}>
              <StableImage source={getPropertyPhoto(spec.id)} style={styles.photo} />
              <View style={styles.identityCol}>
                <Text style={styles.propName}>{propertyName}</Text>
                <View style={styles.locationRow}>
                  <MapPin size={13} color={colors.primaryAccent} />
                  <Text style={styles.locationText}>{t(spec.cityKey)}</Text>
                </View>
              </View>
            </View>

            <View style={styles.rentCard}>
              <Text style={styles.rentLabel}>{t('investing.realEstate.acquired.actualRentLabel')}</Text>
              <Text
                style={styles.rentValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {t('investing.realEstate.acquired.actualRentValue', { amount: actualRentText })}
              </Text>
              <Text style={styles.estimateNote}>
                {t('investing.realEstate.acquired.estimateNote', { range: estimateRange.rangeText })}
              </Text>
            </View>

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>{t('investing.realEstate.acquired.totalRentLabel')}</Text>
              <Text style={styles.totalValue}>
                {t('investing.realEstate.acquired.totalRentValue', { amount: totalRentText })}
              </Text>
            </View>

            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('investing.realEstate.acquired.continueCta')}
              style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.primaryBtnText} maxFontSizeMultiplier={1.35}>
                {t('investing.realEstate.acquired.continueCta')}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '88%',
    backgroundColor: colors.surfaceElevated,
    borderWidth: borderWidths.hairline,
    borderColor: colors.borderStrong,
    borderRadius: radii.xl,
    overflow: 'hidden',
    ...shadows.elevated,
  },
  scrollContent: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  headerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing.xs,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  headerBadgeText: {
    ...typography.caption,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  photo: {
    width: 72,
    height: 72,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    flexShrink: 0,
  },
  identityCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  propName: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  rentCard: {
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 4,
  },
  rentLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  rentValue: {
    ...typography.h1,
    fontSize: 28,
    color: colors.successAccent,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  estimateNote: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  totalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    borderTopWidth: borderWidths.hairline,
    borderTopColor: colors.borderSubtle,
  },
  totalLabel: {
    ...typography.body,
    color: colors.textSecondary,
  },
  totalValue: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  primaryBtn: {
    width: '100%',
    minHeight: 46,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 13,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  primaryBtnText: {
    ...typography.bodyMedium,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
});
