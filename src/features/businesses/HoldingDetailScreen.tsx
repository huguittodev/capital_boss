import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowUpCircle,
  Building2,
  ChevronRight,
  Crown,
  Edit3,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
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

import { LiveStickyBalanceFooter, useCanAfford } from '@/components/LiveBalance';
import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  findHoldingForBusiness,
  getBusinessHourlyNumbers,
  getHoldingConsolidatedSummary,
  isBusinessCompatibleWithHolding,
  isNegative,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatMoney } from '@/utils/format';
import { useSafeTopInset } from '@/utils/safeArea';

import { SectorBadgeIcon } from './BusinessesScreen';

export function HoldingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const safeTop = useSafeTopInset();
  const { t, i18n } = useTranslation();

  const gameState = useGameStore((s) => s.gameState);
  const renameHolding = useGameStore((s) => s.renameHolding);
  const addBusinessToHolding = useGameStore((s) => s.addBusinessToHolding);
  const removeBusinessFromHolding = useGameStore((s) => s.removeBusinessFromHolding);
  const upgradeHoldingTier = useGameStore((s) => s.upgradeHoldingTier);
  const dissolveHolding = useGameStore((s) => s.dissolveHolding);

  const [renameModalVisible, setRenameModalVisible] = useState(false);
  const [draftName, setDraftName] = useState('');

  const holding = gameState.holdings.find((h) => h.id === id);

  const summary = useMemo(() => {
    if (!holding) return null;
    return getHoldingConsolidatedSummary(holding, gameState, gameState.lastTickAtMs);
  }, [gameState, holding]);

  const canUpgradeTier = useCanAfford(summary?.nextTierSpec?.upgradeCost ?? null);

  if (!holding || !summary) {
    return (
      <ScreenContainer>
        <PageHeader title={t('businesses.holdings.title')} />
        <Text style={styles.mutedText}>{t('businesses.holdings.emptyHoldings')}</Text>
      </ScreenContainer>
    );
  }

  const { blueprint, currentTierSpec, nextTierSpec, memberBusinesses } = summary;
  const canRemoveMember = memberBusinesses.length > blueprint.minMembers;
  const hasCapacityForMore = memberBusinesses.length < currentTierSpec.maxMembers;

  const eligibleFreeBusinesses = gameState.businesses.filter(
    (biz) =>
      findHoldingForBusiness(gameState.holdings, biz.id) === null &&
      isBusinessCompatibleWithHolding(biz, blueprint),
  );

  const handleOpenRename = () => {
    setDraftName(holding.name);
    setRenameModalVisible(true);
  };

  const handleSaveRename = () => {
    if (renameHolding(holding.id, draftName)) {
      setRenameModalVisible(false);
    }
  };

  const handleConfirmDissolve = () => {
    Alert.alert(
      t('businesses.holdings.dissolveTitle'),
      t('businesses.holdings.dissolveConfirm', {
        name: holding.name,
        count: memberBusinesses.length,
      }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('businesses.holdings.dissolveAction'),
          style: 'destructive',
          onPress: () => {
            if (dissolveHolding(holding.id)) {
              router.back();
            }
          },
        },
      ],
    );
  };

  const negNet = isNegative(summary.consolidatedHourlyNetProfit);
  const expSavedPct = Math.round(currentTierSpec.expenseReductionRatio * 100);
  const revBoostPct = Math.round(currentTierSpec.revenueBonusRatio * 100);

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Executive Header */}
        <LinearGradient
          colors={[colors.surfaceElevated, colors.background]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.hero, { paddingTop: safeTop + spacing.sm }]}
        >
          <View style={styles.heroNavRow}>
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              style={({ pressed }) => [styles.heroIconBtn, pressed && styles.pressed]}
            >
              <ArrowLeft size={22} color="#FFFFFF" />
            </Pressable>

            <View style={styles.heroActions}>
              <Pressable
                onPress={handleOpenRename}
                style={({ pressed }) => [styles.heroActionPill, pressed && styles.pressed]}
              >
                <Edit3 size={14} color="#FFFFFF" />
                <Text style={styles.heroActionText}>{t('businesses.holdings.renameBtn')}</Text>
              </Pressable>

              <Pressable
                onPress={handleConfirmDissolve}
                style={({ pressed }) => [styles.heroDangerPill, pressed && styles.pressed]}
              >
                <Trash2 size={14} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          <View style={styles.heroIdentity}>
            <View style={styles.heroBadge}>
              <Crown size={26} color="#FFFFFF" />
            </View>
            <Text style={styles.heroTitle} numberOfLines={2}>
              {holding.name}
            </Text>
            <Text style={styles.heroSubtitle}>
              {t(blueprint.nameKey)} •{' '}
              {t('businesses.holdings.tierLabel', {
                tier: currentTierSpec.tier,
                max: blueprint.tiers.length,
              })}
            </Text>
          </View>
        </LinearGradient>

        {/* Consolidated Cashflow Card */}
        <View style={styles.floatingCard}>
          <Text style={styles.metricCaption}>{t('businesses.holdings.consolidatedNetLabel')}</Text>
          <Text
            style={[styles.netHeroAmount, negNet ? styles.dangerText : styles.emeraldText]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.62}
          >
            {formatMoney(summary.consolidatedHourlyNetProfit, i18n.language, { compact: false })}
            {t('common.perHour')}
          </Text>

          <View style={styles.splitRow}>
            <View style={styles.splitCell}>
              <Text style={styles.splitLabel}>{t('businesses.holdings.consolidatedRevLabel')}</Text>
              <Text
                style={styles.splitVal}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatMoney(summary.consolidatedHourlyRevenue, i18n.language, { compact: true })}
              </Text>
            </View>
            <View style={styles.splitCell}>
              <Text style={styles.splitLabel}>{t('businesses.holdings.consolidatedExpLabel')}</Text>
              <Text
                style={[styles.splitVal, styles.dangerText]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                -{formatMoney(summary.consolidatedHourlyExpense, i18n.language, { compact: true })}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.contentColumn}>
          {/* KPI Strip */}
          <View style={styles.kpiRow}>
            <View style={styles.kpiCard}>
              <Building2 size={18} color={blueprint.accentColor} />
              <Text
                style={styles.kpiValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatMoney(summary.consolidatedValuation, i18n.language, { compact: true })}
              </Text>
              <Text style={styles.kpiLabel}>{t('businesses.holdings.consolidatedValLabel')}</Text>
            </View>

            <View style={styles.kpiCard}>
              <Users size={18} color={colors.textSecondary} />
              <Text style={styles.kpiValue}>{summary.totalEmployees}</Text>
              <Text style={styles.kpiLabel}>{t('businesses.holdings.employeesLabel')}</Text>
            </View>
          </View>

          <Text style={styles.hintNote}>
            {t('businesses.holdings.consolidatedValHint', { count: memberBusinesses.length })}
          </Text>

          {/* Holding Perks & Tier Upgrade */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <ShieldCheck size={20} color={colors.emeraldDark} />
              <Text style={styles.cardTitle}>{t('businesses.holdings.perksBonusLabel')}</Text>
              <Text style={styles.bonusBadge}>
                +{formatMoney(summary.perkHourlyBonusSavings, i18n.language, { compact: true })}
                {t('common.perHour')}
              </Text>
            </View>

            <Text style={styles.bodyText}>
              {t('businesses.holdings.perksDesc', {
                expPct: expSavedPct,
                revPct: revBoostPct,
                maxMembers: currentTierSpec.maxMembers,
              })}
            </Text>

            {nextTierSpec ? (
              <Pressable
                onPress={() => upgradeHoldingTier(holding.id)}
                disabled={!canUpgradeTier}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  !canUpgradeTier && styles.disabledBtn,
                  pressed && canUpgradeTier && styles.pressed,
                ]}
              >
                <ArrowUpCircle size={17} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>
                  {t('businesses.holdings.upgradeTierBtn', {
                    next: nextTierSpec.tier,
                    cost: formatMoney(nextTierSpec.upgradeCost, i18n.language, { compact: true }),
                  })}
                </Text>
              </Pressable>
            ) : (
              <View style={styles.maxPill}>
                <Text style={styles.maxPillText}>{t('common.maxLevel')}</Text>
              </View>
            )}
          </View>

          {/* Member Subsidiaries */}
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardTitle}>
                {t('businesses.holdings.subsidiariesTitle', {
                  count: memberBusinesses.length,
                })}
              </Text>
              <Text style={styles.mutedText}>
                {t('businesses.holdings.memberCapCount', {
                  count: memberBusinesses.length,
                  max: currentTierSpec.maxMembers,
                })}
              </Text>
            </View>

            {memberBusinesses.map((member) => {
              const memberHourly = getBusinessHourlyNumbers(
                member,
                gameState.economy,
                gameState.lastTickAtMs,
                gameState.businesses,
                gameState.holdings,
                gameState.ecosystemLinks,
              );
              const negMember = isNegative(memberHourly.hourlyNetProfit);

              return (
                <View key={member.id} style={styles.memberRow}>
                  <SectorBadgeIcon sectorId={member.sectorId} size={18} />
                  <View style={styles.memberMeta}>
                    <Text style={styles.memberName} numberOfLines={1}>
                      {member.name}
                    </Text>
                    <Text style={styles.memberSub}>
                      {t('common.levelShort', { level: member.level })} •{' '}
                      <Text style={negMember ? styles.dangerText : styles.emeraldText}>
                        {formatMoney(memberHourly.hourlyNetProfit, i18n.language, { compact: true })}
                        {t('common.perHour')}
                      </Text>
                    </Text>
                  </View>

                  <View style={styles.memberActions}>
                    <Pressable
                      onPress={() => router.push(`/business/${member.id}`)}
                      style={({ pressed }) => [styles.manageBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.manageBtnText}>
                        {t('businesses.holdings.manageSubsidiaryBtn')}
                      </Text>
                      <ChevronRight size={14} color={colors.primaryAccent} />
                    </Pressable>

                    {canRemoveMember ? (
                      <Pressable
                        onPress={() => removeBusinessFromHolding(holding.id, member.id)}
                        style={({ pressed }) => [styles.removeBtn, pressed && styles.pressed]}
                      >
                        <Text style={styles.removeBtnText}>
                          {t('businesses.holdings.removeSubsidiaryBtn')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })}

            {!canRemoveMember ? (
              <Text style={styles.mutedText}>
                {t('businesses.holdings.minMembersHint', { min: blueprint.minMembers })}
              </Text>
            ) : null}
          </View>

          {/* Add Compatible Subsidiary */}
          {hasCapacityForMore ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('businesses.holdings.addSubsidiaryTitle')}</Text>
              {eligibleFreeBusinesses.length === 0 ? (
                <Text style={styles.mutedText}>
                  {t('businesses.holdings.noCompatibleAvailable', {
                    minLv: blueprint.minMemberLevel,
                  })}
                </Text>
              ) : (
                eligibleFreeBusinesses.map((biz) => (
                  <View key={biz.id} style={styles.memberRow}>
                    <SectorBadgeIcon sectorId={biz.sectorId} size={18} />
                    <View style={styles.memberMeta}>
                      <Text style={styles.memberName} numberOfLines={1}>
                        {biz.name}
                      </Text>
                      <Text style={styles.memberSub}>
                        {t(`businesses.sectors.${biz.sectorId}.name`)} •{' '}
                        {t('common.levelShort', { level: biz.level })}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => addBusinessToHolding(holding.id, biz.id)}
                      style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
                    >
                      <Plus size={14} color="#FFFFFF" />
                      <Text style={styles.addBtnText}>{t('businesses.holdings.addSubsidiaryBtn')}</Text>
                    </Pressable>
                  </View>
                ))
              )}
            </View>
          ) : null}
        </View>
      </ScrollView>

      <LiveStickyBalanceFooter />

      {/* Rename Modal */}
      <Modal
        visible={renameModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRenameModalVisible(false)}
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
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>{t('businesses.holdings.renameTitle')}</Text>
                <Pressable onPress={() => setRenameModalVisible(false)} hitSlop={8}>
                  <X size={20} color={colors.textSecondary} />
                </Pressable>
              </View>
              <TextInput
                value={draftName}
                onChangeText={setDraftName}
                placeholder={t('businesses.holdings.holdingNamePlaceholder')}
                placeholderTextColor={colors.textMuted}
                maxLength={36}
                style={styles.textInput}
              />
              <Pressable
                onPress={handleSaveRename}
                disabled={draftName.trim().length === 0}
                style={[
                  styles.saveBtn,
                  draftName.trim().length === 0 && styles.disabledBtn,
                ]}
              >
                <Text style={styles.saveBtnText}>{t('businesses.holdings.saveNameBtn')}</Text>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: spacing.xl,
  },
  hero: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 56,
    gap: spacing.md,
  },
  heroNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroIconBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  heroActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  heroDangerPill: {
    backgroundColor: colors.dangerSubtle,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: radii.md,
    padding: 9,
  },
  heroActionText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
  },
  heroIdentity: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  heroBadge: {
    width: 54,
    height: 54,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    ...typography.h1,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  heroSubtitle: {
    ...typography.caption,
    color: 'rgba(255,255,255,0.86)',
    fontFamily: fontFamilies.semibold,
  },
  floatingCard: {
    marginHorizontal: spacing.lg,
    marginTop: -36,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.xl,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
  },
  metricCaption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  netHeroAmount: {
    ...typography.display,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  splitRow: {
    width: '100%',
    flexDirection: 'row',
    gap: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  splitCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  splitLabel: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
  },
  splitVal: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  contentColumn: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    gap: spacing.md,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  kpiCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  kpiValue: {
    ...typography.h2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  kpiLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  hintNote: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: -4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  cardTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    flex: 1,
    minWidth: 0,
  },
  bonusBadge: {
    ...typography.caption,
    color: colors.emeraldDark,
    backgroundColor: colors.emeraldSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.full,
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  bodyText: {
    ...typography.body,
    color: colors.textSecondary,
    fontSize: 14,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
  },
  primaryBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
    fontVariant: ['tabular-nums'],
  },
  maxPill: {
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingVertical: 8,
    alignItems: 'center',
  },
  maxPillText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontFamily: fontFamilies.bold,
  },
  memberRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  memberMeta: {
    flex: 1,
    minWidth: 130,
    gap: 2,
  },
  memberName: {
    ...typography.body,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  memberSub: {
    ...typography.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  memberActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 0,
  },
  manageBtn: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
  },
  manageBtnText: {
    ...typography.caption,
    color: colors.primaryAccent,
    fontFamily: fontFamilies.bold,
  },
  removeBtn: {
    minHeight: 36,
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderColor: colors.borderAccent,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
  },
  removeBtnText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontFamily: fontFamilies.semibold,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    flexShrink: 0,
  },
  addBtnText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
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
  textInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    color: colors.textPrimary,
    ...typography.body,
  },
  saveBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontFamily: fontFamilies.bold,
    width: '100%',
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
});
