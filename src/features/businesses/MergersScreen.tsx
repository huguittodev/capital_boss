import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeftRight,
  CheckCircle2,
  ChevronRight,
  Crown,
  Link2,
  Plus,
  Sparkles,
  Unlink,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { LiveStickyBalanceFooter } from '@/components/LiveBalance';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  ECOSYSTEM_LINK_BLUEPRINTS,
  NON_DESTRUCTIVE_HOLDING_BLUEPRINTS,
  findNonDestructiveHoldingBlueprint,
} from '@/config/holdings';
import {
  findHoldingForBusiness,
  getHoldingConsolidatedSummary,
  gteMoney,
  isBusinessCompatibleWithHolding,
  isNegative,
  type HoldingFocusId,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { SectorBadgeIcon } from './BusinessesScreen';

type HubTab = 'holdings' | 'ecosystem';

export function MergersScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const router = useRouter();
  const { t, i18n } = useTranslation();

  const gameState = useGameStore((s) => s.gameState);
  const createHolding = useGameStore((s) => s.createHolding);
  const establishEcosystemLink = useGameStore((s) => s.establishEcosystemLink);
  const removeEcosystemLink = useGameStore((s) => s.removeEcosystemLink);

  const [activeTab, setActiveTab] = useState<HubTab>(
    tab === 'ecosystem' ? 'ecosystem' : 'holdings',
  );

  // Create Holding Modal State
  const [createVisible, setCreateVisible] = useState(false);
  const [selectedBlueprintId, setSelectedBlueprintId] =
    useState<HoldingFocusId>('entertainment_group');
  const [customHoldingName, setCustomHoldingName] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<readonly string[]>([]);

  // Per-blueprint business pickers for Ecosystem Links when player owns multiple businesses in a sector
  const [selectedSources, setSelectedSources] = useState<Record<string, string>>({});
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});

  const selectedBlueprint = useMemo(
    () =>
      findNonDestructiveHoldingBlueprint(selectedBlueprintId) ??
      NON_DESTRUCTIVE_HOLDING_BLUEPRINTS[0]!,
    [selectedBlueprintId],
  );

  const legacyHoldings = useMemo(
    () => gameState.businesses.filter((b) => Boolean(b.mergerId)),
    [gameState.businesses],
  );

  const openCreateModal = () => {
    const initialBp = NON_DESTRUCTIVE_HOLDING_BLUEPRINTS[0]!;
    setSelectedBlueprintId(initialBp.id);
    setCustomHoldingName(t(initialBp.defaultNameKey));
    setSelectedMemberIds([]);
    setCreateVisible(true);
  };

  const handleSelectBlueprint = (blueprintId: HoldingFocusId) => {
    const bp = findNonDestructiveHoldingBlueprint(blueprintId);
    setSelectedBlueprintId(blueprintId);
    setSelectedMemberIds([]);
    if (bp) {
      setCustomHoldingName(t(bp.defaultNameKey));
    }
  };

  const toggleMember = (businessId: string, maxMembers: number) => {
    setSelectedMemberIds((prev) => {
      if (prev.includes(businessId)) {
        return prev.filter((id) => id !== businessId);
      }
      if (prev.length >= maxMembers) {
        return prev;
      }
      return [...prev, businessId];
    });
  };

  const handleConfirmCreateHolding = () => {
    const ok = createHolding(selectedBlueprintId, customHoldingName, selectedMemberIds);
    if (ok) {
      setCreateVisible(false);
    }
  };

  const minMembers = selectedBlueprint.minMembers;
  const maxMembers = selectedBlueprint.tiers[0]?.maxMembers ?? 4;
  const canCreateSelectedHolding =
    selectedMemberIds.length >= minMembers &&
    selectedMemberIds.length <= maxMembers &&
    gteMoney(gameState.profile.balance, selectedBlueprint.creationCost);

  return (
    <View style={styles.screenRoot}>
      <ScreenContainer>
        <PageHeader title={t('businesses.holdings.title')} />
        <Text style={styles.subtitle}>{t('businesses.holdings.subtitle')}</Text>

        {/* 2-Tab Switcher */}
        <View style={styles.tabsRow}>
          <Pressable
            onPress={() => setActiveTab('holdings')}
            style={[styles.tabPill, activeTab === 'holdings' && styles.tabPillActive]}
          >
            <Text
              style={[styles.tabText, activeTab === 'holdings' && styles.tabTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {t('businesses.holdings.tabHoldings')} ({gameState.holdings.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveTab('ecosystem')}
            style={[styles.tabPill, activeTab === 'ecosystem' && styles.tabPillActive]}
          >
            <Text
              style={[styles.tabText, activeTab === 'ecosystem' && styles.tabTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {t('businesses.holdings.tabEcosystem')} ({gameState.ecosystemLinks.length})
            </Text>
          </Pressable>
        </View>

        {activeTab === 'holdings' ? (
          <View style={styles.sectionList}>
            <View style={styles.infoNote}>
              <Crown size={16} color={colors.primary} />
              <Text style={styles.infoNoteText}>{t('businesses.holdings.noSlotCostNote')}</Text>
            </View>

            <Pressable
              onPress={openCreateModal}
              style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
            >
              <Plus size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>{t('businesses.holdings.createBtn')}</Text>
            </Pressable>

            {gameState.holdings.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>{t('businesses.holdings.emptyHoldings')}</Text>
              </View>
            ) : (
              gameState.holdings.map((holding) => {
                const summary = getHoldingConsolidatedSummary(
                  holding,
                  gameState,
                  gameState.lastTickAtMs,
                );
                if (!summary) return null;
                const neg = isNegative(summary.consolidatedHourlyNetProfit);

                return (
                  <Pressable
                    key={holding.id}
                    onPress={() => router.push(`/business/holding/${holding.id}`)}
                    style={({ pressed }) => [styles.holdingCard, pressed && styles.pressed]}
                  >
                    <View style={styles.cardTop}>
                      <View
                        style={[
                          styles.holdingIconCircle,
                          { backgroundColor: summary.blueprint.accentColor },
                        ]}
                      >
                        <Crown size={20} color="#FFFFFF" />
                      </View>
                      <View style={styles.cardMeta}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {holding.name}
                        </Text>
                        <Text style={styles.cardSub}>
                          {t(summary.blueprint.nameKey)} •{' '}
                          {t('businesses.holdings.membersCount', {
                            count: summary.memberBusinesses.length,
                          })}
                        </Text>
                      </View>
                      <ChevronRight size={20} color={colors.textMuted} />
                    </View>

                    <View style={styles.holdingMetricsStrip}>
                      <View style={styles.metricCell}>
                        <Text style={styles.metricLabel}>
                          {t('businesses.holdings.consolidatedNetLabel')}
                        </Text>
                        <Text
                          style={[
                            styles.metricValue,
                            neg ? styles.dangerText : styles.emeraldText,
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.75}
                        >
                          {formatMoney(summary.consolidatedHourlyNetProfit, i18n.language, {
                            compact: true,
                          })}
                          {t('common.perHour')}
                        </Text>
                      </View>
                      <View style={styles.metricCell}>
                        <Text style={styles.metricLabel}>
                          {t('businesses.holdings.consolidatedValLabel')}
                        </Text>
                        <Text
                          style={styles.metricValue}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.75}
                        >
                          {formatMoney(summary.consolidatedValuation, i18n.language, {
                            compact: true,
                          })}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.perkFooter}>
                      <Sparkles size={14} color={colors.emeraldDark} />
                      <Text style={styles.perkFooterText}>
                        {t('businesses.holdings.tierLabel', {
                          tier: summary.currentTierSpec.tier,
                          max: summary.blueprint.tiers.length,
                        })}{' '}
                        • +
                        {formatMoney(summary.perkHourlyBonusSavings, i18n.language, {
                          compact: true,
                        })}
                        {t('common.perHour')}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            )}

            {legacyHoldings.length > 0 ? (
              <View style={styles.legacyBox}>
                <Text style={styles.legacyTitle}>
                  {t('businesses.holdings.legacySectionTitle')}
                </Text>
                <Text style={styles.mutedText}>
                  {t('businesses.holdings.legacySectionHint')}
                </Text>
                {legacyHoldings.map((legacy) => (
                  <Pressable
                    key={legacy.id}
                    onPress={() => router.push(`/business/${legacy.id}`)}
                    style={styles.legacyRow}
                  >
                    <SectorBadgeIcon sectorId={legacy.sectorId} size={16} />
                    <Text style={styles.legacyRowName} numberOfLines={1}>
                      {legacy.name}
                    </Text>
                    <ChevronRight size={16} color={colors.textMuted} />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.sectionList}>
            <Text style={styles.mutedText}>{t('businesses.ecosystem.subtitle')}</Text>

            {ECOSYSTEM_LINK_BLUEPRINTS.map((bp) => {
              const activeLink = gameState.ecosystemLinks.find((l) => l.blueprintId === bp.id);

              const sourceCandidates = gameState.businesses.filter(
                (b) => !b.mergerId && b.sectorId === bp.sourceSector && b.level >= bp.sourceMinLevel,
              );
              const targetCandidates = gameState.businesses.filter(
                (b) => !b.mergerId && b.sectorId === bp.targetSector && b.level >= bp.targetMinLevel,
              );

              const pickedSourceId =
                selectedSources[bp.id] && sourceCandidates.some((b) => b.id === selectedSources[bp.id])
                  ? selectedSources[bp.id]!
                  : sourceCandidates[0]?.id;
              const pickedTargetId =
                selectedTargets[bp.id] && targetCandidates.some((b) => b.id === selectedTargets[bp.id])
                  ? selectedTargets[bp.id]!
                  : targetCandidates[0]?.id;

              const sourceMet = sourceCandidates.length > 0;
              const targetMet = targetCandidates.length > 0;
              const canActivate =
                !activeLink &&
                sourceMet &&
                targetMet &&
                pickedSourceId !== undefined &&
                pickedTargetId !== undefined &&
                gteMoney(gameState.profile.balance, bp.activationCost);

              const linkedSource = activeLink
                ? gameState.businesses.find((b) => b.id === activeLink.sourceBusinessId)
                : undefined;
              const linkedTarget = activeLink
                ? gameState.businesses.find((b) => b.id === activeLink.targetBusinessId)
                : undefined;

              return (
                <View key={bp.id} style={styles.ecoCard}>
                  <View style={styles.ecoHeader}>
                    <View style={styles.ecoPairIcons}>
                      <SectorBadgeIcon sectorId={bp.sourceSector} size={16} />
                      <ArrowLeftRight size={15} color={colors.textMuted} />
                      <SectorBadgeIcon sectorId={bp.targetSector} size={16} />
                    </View>
                    <View style={styles.cardMeta}>
                      <Text style={styles.cardTitle}>{t(bp.nameKey)}</Text>
                      <Text style={styles.mutedText}>{t(bp.descriptionKey)}</Text>
                    </View>
                  </View>

                  <View style={styles.reqChipsRow}>
                    <View style={[styles.reqChip, sourceMet ? styles.reqChipOk : styles.reqChipMiss]}>
                      <Text style={sourceMet ? styles.reqChipOkText : styles.reqChipMissText}>
                        {sourceMet ? '✓ ' : ''}
                        {t('businesses.ecosystem.reqNeed', {
                          sector: t(`businesses.sectors.${bp.sourceSector}.name`),
                          level: bp.sourceMinLevel,
                        })}
                      </Text>
                    </View>
                    <View style={[styles.reqChip, targetMet ? styles.reqChipOk : styles.reqChipMiss]}>
                      <Text style={targetMet ? styles.reqChipOkText : styles.reqChipMissText}>
                        {targetMet ? '✓ ' : ''}
                        {t('businesses.ecosystem.reqNeed', {
                          sector: t(`businesses.sectors.${bp.targetSector}.name`),
                          level: bp.targetMinLevel,
                        })}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.effectsBox}>
                    {bp.effectsSummary.map((line) => (
                      <Text key={`${bp.id}-${line.summaryKey}`} style={styles.effectBullet}>
                        • {t(line.summaryKey)}
                      </Text>
                    ))}
                  </View>

                  {activeLink ? (
                    <View style={styles.activeLinkRow}>
                      <View style={styles.activeLinkBadge}>
                        <CheckCircle2 size={15} color={colors.emeraldDark} />
                        <Text style={styles.activeLinkText}>
                          {linkedSource && linkedTarget
                            ? t('businesses.ecosystem.linkedPairText', {
                                source: linkedSource.name,
                                target: linkedTarget.name,
                              })
                            : t('businesses.ecosystem.activeBadge')}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => removeEcosystemLink(activeLink.id)}
                        style={({ pressed }) => [styles.severBtn, pressed && styles.pressed]}
                      >
                        <Unlink size={14} color={colors.danger} />
                        <Text style={styles.severBtnText}>{t('businesses.ecosystem.severBtn')}</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <>
                      {sourceCandidates.length > 1 ? (
                        <View style={styles.pickerGroup}>
                          <Text style={styles.pickerLabel}>
                            {t('businesses.ecosystem.selectSourceLabel', {
                              sector: t(`businesses.sectors.${bp.sourceSector}.name`),
                            })}
                          </Text>
                          <View style={styles.pickerRow}>
                            {sourceCandidates.map((cand) => (
                              <Pressable
                                key={cand.id}
                                onPress={() =>
                                  setSelectedSources((prev) => ({ ...prev, [bp.id]: cand.id }))
                                }
                                style={[
                                  styles.pickerChip,
                                  pickedSourceId === cand.id && styles.pickerChipActive,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.pickerChipText,
                                    pickedSourceId === cand.id && styles.pickerChipTextActive,
                                  ]}
                                >
                                  {cand.name}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      ) : null}

                      {targetCandidates.length > 1 ? (
                        <View style={styles.pickerGroup}>
                          <Text style={styles.pickerLabel}>
                            {t('businesses.ecosystem.selectTargetLabel', {
                              sector: t(`businesses.sectors.${bp.targetSector}.name`),
                            })}
                          </Text>
                          <View style={styles.pickerRow}>
                            {targetCandidates.map((cand) => (
                              <Pressable
                                key={cand.id}
                                onPress={() =>
                                  setSelectedTargets((prev) => ({ ...prev, [bp.id]: cand.id }))
                                }
                                style={[
                                  styles.pickerChip,
                                  pickedTargetId === cand.id && styles.pickerChipActive,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.pickerChipText,
                                    pickedTargetId === cand.id && styles.pickerChipTextActive,
                                  ]}
                                >
                                  {cand.name}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      ) : null}

                      <Pressable
                        onPress={() => {
                          if (pickedSourceId && pickedTargetId) {
                            establishEcosystemLink(bp.id, pickedSourceId, pickedTargetId);
                          }
                        }}
                        disabled={!canActivate}
                        style={({ pressed }) => [
                          styles.linkBtn,
                          !canActivate && styles.disabledBtn,
                          pressed && canActivate && styles.pressed,
                        ]}
                      >
                        <Link2 size={16} color="#FFFFFF" />
                        <Text style={styles.linkBtnText}>
                          {t('businesses.ecosystem.establishBtn', {
                            cost: formatMoney(bp.activationCost, i18n.language, { compact: true }),
                          })}
                        </Text>
                      </Pressable>
                    </>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScreenContainer>

      <LiveStickyBalanceFooter />

      {/* Incorporate New Holding Modal */}
      <Modal
        visible={createVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCreateVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('businesses.holdings.createModalTitle')}</Text>
              <Pressable onPress={() => setCreateVisible(false)} hitSlop={8}>
                <X size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalScrollContent}>
              <Text style={styles.fieldLabel}>{t('businesses.holdings.blueprintLabel')}</Text>
              <View style={styles.blueprintList}>
                {NON_DESTRUCTIVE_HOLDING_BLUEPRINTS.map((bp) => {
                  const selected = bp.id === selectedBlueprintId;
                  return (
                    <Pressable
                      key={bp.id}
                      onPress={() => handleSelectBlueprint(bp.id)}
                      style={[styles.blueprintCard, selected && styles.blueprintCardSelected]}
                    >
                      <View style={styles.blueprintTop}>
                        <Text style={styles.blueprintName}>{t(bp.nameKey)}</Text>
                        <Text style={styles.blueprintCost}>
                          {formatMoney(bp.creationCost, i18n.language, { compact: true })}
                        </Text>
                      </View>
                      <Text style={styles.mutedText}>{t(bp.descriptionKey)}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>{t('businesses.holdings.holdingNameLabel')}</Text>
              <TextInput
                value={customHoldingName}
                onChangeText={setCustomHoldingName}
                placeholder={t('businesses.holdings.holdingNamePlaceholder')}
                placeholderTextColor={colors.textMuted}
                maxLength={36}
                style={styles.textInput}
              />

              <Text style={styles.fieldLabel}>
                {t('businesses.holdings.selectMembersLabel', { min: minMembers, max: maxMembers })}
              </Text>

              {gameState.businesses
                .filter((b) => !b.mergerId)
                .map((biz) => {
                  const existingHolding = findHoldingForBusiness(gameState.holdings, biz.id);
                  const sectorOk =
                    selectedBlueprint.compatibleSectors.length === 0 ||
                    selectedBlueprint.compatibleSectors.includes(biz.sectorId);
                  const levelOk = biz.level >= selectedBlueprint.minMemberLevel;
                  const eligible =
                    existingHolding === null &&
                    isBusinessCompatibleWithHolding(biz, selectedBlueprint);
                  const isPicked = selectedMemberIds.includes(biz.id);

                  return (
                    <Pressable
                      key={biz.id}
                      onPress={() => eligible && toggleMember(biz.id, maxMembers)}
                      disabled={!eligible}
                      style={[
                        styles.memberPickRow,
                        isPicked && styles.memberPickRowActive,
                        !eligible && styles.memberPickRowDisabled,
                      ]}
                    >
                      <SectorBadgeIcon sectorId={biz.sectorId} size={16} />
                      <View style={styles.cardMeta}>
                        <Text style={styles.memberPickName} numberOfLines={1}>
                          {biz.name}
                        </Text>
                        <Text style={styles.mutedText}>
                          {t(`businesses.sectors.${biz.sectorId}.name`)} •{' '}
                          {t('common.levelShort', { level: biz.level })}
                        </Text>
                      </View>
                      {existingHolding ? (
                        <Text style={styles.ineligibleTag}>
                          {t('businesses.holdings.alreadyInHoldingTag', {
                            name: existingHolding.name,
                          })}
                        </Text>
                      ) : !sectorOk ? (
                        <Text style={styles.ineligibleTag}>
                          {t('businesses.holdings.incompatibleTag')}
                        </Text>
                      ) : !levelOk ? (
                        <Text style={styles.ineligibleTag}>
                          {t('businesses.holdings.levelTooLowTag', {
                            min: selectedBlueprint.minMemberLevel,
                          })}
                        </Text>
                      ) : isPicked ? (
                        <CheckCircle2 size={20} color={colors.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}
            </ScrollView>

            <Pressable
              onPress={handleConfirmCreateHolding}
              disabled={!canCreateSelectedHolding}
              style={[styles.confirmBtn, !canCreateSelectedHolding && styles.disabledBtn]}
            >
              <Text
                style={styles.confirmBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t('businesses.holdings.createConfirmBtn', {
                  cost: formatMoney(selectedBlueprint.creationCost, i18n.language, {
                    compact: true,
                  }),
                })}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
    fontSize: 14,
  },
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: radii.lg,
    padding: 4,
    gap: 4,
  },
  tabPill: {
    flex: 1,
    minWidth: 0,
    borderRadius: radii.md,
    paddingVertical: 9,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabPillActive: {
    backgroundColor: '#FFFFFF',
  },
  tabText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
    width: '100%',
    textAlign: 'center',
  },
  tabTextActive: {
    color: colors.textPrimary,
  },
  sectionList: {
    gap: spacing.md,
  },
  infoNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  infoNoteText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '600',
    flex: 1,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radii.lg,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
  },
  primaryBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
  },
  emptyText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  holdingCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  holdingIconCircle: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cardTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  cardSub: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  holdingMetricsStrip: {
    flexDirection: 'row',
    gap: spacing.md,
    backgroundColor: colors.background,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  metricCell: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  metricLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  metricValue: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  perkFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  perkFooterText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
  },
  legacyBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  legacyTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  legacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  legacyRowName: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    minWidth: 0,
  },
  ecoCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  ecoHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  ecoPairIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 2,
  },
  reqChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  reqChip: {
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  reqChipOk: {
    backgroundColor: colors.emeraldSoft,
  },
  reqChipMiss: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reqChipOkText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
  },
  reqChipMissText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  effectsBox: {
    backgroundColor: colors.background,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  effectBullet: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  activeLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  activeLinkBadge: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
  },
  activeLinkText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
    flexShrink: 1,
  },
  severBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.dangerSoft,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    flexShrink: 0,
  },
  severBtnText: {
    ...typography.caption,
    color: colors.danger,
    fontWeight: '700',
  },
  pickerGroup: {
    gap: 4,
  },
  pickerLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  pickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  pickerChip: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  pickerChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pickerChipText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  pickerChipTextActive: {
    color: '#FFFFFF',
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
  },
  linkBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  disabledBtn: {
    backgroundColor: colors.borderAccent,
    opacity: 0.7,
  },
  emeraldText: {
    color: colors.emeraldDark,
  },
  dangerText: {
    color: colors.danger,
  },
  mutedText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: spacing.lg,
    maxHeight: '88%',
    gap: spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  modalScroll: {
    flexGrow: 0,
  },
  modalScrollContent: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  fieldLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  blueprintList: {
    gap: spacing.xs,
  },
  blueprintCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: 4,
  },
  blueprintCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  blueprintTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  blueprintName: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    flex: 1,
  },
  blueprintCost: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  textInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.textPrimary,
    ...typography.body,
  },
  memberPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  memberPickRowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  memberPickRowDisabled: {
    opacity: 0.55,
  },
  memberPickName: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  ineligibleTag: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: '600',
    flexShrink: 0,
  },
  confirmBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.lg,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  confirmBtnText: {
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
