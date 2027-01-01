import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Info,
  Network,
  Plus,
  Sparkles,
  Trash2,
} from '@/components/icons';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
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
import {
  ECOSYSTEM_LINK_BLUEPRINTS,
  NON_DESTRUCTIVE_HOLDING_BLUEPRINTS,
  type HoldingBlueprintSpec,
} from '@/config/holdings';
import {
  findHoldingForBusiness,
  getHoldingConsolidatedSummary,
  gteMoney,
  isBusinessCompatibleWithHolding,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';

import { SectorBadgeIcon, StickyBalanceFooter } from './BusinessesScreen';

type HubTab = 'mergers' | 'ecosystem' | 'holdings';
const HUB_TABS: readonly HubTab[] = ['mergers', 'ecosystem', 'holdings'];

export function MergersScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const initialTab: HubTab =
    params.tab === 'ecosystem' || params.tab === 'holdings' ? params.tab : 'mergers';

  const gameState = useGameStore((s) => s.gameState);
  const balance = gameState.profile.balance;
  const businesses = gameState.businesses;
  const holdings = gameState.holdings;
  const ecosystemLinks = gameState.ecosystemLinks;
  const executeBusinessMerger = useGameStore((s) => s.executeBusinessMerger);
  const establishEcosystemLink = useGameStore((s) => s.establishEcosystemLink);
  const removeEcosystemLink = useGameStore((s) => s.removeEcosystemLink);
  const createHolding = useGameStore((s) => s.createHolding);

  const [activeTab, setActiveTab] = useState<HubTab>(initialTab);
  const [expandedIds, setExpandedIds] = useState<Readonly<Record<string, boolean>>>({});
  const [selectedBlueprint, setSelectedBlueprint] = useState<MergerBlueprint | null>(null);
  const [customName, setCustomName] = useState('');

  // Ecosystem tab selection state (optional override when multiple qualifying businesses exist)
  const [selectedSourceByLink, setSelectedSourceByLink] = useState<Readonly<Record<string, string>>>({});
  const [selectedTargetByLink, setSelectedTargetByLink] = useState<Readonly<Record<string, string>>>({});

  // Non-destructive Holding creation modal
  const [holdingModalVisible, setHoldingModalVisible] = useState(false);
  const [selectedHoldingBp, setSelectedHoldingBp] = useState<HoldingBlueprintSpec>(
    NON_DESTRUCTIVE_HOLDING_BLUEPRINTS[0]!,
  );
  const [holdingNameDraft, setHoldingNameDraft] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<readonly string[]>([]);

  const validBusinessIds = useMemo(() => new Set(businesses.map((b) => b.id)), [businesses]);
  const activeValidLinksCount = useMemo(
    () =>
      ecosystemLinks.filter(
        (l) => validBusinessIds.has(l.sourceBusinessId) && validBusinessIds.has(l.targetBusinessId),
      ).length,
    [ecosystemLinks, validBusinessIds],
  );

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

  const resolveBusinessLabel = (bizId: string) => {
    const biz = businesses.find((b) => b.id === bizId);
    if (!biz) return bizId;
    if (biz.name === biz.sectorId) {
      const cat = BUSINESS_CATEGORIES.find((c) => c.sectorId === biz.sectorId);
      return cat ? t(cat.defaultBusinessNameKey) : biz.name;
    }
    return biz.name;
  };

  const handleSeverLink = (linkId: string, linkName: string) => {
    Alert.alert(
      t('businesses.ecosystem.severConfirmTitle'),
      t('businesses.ecosystem.severConfirmBody', { name: linkName }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('businesses.ecosystem.severBtn'),
          style: 'destructive',
          onPress: () => {
            removeEcosystemLink(linkId);
          },
        },
      ],
    );
  };

  const openCreateHoldingModal = () => {
    const defaultBp = NON_DESTRUCTIVE_HOLDING_BLUEPRINTS[0]!;
    setSelectedHoldingBp(defaultBp);
    setHoldingNameDraft(t(defaultBp.defaultNameKey));
    setSelectedMemberIds([]);
    setHoldingModalVisible(true);
  };

  const handleToggleHoldingMember = (bizId: string) => {
    const maxMembers = selectedHoldingBp.tiers[0]?.maxMembers ?? 4;
    setSelectedMemberIds((prev) => {
      if (prev.includes(bizId)) {
        return prev.filter((id) => id !== bizId);
      }
      if (prev.length >= maxMembers) {
        return prev;
      }
      return [...prev, bizId];
    });
  };

  const handleConfirmCreateHolding = () => {
    const ok = createHolding(selectedHoldingBp.id, holdingNameDraft, selectedMemberIds);
    if (ok) {
      setHoldingModalVisible(false);
      setSelectedMemberIds([]);
    }
  };

  return (
    <View style={styles.screenRoot}>
      <ScreenContainer>
        <PageHeader title={t('businesses.mergers.title')} />

        {/* 3-Tab Corporate Hub Selector */}
        <View style={styles.hubTabBar}>
          {HUB_TABS.map((tabId) => {
            const active = activeTab === tabId;
            const label =
              tabId === 'mergers'
                ? t('businesses.ecosystem.mergersTabLabel')
                : tabId === 'ecosystem'
                  ? `${t('businesses.ecosystem.tabLabel')} (${activeValidLinksCount})`
                  : `${t('businesses.ecosystem.holdingsTabLabel')} (${holdings.length})`;
            return (
              <Pressable
                key={tabId}
                onPress={() => setActiveTab(tabId)}
                style={[styles.hubTabPill, active && styles.hubTabPillActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[styles.hubTabText, active && styles.hubTabTextActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* TAB 1: DESTRUCTIVE MERGERS */}
        {activeTab === 'mergers' ? (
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
                    <View style={styles.cardHeader}>
                      <SectorBadgeIcon sectorId={bp.resultSectorId} size={24} />
                      <Text style={[styles.cardTitle, styles.flexTitle]} numberOfLines={2}>
                        {t(bp.nameKey)}
                      </Text>
                    </View>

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
                        <Text
                          style={styles.mergeBtnText}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.76}
                        >
                          {t('businesses.mergers.mergeBtn', {
                            cost: formatMoney(bp.openingInvestment, i18n.language, { compact: true }),
                          })}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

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
        ) : null}

        {/* TAB 2: ECOSYSTEM LINKS (UX-002) */}
        {activeTab === 'ecosystem' ? (
          <View style={styles.list}>
            <View style={styles.summaryCard}>
              <View style={styles.cardHeader}>
                <Network size={20} color={colors.primaryAccent} />
                <Text style={[styles.cardTitle, styles.flexTitle]}>
                  {t('businesses.ecosystem.activeCountLabel', { count: activeValidLinksCount })}
                </Text>
              </View>
              <Text style={styles.mutedDesc}>{t('businesses.ecosystem.subtitle')}</Text>
              <Text style={styles.milestoneNote}>
                {t('businesses.ecosystem.milestonesHint', { current: activeValidLinksCount })}
              </Text>
              <Text style={styles.subtleHint}>{t('businesses.ecosystem.mergedNotice')}</Text>
            </View>

            {ECOSYSTEM_LINK_BLUEPRINTS.map((bp) => {
              const activeLink = ecosystemLinks.find(
                (l) =>
                  l.blueprintId === bp.id &&
                  validBusinessIds.has(l.sourceBusinessId) &&
                  validBusinessIds.has(l.targetBusinessId),
              );

              const sourceCandidates = businesses
                .filter(
                  (b) =>
                    !b.mergerId &&
                    b.sectorId === bp.sourceSector &&
                    b.level >= bp.sourceMinLevel,
                )
                .sort((a, b) => b.level - a.level);
              const targetCandidates = businesses
                .filter(
                  (b) =>
                    !b.mergerId &&
                    b.sectorId === bp.targetSector &&
                    b.level >= bp.targetMinLevel,
                )
                .sort((a, b) => b.level - a.level);

              const sourceOk = sourceCandidates.length > 0;
              const targetOk = targetCandidates.length > 0;
              const canAfford = gteMoney(balance, bp.activationCost);

              const chosenSourceId =
                sourceCandidates.find((c) => c.id === selectedSourceByLink[bp.id])?.id ??
                sourceCandidates[0]?.id ??
                null;
              const chosenTargetId =
                targetCandidates.find((c) => c.id === selectedTargetByLink[bp.id])?.id ??
                targetCandidates[0]?.id ??
                null;

              const canActivate =
                !activeLink && sourceOk && targetOk && canAfford && chosenSourceId && chosenTargetId;

              return (
                <View key={bp.id} style={styles.card}>
                  <View style={styles.cardInner}>
                    <View style={styles.cardHeader}>
                      <View style={styles.pairIcons}>
                        <SectorBadgeIcon sectorId={bp.sourceSector} size={22} />
                        <Text style={styles.pairArrow}>⇄</Text>
                        <SectorBadgeIcon sectorId={bp.targetSector} size={22} />
                      </View>
                      <View style={styles.flexTitle}>
                        <Text style={styles.ecoCardTitle} numberOfLines={2}>
                          {t(bp.nameKey)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.statusBadgeRow}>
                      <View
                        style={[
                          styles.statusPill,
                          activeLink
                            ? styles.statusPillActive
                            : canActivate
                              ? styles.statusPillReady
                              : styles.statusPillLocked,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusPillText,
                            activeLink
                              ? styles.statusTextActive
                              : canActivate
                                ? styles.statusTextReady
                                : styles.statusTextLocked,
                          ]}
                        >
                          {activeLink
                            ? t('businesses.ecosystem.activeBadge')
                            : sourceOk && targetOk
                              ? t('businesses.ecosystem.reqMet')
                              : t('businesses.mergers.requirementsPending')}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.mutedDesc}>{t(bp.descriptionKey)}</Text>

                    <View style={styles.bonusBox}>
                      <Text style={styles.bonusHeading}>{t('businesses.ecosystem.bonusesLabel')}</Text>
                      {bp.effectsSummary.map((ef) => (
                        <Text key={`${bp.id}-${ef.sectorId}`} style={styles.bonusLine}>
                          • {t(ef.summaryKey)}
                        </Text>
                      ))}
                    </View>

                    {activeLink ? (
                      <View style={styles.activePairBox}>
                        <Text style={styles.activePairText} numberOfLines={2}>
                          {t('businesses.ecosystem.linkedPairText', {
                            source: resolveBusinessLabel(activeLink.sourceBusinessId),
                            target: resolveBusinessLabel(activeLink.targetBusinessId),
                          })}
                        </Text>
                        <Pressable
                          onPress={() => handleSeverLink(activeLink.id, t(bp.nameKey))}
                          style={({ pressed }) => [styles.severBtn, pressed && styles.pressed]}
                        >
                          <Trash2 size={14} color={colors.danger} />
                          <Text style={styles.severBtnText}>{t('businesses.ecosystem.severBtn')}</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <>
                        <View style={styles.ecoReqsRow}>
                          <View style={[styles.ecoReqChip, sourceOk && styles.ecoReqChipOk]}>
                            <Text style={[styles.ecoReqChipText, sourceOk && styles.ecoReqChipTextOk]}>
                              {sourceOk
                                ? `✓ ${resolveCategoryName(bp.sourceSector)} Lv.${bp.sourceMinLevel}+`
                                : t('businesses.ecosystem.reqNeed', {
                                    sector: resolveCategoryName(bp.sourceSector),
                                    level: bp.sourceMinLevel,
                                  })}
                            </Text>
                          </View>
                          <View style={[styles.ecoReqChip, targetOk && styles.ecoReqChipOk]}>
                            <Text style={[styles.ecoReqChipText, targetOk && styles.ecoReqChipTextOk]}>
                              {targetOk
                                ? `✓ ${resolveCategoryName(bp.targetSector)} Lv.${bp.targetMinLevel}+`
                                : t('businesses.ecosystem.reqNeed', {
                                    sector: resolveCategoryName(bp.targetSector),
                                    level: bp.targetMinLevel,
                                  })}
                            </Text>
                          </View>
                        </View>

                        {sourceCandidates.length > 1 ? (
                          <View style={styles.candidateGroup}>
                            <Text style={styles.candidateLabel}>
                              {t('businesses.ecosystem.selectSourceLabel', {
                                sector: resolveCategoryName(bp.sourceSector),
                              })}
                            </Text>
                            <View style={styles.chipWrap}>
                              {sourceCandidates.map((cand) => {
                                const selected = cand.id === chosenSourceId;
                                return (
                                  <Pressable
                                    key={cand.id}
                                    onPress={() =>
                                      setSelectedSourceByLink((prev) => ({
                                        ...prev,
                                        [bp.id]: cand.id,
                                      }))
                                    }
                                    style={[styles.selectChip, selected && styles.selectChipActive]}
                                  >
                                    <Text
                                      style={[
                                        styles.selectChipText,
                                        selected && styles.selectChipTextActive,
                                      ]}
                                      numberOfLines={2}
                                    >
                                      {resolveBusinessLabel(cand.id)} (Lv.{cand.level})
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          </View>
                        ) : null}

                        {targetCandidates.length > 1 ? (
                          <View style={styles.candidateGroup}>
                            <Text style={styles.candidateLabel}>
                              {t('businesses.ecosystem.selectTargetLabel', {
                                sector: resolveCategoryName(bp.targetSector),
                              })}
                            </Text>
                            <View style={styles.chipWrap}>
                              {targetCandidates.map((cand) => {
                                const selected = cand.id === chosenTargetId;
                                return (
                                  <Pressable
                                    key={cand.id}
                                    onPress={() =>
                                      setSelectedTargetByLink((prev) => ({
                                        ...prev,
                                        [bp.id]: cand.id,
                                      }))
                                    }
                                    style={[styles.selectChip, selected && styles.selectChipActive]}
                                  >
                                    <Text
                                      style={[
                                        styles.selectChipText,
                                        selected && styles.selectChipTextActive,
                                      ]}
                                      numberOfLines={2}
                                    >
                                      {resolveBusinessLabel(cand.id)} (Lv.{cand.level})
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          </View>
                        ) : null}

                        <Pressable
                          disabled={!canActivate}
                          onPress={() => {
                            if (chosenSourceId && chosenTargetId) {
                              establishEcosystemLink(bp.id, chosenSourceId, chosenTargetId);
                            }
                          }}
                          style={({ pressed }) => [
                            styles.mergeBtn,
                            canActivate
                              ? { backgroundColor: bp.accentColor }
                              : styles.disabledActionBtn,
                            pressed && canActivate && styles.pressed,
                          ]}
                        >
                          <Text
                            style={styles.mergeBtnText}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.76}
                          >
                            {t('businesses.ecosystem.establishBtn', {
                              cost: formatMoney(bp.activationCost, i18n.language, { compact: true }),
                            })}
                          </Text>
                        </Pressable>
                      </>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {/* TAB 3: NON-DESTRUCTIVE HOLDINGS */}
        {activeTab === 'holdings' ? (
          <View style={styles.list}>
            <View style={styles.summaryCard}>
              <View style={styles.cardHeader}>
                <Crown size={20} color={colors.warning} />
                <Text style={[styles.cardTitle, styles.flexTitle]}>
                  {t('businesses.holdings.title')}
                </Text>
              </View>
              <Text style={styles.mutedDesc}>{t('businesses.holdings.subtitle')}</Text>
              <Text style={styles.subtleHint}>{t('businesses.holdings.noSlotCostNote')}</Text>
              <Pressable
                onPress={openCreateHoldingModal}
                style={({ pressed }) => [styles.createHoldingBtn, pressed && styles.pressed]}
              >
                <Plus size={16} color="#FFFFFF" />
                <Text style={styles.mergeBtnText}>{t('businesses.holdings.createBtn')}</Text>
              </Pressable>
            </View>

            {holdings.length === 0 ? (
              <View style={styles.card}>
                <View style={styles.cardInner}>
                  <Text style={styles.mutedDesc}>{t('businesses.holdings.emptyHoldings')}</Text>
                </View>
              </View>
            ) : (
              holdings.map((holding) => {
                const summary = getHoldingConsolidatedSummary(
                  holding,
                  gameState,
                  gameState.lastTickAtMs,
                );
                if (!summary) return null;
                return (
                  <Pressable
                    key={holding.id}
                    onPress={() => router.push(`/business/holding/${holding.id}`)}
                    style={({ pressed }) => [styles.card, pressed && styles.pressed]}
                  >
                    <View style={styles.cardInner}>
                      <View style={styles.cardHeader}>
                        <Crown size={20} color={summary.blueprint.accentColor} />
                        <View style={styles.flexTitle}>
                          <Text style={styles.ecoCardTitle} numberOfLines={1}>
                            {holding.name}
                          </Text>
                          <Text style={styles.subtleHint}>
                            {t(summary.blueprint.nameKey)} •{' '}
                            {t('businesses.holdings.tierLabel', {
                              tier: summary.currentTierSpec.tier,
                              max: summary.blueprint.tiers.length,
                            })}{' '}
                            •{' '}
                            {t('businesses.holdings.membersCount', {
                              count: summary.memberBusinesses.length,
                            })}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.bonusLine}>
                        {formatMoney(summary.consolidatedHourlyNetProfit, i18n.language, {
                          compact: true,
                        })}
                        {t('common.perHour')}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            )}
          </View>
        ) : null}
      </ScreenContainer>

      <StickyBalanceFooter balance={balance} />

      {/* Destructive Merger Name & Confirm Modal */}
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
                  <Text style={styles.cancelBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.76}>{t('common.cancel')}</Text>
                </Pressable>
                <Pressable
                  onPress={handleConfirmMerge}
                  style={[
                    styles.confirmBtn,
                    selectedBlueprint ? { backgroundColor: selectedBlueprint.accentColor } : null,
                  ]}
                >
                  <Text
                    style={styles.confirmBtnText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.76}
                  >
                    {t('businesses.mergers.launchConfirmBtn')}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Non-Destructive Holding Creation Modal */}
      <Modal
        visible={holdingModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setHoldingModalVisible(false)}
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
              <Text style={styles.modalTitle}>{t('businesses.holdings.createModalTitle')}</Text>
              <Text style={styles.candidateLabel}>{t('businesses.holdings.blueprintLabel')}</Text>
              <View style={styles.chipWrap}>
                {NON_DESTRUCTIVE_HOLDING_BLUEPRINTS.map((bp) => {
                  const active = bp.id === selectedHoldingBp.id;
                  return (
                    <Pressable
                      key={bp.id}
                      onPress={() => {
                        setSelectedHoldingBp(bp);
                        setHoldingNameDraft(t(bp.defaultNameKey));
                        setSelectedMemberIds([]);
                      }}
                      style={[styles.selectChip, active && styles.selectChipActive]}
                    >
                      <Text
                        style={[
                          styles.selectChipText,
                          active && styles.selectChipTextActive,
                        ]}
                      >
                        {t(bp.nameKey)} ({formatMoney(bp.creationCost, i18n.language, { compact: true })})
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.modalDesc}>{t(selectedHoldingBp.descriptionKey)}</Text>
              <TextInput
                value={holdingNameDraft}
                onChangeText={setHoldingNameDraft}
                placeholder={t('businesses.holdings.holdingNamePlaceholder')}
                placeholderTextColor={colors.textMuted}
                maxLength={36}
                style={styles.textInput}
              />

              <Text style={styles.candidateLabel}>
                {t('businesses.holdings.selectMembersLabel', {
                  min: selectedHoldingBp.minMembers,
                  max: selectedHoldingBp.tiers[0]?.maxMembers ?? 4,
                })}
              </Text>
              <View style={styles.chipWrap}>
                {businesses.map((biz) => {
                  const alreadyIn = findHoldingForBusiness(holdings, biz.id) !== null;
                  const compatible = isBusinessCompatibleWithHolding(biz, selectedHoldingBp);
                  const eligible = !alreadyIn && compatible;
                  const selected = selectedMemberIds.includes(biz.id);
                  return (
                    <Pressable
                      key={biz.id}
                      disabled={!eligible}
                      onPress={() => handleToggleHoldingMember(biz.id)}
                      style={[
                        styles.selectChip,
                        selected && styles.selectChipActive,
                        !eligible && styles.chipDisabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.selectChipText,
                          selected && styles.selectChipTextActive,
                        ]}
                      >
                        {resolveBusinessLabel(biz.id)} (Lv.{biz.level})
                        {alreadyIn
                          ? ` • ${t('businesses.holdings.alreadyInHoldingTag')}`
                          : !compatible
                            ? ` • ${t('businesses.holdings.incompatibleTag')}`
                            : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {(() => {
                const canCreate =
                  selectedMemberIds.length >= selectedHoldingBp.minMembers &&
                  gteMoney(balance, selectedHoldingBp.creationCost);
                return (
                  <View style={styles.modalActions}>
                    <Pressable
                      onPress={() => setHoldingModalVisible(false)}
                      style={styles.cancelBtn}
                    >
                      <Text style={styles.cancelBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.76}>{t('common.cancel')}</Text>
                    </Pressable>
                    <Pressable
                      disabled={!canCreate}
                      onPress={handleConfirmCreateHolding}
                      style={[
                        styles.confirmBtn,
                        canCreate
                          ? { backgroundColor: selectedHoldingBp.accentColor }
                          : styles.disabledActionBtn,
                      ]}
                    >
                      <Text
                        style={styles.confirmBtnText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.76}
                      >
                        {t('businesses.holdings.createConfirmBtn')}
                      </Text>
                    </Pressable>
                  </View>
                );
              })()}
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
  hubTabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
    gap: 4,
    marginBottom: spacing.md,
  },
  hubTabPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    paddingVertical: 9,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubTabPillActive: {
    backgroundColor: colors.primary,
  },
  hubTabText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
  },
  hubTabTextActive: {
    color: '#FFFFFF',
  },
  list: {
    gap: spacing.md,
  },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  mutedDesc: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  milestoneNote: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.semibold,
    lineHeight: 18,
  },
  subtleHint: {
    ...typography.caption,
    color: colors.textMuted,
  },
  createHoldingBtn: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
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
    gap: spacing.sm,
  },
  pairIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  pairArrow: {
    color: colors.textMuted,
    fontFamily: fontFamilies.bold,
    fontSize: 13,
  },
  flexTitle: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  ecoCardTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  statusBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  statusPill: {
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderWidth: 1,
    flexShrink: 0,
  },
  statusPillActive: {
    backgroundColor: colors.emeraldSoft,
    borderColor: colors.successBorder,
  },
  statusPillReady: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primaryBorder,
  },
  statusPillLocked: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
  },
  statusPillText: {
    ...typography.caption,
    fontFamily: fontFamilies.bold,
  },
  statusTextActive: {
    color: colors.emeraldDark,
  },
  statusTextReady: {
    color: colors.primaryAccent,
  },
  statusTextLocked: {
    color: colors.textMuted,
  },
  bonusBox: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.sm,
    gap: 3,
  },
  bonusHeading: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  bonusLine: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontFamily: fontFamilies.semibold,
  },
  ecoReqsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  ecoReqChip: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  ecoReqChipOk: {
    backgroundColor: colors.emeraldSoft,
    borderColor: colors.successBorder,
  },
  ecoReqChipText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  ecoReqChipTextOk: {
    color: colors.emeraldDark,
  },
  candidateGroup: {
    gap: 6,
  },
  candidateLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  selectChip: {
    maxWidth: '100%',
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
  },
  selectChipActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primary,
  },
  chipDisabled: {
    opacity: 0.45,
  },
  selectChipText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  selectChipTextActive: {
    color: colors.primaryAccent,
  },
  activePairBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  activePairText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontFamily: fontFamilies.bold,
    flex: 1,
    minWidth: 0,
  },
  severBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    flexShrink: 0,
  },
  severBtnText: {
    ...typography.caption,
    color: colors.danger,
    fontFamily: fontFamilies.bold,
  },
  disabledActionBtn: {
    backgroundColor: colors.surfaceInteractive,
    opacity: 0.65,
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
