import { useRouter } from 'expo-router';
import { Check, ChevronDown, ChevronUp, Info, Sparkles } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  BUSINESS_CATEGORIES,
  MERGER_BLUEPRINTS,
  type MergerBlueprint,
} from '@/config/businesses';
import { gteMoney } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { SectorBadgeIcon, StickyBalanceFooter } from './BusinessesScreen';

export function MergersScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const businesses = useGameStore((s) => s.gameState.businesses);
  const executeBusinessMerger = useGameStore((s) => s.executeBusinessMerger);

  const [expandedIds, setExpandedIds] = useState<Readonly<Record<string, boolean>>>({});
  const [selectedBlueprint, setSelectedBlueprint] = useState<MergerBlueprint | null>(null);
  const [customName, setCustomName] = useState('');

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openMergeModal = (bp: MergerBlueprint) => {
    setSelectedBlueprint(bp);
    setCustomName(t(bp.defaultMergedNameKey));
  };

  const handleConfirmMerge = () => {
    if (!selectedBlueprint) return;
    const ok = executeBusinessMerger(selectedBlueprint.id, customName);
    if (ok) {
      setSelectedBlueprint(null);
      router.replace('/businesses');
    }
  };

  const resolveCategoryName = (sectorId: string) => {
    const cat = BUSINESS_CATEGORIES.find((c) => c.sectorId === sectorId);
    return cat ? t(cat.nameKey) : sectorId;
  };

  return (
    <View style={styles.screenRoot}>
      <ScreenContainer>
        <PageHeader title={t('businesses.mergers.title')} />

        <View style={styles.list}>
          {MERGER_BLUEPRINTS.map((bp) => {
            const expanded = Boolean(expandedIds[bp.id]);
            const canAfford = gteMoney(balance, bp.openingInvestment);

            let allReqsMet = true;
            const reqRows = bp.requirements.map((req) => {
              const allSectorOwned = businesses.filter(
                (b) => !b.mergerId && b.sectorId === req.sectorId,
              );
              const qualifiedCount = allSectorOwned.filter((b) => b.level >= req.minLevel).length;
              const bestLevel = allSectorOwned.reduce((max, b) => Math.max(max, b.level), 0);
              const met = qualifiedCount >= req.count;
              if (!met) {
                allReqsMet = false;
              }

              const ratio =
                req.count > 1
                  ? Math.min(1, qualifiedCount / req.count)
                  : Math.min(1, bestLevel / req.minLevel);

              return {
                key: `${bp.id}-${req.sectorId}`,
                req,
                qualifiedCount,
                bestLevel,
                met,
                ratio,
              };
            });

            const readyToMerge = allReqsMet && canAfford;

            return (
              <View key={bp.id} style={styles.card}>
                <View style={styles.cardInner}>
                  {/* Header: Sector Badge + Bold Title */}
                  <View style={styles.cardHeader}>
                    <SectorBadgeIcon sectorId={bp.resultSectorId} size={24} />
                    <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
                      {t(bp.nameKey)}
                    </Text>
                  </View>

                  {/* Requirement Rows with Progress Bars & Checkboxes */}
                  <View style={styles.reqsList}>
                    {reqRows.map(({ key, req, qualifiedCount, bestLevel, met, ratio }) => (
                      <View key={key} style={styles.reqRow}>
                        <SectorBadgeIcon sectorId={req.sectorId} size={16} />
                        <View style={styles.reqBody}>
                          <Text style={styles.reqName} numberOfLines={1}>
                            {resolveCategoryName(req.sectorId)}
                          </Text>
                          <View style={styles.reqMetaRow}>
                            <Text style={styles.reqMetaLabel}>
                              {req.count > 1
                                ? t('businesses.mergers.reqProgressCount', {
                                    current: Math.min(qualifiedCount, req.count),
                                    target: req.count,
                                    level: req.minLevel,
                                  })
                                : t('businesses.mergers.reqProgressStage', {
                                    current: Math.min(bestLevel, req.minLevel),
                                    target: req.minLevel,
                                  })}
                            </Text>
                          </View>
                          <View style={styles.progressTrack}>
                            <View
                              style={[
                                styles.progressFill,
                                {
                                  width: `${Math.round(ratio * 100)}%`,
                                  backgroundColor: met ? colors.emerald : colors.primary,
                                },
                              ]}
                            />
                          </View>
                        </View>
                        <View style={[styles.checkbox, met && styles.checkboxChecked]}>
                          {met ? <Check size={14} color="#FFFFFF" strokeWidth={3} /> : null}
                        </View>
                      </View>
                    ))}
                  </View>

                  <View style={styles.divider} />

                  {/* Opening Investment Row + Checkbox */}
                  <View style={styles.investmentRow}>
                    <View style={styles.flexTitle}>
                      <Text style={styles.investLabel}>{t('businesses.mergers.investment')}</Text>
                      <Text
                        style={styles.investAmount}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {formatMoney(bp.openingInvestment, i18n.language, { compact: false })}
                      </Text>
                    </View>
                    <View style={[styles.checkbox, canAfford && styles.checkboxChecked]}>
                      {canAfford ? <Check size={14} color="#FFFFFF" strokeWidth={3} /> : null}
                    </View>
                  </View>

                  {/* Merge CTA shown cleanly when ready */}
                  {readyToMerge ? (
                    <Pressable
                      onPress={() => openMergeModal(bp)}
                      style={({ pressed }) => [
                        styles.mergeBtn,
                        { backgroundColor: bp.accentColor },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Sparkles size={16} color="#FFFFFF" />
                      <Text style={styles.mergeBtnText}>
                        {t('businesses.mergers.mergeBtn', {
                          cost: formatMoney(bp.openingInvestment, i18n.language, { compact: true }),
                        })}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                {/* Collapsible Potential Effect Panel (matches reference Screenshots 2 & 3) */}
                {expanded ? (
                  <View style={styles.expandedPanel}>
                    <Text style={styles.expandedHeading}>
                      {t('businesses.mergers.potentialEffectTitle')}
                    </Text>
                    <View style={styles.expandedIncomeRow}>
                      <Text style={styles.expandedTriangle}>▲</Text>
                      <Text
                        style={styles.expandedIncomeVal}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {formatMoney(bp.potentialHourlyIncome, i18n.language, { compact: false })}
                      </Text>
                    </View>
                    <Text style={styles.expandedSub}>
                      {t('businesses.mergers.incomePerHour')}
                    </Text>
                    <Text style={styles.expandedPerk}>{t(bp.uniquePerkKey)}</Text>
                  </View>
                ) : null}

                <Pressable
                  onPress={() => toggleExpand(bp.id)}
                  style={({ pressed }) => [styles.potentialBar, pressed && styles.pressed]}
                >
                  <View style={styles.potentialBarLeft}>
                    <Info size={16} color={colors.primaryAccent} />
                    <Text style={styles.potentialBarText} numberOfLines={2}>
                      {t('businesses.mergers.potentialEffectBtn')}
                    </Text>
                  </View>
                  {expanded ? (
                    <ChevronUp size={16} color={colors.primaryAccent} />
                  ) : (
                    <ChevronDown size={16} color={colors.primaryAccent} />
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>
      </ScreenContainer>

      <StickyBalanceFooter balance={balance} />

      {/* Simple Name & Confirm Modal */}
      <Modal
        visible={selectedBlueprint !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedBlueprint(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalCard}>
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalScrollContent}
            >
              <Text style={styles.modalTitle}>{t('businesses.mergers.launchModalTitle')}</Text>
              <Text style={styles.modalDesc}>
                {selectedBlueprint ? t(selectedBlueprint.descriptionKey) : ''}
              </Text>

              <TextInput
                value={customName}
                onChangeText={setCustomName}
                placeholder={t('businesses.namePlaceholder')}
                placeholderTextColor={colors.textMuted}
                maxLength={32}
                style={styles.textInput}
              />

              <View style={styles.modalActions}>
                <Pressable onPress={() => setSelectedBlueprint(null)} style={styles.cancelBtn}>
                  <Text style={styles.cancelBtnText}>{t('common.cancel')}</Text>
                </Pressable>
                <Pressable
                  onPress={handleConfirmMerge}
                  style={[
                    styles.confirmBtn,
                    selectedBlueprint ? { backgroundColor: selectedBlueprint.accentColor } : null,
                  ]}
                >
                  <Text style={styles.confirmBtnText}>
                    {t('businesses.mergers.launchConfirmBtn')}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: colors.background,
  },
  list: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardInner: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  flexTitle: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  reqsList: {
    gap: spacing.md,
  },
  reqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  reqBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  reqName: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
  },
  reqMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reqMetaLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 6,
    borderRadius: radii.full,
    backgroundColor: colors.surfaceInteractive,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.full,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  checkboxChecked: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  investmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  investLabel: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.semibold,
  },
  investAmount: {
    ...typography.h2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  mergeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
  },
  mergeBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
  expandedPanel: {
    backgroundColor: colors.surfaceElevated,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  expandedHeading: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
  },
  expandedIncomeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  expandedTriangle: {
    color: colors.successAccent,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  expandedIncomeVal: {
    ...typography.h1,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  expandedSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  expandedPerk: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    textAlign: 'center',
    marginTop: 4,
  },
  potentialBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: colors.primarySubtle,
    borderTopWidth: 1,
    borderTopColor: colors.primaryBorder,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 42,
  },
  potentialBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  potentialBarText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
    flexShrink: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    maxHeight: '88%',
    backgroundColor: colors.glassElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.xxl,
    overflow: 'hidden',
  },
  modalScrollContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  modalTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  modalDesc: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  textInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    ...typography.body,
    color: colors.textPrimary,
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 46,
    justifyContent: 'center',
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelBtnText: {
    ...typography.body,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  confirmBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
  pressed: {
    opacity: 0.85,
  },
});
