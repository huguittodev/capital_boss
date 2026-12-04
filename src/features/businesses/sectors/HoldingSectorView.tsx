import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { MERGER_BLUEPRINTS } from '@/config/businesses';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

export function HoldingSectorView({
  business,
  accentColor,
  upgradeCost,
  expectedGrowth,
  canUpgrade,
  showPositiveGrowth,
  onUpgrade,
}: SectorDetailViewProps) {
  const { t } = useTranslation();

  const blueprint = MERGER_BLUEPRINTS.find((m) => m.id === business.mergerId);
  const stage = business.mergerStage ?? 1;
  const maxStage = blueprint?.stageMultipliers.length ?? 4;
  const multiplier = blueprint?.stageMultipliers[stage - 1] ?? '1.00';

  return (
    <>
      <PrimaryExpansionCard
        sectorId={business.sectorId}
        accentColor={accentColor}
        actionTitle={t('businesses.detail.advanceStage', { cost: '' }).split(' • ')[0]!}
        upgradeCost={upgradeCost}
        expectedGrowth={expectedGrowth}
        canUpgrade={canUpgrade}
        showPositiveGrowth={showPositiveGrowth}
        onUpgrade={onUpgrade}
      />

      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>{t('businesses.detail.conglomerateTitle')}</Text>
        <Text style={styles.mutedText}>
          {t('businesses.detail.conglomerateStage', { stage, max: maxStage, multiplier })}
        </Text>
        <View style={styles.stageBarsRow}>
          {Array.from({ length: maxStage }).map((_, idx) => (
            <View
              key={`stage-${idx + 1}`}
              style={[styles.stageBarSegment, idx < stage && styles.stageBarSegmentFilled]}
            />
          ))}
        </View>
      </View>
    </>
  );
}
