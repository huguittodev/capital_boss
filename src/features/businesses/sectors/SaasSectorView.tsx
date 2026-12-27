import { CheckCircle2, Info, Zap } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { SAAS_STARTUP_CONFIG } from '@/config/businesses';
import { getSaasMetrics, gteMoney, type SaasPlanTier } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors } from '@/theme';
import { formatDuration, formatInteger, formatMoney, formatPercent } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

type SaasTab = 'overview' | 'product' | 'contracts' | 'team';
const SAAS_TABS: readonly SaasTab[] = ['overview', 'product', 'contracts', 'team'];
const SAAS_TIERS: readonly SaasPlanTier[] = ['starter', 'pro', 'enterprise'];

export function SaasSectorView({
  business,
  balance,
  nowMs,
  accentColor,
  upgradeCost,
  expectedGrowth,
  canUpgrade,
  showPositiveGrowth,
  onUpgrade,
}: SectorDetailViewProps) {
  const { t, i18n } = useTranslation();
  const shipSaasFeature = useGameStore((s) => s.shipSaasFeature);
  const runSaasGrowthCampaign = useGameStore((s) => s.runSaasGrowthCampaign);
  const hireSaasEngineer = useGameStore((s) => s.hireSaasEngineer);
  const setSaasPlanTier = useGameStore((s) => s.setSaasPlanTier);
  const unlockSaasModule = useGameStore((s) => s.unlockSaasModule);
  const resolveSaasSprint = useGameStore((s) => s.resolveSaasSprint);
  const signSaasB2bContract = useGameStore((s) => s.signSaasB2bContract);
  const hireSaasExecutive = useGameStore((s) => s.hireSaasExecutive);
  const setSaasCeoStrategy = useGameStore((s) => s.setSaasCeoStrategy);
  const setSaasCeoBudgetCap = useGameStore((s) => s.setSaasCeoBudgetCap);

  const [tab, setTab] = useState<SaasTab>('overview');

  const saas = business.saasState;
  if (!saas) return null;

  const metrics = getSaasMetrics(saas, nowMs);
  const loadPct = Math.round(metrics.serverLoadRatio * 100);
  const liveSprints = saas.activeSprints.filter((s) => s.expiresAtMs > nowMs);
  const liveContracts = saas.b2bContracts.filter((c) => c.endsAtMs > nowMs);

  let adviceKey = 'businesses.detail.saasAdvice.healthy';
  if (metrics.isOverloaded) {
    adviceKey = 'businesses.detail.saasAdvice.overload';
  } else if (saas.uptimePct < 90) {
    adviceKey = 'businesses.detail.saasAdvice.uptimeLow';
  } else if (
    (saas.planTier === 'enterprise' && saas.productQuality < 80) ||
    (saas.planTier === 'pro' && saas.productQuality < 55)
  ) {
    adviceKey = 'businesses.detail.saasAdvice.planQualityGap';
  } else if (saas.productQuality >= 80 && saas.planTier !== 'enterprise') {
    adviceKey = 'businesses.detail.saasAdvice.upgradeToEnterprise';
  } else if (saas.productQuality >= 55 && saas.planTier === 'starter') {
    adviceKey = 'businesses.detail.saasAdvice.upgradeToPro';
  } else if (saas.productQuality < 55) {
    adviceKey = 'businesses.detail.saasAdvice.raiseQuality';
  }

  const canShipFeature =
    metrics.nextFeatureCost !== null && gteMoney(balance, metrics.nextFeatureCost);
  const canRunGrowth = gteMoney(balance, metrics.nextGrowthCost);
  const canHireEng =
    saas.engineers < SAAS_STARTUP_CONFIG.MAX_ENGINEERS &&
    gteMoney(balance, SAAS_STARTUP_CONFIG.ENGINEER_HIRE_COST);

  return (
    <>
      <View style={styles.sectorTabBar}>
        {SAAS_TABS.map((key) => {
          const badge = key === 'overview' && liveSprints.length > 0 ? ` (${liveSprints.length})` : '';
          return (
            <Pressable
              key={key}
              onPress={() => setTab(key)}
              style={[styles.sectorTabPill, tab === key && styles.tabPillActive]}
            >
              <Text
                style={[styles.sectorTabText, tab === key && styles.tabPillTextActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {t(`businesses.detail.saasTabs.${key}`)}
                {badge}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'overview' ? (
        <>
          <View style={styles.elevatedCard}>
            <View style={styles.bankGrid}>
              <View style={styles.bankKpiCell}>
                <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {t('businesses.detail.mrrShortLabel')}
                </Text>
                <Text style={[styles.badgeValue, styles.emeraldText]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {formatMoney(metrics.mrr, i18n.language, { compact: true })}
                </Text>
              </View>
              <View style={styles.bankKpiCell}>
                <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {t('businesses.detail.netPerHrLabel')}
                </Text>
                <Text style={[styles.badgeValue, styles.textDark]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {formatMoney(metrics.hourlyNetProfit, i18n.language, { compact: true })}
                  {t('common.perHour')}
                </Text>
              </View>
            </View>

            <Text style={styles.mutedText}>
              {t('businesses.detail.saasCashflowLine', {
                subs: formatMoney(metrics.hourlySubscriptionRevenue, i18n.language, { compact: true }),
                b2b: formatMoney(metrics.hourlyB2bRevenue, i18n.language, { compact: true }),
                exp: formatMoney(metrics.hourlyExpense, i18n.language, { compact: true }),
              })}
            </Text>

            <View style={styles.statsStrip}>
              <View style={styles.statCell}>
                <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {t('businesses.detail.usersShortLabel')}
                </Text>
                <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {formatInteger(saas.subscribers, i18n.language)}
                </Text>
              </View>
              <View style={styles.statCell}>
                <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {t('businesses.detail.qualityShortLabel')}
                </Text>
                <Text style={styles.statValue} numberOfLines={1}>
                  {saas.productQuality}%
                </Text>
              </View>
              <View style={styles.statCell}>
                <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {t('businesses.detail.uptimeShortLabel')}
                </Text>
                <Text
                  style={[
                    styles.statValue,
                    saas.uptimePct >= 95 ? styles.emeraldText : styles.dangerText,
                  ]}
                  numberOfLines={1}
                >
                  {formatPercent(saas.uptimePct, i18n.language, { decimals: 0 })}
                </Text>
              </View>
            </View>

            <View style={styles.rowBetween}>
              <Text style={[styles.subTitle, styles.flexTitle]} numberOfLines={2}>
                {t('businesses.detail.serverLoadLabel', {
                  used: formatInteger(saas.subscribers, i18n.language),
                  cap: formatInteger(metrics.capacity, i18n.language),
                })}
              </Text>
              <Text
                style={[
                  styles.badgeValue,
                  styles.noShrink,
                  metrics.isOverloaded ? styles.dangerText : styles.emeraldText,
                ]}
              >
                {loadPct}%
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.min(100, loadPct)}%` },
                  metrics.isOverloaded && styles.progressFillWarn,
                ]}
              />
            </View>

            <View style={styles.infoTipBox}>
              <Info size={15} color={colors.primaryAccent} />
              <Text style={styles.infoTipText}>{t(adviceKey)}</Text>
            </View>

            <View style={styles.rateDivider} />
            <Text style={styles.subTitle}>{t('businesses.detail.planTierTitle')}</Text>
            <View style={styles.chipWrap}>
              {SAAS_TIERS.map((tier) => (
                <Pressable
                  key={tier}
                  onPress={() => setSaasPlanTier(business.id, tier)}
                  style={[styles.chipBtn, saas.planTier === tier && styles.chipBtnActive]}
                >
                  <Text style={[styles.chipText, saas.planTier === tier && styles.chipTextActive]}>
                    {t(`businesses.detail.saasPlans.${tier}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.elevatedCard}>
            <View style={styles.rowBetween}>
              <View style={styles.headerTitleRow}>
                <Zap size={17} color={liveSprints.length > 0 ? colors.primaryAccent : colors.emeraldDark} />
                <Text
                  style={[styles.cardTitle, styles.flexTitle]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t('businesses.detail.sprintsTitle', { count: liveSprints.length })}
                </Text>
              </View>
              {liveSprints.length === 0 ? (
                <View style={styles.unlockedPill}>
                  <Text style={styles.unlockedPillText} numberOfLines={1}>
                    {t('businesses.detail.systemsGreenTag')}
                  </Text>
                </View>
              ) : null}
            </View>
            {liveSprints.length === 0 ? (
              <Text style={styles.mutedText}>{t('businesses.detail.safeOfflineNote')}</Text>
            ) : (
              liveSprints.map((sp) => (
                <View key={sp.id} style={styles.listItemRow}>
                  <View style={styles.listItemMeta}>
                    <Text style={styles.listItemTitle} numberOfLines={2}>
                      {t(`businesses.detail.saasSprints.${sp.kind}.title`)}
                    </Text>
                    <Text style={styles.mutedText} numberOfLines={2}>
                      {t(`businesses.detail.saasSprints.${sp.kind}.reward`)} •{' '}
                      {formatDuration(Math.max(0, sp.expiresAtMs - nowMs), i18n.language)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => resolveSaasSprint(business.id, sp.id)}
                    style={styles.smallActionBtn}
                  >
                    <Text style={styles.smallActionText}>
                      {t('businesses.detail.resolveSprintBtn')}
                    </Text>
                  </Pressable>
                </View>
              ))
            )}
          </View>

          <PrimaryExpansionCard
            sectorId={business.sectorId}
            accentColor={accentColor}
            actionTitle={t('businesses.detail.addServerRack', { cost: '' }).split(' • ')[0]!}
            upgradeCost={upgradeCost}
            expectedGrowth={expectedGrowth}
            canUpgrade={canUpgrade}
            showPositiveGrowth={showPositiveGrowth}
            onUpgrade={onUpgrade}
          />
        </>
      ) : null}

      {tab === 'product' ? (
        <>
          <View style={styles.elevatedCard}>
            <Text style={styles.cardTitle}>{t('businesses.detail.saasProductTitle')}</Text>
            <Text style={styles.mutedText}>{t('businesses.detail.saasProductIntro')}</Text>

            <Pressable
              onPress={() => shipSaasFeature(business.id)}
              disabled={metrics.nextFeatureCost === null || !canShipFeature}
              style={[
                styles.primaryBtn,
                (!canShipFeature || metrics.nextFeatureCost === null) && styles.disabledBtn,
              ]}
            >
              <Text
                style={styles.primaryBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {metrics.nextFeatureCost === null
                  ? t('common.maxLevel')
                  : t('businesses.detail.shipFeatureBtn', {
                      cost: formatMoney(metrics.nextFeatureCost, i18n.language, { compact: true }),
                    })}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => runSaasGrowthCampaign(business.id)}
              disabled={!canRunGrowth}
              style={[styles.secondaryBtn, !canRunGrowth && styles.disabledBtn]}
            >
              <Text
                style={styles.secondaryBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t('businesses.detail.growthCampaignBtn', {
                  cost: formatMoney(metrics.nextGrowthCost, i18n.language, { compact: true }),
                })}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => hireSaasEngineer(business.id)}
              disabled={!canHireEng}
              style={[styles.secondaryBtn, !canHireEng && styles.disabledBtn]}
            >
              <Text
                style={styles.secondaryBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t('businesses.detail.hireEngineerBtn', {
                  count: saas.engineers,
                  cost: formatMoney(SAAS_STARTUP_CONFIG.ENGINEER_HIRE_COST, i18n.language, {
                    compact: true,
                  }),
                })}
              </Text>
            </Pressable>
          </View>

          <View style={styles.elevatedCard}>
            <Text style={styles.cardTitle}>
              {t('businesses.detail.modulesTitle', {
                count: saas.unlockedModules.length,
                max: SAAS_STARTUP_CONFIG.MODULES.length,
              })}
            </Text>
            {SAAS_STARTUP_CONFIG.MODULES.map((mod) => {
              const unlocked = saas.unlockedModules.includes(mod.id);
              const canUnlock = !unlocked && gteMoney(balance, mod.unlockCost);
              return (
                <View key={mod.id} style={styles.stackedListItem}>
                  <View style={styles.listItemMeta}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.listItemTitle, styles.flexTitle]} numberOfLines={2}>
                        {t(mod.nameKey)}
                      </Text>
                      {unlocked ? (
                        <View style={styles.unlockedPill}>
                          <Text style={styles.unlockedPillText}>{t('common.unlocked')}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.mutedText}>{t(mod.descriptionKey)}</Text>
                  </View>
                  {!unlocked ? (
                    <Pressable
                      onPress={() => unlockSaasModule(business.id, mod.id)}
                      disabled={!canUnlock}
                      style={[styles.primaryBtnCompact, !canUnlock && styles.disabledBtn]}
                    >
                      <Text
                        style={styles.primaryBtnCompactText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {t('businesses.detail.unlockModuleBtn', {
                          cost: formatMoney(mod.unlockCost, i18n.language, { compact: true }),
                        })}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        </>
      ) : null}

      {tab === 'contracts' ? (
        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.contractsTitle')}</Text>
          <Text style={styles.mutedText}>{t('businesses.detail.saasContractsIntro')}</Text>
          {SAAS_STARTUP_CONFIG.B2B_CONTRACTS.map((spec) => {
            const activeContract = liveContracts.find((c) => c.contractId === spec.id);
            const qualOk = saas.productQuality >= spec.minQuality;
            const uptimeOk = saas.uptimePct >= spec.minUptimePct;
            const modOk = !spec.requiredModule || saas.unlockedModules.includes(spec.requiredModule);
            const canSign =
              !activeContract &&
              liveContracts.length < SAAS_STARTUP_CONFIG.MAX_ACTIVE_B2B_CONTRACTS &&
              qualOk &&
              uptimeOk &&
              modOk &&
              gteMoney(balance, spec.signingFee);

            return (
              <View key={spec.id} style={styles.stackedListItem}>
                <View style={styles.listItemMeta}>
                  <Text style={styles.listItemTitle} numberOfLines={1}>
                    {t(spec.nameKey)}
                  </Text>
                  <View style={styles.actionWrapRow}>
                    <View style={qualOk ? styles.reqChipOk : styles.reqChipMiss}>
                      <Text style={qualOk ? styles.reqChipOkText : styles.reqChipMissText}>
                        {qualOk ? '✓' : '✗'} {t('businesses.detail.qualityReqChip', { quality: spec.minQuality })}
                      </Text>
                    </View>
                    <View style={uptimeOk ? styles.reqChipOk : styles.reqChipMiss}>
                      <Text style={uptimeOk ? styles.reqChipOkText : styles.reqChipMissText}>
                        {uptimeOk ? '✓' : '✗'} {t('businesses.detail.uptimeReqChip', { uptime: spec.minUptimePct })}
                      </Text>
                    </View>
                    {spec.requiredModule ? (
                      <View style={modOk ? styles.reqChipOk : styles.reqChipMiss}>
                        <Text style={modOk ? styles.reqChipOkText : styles.reqChipMissText}>
                          {modOk ? '✓' : '✗'} {t(`businesses.detail.saasModules.${spec.requiredModule}.name`)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                {activeContract ? (
                  <View style={[styles.unlockedPill, styles.selfStart]}>
                    <Text style={styles.unlockedPillText}>
                      {t('businesses.detail.contractActiveBadge', {
                        duration: formatDuration(Math.max(0, activeContract.endsAtMs - nowMs), i18n.language),
                        payout: formatMoney(activeContract.hourlyPayout, i18n.language, {
                          compact: true,
                        }),
                      })}
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => signSaasB2bContract(business.id, spec.id)}
                    disabled={!canSign}
                    style={[styles.primaryBtnCompact, !canSign && styles.disabledBtn]}
                  >
                    <Text
                      style={styles.primaryBtnCompactText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {t('businesses.detail.signContractBtn', {
                        payout: formatMoney(spec.hourlyPayout, i18n.language, { compact: true }),
                        cost: formatMoney(spec.signingFee, i18n.language, { compact: true }),
                      })}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      ) : null}

      {tab === 'team' ? (
        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.executivesTitle')}</Text>
          <Text style={styles.mutedText}>{t('businesses.detail.saasTeamIntro')}</Text>
          {(['cto', 'salesDirector', 'ceo'] as const).map((role) => {
            const spec = SAAS_STARTUP_CONFIG.EXECUTIVES[role];
            const isHired =
              role === 'cto'
                ? saas.executives.ctoHired
                : role === 'salesDirector'
                  ? saas.executives.salesDirectorHired
                  : saas.executives.ceoHired;
            const levelMet = business.level >= spec.minLevel;
            const canHire = !isHired && levelMet && gteMoney(balance, spec.hireCost);

            return (
              <View key={role} style={styles.stackedListItem}>
                <View style={styles.listItemMeta}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.listItemTitle, styles.flexTitle]} numberOfLines={1}>
                      {t(spec.titleKey)}
                    </Text>
                    {isHired ? <CheckCircle2 size={16} color={colors.emeraldDark} /> : null}
                  </View>
                  <Text style={styles.mutedText}>{t(spec.descriptionKey)}</Text>
                </View>
                {isHired ? (
                  <View style={[styles.unlockedPill, styles.selfStart]}>
                    <Text style={styles.unlockedPillText}>
                      {t('businesses.detail.execHiredTag', {
                        salary: formatMoney(spec.hourlySalary, i18n.language, { compact: true }),
                      })}
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => hireSaasExecutive(business.id, role)}
                    disabled={!canHire}
                    style={[styles.primaryBtnCompact, !canHire && styles.disabledBtn]}
                  >
                    <Text
                      style={styles.primaryBtnCompactText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {levelMet
                        ? t('businesses.detail.hireExecBtn', {
                            salary: formatMoney(spec.hourlySalary, i18n.language, { compact: true }),
                            cost: formatMoney(spec.hireCost, i18n.language, { compact: true }),
                          })
                        : t('businesses.detail.execReqLevel', { level: spec.minLevel })}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })}

          {saas.executives.ceoHired ? (
            <>
              <View style={styles.rateDivider} />
              <Text style={styles.subTitle}>{t('businesses.detail.ceoStrategyLabel')}</Text>
              <View style={styles.chipWrap}>
                {SAAS_STARTUP_CONFIG.CEO_STRATEGIES.map((strat) => (
                  <Pressable
                    key={strat}
                    onPress={() => setSaasCeoStrategy(business.id, strat)}
                    style={[
                      styles.chipBtn,
                      saas.executives.ceoStrategy === strat && styles.chipBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        saas.executives.ceoStrategy === strat && styles.chipTextActive,
                      ]}
                    >
                      {t(`businesses.detail.saasCeoStrategies.${strat}`)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.subTitle}>{t('businesses.detail.ceoBudgetCapLabel')}</Text>
              <View style={styles.chipWrap}>
                {SAAS_STARTUP_CONFIG.CEO_BUDGET_CAP_PRESETS.map((cap) => (
                  <Pressable
                    key={cap}
                    onPress={() => setSaasCeoBudgetCap(business.id, cap)}
                    style={[
                      styles.chipBtn,
                      saas.executives.ceoHourlyBudgetCap === cap && styles.chipBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        saas.executives.ceoHourlyBudgetCap === cap && styles.chipTextActive,
                      ]}
                    >
                      {formatMoney(cap, i18n.language, { compact: true })}
                      {t('common.perHour')}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </>
  );
}
