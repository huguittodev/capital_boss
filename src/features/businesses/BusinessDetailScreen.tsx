import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BarChart3,
  Building2,
  CarFront,
  CheckCircle2,
  Cloud,
  Coffee,
  Crown,
  Gamepad2,
  Layers,
  LayoutGrid,
  Minus,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader } from '@/components/PageHeader';
import { ScreenContainer } from '@/components/ScreenContainer';
import {
  BUSINESS_CATEGORIES,
  COFFEE_CHAIN_CONFIG,
  ESPORTS_CLUB_CONFIG,
  EV_AUTOMAKER_CONFIG,
  GAME_STUDIO_CONFIG,
  MERGER_BLUEPRINTS,
  SAAS_STARTUP_CONFIG,
  SECTOR_GRADIENTS,
  type ActiveBusinessSectorId,
} from '@/config/businesses';
import {
  ZERO_MONEY,
  getActiveHoldingSynergies,
  getBusinessHourlyNumbers,
  getBusinessResaleValue,
  getBusinessUpgradeCost,
  getCoffeeChainMetrics,
  getEsportsMetrics,
  getEvAutomakerMetrics,
  getNextUpgradeProfitGrowth,
  getSaasMetrics,
  gtMoney,
  gteMoney,
  isNegative,
  type EsportsPlayerTier,
  type GameFocusId,
  type GameGenreId,
  type GameScopeId,
  type SaasPlanTier,
  type SectorId,
} from '@/engine';
import { getEvModelPhoto } from '@/features/items/itemPhotos';
import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';

import { StickyBalanceFooter } from './BusinessesScreen';

const ESPORTS_TIERS: readonly EsportsPlayerTier[] = ['rookie', 'star', 'champion'];
const SAAS_TIERS: readonly SaasPlanTier[] = ['starter', 'pro', 'enterprise'];

function renderHeroSectorGlyph(sectorId: SectorId, size: number, color: string) {
  switch (sectorId) {
    case 'coffee_chain':
      return <Coffee size={size} color={color} />;
    case 'game_studio':
      return <Gamepad2 size={size} color={color} />;
    case 'saas_startup':
      return <Cloud size={size} color={color} />;
    case 'ev_automaker':
      return <CarFront size={size} color={color} />;
    case 'esports_club':
      return <Trophy size={size} color={color} />;
    case 'entertainment_holding':
    case 'tech_holding':
      return <Crown size={size} color={color} />;
    case 'mobility_holding':
      return <Layers size={size} color={color} />;
    default:
      return <Building2 size={size} color={color} />;
  }
}

export function BusinessDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();

  const businesses = useGameStore((s) => s.gameState.businesses);
  const balance = useGameStore((s) => s.gameState.profile.balance);
  const economy = useGameStore((s) => s.gameState.economy);
  const lastTickAtMs = useGameStore((s) => s.gameState.lastTickAtMs);

  const upgradeBusiness = useGameStore((s) => s.upgradeBusiness);
  const hireCoffeeBarista = useGameStore((s) => s.hireCoffeeBarista);
  const fireCoffeeBarista = useGameStore((s) => s.fireCoffeeBarista);
  const unlockCoffeeMenuItem = useGameStore((s) => s.unlockCoffeeMenuItem);
  const hireGameStudioStaff = useGameStore((s) => s.hireGameStudioStaff);
  const fireGameStudioStaff = useGameStore((s) => s.fireGameStudioStaff);
  const startGameProject = useGameStore((s) => s.startGameProject);
  const releaseGameProject = useGameStore((s) => s.releaseGameProject);
  const shipSaasFeature = useGameStore((s) => s.shipSaasFeature);
  const runSaasGrowthCampaign = useGameStore((s) => s.runSaasGrowthCampaign);
  const hireSaasEngineer = useGameStore((s) => s.hireSaasEngineer);
  const setSaasPlanTier = useGameStore((s) => s.setSaasPlanTier);
  const upgradeEvBatteryRd = useGameStore((s) => s.upgradeEvBatteryRd);
  const unlockEvModel = useGameStore((s) => s.unlockEvModel);
  const selectEvModel = useGameStore((s) => s.selectEvModel);
  const signEsportsPlayer = useGameStore((s) => s.signEsportsPlayer);
  const releaseEsportsPlayer = useGameStore((s) => s.releaseEsportsPlayer);
  const startEsportsTournament = useGameStore((s) => s.startEsportsTournament);
  const claimEsportsTournament = useGameStore((s) => s.claimEsportsTournament);
  const sellBusiness = useGameStore((s) => s.sellBusiness);

  const business = businesses.find((b) => b.id === id);

  const [activeTab, setActiveTab] = useState<'overview' | 'operations'>('overview');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [gameTitle, setGameTitle] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<GameGenreId>('rpg');
  const [selectedScope, setSelectedScope] = useState<GameScopeId>('indie');
  const [selectedFocus, setSelectedFocus] = useState<GameFocusId>('story');

  const hasActiveGame =
    business?.sectorId === 'game_studio' && Boolean(business.gameStudioState?.activeProject);
  const hasActiveTournament =
    business?.sectorId === 'esports_club' && Boolean(business.esportsState?.activeTournament);

  useEffect(() => {
    if (!hasActiveGame && !hasActiveTournament) {
      return;
    }
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasActiveGame, hasActiveTournament]);

  const synergyBonusPct = useMemo(() => {
    if (!business || business.mergerId) return 0;
    const active = getActiveHoldingSynergies(businesses);
    let pct = 0;
    for (const syn of active) {
      if (syn.sectors.includes(business.sectorId as ActiveBusinessSectorId)) {
        pct += Math.round(Number(syn.bonusMultiplier) * 100);
      }
    }
    return pct;
  }, [business, businesses]);

  if (!business) {
    return (
      <ScreenContainer>
        <PageHeader title={t('businesses.title')} />
        <Text style={styles.mutedText}>{t('businesses.emptyCompanies')}</Text>
      </ScreenContainer>
    );
  }

  const hourly = getBusinessHourlyNumbers(business, economy, lastTickAtMs, businesses);
  const negNet = isNegative(hourly.hourlyNetProfit);
  const gradientColors = SECTOR_GRADIENTS[business.sectorId] ?? ['#2563EB', '#1D4ED8'];
  const categoryMeta = BUSINESS_CATEGORIES.find((c) => c.sectorId === business.sectorId);
  const mergerMeta = MERGER_BLUEPRINTS.find((m) => m.resultSectorId === business.sectorId);
  const accentColor = categoryMeta?.accentColor ?? mergerMeta?.accentColor ?? colors.primary;
  const sectorLabel = categoryMeta
    ? t(categoryMeta.nameKey)
    : t(`businesses.sectors.${business.sectorId}.name`, { defaultValue: business.sectorId });

  const upgradeCost = getBusinessUpgradeCost(business);
  const expectedGrowth = getNextUpgradeProfitGrowth(business, economy, businesses);
  const canUpgrade = upgradeCost !== null && gteMoney(balance, upgradeCost);
  const showPositiveGrowth = expectedGrowth !== null && gtMoney(expectedGrowth, ZERO_MONEY);

  const renderPrimaryExpansionCard = (actionTitle: string) => (
    <View style={styles.elevatedCard}>
      <View style={styles.expansionHeader}>
        <View style={[styles.expansionIconBox, { backgroundColor: `${accentColor}1A` }]}>
          {renderHeroSectorGlyph(business.sectorId, 18, accentColor)}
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
                <TrendingUp size={15} color={colors.emeraldDark} />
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
        onPress={() => upgradeBusiness(business.id)}
        disabled={!canUpgrade}
        style={[
          styles.primaryBtn,
          canUpgrade ? { backgroundColor: accentColor } : styles.disabledBtn,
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

  const renderCoffeeOverview = () => {
    const coffee = business.coffeeState;
    if (!coffee) return null;

    const metrics = getCoffeeChainMetrics(coffee);
    const servicePct = Math.round(metrics.serviceQualityRatio * 100);
    const canHireBarista = gteMoney(balance, COFFEE_CHAIN_CONFIG.BARISTA_HIRE_COST);

    return (
      <>
        {renderPrimaryExpansionCard(
          t('businesses.detail.openBranch', {
            cost: upgradeCost
              ? formatMoney(upgradeCost, i18n.language, { compact: true })
              : '',
          }).split(' • ')[0]!,
        )}

        <View style={styles.elevatedCard}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, styles.flexTitle]}>
              {t('businesses.detail.baristasTitle')}
            </Text>
            <Text
              style={[
                styles.badgeValue,
                styles.noShrink,
                servicePct < 100 ? styles.dangerText : styles.emeraldText,
              ]}
            >
              {servicePct}%
            </Text>
          </View>
          <Text style={styles.mutedText}>
            {t('businesses.detail.serviceQuality', {
              pct: servicePct,
              have: coffee.baristas,
              rec: metrics.recommendedBaristas,
            })}
          </Text>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.min(100, servicePct)}%` },
                servicePct < 100 && styles.progressFillWarn,
              ]}
            />
          </View>
          <Text style={styles.mutedText}>{t('businesses.detail.baristaAdvice')}</Text>
          <View style={styles.staffRow}>
            <View style={styles.listItemMeta}>
              <Text style={styles.dangerCaption}>
                -{formatMoney(COFFEE_CHAIN_CONFIG.BARISTA_HOURLY_WAGE, i18n.language, {
                  compact: true,
                })}
                {t('common.perHour')} / barista
              </Text>
            </View>
            <Pressable
              onPress={() => fireCoffeeBarista(business.id)}
              disabled={coffee.baristas <= 0}
              style={[styles.iconRoundBtn, coffee.baristas <= 0 && styles.disabledBtn]}
            >
              <Minus size={16} color={colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={() => hireCoffeeBarista(business.id)}
              disabled={!canHireBarista}
              style={[styles.smallActionBtn, !canHireBarista && styles.disabledBtn]}
            >
              <Plus size={14} color="#FFFFFF" />
              <Text
                style={styles.smallActionText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {formatMoney(COFFEE_CHAIN_CONFIG.BARISTA_HIRE_COST, i18n.language, {
                  compact: true,
                })}
              </Text>
            </Pressable>
          </View>
          <View style={styles.rateDivider} />
          <Text style={styles.subTitle}>
            {t('businesses.detail.reputationLabel', { rep: coffee.reputation })}
          </Text>
        </View>
      </>
    );
  };

  const renderCoffeeOperations = () => {
    const coffee = business.coffeeState;
    if (!coffee) return null;

    return (
      <View style={styles.elevatedCard}>
        <Text style={styles.cardTitle}>{t('businesses.detail.menuTitle')}</Text>
        {COFFEE_CHAIN_CONFIG.MENU_ITEMS.map((item) => {
          const owned = coffee.unlockedMenuItems.includes(item.id);
          const canBuy = !owned && gteMoney(balance, item.unlockCost);
          return (
            <View key={item.id} style={styles.projectRow}>
              <View style={styles.listItemMeta}>
                <Text style={styles.listItemTitle}>{t(item.nameKey)}</Text>
              </View>
              {owned ? (
                <View style={styles.unlockedPill}>
                  <Text style={styles.unlockedPillText} numberOfLines={1}>
                    {t('businesses.detail.unlockedBadge')}
                  </Text>
                </View>
              ) : (
                <Pressable
                  onPress={() => unlockCoffeeMenuItem(business.id, item.id)}
                  disabled={!canBuy}
                  style={[styles.smallActionBtn, !canBuy && styles.disabledBtn]}
                >
                  <Text
                    style={styles.smallActionText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {formatMoney(item.unlockCost, i18n.language, { compact: true })}
                  </Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
    );
  };

  const renderGameStudioOverview = () => {
    const studio = business.gameStudioState;
    if (!studio) return null;

    const active = studio.activeProject;
    const remainingMs = active ? Math.max(0, active.endsAtMs - nowMs) : 0;
    const readyToRelease = active !== null && remainingMs === 0;

    return (
      <>
        {renderPrimaryExpansionCard(
          t('businesses.detail.studioEngineTitle', {
            level: studio.engineLevel,
            max: GAME_STUDIO_CONFIG.MAX_ENGINE_LEVEL,
          }),
        )}

        <View style={styles.elevatedCard}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, styles.flexTitle]}>
              {t('businesses.detail.activeGameTitle')}
            </Text>
            <Text style={[styles.emeraldCaption, styles.noShrink]}>
              {t('businesses.detail.fanbaseLabel', {
                count: studio.fanbase.toLocaleString(i18n.language),
              })}
            </Text>
          </View>
          {active ? (
            <>
              <Text style={styles.listItemTitle}>
                {active.title} ({t(`businesses.detail.gameScopes.${active.scope}`)} •{' '}
                {t(`businesses.detail.gameGenres.${active.genre}`)})
              </Text>
              {readyToRelease ? (
                <Pressable onPress={() => releaseGameProject(business.id)} style={styles.claimBtn}>
                  <CheckCircle2 size={18} color="#FFFFFF" />
                  <Text
                    style={styles.primaryBtnText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {t('businesses.detail.releaseGameBtn')}
                  </Text>
                </Pressable>
              ) : (
                <Text style={styles.countdownText}>
                  {t('businesses.detail.timeRemaining', { duration: formatDuration(remainingMs) })}
                </Text>
              )}
            </>
          ) : (
            <Pressable
              onPress={() => setActiveTab('operations')}
              style={styles.secondaryBtn}
            >
              <Text
                style={styles.secondaryBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t('businesses.detail.newGameTitle')}
              </Text>
            </Pressable>
          )}
        </View>
      </>
    );
  };

  const renderGameStudioOperations = () => {
    const studio = business.gameStudioState;
    if (!studio) return null;

    const active = studio.activeProject;
    const scopeSpec =
      GAME_STUDIO_CONFIG.SCOPES.find((s) => s.id === selectedScope) ??
      GAME_STUDIO_CONFIG.SCOPES[0]!;
    const meetsScopeReqs =
      studio.developers >= scopeSpec.minDevs &&
      studio.artists >= scopeSpec.minArtists &&
      studio.engineLevel >= scopeSpec.minEngineLevel;
    const canStartGame =
      active === null && meetsScopeReqs && gteMoney(balance, scopeSpec.budgetCost);

    const handleLaunchGameDev = () => {
      const ok = startGameProject(
        business.id,
        gameTitle,
        selectedGenre,
        selectedScope,
        selectedFocus,
      );
      if (ok) {
        setGameTitle('');
        setActiveTab('overview');
      }
    };

    return (
      <>
        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.studioTeamTitle')}</Text>
          <Text style={styles.mutedText}>{t('businesses.detail.salaryNote')}</Text>

          <View style={styles.staffRow}>
            <View style={styles.listItemMeta}>
              <Text style={styles.listItemTitle}>
                {t('businesses.detail.developers')}: {studio.developers}
              </Text>
              <Text style={styles.dangerCaption}>
                -{formatMoney(GAME_STUDIO_CONFIG.STAFF.developer.hourlySalary, i18n.language, {
                  compact: true,
                })}
                {t('common.perHour')}
              </Text>
            </View>
            <Pressable
              onPress={() => fireGameStudioStaff(business.id, 'developer')}
              disabled={studio.developers <= 0}
              style={[styles.iconRoundBtn, studio.developers <= 0 && styles.disabledBtn]}
            >
              <Minus size={16} color={colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={() => hireGameStudioStaff(business.id, 'developer')}
              disabled={!gteMoney(balance, GAME_STUDIO_CONFIG.STAFF.developer.hireCost)}
              style={[
                styles.smallActionBtn,
                !gteMoney(balance, GAME_STUDIO_CONFIG.STAFF.developer.hireCost) &&
                  styles.disabledBtn,
              ]}
            >
              <Plus size={14} color="#FFFFFF" />
              <Text
                style={styles.smallActionText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {formatMoney(GAME_STUDIO_CONFIG.STAFF.developer.hireCost, i18n.language, {
                  compact: true,
                })}
              </Text>
            </Pressable>
          </View>

          <View style={styles.staffRow}>
            <View style={styles.listItemMeta}>
              <Text style={styles.listItemTitle}>
                {t('businesses.detail.artists')}: {studio.artists}
              </Text>
              <Text style={styles.dangerCaption}>
                -{formatMoney(GAME_STUDIO_CONFIG.STAFF.artist.hourlySalary, i18n.language, {
                  compact: true,
                })}
                {t('common.perHour')}
              </Text>
            </View>
            <Pressable
              onPress={() => fireGameStudioStaff(business.id, 'artist')}
              disabled={studio.artists <= 0}
              style={[styles.iconRoundBtn, studio.artists <= 0 && styles.disabledBtn]}
            >
              <Minus size={16} color={colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={() => hireGameStudioStaff(business.id, 'artist')}
              disabled={!gteMoney(balance, GAME_STUDIO_CONFIG.STAFF.artist.hireCost)}
              style={[
                styles.smallActionBtn,
                !gteMoney(balance, GAME_STUDIO_CONFIG.STAFF.artist.hireCost) && styles.disabledBtn,
              ]}
            >
              <Plus size={14} color="#FFFFFF" />
              <Text
                style={styles.smallActionText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {formatMoney(GAME_STUDIO_CONFIG.STAFF.artist.hireCost, i18n.language, {
                  compact: true,
                })}
              </Text>
            </Pressable>
          </View>
        </View>

        {active === null ? (
          <View style={styles.elevatedCard}>
            <Text style={styles.cardTitle}>{t('businesses.detail.newGameTitle')}</Text>
            <Text style={styles.mutedText}>{t('businesses.detail.gameTitleLabel')}</Text>
            <TextInput
              value={gameTitle}
              onChangeText={setGameTitle}
              placeholder={t('businesses.detail.gameTitlePlaceholder')}
              placeholderTextColor={colors.textMuted}
              maxLength={28}
              style={styles.textInput}
            />

            <Text style={styles.subTitle}>{t('businesses.detail.genreLabel')}</Text>
            <View style={styles.chipWrap}>
              {GAME_STUDIO_CONFIG.GENRES.map((genre) => (
                <Pressable
                  key={genre}
                  onPress={() => setSelectedGenre(genre)}
                  style={[styles.chipBtn, selectedGenre === genre && styles.chipBtnActive]}
                >
                  <Text style={[styles.chipText, selectedGenre === genre && styles.chipTextActive]}>
                    {t(`businesses.detail.gameGenres.${genre}`)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.subTitle}>{t('businesses.detail.focusLabel')}</Text>
            <View style={styles.chipWrap}>
              {GAME_STUDIO_CONFIG.FOCUSES.map((focus) => (
                <Pressable
                  key={focus}
                  onPress={() => setSelectedFocus(focus)}
                  style={[styles.chipBtn, selectedFocus === focus && styles.chipBtnActive]}
                >
                  <Text style={[styles.chipText, selectedFocus === focus && styles.chipTextActive]}>
                    {t(`businesses.detail.gameFocuses.${focus}`)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.subTitle}>{t('businesses.detail.scopeLabel')}</Text>
            <View style={styles.chipWrap}>
              {GAME_STUDIO_CONFIG.SCOPES.map((sc) => (
                <Pressable
                  key={sc.id}
                  onPress={() => setSelectedScope(sc.id)}
                  style={[styles.chipBtn, selectedScope === sc.id && styles.chipBtnActive]}
                >
                  <Text style={[styles.chipText, selectedScope === sc.id && styles.chipTextActive]}>
                    {t(sc.nameKey)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.mutedText}>
              {t('businesses.detail.scopeReq', {
                devs: scopeSpec.minDevs,
                artists: scopeSpec.minArtists,
                engine: scopeSpec.minEngineLevel,
                duration: formatDuration(scopeSpec.durationSeconds * 1000),
              })}
            </Text>

            <Pressable
              onPress={handleLaunchGameDev}
              disabled={!canStartGame}
              style={[styles.primaryBtn, !canStartGame && styles.disabledBtn]}
            >
              <Text
                style={styles.primaryBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t('businesses.detail.startGameBtn', {
                  cost: formatMoney(scopeSpec.budgetCost, i18n.language, { compact: true }),
                })}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.publishedTitle')}</Text>
          {studio.publishedGames.length === 0 ? (
            <Text style={styles.mutedText}>{t('businesses.detail.noPublishedGames')}</Text>
          ) : (
            studio.publishedGames.map((game) => (
              <View key={game.id} style={styles.listItemRow}>
                <View style={styles.listItemMeta}>
                  <Text style={styles.listItemTitle}>{game.title}</Text>
                  <Text style={styles.mutedText}>
                    {t('businesses.detail.copiesSold', {
                      copies: game.copiesSold.toLocaleString(i18n.language),
                      score: game.score.toFixed(1),
                    })}
                  </Text>
                </View>
                <Text style={[styles.emeraldCaption, styles.noShrink]}>
                  {t('businesses.detail.royaltiesPerHr', {
                    amount: formatMoney(game.hourlyRoyalty, i18n.language, { compact: true }),
                  })}
                </Text>
              </View>
            ))
          )}
        </View>
      </>
    );
  };

  const renderSaasOverview = () => {
    const saas = business.saasState;
    if (!saas) return null;

    const metrics = getSaasMetrics(saas);
    const loadPct = Math.round(metrics.serverLoadRatio * 100);

    return (
      <>
        {renderPrimaryExpansionCard(
          t('businesses.detail.addServerRack', { cost: '' }).split(' • ')[0]!,
        )}

        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.saasMetricsTitle')}</Text>
          <View style={styles.bankGrid}>
            <View style={styles.bankKpiCell}>
              <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {t('businesses.detail.subscribersLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {saas.subscribers.toLocaleString(i18n.language)}
              </Text>
            </View>
            <View style={styles.bankKpiCell}>
              <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {t('businesses.detail.qualityLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {saas.productQuality}%
              </Text>
            </View>
          </View>

          <View style={styles.rowBetween}>
            <Text style={[styles.subTitle, styles.flexTitle]}>
              {t('businesses.detail.serverLoadLabel', {
                used: saas.subscribers.toLocaleString(i18n.language),
                cap: metrics.capacity.toLocaleString(i18n.language),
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
          {metrics.isOverloaded ? (
            <Text style={styles.dangerCaption}>{t('businesses.detail.overloadWarning')}</Text>
          ) : null}

          <View style={styles.rateDivider} />
          <Text style={styles.subTitle}>{t('businesses.detail.planTierTitle')}</Text>
          <Text style={styles.mutedText}>{t('businesses.detail.planQualityHint')}</Text>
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
      </>
    );
  };

  const renderSaasOperations = () => {
    const saas = business.saasState;
    if (!saas) return null;

    const metrics = getSaasMetrics(saas);
    const canShipFeature =
      metrics.nextFeatureCost !== null && gteMoney(balance, metrics.nextFeatureCost);
    const canRunGrowth = gteMoney(balance, metrics.nextGrowthCost);
    const canHireEng =
      saas.engineers < SAAS_STARTUP_CONFIG.MAX_ENGINEERS &&
      gteMoney(balance, SAAS_STARTUP_CONFIG.ENGINEER_HIRE_COST);

    return (
      <View style={styles.elevatedCard}>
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
    );
  };

  const renderEvOverview = () => {
    const ev = business.evState;
    if (!ev) return null;

    const metrics = getEvAutomakerMetrics(ev);

    return (
      <>
        {renderPrimaryExpansionCard(
          t('businesses.detail.addAssemblyLine', { cost: '' }).split(' • ')[0]!,
        )}

        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.activeLineTitle')}</Text>
          <View style={styles.evShowcaseRow}>
            <Image
              source={getEvModelPhoto(metrics.activeModel.id)}
              style={styles.evHeroPhoto}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
            <View style={styles.listItemMeta}>
              <Text style={styles.listItemTitle}>{t(metrics.activeModel.nameKey)}</Text>
              <Text style={styles.mutedText}>
                {t('businesses.detail.unitsPerHour', { units: metrics.unitsPerHour })}
              </Text>
              <Text style={styles.emeraldCaption}>
                {t('businesses.detail.marginPerCar', {
                  amount: formatMoney(metrics.unitProfit, i18n.language, { compact: true }),
                })}
              </Text>
            </View>
          </View>

          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={1}>
                {t('businesses.detail.salePriceLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                {formatMoney(metrics.unitSalePrice, i18n.language, { compact: true })}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={1}>
                {t('businesses.detail.mfgCostLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                {formatMoney(metrics.unitMfgCost, i18n.language, { compact: true })}
              </Text>
            </View>
          </View>
        </View>
      </>
    );
  };

  const renderEvOperations = () => {
    const ev = business.evState;
    if (!ev) return null;

    const metrics = getEvAutomakerMetrics(ev);
    const canUpgradeRd = metrics.nextRdCost !== null && gteMoney(balance, metrics.nextRdCost);

    return (
      <>
        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>
            {t('businesses.detail.batteryRdTitle', {
              level: ev.batteryRdLevel,
              max: EV_AUTOMAKER_CONFIG.MAX_BATTERY_RD,
            })}
          </Text>
          <Text style={styles.mutedText}>{t('businesses.detail.batteryRdDesc')}</Text>
          <Pressable
            onPress={() => upgradeEvBatteryRd(business.id)}
            disabled={metrics.nextRdCost === null || !canUpgradeRd}
            style={[
              styles.secondaryBtn,
              (!canUpgradeRd || metrics.nextRdCost === null) && styles.disabledBtn,
            ]}
          >
            <Text
              style={styles.secondaryBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {metrics.nextRdCost === null
                ? t('common.maxLevel')
                : t('businesses.detail.upgradeRdBtn', {
                    cost: formatMoney(metrics.nextRdCost, i18n.language, { compact: true }),
                  })}
            </Text>
          </Pressable>
        </View>

        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.modelLineupTitle')}</Text>
          {EV_AUTOMAKER_CONFIG.MODELS.map((model) => {
            const unlocked = ev.unlockedModels.includes(model.id);
            const isProducing = ev.activeModelId === model.id;
            const meetsRd = ev.batteryRdLevel >= model.minRdLevel;
            const canUnlock = !unlocked && meetsRd && gteMoney(balance, model.unlockCost);

            return (
              <View key={model.id} style={styles.stackedListItem}>
                <View style={styles.stackedTopRow}>
                  <Image
                    source={getEvModelPhoto(model.id)}
                    style={styles.fleetThumb}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                  <View style={styles.listItemMeta}>
                    <Text style={styles.listItemTitle}>{t(model.nameKey)}</Text>
                    <Text style={styles.mutedText}>{t(model.descriptionKey)}</Text>
                    {!unlocked && !meetsRd ? (
                      <Text style={styles.dangerCaption}>
                        {t('businesses.detail.requiresRd', { level: model.minRdLevel })}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {isProducing ? (
                  <View style={[styles.unlockedPill, styles.selfStart]}>
                    <Text style={styles.unlockedPillText} numberOfLines={1}>
                      {t('businesses.detail.producingBadge')}
                    </Text>
                  </View>
                ) : unlocked ? (
                  <Pressable
                    onPress={() => selectEvModel(business.id, model.id)}
                    style={styles.secondaryBtnCompact}
                  >
                    <Text
                      style={styles.smallSecondaryText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                    >
                      {t('businesses.detail.selectModel')}
                    </Text>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => unlockEvModel(business.id, model.id)}
                    disabled={!canUnlock}
                    style={[styles.primaryBtnCompact, !canUnlock && styles.disabledBtn]}
                  >
                    <Text
                      style={styles.primaryBtnCompactText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                    >
                      {t('businesses.detail.unlockModel', {
                        cost: formatMoney(model.unlockCost, i18n.language, { compact: true }),
                      })}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      </>
    );
  };

  const renderEsportsOverview = () => {
    const esports = business.esportsState;
    if (!esports) return null;

    const metrics = getEsportsMetrics(esports);
    const activeTourn = esports.activeTournament;
    const activeTournSpec = activeTourn
      ? ESPORTS_CLUB_CONFIG.TOURNAMENTS.find((tr) => tr.id === activeTourn.tournamentId)
      : undefined;
    const remainingMs = activeTourn ? Math.max(0, activeTourn.endsAtMs - nowMs) : 0;
    const readyToClaim = activeTourn !== null && remainingMs === 0;

    return (
      <>
        {renderPrimaryExpansionCard(
          t('businesses.detail.upgradeArena', { cost: '' }).split(' • ')[0]!,
        )}

        <View style={styles.elevatedCard}>
          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={1}>
                {t('businesses.detail.fansLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                {esports.fans.toLocaleString(i18n.language)}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel} numberOfLines={1}>
                {t('businesses.detail.trophiesLabel')}
              </Text>
              <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
                {esports.trophies}
              </Text>
            </View>
          </View>
          <View style={styles.rowBetween}>
            <Text style={[styles.subTitle, styles.flexTitle]}>
              {t('businesses.detail.teamPowerLabel', { power: metrics.teamPower })}
            </Text>
            <Trophy size={18} color={colors.gold} />
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.min(100, metrics.teamPower)}%` }]} />
          </View>
          <Text style={styles.mutedText}>
            {t('businesses.detail.arenaCapacity', {
              seats: metrics.arenaCapacity.toLocaleString(i18n.language),
            })}
          </Text>
        </View>

        {activeTourn && activeTournSpec ? (
          <View style={styles.activeProjectCard}>
            <Text style={styles.cardTitle}>{t('businesses.detail.activeTournamentTitle')}</Text>
            <Text style={styles.listItemTitle}>{t(activeTournSpec.nameKey)}</Text>
            {readyToClaim ? (
              <Pressable onPress={() => claimEsportsTournament(business.id)} style={styles.claimBtn}>
                <CheckCircle2 size={18} color="#FFFFFF" />
                <Text
                  style={styles.primaryBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t('businesses.detail.claimTournamentBtn')}
                </Text>
              </Pressable>
            ) : (
              <Text style={styles.countdownText}>
                {t('businesses.detail.timeRemaining', { duration: formatDuration(remainingMs) })}
              </Text>
            )}
          </View>
        ) : null}

        {esports.lastResult ? (
          <View style={styles.synergyBannerCard}>
            <Trophy size={16} color={colors.emeraldDark} />
            <Text style={styles.synergyText}>
              {t('businesses.detail.lastResultBanner', {
                place: esports.lastResult.placement,
                prize: formatMoney(esports.lastResult.prizeMoney, i18n.language, { compact: true }),
                fans: esports.lastResult.fansGained.toLocaleString(i18n.language),
              })}
            </Text>
          </View>
        ) : null}
      </>
    );
  };

  const renderEsportsOperations = () => {
    const esports = business.esportsState;
    if (!esports) return null;

    const metrics = getEsportsMetrics(esports);
    const activeTourn = esports.activeTournament;
    const rosterFull = esports.roster.length >= ESPORTS_CLUB_CONFIG.MAX_ROSTER_SIZE;

    return (
      <>
        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>
            {t('businesses.detail.rosterTitle', {
              count: esports.roster.length,
              max: ESPORTS_CLUB_CONFIG.MAX_ROSTER_SIZE,
            })}
          </Text>

          {esports.roster.length === 0 ? (
            <Text style={styles.mutedText}>{t('businesses.detail.noRoster')}</Text>
          ) : (
            esports.roster.map((player) => (
              <View key={player.id} style={styles.listItemRow}>
                <View style={styles.listItemMeta}>
                  <Text style={styles.listItemTitle}>
                    {player.handle} ({t(`businesses.detail.esportsTiers.${player.tier}`)})
                  </Text>
                  <Text style={styles.dangerCaption}>
                    +{player.skill} PWR • -
                    {formatMoney(player.hourlySalary, i18n.language, { compact: true })}
                    {t('common.perHour')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => releaseEsportsPlayer(business.id, player.id)}
                  style={styles.sellIconBtn}
                >
                  <Trash2 size={16} color={colors.danger} />
                </Pressable>
              </View>
            ))
          )}

          <Text style={styles.subTitle}>{t('businesses.detail.signPlayersTitle')}</Text>
          <View style={styles.chipWrap}>
            {ESPORTS_TIERS.map((tier) => {
              const spec = ESPORTS_CLUB_CONFIG.PLAYER_TIERS[tier];
              const canSign = !rosterFull && gteMoney(balance, spec.signCost);
              return (
                <Pressable
                  key={tier}
                  onPress={() => signEsportsPlayer(business.id, tier)}
                  disabled={!canSign}
                  style={[styles.smallSecondaryBtn, !canSign && styles.disabledBtn]}
                >
                  <Text style={styles.smallSecondaryText}>
                    {t(spec.nameKey)} (+{spec.skill}) •{' '}
                    {formatMoney(spec.signCost, i18n.language, { compact: true })}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.tournamentsTitle')}</Text>
          {ESPORTS_CLUB_CONFIG.TOURNAMENTS.map((tr) => {
            const canEnter =
              activeTourn === null &&
              metrics.teamPower >= tr.minTeamPower &&
              gteMoney(balance, tr.entryFee);

            return (
              <View key={tr.id} style={styles.stackedListItem}>
                <View style={styles.listItemMeta}>
                  <Text style={styles.listItemTitle}>{t(tr.nameKey)}</Text>
                  <Text style={styles.mutedText}>
                    {t('businesses.detail.tournamentReq', {
                      power: tr.minTeamPower,
                      prize: formatMoney(tr.firstPrize, i18n.language, { compact: true }),
                      duration: formatDuration(tr.durationSeconds * 1000),
                    })}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    if (startEsportsTournament(business.id, tr.id)) {
                      setActiveTab('overview');
                    }
                  }}
                  disabled={!canEnter}
                  style={[styles.primaryBtnCompact, !canEnter && styles.disabledBtn]}
                >
                  <Text
                    style={styles.primaryBtnCompactText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {t('businesses.detail.enterTournament', {
                      cost: formatMoney(tr.entryFee, i18n.language, { compact: true }),
                    })}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </>
    );
  };

  const renderConglomerateSection = () => {
    const blueprint = MERGER_BLUEPRINTS.find((m) => m.id === business.mergerId);
    const stage = business.mergerStage ?? 1;
    const maxStage = blueprint?.stageMultipliers.length ?? 4;
    const multiplier = blueprint?.stageMultipliers[stage - 1] ?? '1.00';

    return (
      <>
        {renderPrimaryExpansionCard(
          t('businesses.detail.advanceStage', { cost: '' }).split(' • ')[0]!,
        )}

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
  };

  const resaleValue = getBusinessResaleValue(business);
  const handleSellPress = () => {
    Alert.alert(
      t('businesses.detail.sellCompanyTitle'),
      t('businesses.detail.sellCompanyConfirm', {
        name: business.name,
        value: formatMoney(resaleValue, i18n.language, { compact: false }),
      }),
      [
        { text: t('businesses.detail.cancel'), style: 'cancel' },
        {
          text: t('businesses.detail.confirmSell'),
          style: 'destructive',
          onPress: () => {
            if (sellBusiness(business.id)) {
              router.back();
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Edge-to-Edge Sector Colored Gradient Hero */}
        <LinearGradient
          colors={[...gradientColors]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.heroGradient, { paddingTop: insets.top + spacing.sm }]}
        >
          <View style={styles.heroNavRow}>
            <Pressable
              onPress={() => router.back()}
              hitSlop={12}
              style={({ pressed }) => [styles.heroIconBtn, pressed && styles.pressed]}
            >
              <ArrowLeft size={22} color="#FFFFFF" />
            </Pressable>

            <Pressable
              onPress={handleSellPress}
              style={({ pressed }) => [styles.heroSellPill, pressed && styles.pressed]}
            >
              <Trash2 size={14} color="#FFFFFF" />
              <Text
                style={styles.heroSellText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {formatMoney(resaleValue, i18n.language, { compact: true })}
              </Text>
            </Pressable>
          </View>

          <View style={styles.heroIdentity}>
            <View style={styles.heroBadgeCircle}>
              {renderHeroSectorGlyph(business.sectorId, 30, '#FFFFFF')}
            </View>
            <Text style={styles.heroTitle} numberOfLines={2}>
              {business.name}
            </Text>
          </View>
        </LinearGradient>

        {/* Floating Overlapping Income Card */}
        <View style={styles.floatingIncomeCard}>
          <View style={styles.floatingIncomeBody}>
            <Text
              style={[
                styles.floatingIncomeAmount,
                negNet ? styles.dangerText : styles.textDark,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.62}
            >
              {formatMoney(hourly.hourlyNetProfit, i18n.language, { compact: false })}
            </Text>
            <Text style={styles.floatingIncomeCaption}>
              {t('businesses.detail.incomePerHour')}
            </Text>
          </View>

          {synergyBonusPct > 0 ? (
            <View style={styles.synergyFooter}>
              <Sparkles size={14} color={colors.emeraldDark} />
              <Text style={styles.synergyFooterText}>
                {t('businesses.detail.synergyActive', { pct: synergyBonusPct })}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Compact 2-Column KPI Tiles */}
        <View style={styles.kpiRow}>
          <View style={styles.kpiTileSmall}>
            <BarChart3 size={20} color={colors.textSecondary} />
            <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {business.level}
            </Text>
            <Text style={styles.kpiLabel} numberOfLines={1}>
              {t('businesses.detail.stageLabel')}
            </Text>
          </View>
          <View style={styles.kpiTileWide}>
            <LayoutGrid size={20} color={accentColor} />
            <Text
              style={styles.kpiValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {sectorLabel}
            </Text>
            <Text style={styles.kpiLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
              {formatMoney(business.valuation, i18n.language, { compact: true })} •{' '}
              {business.employees} {t('businesses.detail.employees').toLowerCase()}
            </Text>
          </View>
        </View>

        {/* 2-Tab Switcher for Active Sectors */}
        {!business.mergerId ? (
          <View style={styles.tabSwitchContainer}>
            <Pressable
              onPress={() => setActiveTab('overview')}
              style={[styles.tabPill, activeTab === 'overview' && styles.tabPillActive]}
            >
              <Text
                style={[styles.tabPillText, activeTab === 'overview' && styles.tabPillTextActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t('businesses.detail.tabOverview')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setActiveTab('operations')}
              style={[styles.tabPill, activeTab === 'operations' && styles.tabPillActive]}
            >
              <Text
                style={[
                  styles.tabPillText,
                  activeTab === 'operations' && styles.tabPillTextActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t('businesses.detail.tabManage')}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.contentColumn}>
          {business.mergerId ? renderConglomerateSection() : null}

          {business.sectorId === 'coffee_chain'
            ? activeTab === 'overview'
              ? renderCoffeeOverview()
              : renderCoffeeOperations()
            : null}

          {business.sectorId === 'game_studio'
            ? activeTab === 'overview'
              ? renderGameStudioOverview()
              : renderGameStudioOperations()
            : null}

          {business.sectorId === 'saas_startup'
            ? activeTab === 'overview'
              ? renderSaasOverview()
              : renderSaasOperations()
            : null}

          {business.sectorId === 'ev_automaker'
            ? activeTab === 'overview'
              ? renderEvOverview()
              : renderEvOperations()
            : null}

          {business.sectorId === 'esports_club'
            ? activeTab === 'overview'
              ? renderEsportsOverview()
              : renderEsportsOperations()
            : null}
        </View>
      </ScrollView>

      {/* Pinned Always-Visible Balance Bar */}
      <StickyBalanceFooter balance={balance} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  heroGradient: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 60,
    gap: spacing.md,
  },
  heroNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroIconBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroSellPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.28)',
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
  },
  heroSellText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  heroIdentity: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  heroBadgeCircle: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    ...typography.h1,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  floatingIncomeCard: {
    marginTop: -42,
    marginHorizontal: spacing.lg,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.xl,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  floatingIncomeBody: {
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    gap: 4,
  },
  floatingIncomeAmount: {
    ...typography.display,
    fontVariant: ['tabular-nums'],
  },
  floatingIncomeCaption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  synergyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.emeraldSoft,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderTopWidth: 1,
    borderTopColor: '#D1FAE5',
  },
  synergyFooterText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
  },
  kpiRow: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    gap: spacing.md,
  },
  kpiTileSmall: {
    width: '34%',
    minWidth: 0,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: 6,
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  kpiTileWide: {
    flex: 1,
    minWidth: 0,
    backgroundColor: '#FFFFFF',
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: 6,
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  kpiValue: {
    ...typography.h2,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  kpiLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  tabSwitchContainer: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    backgroundColor: '#E2E8F0',
    borderRadius: radii.lg,
    padding: 4,
    gap: 4,
  },
  tabPill: {
    flex: 1,
    borderRadius: radii.md,
    paddingVertical: 9,
    alignItems: 'center',
  },
  tabPillActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  tabPillText: {
    ...typography.body,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  tabPillTextActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  contentColumn: {
    marginHorizontal: spacing.lg,
    gap: spacing.md,
  },
  elevatedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.md,
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  expansionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  expansionIconBox: {
    width: 34,
    height: 34,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expansionMetricBlock: {
    gap: 2,
  },
  expansionAmount: {
    ...typography.h1,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  expansionLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  growthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  growthAmount: {
    ...typography.h2,
    color: colors.emeraldDark,
    fontVariant: ['tabular-nums'],
  },
  textDark: {
    color: colors.textPrimary,
  },
  emeraldText: {
    color: colors.emeraldDark,
  },
  dangerText: {
    color: colors.danger,
  },
  synergyBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  synergyText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
    flex: 1,
    minWidth: 0,
  },
  statsStrip: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  statCell: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  statLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  statValue: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  activeProjectCard: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
    borderWidth: 1,
    borderRadius: radii.xl,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  subTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  mutedText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  badgeValue: {
    ...typography.h2,
    fontVariant: ['tabular-nums'],
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flexTitle: {
    flex: 1,
    minWidth: 0,
  },
  noShrink: {
    flexShrink: 0,
  },
  selfStart: {
    alignSelf: 'flex-start',
  },
  stackedListItem: {
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  stackedTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  primaryBtnCompact: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  primaryBtnCompactText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  secondaryBtnCompact: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    borderRadius: radii.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  primaryBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  secondaryBtn: {
    backgroundColor: colors.surface,
    borderColor: colors.borderAccent,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  secondaryBtnText: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '600',
  },
  claimBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.emerald,
    borderRadius: radii.md,
    paddingVertical: 12,
  },
  disabledBtn: {
    backgroundColor: colors.borderAccent,
    opacity: 0.7,
  },
  listItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  staffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  projectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  listItemMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  evShowcaseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  evHeroPhoto: {
    width: 112,
    height: 76,
    borderRadius: radii.md,
    backgroundColor: '#E2E8F0',
  },
  fleetThumb: {
    width: 76,
    height: 50,
    borderRadius: radii.sm,
    backgroundColor: '#E2E8F0',
    flexShrink: 0,
  },
  listItemTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  emeraldCaption: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dangerCaption: {
    ...typography.caption,
    color: colors.danger,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  smallActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  smallActionText: {
    ...typography.caption,
    color: '#FFFFFF',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  smallSecondaryBtn: {
    flexShrink: 0,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderAccent,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
  },
  smallSecondaryText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  iconRoundBtn: {
    flexShrink: 0,
    width: 34,
    height: 34,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellIconBtn: {
    flexShrink: 0,
    padding: 8,
    borderRadius: radii.md,
    backgroundColor: colors.dangerSoft,
  },
  countdownText: {
    ...typography.h2,
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  unlockedPill: {
    flexShrink: 0,
    backgroundColor: colors.emeraldSoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  unlockedPillText: {
    ...typography.caption,
    color: colors.emeraldDark,
    fontWeight: '700',
  },
  textInput: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    color: colors.textPrimary,
    ...typography.body,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chipBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  chipBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  bankGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  bankKpiCell: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 2,
  },
  progressTrack: {
    height: 8,
    backgroundColor: colors.border,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
    borderRadius: radii.full,
  },
  progressFillWarn: {
    backgroundColor: colors.danger,
  },
  rateDivider: {
    height: 1,
    backgroundColor: colors.border,
  },
  stageBarsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  stageBarSegment: {
    flex: 1,
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.border,
  },
  stageBarSegmentFilled: {
    backgroundColor: colors.primary,
  },
  pressed: {
    opacity: 0.78,
  },
});
