import { TrendingUp } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import type { MoneyString, SectorId } from '@/engine';
import { colors } from '@/theme';
import { formatMoney } from '@/utils/format';

import { businessDetailStyles as styles } from './businessDetailStyles';
import { renderHeroSectorGlyph } from './SectorGlyph';

interface PrimaryExpansionCardProps {
  readonly sectorId: SectorId;
  readonly accentColor: string;
  readonly actionTitle: string;
  readonly upgradeCost: MoneyString | null;
  readonly expectedGrowth: MoneyString | null;
  readonly canUpgrade: boolean;
  readonly showPositiveGrowth: boolean;
  readonly onUpgrade: () => void;
}

export function PrimaryExpansionCard({
  sectorId,
  accentColor,
  actionTitle,
  upgradeCost,
  expectedGrowth,
  canUpgrade,
  showPositiveGrowth,
  onUpgrade,
}: PrimaryExpansionCardProps) {
  const { t, i18n } = useTranslation();

  return (
    <View style={styles.elevatedCard}>
      <View style={styles.expansionHeader}>
        <View style={[styles.expansionIconBox, { backgroundColor: `${accentColor}1A` }]}>
          {renderHeroSectorGlyph(sectorId, 18, accentColor)}
        </View>
        <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
          {actionTitle}
        </Text>
      </View>

      {upgradeCost === null ? (
        <Text style={styles.mutedText}>{t('common.maxLevel')}</Text>
      ) : (
        <>
          <View style={styles.expansionMetricBlock}>
            <Text
              style={styles.expansionAmount}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.68}
            >
              {formatMoney(upgradeCost, i18n.language, { compact: false })}
            </Text>
            <Text style={styles.expansionLabel}>{t('businesses.detail.requiredInvestment')}</Text>
          </View>

          {showPositiveGrowth && expectedGrowth ? (
            <View style={styles.expansionMetricBlock}>
              <View style={styles.growthRow}>
                <TrendingUp size={15} color={colors.successAccent} />
                <Text
                  style={styles.growthAmount}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {formatMoney(expectedGrowth, i18n.language, { compact: false })}
                  {t('common.perHour')}
                </Text>
              </View>
              <Text style={styles.expansionLabel}>
                {t('businesses.detail.expectedProfitGrowth')}
              </Text>
            </View>
          ) : null}
        </>
      )}

      <Pressable
        onPress={onUpgrade}
        disabled={!canUpgrade}
        style={[
          styles.primaryBtn,
          canUpgrade ? { backgroundColor: colors.primary } : styles.disabledBtn,
        ]}
      >
        <Text
          style={styles.primaryBtnText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
        >
          {upgradeCost === null ? t('common.maxLevel') : actionTitle}
        </Text>
      </Pressable>
    </View>
  );
}
