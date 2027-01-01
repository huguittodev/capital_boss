import { CheckCircle2, Minus, Plus, Sparkles, TrendingUp, X } from '@/components/icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  GAME_STUDIO_CONFIG,
  GAME_STUDIO_G4_CONFIG,
  GAME_STUDIO_THEMES,
  getGameThemeSynergyPreview,
} from '@/config/businesses';
import {
  getAudienceInterestPreview,
  getCreativeCompatibilityPreview,
  getEngineUpgradeBenefits,
  getFranchiseSequelStatus,
  getGameLifetimeRevenue,
  getGamePlaytestStatus,
  getGamePostLaunchCosts,
  getGameStudioMetrics,
  getGenreMasteryInfo,
  getPostLaunchAdvice,
  gteMoney,
  isG4PublishedGame,
  type EngineFailureReason,
  type GameFocusId,
  type GameGenreId,
  type GamePlaytestChoiceId,
  type GamePostLaunchAdviceTier,
  type GameScopeId,
  type GameThemeId,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';
import { formatDecimalNumber, formatDuration, formatInteger, formatMoney } from '@/utils/format';

import {
  GamePublicationModal,
  type GamePublicationModalData,
} from '../components/GamePublicationModal';
import { GameSalesCurveChart } from '../components/GameSalesCurveChart';
import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

type StudioTab = 'live' | 'create' | 'studio';
const STUDIO_TABS: readonly StudioTab[] = ['live', 'create', 'studio'];

function getAdviceColor(tier: GamePostLaunchAdviceTier): string {
  switch (tier) {
    case 'good_opportunity':
      return colors.successAccent;
    case 'limited_potential':
      return colors.warning;
    case 'low_benefit':
    case 'unavailable':
      return colors.textMuted;
  }
}

export function GameStudioSectorView({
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
  const trendingGenre = useGameStore((s) => s.gameState.economy.trendingGameGenre ?? 'rpg');
  const hireGameStudioStaff = useGameStore((s) => s.hireGameStudioStaff);
  const fireGameStudioStaff = useGameStore((s) => s.fireGameStudioStaff);
  const startGameProject = useGameStore((s) => s.startGameProject);
  const chooseGamePlaytest = useGameStore((s) => s.chooseGamePlaytest);
  const releaseGameProjectDetailed = useGameStore((s) => s.releaseGameProjectDetailed);
  const patchPublishedGame = useGameStore((s) => s.patchPublishedGame);
  const boostPublishedGame = useGameStore((s) => s.boostPublishedGame);
  const releaseGameDlc = useGameStore((s) => s.releaseGameDlc);
  const retirePublishedGame = useGameStore((s) => s.retirePublishedGame);
  const dismissGameStudioDigest = useGameStore((s) => s.dismissGameStudioDigest);

  const [tab, setTab] = useState<StudioTab>('live');
  const [gameTitle, setGameTitle] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<GameGenreId>(trendingGenre);
  const [selectedTheme, setSelectedTheme] = useState<GameThemeId>('classic');
  const [selectedScope, setSelectedScope] = useState<GameScopeId>('indie');
  const [selectedFocus, setSelectedFocus] = useState<GameFocusId>('story');
  const [selectedFranchiseId, setSelectedFranchiseId] = useState<string | null>(null);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [publicationModalData, setPublicationModalData] =
    useState<GamePublicationModalData | null>(null);
  const [releaseError, setReleaseError] = useState<EngineFailureReason | null>(null);
  const [retireConfirmGame, setRetireConfirmGame] = useState<{
    readonly id: string;
    readonly title: string;
  } | null>(null);
  const isReleasingRef = useRef(false);

  const studio = business.gameStudioState;
  if (!studio) return null;

  const active = studio.activeProject;
  const metrics = getGameStudioMetrics(studio, nowMs);
  const liveGames = studio.publishedGames.filter((g) => g.lifecyclePhase !== 'legacy_archived');
  const selectedGame = liveGames.find((g) => g.id === selectedGameId) ?? liveGames[0] ?? null;

  const remainingMs = active ? Math.max(0, active.endsAtMs - nowMs) : 0;
  const totalDevMs = active ? Math.max(1000, active.endsAtMs - active.startedAtMs) : 1000;
  const progressPct = active
    ? Math.min(100, Math.max(0, Math.round(((nowMs - active.startedAtMs) / totalDevMs) * 100)))
    : 0;
  const readyToRelease = active !== null && remainingMs === 0;
  const playtestStatus = getGamePlaytestStatus(active, nowMs);
  const digest = studio.lastOfflineDigest;

  const trendBonusPct = Math.round((Number(GAME_STUDIO_G4_CONFIG.TREND_FULL_MATCH_REV_MULT) - 1) * 100);
  const scopeSpec =
    GAME_STUDIO_G4_CONFIG.SCOPES.find((s) => s.id === selectedScope) ??
    GAME_STUDIO_G4_CONFIG.SCOPES[0]!;
  const meetsScopeReqs =
    studio.developers >= scopeSpec.minDevs &&
    studio.artists >= scopeSpec.minArtists &&
    studio.engineLevel >= scopeSpec.minEngineLevel;
  const hasFunds = gteMoney(balance, scopeSpec.budgetCost);
  const hasActiveSlot = metrics.activeTitlesCount < metrics.maxActiveTitles;
  const canStartGame = active === null && hasActiveSlot && meetsScopeReqs && hasFunds;

  const selectedFranchise = selectedFranchiseId
    ? studio.franchises.find((f) => f.id === selectedFranchiseId) ?? null
    : null;
  const effectiveGenre: GameGenreId = selectedFranchise ? selectedFranchise.genre : selectedGenre;
  const effectiveTheme: GameThemeId = selectedFranchise
    ? selectedFranchise.themeId ?? 'classic'
    : selectedTheme;
  const engineBenefits = getEngineUpgradeBenefits(studio.engineLevel);

  const handleLaunchGameDev = () => {
    const ok = startGameProject(
      business.id,
      gameTitle,
      effectiveGenre,
      selectedScope,
      selectedFocus,
      selectedFranchise?.id ?? null,
      effectiveTheme,
    );
    if (ok) {
      setGameTitle('');
      setReleaseError(null);
      setTab('live');
    }
  };

  const handlePlaytestChoice = (choice: GamePlaytestChoiceId) => {
    chooseGamePlaytest(business.id, choice);
  };

  const handleReleaseGame = () => {
    if (isReleasingRef.current) return;
    isReleasingRef.current = true;
    try {
      const res = releaseGameProjectDetailed(business.id);
      if (res.ok) {
        setReleaseError(null);
        setSelectedGameId(res.game.id);
        setPublicationModalData({
          game: res.game,
          payout: res.payout,
          fansGained: res.fansGained,
          franchiseCreated: res.franchiseCreated,
          isNewBestScore: res.isNewBestScore,
        });
      } else {
        setReleaseError(res.reason);
      }
    } finally {
      isReleasingRef.current = false;
    }
  };

  const handleTapTrendBanner = () => {
    if (!selectedFranchise) {
      setSelectedGenre(trendingGenre);
    }
    if (active === null) {
      setTab('create');
    }
  };

  const releaseErrorKey =
    releaseError === 'project_not_ready'
      ? 'businesses.detail.releaseErrorNotReady'
      : releaseError === 'invalid_action'
        ? 'businesses.detail.releaseErrorInvalid'
        : releaseError !== null
          ? 'businesses.detail.releaseErrorGeneric'
          : null;

  const totalShippedCount =
    studio.lifetimeStats?.totalGamesPublished ?? studio.compactHistory.length;

  return (
    <>
      <GamePublicationModal
        visible={publicationModalData !== null}
        data={publicationModalData}
        locale={i18n.language}
        onClose={() => setPublicationModalData(null)}
        onViewLive={() => {
          setPublicationModalData(null);
          setTab('live');
        }}
        onStartNext={() => {
          setPublicationModalData(null);
          setTab('create');
        }}
      />

      <Modal
        visible={retireConfirmGame !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRetireConfirmGame(null)}
      >
        <View style={localStyles.confirmBackdrop}>
          <View style={localStyles.confirmCard}>
            <ScrollView
              bounces={false}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={localStyles.confirmScrollContent}
            >
              <Text style={styles.cardTitle}>
                {t('businesses.detail.retireConfirmTitle', {
                  title: retireConfirmGame?.title ?? '',
                })}
              </Text>
              <Text style={styles.mutedText}>{t('businesses.detail.retireConfirmBody')}</Text>
              <View style={localStyles.confirmBtnRow}>
                <Pressable
                  onPress={() => setRetireConfirmGame(null)}
                  style={[styles.smallSecondaryBtn, localStyles.flexBtn]}
                  accessibilityRole="button"
                >
                  <Text style={styles.smallSecondaryText}>
                    {t('businesses.detail.retireCancelBtn')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    if (retireConfirmGame) {
                      retirePublishedGame(business.id, retireConfirmGame.id);
                      setRetireConfirmGame(null);
                    }
                  }}
                  style={[localStyles.dangerBtn, localStyles.flexBtn]}
                  accessibilityRole="button"
                >
                  <Text style={styles.smallActionText}>
                    {t('businesses.detail.retireConfirmBtn')}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Pressable
        onPress={handleTapTrendBanner}
        style={localStyles.trendBanner}
        accessibilityRole="button"
      >
        <TrendingUp size={15} color={colors.primaryAccent} />
        <Text style={localStyles.trendBannerText} numberOfLines={2}>
          {t('businesses.detail.newspaperTrendBanner', {
            genre: t(`businesses.detail.gameGenres.${trendingGenre}`),
            bonus: trendBonusPct,
          })}
        </Text>
      </Pressable>

      <View style={styles.sectorTabBar}>
        {STUDIO_TABS.map((key) => {
          const badge =
            key === 'live' && liveGames.length > 0 ? ` (${liveGames.length})` : '';
          return (
            <Pressable
              key={key}
              onPress={() => setTab(key)}
              style={[styles.sectorTabPill, tab === key && styles.tabPillActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === key }}
            >
              <Text
                style={[styles.sectorTabText, tab === key && styles.tabPillTextActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {t(`businesses.detail.studioTabs.${key}`)}
                {badge}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'live' ? (
        <>
          {releaseErrorKey ? (
            <View style={styles.elevatedCard}>
              <View style={styles.rowBetween}>
                <Text style={[styles.dangerCaption, styles.flexTitle]}>{t(releaseErrorKey)}</Text>
                <Pressable onPress={() => setReleaseError(null)} hitSlop={8}>
                  <X size={16} color={colors.textSecondary} />
                </Pressable>
              </View>
            </View>
          ) : null}

          {digest ? (
            <View style={styles.activeProjectCard}>
              <View style={styles.rowBetween}>
                <View style={styles.headerTitleRow}>
                  <Sparkles size={18} color={colors.primaryAccent} />
                  <Text
                    style={[styles.cardTitle, styles.flexTitle]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  >
                    {t('businesses.detail.offlineDigestTitle')}
                  </Text>
                </View>
                <Pressable onPress={() => dismissGameStudioDigest(business.id)} hitSlop={8}>
                  <X size={18} color={colors.textSecondary} />
                </Pressable>
              </View>
              {digest.reviewsRevealedCount > 0 ? (
                <Text style={styles.mutedText}>
                  {t('businesses.detail.offlineDigestReviews', {
                    count: digest.reviewsRevealedCount,
                  })}
                </Text>
              ) : null}
              {digest.copiesSoldDelta > 0 ? (
                <Text style={styles.mutedText}>
                  {t('businesses.detail.offlineDigestCopies', {
                    count: formatInteger(digest.copiesSoldDelta, i18n.language),
                  })}
                </Text>
              ) : null}
              {(digest.fansGainedDelta ?? 0) > 0 ? (
                <Text style={styles.mutedText}>
                  {t('businesses.detail.offlineDigestFans', {
                    count: formatInteger(digest.fansGainedDelta ?? 0, i18n.language),
                  })}
                </Text>
              ) : null}
              <Text style={styles.emeraldCaption}>
                {t('businesses.detail.offlineDigestRevenue', {
                  amount: formatMoney(digest.catalogRevenueEarned, i18n.language, {
                    compact: true,
                  }),
                })}
              </Text>
              {digest.retiredGameTitles.length > 0 ? (
                <Text style={styles.mutedText}>
                  {t('businesses.detail.offlineDigestRetired', {
                    titles: digest.retiredGameTitles.join(', '),
                  })}
                </Text>
              ) : null}
              <Pressable
                onPress={() => dismissGameStudioDigest(business.id)}
                style={styles.smallSecondaryBtn}
              >
                <Text style={styles.smallSecondaryText}>
                  {t('businesses.detail.dismissDigestBtn')}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.elevatedCard}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, styles.flexTitle]}>
                {t('businesses.detail.activeGameTitle')}
              </Text>
              <Text style={[styles.emeraldCaption, styles.noShrink]}>
                {t('businesses.detail.fanbaseLabel', {
                  count: formatInteger(studio.fanbase, i18n.language),
                })}
              </Text>
            </View>
            <Text style={styles.mutedText}>
              {t('businesses.detail.studioCashflowBreakdown', {
                royalties: formatMoney(metrics.hourlyRoyalties, i18n.language, { compact: true }),
                payroll: formatMoney(metrics.hourlySalaries, i18n.language, { compact: true }),
                net: formatMoney(metrics.hourlyNetProfit, i18n.language, { compact: true }),
              })}
            </Text>

            {active ? (
              <>
                <Text style={styles.listItemTitle}>
                  {active.title} ({t(`businesses.detail.gameScopes.${active.scope}`)} •{' '}
                  {t(`businesses.detail.gameGenres.${active.genre}`)}
                  {active.themeId && active.themeId !== 'classic'
                    ? ` • ${t(`businesses.detail.gameThemes.${active.themeId}.name`)}`
                    : ''}
                  )
                </Text>
                <View style={localStyles.progressTrack}>
                  <View style={[localStyles.progressFill, { width: `${progressPct}%` }]} />
                </View>

                {readyToRelease ? (
                  <Pressable
                    onPress={handleReleaseGame}
                    style={styles.claimBtn}
                    accessibilityRole="button"
                  >
                    <CheckCircle2 size={18} color="#FFFFFF" />
                    <Text style={styles.claimBtnText}>
                      {t('businesses.detail.releaseGameBtn')}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={styles.countdownText}>
                    {progressPct}% •{' '}
                    {t('businesses.detail.timeRemaining', {
                      duration: formatDuration(remainingMs, i18n.language),
                    })}
                  </Text>
                )}

                {active.playtestChoice ? (
                  <View style={styles.unlockedPill}>
                    <Text style={styles.unlockedPillText}>
                      {t('businesses.detail.playtestResolvedTag', {
                        choice: t(`businesses.detail.playtestChoiceNames.${active.playtestChoice}`),
                      })}
                    </Text>
                  </View>
                ) : null}

                {playtestStatus.status === 'available' ? (
                  <View style={localStyles.playtestCard}>
                    <Text style={styles.subTitle}>{t('businesses.detail.playtestCardTitle')}</Text>
                    <Text style={styles.mutedText}>{t('businesses.detail.playtestCardDesc')}</Text>
                    <Pressable
                      onPress={() => handlePlaytestChoice('polish_craft')}
                      disabled={!gteMoney(balance, playtestStatus.polishCost)}
                      style={[
                        localStyles.playtestOption,
                        !gteMoney(balance, playtestStatus.polishCost) && styles.disabledBtn,
                      ]}
                      accessibilityRole="button"
                    >
                      <Text style={localStyles.playtestOptionTitle}>
                        {t('businesses.detail.playtestPolishTitle')}
                      </Text>
                      <Text style={styles.mutedText}>
                        {t('businesses.detail.playtestPolishDesc', {
                          cost: formatMoney(playtestStatus.polishCost, i18n.language, {
                            compact: true,
                          }),
                          duration: formatDuration(playtestStatus.polishExtraMs, i18n.language),
                        })}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handlePlaytestChoice('launch_teaser')}
                      disabled={!gteMoney(balance, playtestStatus.teaserCost)}
                      style={[
                        localStyles.playtestOption,
                        !gteMoney(balance, playtestStatus.teaserCost) && styles.disabledBtn,
                      ]}
                      accessibilityRole="button"
                    >
                      <Text style={localStyles.playtestOptionTitle}>
                        {t('businesses.detail.playtestTeaserTitle')}
                      </Text>
                      <Text style={styles.mutedText}>
                        {t('businesses.detail.playtestTeaserDesc', {
                          cost: formatMoney(playtestStatus.teaserCost, i18n.language, {
                            compact: true,
                          }),
                        })}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handlePlaytestChoice('stay_on_schedule')}
                      style={localStyles.playtestOption}
                      accessibilityRole="button"
                    >
                      <Text style={localStyles.playtestOptionTitle}>
                        {t('businesses.detail.playtestScheduleTitle')}
                      </Text>
                      <Text style={styles.mutedText}>
                        {t('businesses.detail.playtestScheduleDesc')}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </>
            ) : (
              <Pressable
                onPress={() => setTab('create')}
                style={styles.primaryBtn}
                accessibilityRole="button"
              >
                <Text
                  style={styles.primaryBtnText}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {t('businesses.detail.newGameTitle')}
                </Text>
              </Pressable>
            )}
          </View>

          <View style={styles.elevatedCard}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, styles.flexTitle]}>
                {t('businesses.detail.activeCatalogLimit', {
                  active: metrics.activeTitlesCount,
                  max: metrics.maxActiveTitles,
                })}
              </Text>
              <Text style={[styles.mutedText, styles.noShrink]}>
                {t('businesses.detail.totalGamesShipped', {
                  count: totalShippedCount,
                })}
              </Text>
            </View>

            {liveGames.length === 0 ? (
              <Text style={styles.mutedText}>{t('businesses.detail.noPublishedGames')}</Text>
            ) : (
              <>
                <View style={styles.chipWrap}>
                  {liveGames.map((g) => (
                    <Pressable
                      key={g.id}
                      onPress={() => setSelectedGameId(g.id)}
                      style={[
                        styles.chipBtn,
                        selectedGame?.id === g.id && styles.chipBtnActive,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: selectedGame?.id === g.id }}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selectedGame?.id === g.id && styles.chipTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {g.title}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {selectedGame ? (
                  <LiveGameSpotlightCard
                    game={selectedGame}
                    balance={balance}
                    nowMs={nowMs}
                    accentColor={accentColor}
                    locale={i18n.language}
                    onPatch={() => patchPublishedGame(business.id, selectedGame.id)}
                    onBoost={() => boostPublishedGame(business.id, selectedGame.id)}
                    onDlc={() => releaseGameDlc(business.id, selectedGame.id)}
                    onRequestRetire={() =>
                      setRetireConfirmGame({ id: selectedGame.id, title: selectedGame.title })
                    }
                  />
                ) : null}
              </>
            )}
          </View>
        </>
      ) : null}

      {tab === 'create' ? (
        <View style={styles.elevatedCard}>
          <Text style={styles.cardTitle}>{t('businesses.detail.newGameTitle')}</Text>

          {active !== null ? (
            <Text style={styles.mutedText}>
              {t('businesses.detail.activeProjectWaiting', { title: active.title })}
            </Text>
          ) : (
            <>
              {studio.franchises.length > 0 ? (
                <>
                  <Text style={styles.subTitle}>{t('businesses.detail.sequelOptionTitle')}</Text>
                  <View style={styles.chipWrap}>
                    <Pressable
                      onPress={() => setSelectedFranchiseId(null)}
                      style={[
                        styles.chipBtn,
                        selectedFranchiseId === null && styles.chipBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selectedFranchiseId === null && styles.chipTextActive,
                        ]}
                      >
                        {t('businesses.detail.originalIpOption')}
                      </Text>
                    </Pressable>
                    {studio.franchises.map((fr) => {
                      const sq = getFranchiseSequelStatus(fr, nowMs);
                      return (
                        <Pressable
                          key={fr.id}
                          onPress={() => setSelectedFranchiseId(fr.id)}
                          style={[
                            styles.chipBtn,
                            selectedFranchiseId === fr.id && styles.chipBtnActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              selectedFranchiseId === fr.id && styles.chipTextActive,
                            ]}
                          >
                            {t('businesses.detail.franchiseTag', {
                              name: fr.name,
                              num: fr.installments + 1,
                            })}{' '}
                            •{' '}
                            {sq.canReleaseWithoutPenalty
                              ? t('businesses.detail.sequelReadyTag', { hype: sq.hypeBonusPct })
                              : t('businesses.detail.sequelCooldownTag', {
                                  duration: formatDuration(sq.cooldownRemainingMs, i18n.language),
                                })}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : null}

              <Text style={styles.mutedText}>{t('businesses.detail.gameTitleLabel')}</Text>
              <TextInput
                value={gameTitle}
                onChangeText={setGameTitle}
                placeholder={
                  selectedFranchise
                    ? `${selectedFranchise.name} ${selectedFranchise.installments + 1}`
                    : t('businesses.detail.gameTitlePlaceholder')
                }
                placeholderTextColor={colors.textMuted}
                maxLength={28}
                style={styles.textInput}
              />

              <Text style={styles.subTitle}>{t('businesses.detail.genreLabel')}</Text>
              <View style={localStyles.optionGrid}>
                {GAME_STUDIO_CONFIG.GENRES.map((genre) => {
                  const isSelected = effectiveGenre === genre;
                  const isTrend = genre === trendingGenre;
                  const mastery = getGenreMasteryInfo(studio, genre);
                  const interest = getAudienceInterestPreview(
                    studio,
                    genre,
                    selectedFocus,
                    nowMs,
                    selectedScope,
                  );
                  return (
                    <Pressable
                      key={genre}
                      disabled={selectedFranchise !== null}
                      onPress={() => setSelectedGenre(genre)}
                      style={[
                        localStyles.optionCard,
                        isSelected && localStyles.optionCardActive,
                        selectedFranchise !== null && !isSelected && styles.disabledBtn,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected, disabled: selectedFranchise !== null }}
                    >
                      <Text style={localStyles.optionCardTitle}>
                        {t(`businesses.detail.gameGenres.${genre}`)}
                      </Text>
                      <View style={localStyles.miniBadgeRow}>
                        {isTrend ? (
                          <Text style={localStyles.trendBadge}>
                            {t('businesses.detail.trendShortTag', { bonus: trendBonusPct })}
                          </Text>
                        ) : null}
                        <Text
                          style={[
                            localStyles.interestBadge,
                            interest.level === 'saturated' && localStyles.saturatedBadge,
                          ]}
                        >
                          {t(`businesses.detail.audienceInterestLabel.${interest.level}`)}
                        </Text>
                        {mastery.stars > 0 ? (
                          <Text style={localStyles.masteryBadge}>
                            {t('businesses.detail.masteryStarsLabel', { stars: mastery.stars })}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.subTitle}>{t('businesses.detail.themeLabel')}</Text>
              <View style={localStyles.optionGrid}>
                {GAME_STUDIO_THEMES.map((theme) => {
                  const isSelected = effectiveTheme === theme.id;
                  const synergy = getGameThemeSynergyPreview(effectiveGenre, theme.id);
                  const disabledByFranchise = selectedFranchise !== null;
                  return (
                    <Pressable
                      key={theme.id}
                      disabled={disabledByFranchise}
                      onPress={() => setSelectedTheme(theme.id)}
                      style={[
                        localStyles.optionCard,
                        isSelected && localStyles.optionCardActive,
                        disabledByFranchise && !isSelected && styles.disabledBtn,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected, disabled: disabledByFranchise }}
                    >
                      <Text style={localStyles.optionCardTitle} numberOfLines={2}>
                        {t(theme.nameKey)}
                      </Text>
                      {theme.eraLabel ? (
                        <Text style={localStyles.fitHintText} numberOfLines={1}>{theme.eraLabel}</Text>
                      ) : null}
                      <Text style={localStyles.fitHintText} numberOfLines={2}>{t(theme.tagKey)}</Text>
                      {synergy.hasSynergy ? (
                        <View style={localStyles.miniBadgeRow}>
                          <Text style={localStyles.interestBadge}>
                            {t('businesses.detail.themeSynergyBadge')}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.subTitle}>{t('businesses.detail.focusLabel')}</Text>
              <View style={localStyles.optionGrid}>
                {GAME_STUDIO_CONFIG.FOCUSES.map((focus) => {
                  const compat = getCreativeCompatibilityPreview(effectiveGenre, focus);
                  const isSelected = selectedFocus === focus;
                  return (
                    <Pressable
                      key={focus}
                      onPress={() => setSelectedFocus(focus)}
                      style={[
                        localStyles.optionCard,
                        isSelected && localStyles.optionCardActive,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                    >
                      <Text style={localStyles.optionCardTitle}>
                        {t(`businesses.detail.gameFocuses.${focus}`)}
                      </Text>
                      <Text
                        style={[
                          localStyles.fitTierText,
                          compat.tier === 'strong' && localStyles.fitStrong,
                          compat.tier === 'experimental' && localStyles.fitExp,
                        ]}
                      >
                        {t(`businesses.detail.fitTiers.${compat.tier}`)}
                      </Text>
                      <Text style={localStyles.fitHintText}>
                        {t(`businesses.detail.fitRoleHints.${compat.tier}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.subTitle}>{t('businesses.detail.scopeLabel')}</Text>
              <View style={localStyles.optionGrid}>
                {GAME_STUDIO_G4_CONFIG.SCOPES.map((sc) => {
                  const isSelected = selectedScope === sc.id;
                  const unlocked =
                    studio.developers >= sc.minDevs &&
                    studio.artists >= sc.minArtists &&
                    studio.engineLevel >= sc.minEngineLevel;
                  return (
                    <Pressable
                      key={sc.id}
                      onPress={() => setSelectedScope(sc.id)}
                      style={[
                        localStyles.optionCard,
                        isSelected && localStyles.optionCardActive,
                        !unlocked && localStyles.optionCardLocked,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                    >
                      <Text style={localStyles.optionCardTitle}>{t(sc.nameKey)}</Text>
                      <Text style={localStyles.fitHintText}>
                        {t('businesses.detail.scopeDetails', {
                          cost: formatMoney(sc.budgetCost, i18n.language, { compact: true }),
                          duration: formatDuration(sc.durationSeconds * 1000, i18n.language),
                          devs: sc.minDevs,
                          artists: sc.minArtists,
                          engine: sc.minEngineLevel,
                        })}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={localStyles.previewBox}>
                <Text style={styles.subTitle}>{t('businesses.detail.creationPreviewTitle')}</Text>
                <Text style={styles.mutedText}>{t('businesses.detail.creationPreviewBody')}</Text>
                {!meetsScopeReqs ? (
                  <Text style={styles.dangerCaption}>
                    {t('businesses.detail.creationRequirementsUnmet')}
                  </Text>
                ) : !hasFunds ? (
                  <Text style={styles.dangerCaption}>
                    {t('businesses.detail.creationInsufficientFunds')}
                  </Text>
                ) : null}
              </View>

              <Pressable
                onPress={handleLaunchGameDev}
                disabled={!canStartGame}
                style={[styles.primaryBtn, !canStartGame && styles.disabledBtn]}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canStartGame }}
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
            </>
          )}
        </View>
      ) : null}

      {tab === 'studio' ? (
        <>
          <PrimaryExpansionCard
            sectorId={business.sectorId}
            accentColor={accentColor}
            actionTitle={t('businesses.detail.studioEngineTitle', {
              level: studio.engineLevel,
              max: GAME_STUDIO_CONFIG.MAX_ENGINE_LEVEL,
            })}
            upgradeCost={upgradeCost}
            expectedGrowth={expectedGrowth}
            canUpgrade={canUpgrade}
            showPositiveGrowth={showPositiveGrowth}
            onUpgrade={onUpgrade}
          />

          {engineBenefits.nextLevel !== null ? (
            <View style={styles.elevatedCard}>
              <Text style={styles.subTitle}>{t('businesses.detail.engineBenefitsTitle')}</Text>
              <Text style={styles.emeraldCaption}>
                •{' '}
                {t('businesses.detail.engineBenefitQuality', {
                  bonus: formatDecimalNumber(engineBenefits.qualityBonusDelta, i18n.language, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }),
                })}
              </Text>
              <Text style={styles.mutedText}>
                •{' '}
                {t('businesses.detail.engineBenefitSlots', {
                  slots: engineBenefits.maxActiveTitlesAfter,
                })}
              </Text>
              {engineBenefits.unlockedScope ? (
                <Text style={styles.emeraldCaption}>
                  •{' '}
                  {t('businesses.detail.engineBenefitScope', {
                    scope: t(`businesses.detail.gameScopes.${engineBenefits.unlockedScope}`),
                  })}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.elevatedCard}>
            <View style={styles.rowBetween}>
              <Text style={[styles.cardTitle, styles.flexTitle]}>
                {t('businesses.detail.studioTeamTitle')}
              </Text>
              <Text style={[styles.emeraldCaption, styles.noShrink]}>
                {t('businesses.detail.fanbaseLabel', {
                  count: formatInteger(studio.fanbase, i18n.language),
                })}
              </Text>
            </View>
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
                accessibilityRole="button"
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
                accessibilityRole="button"
              >
                <Plus size={14} color="#FFFFFF" />
                <Text style={styles.smallActionText}>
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
                accessibilityRole="button"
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
                accessibilityRole="button"
              >
                <Plus size={14} color="#FFFFFF" />
                <Text style={styles.smallActionText}>
                  {formatMoney(GAME_STUDIO_CONFIG.STAFF.artist.hireCost, i18n.language, {
                    compact: true,
                  })}
                </Text>
              </Pressable>
            </View>
          </View>

          {studio.lifetimeStats && studio.lifetimeStats.totalGamesPublished > 0 ? (
            <View style={styles.elevatedCard}>
              <Text style={styles.cardTitle}>{t('businesses.detail.lifetimeStatsTitle')}</Text>
              <Text style={styles.emeraldCaption}>
                {t('businesses.detail.lifetimeRevenueLabel', {
                  amount: formatMoney(studio.lifetimeStats.lifetimeRevenueGross, i18n.language, {
                    compact: true,
                  }),
                })}
              </Text>
              {studio.lifetimeStats.bestGameTitle ? (
                <Text style={styles.mutedText}>
                  {t('businesses.detail.bestScoreRecord', {
                    title: studio.lifetimeStats.bestGameTitle,
                    score: formatDecimalNumber(studio.lifetimeStats.bestScore, i18n.language, {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    }),
                  })}
                </Text>
              ) : null}
              {studio.lifetimeStats.topGrossTitle ? (
                <Text style={styles.mutedText}>
                  {t('businesses.detail.topGrossRecord', {
                    title: studio.lifetimeStats.topGrossTitle,
                    amount: formatMoney(studio.lifetimeStats.topGrossRevenue, i18n.language, {
                      compact: true,
                    }),
                  })}
                </Text>
              ) : null}
            </View>
          ) : null}

          {studio.franchises.length > 0 ? (
            <View style={styles.elevatedCard}>
              <Text style={styles.cardTitle}>{t('businesses.detail.franchisesTitle')}</Text>
              {studio.franchises.map((fr) => {
                const sq = getFranchiseSequelStatus(fr, nowMs);
                return (
                  <View key={fr.id} style={styles.listItemRow}>
                    <View style={styles.listItemMeta}>
                      <Text style={styles.listItemTitle} numberOfLines={1}>
                        {fr.name}
                      </Text>
                      <Text style={styles.mutedText} numberOfLines={1}>
                        {t('businesses.detail.franchiseLine', {
                          level: fr.reputationLevel,
                          count: fr.installments,
                          copies: formatInteger(fr.totalCopiesSold, i18n.language),
                        })}
                      </Text>
                      <Text style={styles.mutedText} numberOfLines={1}>
                        {sq.canReleaseWithoutPenalty
                          ? t('businesses.detail.sequelReadyTag', { hype: sq.hypeBonusPct })
                          : t('businesses.detail.sequelCooldownTag', {
                              duration: formatDuration(sq.cooldownRemainingMs, i18n.language),
                            })}
                        {sq.expectationPenalty > 0
                          ? ` • ${t('businesses.detail.sequelExpectationNote', {
                              penalty: formatDecimalNumber(sq.expectationPenalty, i18n.language, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              }),
                            })}`
                          : ''}
                      </Text>
                    </View>
                    <Text style={[styles.emeraldCaption, styles.noShrink]}>
                      {formatMoney(fr.totalRevenueEarned, i18n.language, { compact: true })}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          {studio.archivedGames.length > 0 ? (
            <View style={styles.elevatedCard}>
              <Text style={styles.cardTitle}>
                {t('businesses.detail.archivedGamesTitle', {
                  count: studio.archivedGames.length,
                })}
              </Text>
              {studio.archivedGames.slice(0, 8).map((game) => (
                <View key={game.id} style={styles.listItemRow}>
                  <View style={styles.listItemMeta}>
                    <Text style={styles.listItemTitle} numberOfLines={1}>
                      {game.title}
                    </Text>
                    <Text style={styles.mutedText} numberOfLines={1}>
                      {t('businesses.detail.copiesSold', {
                        copies: formatInteger(game.copiesSold, i18n.language),
                        score: formatDecimalNumber(game.score, i18n.language, {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        }),
                      })}
                    </Text>
                  </View>
                  <Text style={[styles.mutedText, styles.noShrink]}>
                    {t('businesses.detail.totalRevenueCombinedLabel', {
                      amount: formatMoney(getGameLifetimeRevenue(game), i18n.language, {
                        compact: true,
                      }),
                    })}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </>
  );
}

interface SpotlightProps {
  readonly game: NonNullable<
    SectorDetailViewProps['business']['gameStudioState']
  >['publishedGames'][number];
  readonly balance: string;
  readonly nowMs: number;
  readonly accentColor: string;
  readonly locale: string;
  readonly onPatch: () => void;
  readonly onBoost: () => void;
  readonly onDlc: () => void;
  readonly onRequestRetire: () => void;
}

function LiveGameSpotlightCard({
  game,
  balance,
  nowMs,
  accentColor,
  locale,
  onPatch,
  onBoost,
  onDlc,
  onRequestRetire,
}: SpotlightProps) {
  const { t } = useTranslation();
  const isG4 = isG4PublishedGame(game);
  const { patchCost, boostCost, dlcCost } = getGamePostLaunchCosts(game);
  const advice = getPostLaunchAdvice(game, nowMs);
  const boostRemainingMs =
    game.boostEndsAtMs !== null && nowMs < game.boostEndsAtMs ? game.boostEndsAtMs - nowMs : 0;
  const revealedReviews = game.reviews.filter((r) => nowMs >= r.revealsAtMs);
  const nextReview = game.reviews.find((r) => nowMs < r.revealsAtMs);
  const dlcMinScore = isG4 ? GAME_STUDIO_G4_CONFIG.DLC_MIN_SCORE : GAME_STUDIO_CONFIG.DLC_MIN_SCORE;
  const lifetimeRevenue = getGameLifetimeRevenue(game);

  const canPatch = game.patchedAtMs === null && gteMoney(balance, patchCost);
  const canBoost =
    boostRemainingMs === 0 &&
    advice.marketingCooldownRemainingMs === 0 &&
    advice.marketingCampaignsRemaining > 0 &&
    gteMoney(balance, boostCost);
  const canDlc =
    game.dlcReleasedAtMs === null && game.score >= dlcMinScore && gteMoney(balance, dlcCost);

  return (
    <View style={styles.subCardBox}>
      <View style={styles.listItemMeta}>
        <Text style={styles.listItemTitle} numberOfLines={2}>
          {game.title}
        </Text>
        {game.themeId && game.themeId !== 'classic' ? (
          <Text style={styles.emeraldCaption} numberOfLines={1}>
            {t(`businesses.detail.gameThemes.${game.themeId}.name`)}
          </Text>
        ) : null}
        <Text style={styles.mutedText} numberOfLines={2}>
          {t('businesses.detail.copiesSold', {
            copies: formatInteger(game.copiesSold, locale),
            score: formatDecimalNumber(game.originalScore ?? game.score, locale, {
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            }),
          })}
        </Text>
      </View>

      <View style={styles.actionWrapRow}>
        {game.wasTrendingLaunch ? (
          <View style={styles.unlockedPill}>
            <Text style={styles.unlockedPillText}>{t('businesses.detail.trendingLaunchTag')}</Text>
          </View>
        ) : null}
        {game.commercialTier ? (
          <View style={styles.phaseBadge}>
            <Text style={styles.phaseBadgeText}>
              {t(`businesses.detail.commercialTiers.${game.commercialTier}`)}
            </Text>
          </View>
        ) : null}
        <View style={styles.phaseBadge}>
          <Text style={styles.phaseBadgeText}>
            {t(`businesses.detail.gamePhases.${game.lifecyclePhase}`)}
          </Text>
        </View>
      </View>

      <View style={styles.rowBetween}>
        <Text style={styles.emeraldCaption}>
          {t('businesses.detail.royaltiesPerHr', {
            amount: formatMoney(game.hourlyRoyalty, locale, { compact: true }),
          })}
        </Text>
        <Text style={styles.mutedText}>
          {t('businesses.detail.catalogRoyaltiesLabel', {
            amount: formatMoney(game.totalRevenueEarned, locale, { compact: true }),
          })}
        </Text>
      </View>

      <View style={styles.rowBetween}>
        {game.launchPayout !== undefined ? (
          <Text style={styles.mutedText}>
            {t('businesses.detail.launchRevenueLabel', {
              amount: formatMoney(game.launchPayout, locale, { compact: true }),
            })}
          </Text>
        ) : (
          <View />
        )}
        <Text style={styles.emeraldCaption}>
          {t('businesses.detail.totalRevenueCombinedLabel', {
            amount: formatMoney(lifetimeRevenue, locale, { compact: true }),
          })}
        </Text>
      </View>

      {game.dlcLaunchPayout ? (
        <Text style={styles.mutedText}>
          {t('businesses.detail.dlcPayoutLabel', {
            amount: formatMoney(game.dlcLaunchPayout, locale, { compact: true }),
          })}
        </Text>
      ) : null}

      <GameSalesCurveChart
        history={game.salesCurveHistory}
        accentColor={accentColor}
        locale={locale}
        title={t('businesses.detail.salesCurveTitle')}
        perHourLabel={t('common.perHour')}
      />

      {game.reviewReasons && game.reviewReasons.length > 0 ? (
        <View style={styles.actionWrapRow}>
          {game.reviewReasons.map((code) => (
            <View key={code} style={localStyles.reasonChip}>
              <Text style={localStyles.reasonChipText}>
                {t(`businesses.detail.reviewReasons.${code}`)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={styles.subTitle}>{t('businesses.detail.reviewsTitle')}</Text>
      {revealedReviews.length === 0 ? (
        <Text style={styles.mutedText}>
          {nextReview
            ? t('businesses.detail.reviewsPending', {
                duration: formatDuration(Math.max(0, nextReview.revealsAtMs - nowMs), locale),
              })
            : t('businesses.detail.noRevealedReviews')}
        </Text>
      ) : (
        revealedReviews.map((rev) => (
          <View key={rev.id} style={styles.rowBetween}>
            <View style={styles.listItemMeta}>
              <Text style={styles.subTitle} numberOfLines={1}>
                {t(`businesses.detail.reviewOutlets.${rev.outletKey}`)}
              </Text>
              <Text style={styles.mutedText} numberOfLines={2}>
                {t(rev.quoteKey)}
              </Text>
            </View>
            <Text style={[styles.emeraldCaption, styles.noShrink]}>
              ★{' '}
              {formatDecimalNumber(rev.score, locale, {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
            </Text>
          </View>
        ))
      )}

      <View style={localStyles.postLaunchCol}>
        <View style={localStyles.postLaunchItem}>
          <View style={styles.listItemMeta}>
            <Text style={localStyles.adviceTag}>
              <Text style={{ color: getAdviceColor(advice.patch) }}>
                ● {t(`businesses.detail.adviceTiers.${advice.patch}`)}
              </Text>
            </Text>
          </View>
          {game.patchedAtMs !== null ? (
            <View style={styles.unlockedPill}>
              <Text style={styles.unlockedPillText}>{t('businesses.detail.patchedTag')}</Text>
            </View>
          ) : (
            <Pressable
              onPress={onPatch}
              disabled={!canPatch}
              style={[styles.smallActionBtn, !canPatch && styles.disabledBtn]}
              accessibilityRole="button"
            >
              <Text style={styles.smallActionText}>
                {t('businesses.detail.patchBtn', {
                  cost: formatMoney(patchCost, locale, { compact: true }),
                })}
              </Text>
            </Pressable>
          )}
        </View>

        <View style={localStyles.postLaunchItem}>
          <View style={styles.listItemMeta}>
            <Text style={localStyles.adviceTag}>
              <Text style={{ color: getAdviceColor(advice.boost) }}>
                ● {t(`businesses.detail.adviceTiers.${advice.boost}`)}
              </Text>
              {isG4
                ? ` • ${t('businesses.detail.marketingRemainingLabel', {
                    count: advice.marketingCampaignsRemaining,
                  })}`
                : ''}
            </Text>
          </View>
          {boostRemainingMs > 0 ? (
            <View style={styles.unlockedPill}>
              <Text style={styles.unlockedPillText}>
                {t('businesses.detail.boostActiveTag', {
                  duration: formatDuration(boostRemainingMs, locale),
                })}
              </Text>
            </View>
          ) : advice.marketingCooldownRemainingMs > 0 ? (
            <View style={styles.phaseBadge}>
              <Text style={styles.phaseBadgeText}>
                {t('businesses.detail.marketingCooldownLabel', {
                  duration: formatDuration(advice.marketingCooldownRemainingMs, locale),
                })}
              </Text>
            </View>
          ) : (
            <Pressable
              onPress={onBoost}
              disabled={!canBoost}
              style={[styles.smallActionBtn, !canBoost && styles.disabledBtn]}
              accessibilityRole="button"
            >
              <TrendingUp size={13} color="#FFFFFF" />
              <Text style={styles.smallActionText}>
                {t('businesses.detail.boostBtn', {
                  cost: formatMoney(boostCost, locale, { compact: true }),
                })}
              </Text>
            </Pressable>
          )}
        </View>

        <View style={localStyles.postLaunchItem}>
          <View style={styles.listItemMeta}>
            <Text style={localStyles.adviceTag}>
              <Text style={{ color: getAdviceColor(advice.dlc) }}>
                ● {t(`businesses.detail.adviceTiers.${advice.dlc}`)}
              </Text>
            </Text>
            {isG4 && game.dlcReleasedAtMs === null ? (
              <Text style={localStyles.fitHintText}>
                {t('businesses.detail.dlcLaunchBonusNote')}
              </Text>
            ) : null}
          </View>
          {game.dlcReleasedAtMs !== null ? (
            <View style={styles.unlockedPill}>
              <Text style={styles.unlockedPillText}>{t('businesses.detail.dlcLaunchedTag')}</Text>
            </View>
          ) : (
            <Pressable
              onPress={onDlc}
              disabled={!canDlc}
              style={[styles.smallSecondaryBtn, !canDlc && styles.disabledBtn]}
              accessibilityRole="button"
            >
              <Text style={styles.smallSecondaryText}>
                {game.score < dlcMinScore
                  ? t('businesses.detail.dlcNeedScore', { min: dlcMinScore })
                  : t('businesses.detail.dlcBtn', {
                      cost: formatMoney(dlcCost, locale, { compact: true }),
                    })}
              </Text>
            </Pressable>
          )}
        </View>

        {game.lifecyclePhase === 'catalog' ? (
          <Pressable
            onPress={onRequestRetire}
            style={styles.smallSecondaryBtn}
            accessibilityRole="button"
          >
            <Text style={styles.smallSecondaryText}>{t('businesses.detail.retireGameBtn')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const localStyles = StyleSheet.create({
  trendBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
  trendBannerText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
    flex: 1,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceElevated,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  playtestCard: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  playtestOption: {
    minHeight: 48,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: 2,
  },
  playtestOptionTitle: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  optionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  optionCard: {
    flexBasis: '47%',
    minWidth: 132,
    maxWidth: '100%',
    flexGrow: 1,
    minHeight: 54,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.sm,
    gap: 3,
  },
  optionCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySubtle,
  },
  optionCardLocked: {
    opacity: 0.72,
  },
  optionCardTitle: {
    ...typography.caption,
    color: colors.textPrimary,
    fontFamily: fontFamilies.bold,
  },
  miniBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  trendBadge: {
    ...typography.caption,
    fontSize: 10,
    color: colors.successAccent,
    fontFamily: fontFamilies.bold,
  },
  interestBadge: {
    ...typography.caption,
    fontSize: 10,
    color: colors.textSecondary,
  },
  saturatedBadge: {
    color: colors.warning,
    fontFamily: fontFamilies.bold,
  },
  masteryBadge: {
    ...typography.caption,
    fontSize: 10,
    color: colors.primaryAccent,
  },
  fitTierText: {
    ...typography.caption,
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
  },
  fitStrong: {
    color: colors.successAccent,
  },
  fitExp: {
    color: colors.warning,
  },
  fitHintText: {
    ...typography.caption,
    fontSize: 10,
    color: colors.textMuted,
  },
  previewBox: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: 4,
  },
  reasonChip: {
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  reasonChipText: {
    ...typography.caption,
    fontSize: 10,
    color: colors.textSecondary,
  },
  postLaunchCol: {
    gap: spacing.sm,
  },
  postLaunchItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  adviceTag: {
    ...typography.caption,
    fontSize: 10,
    color: colors.textSecondary,
    fontFamily: fontFamilies.bold,
  },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 8, 12, 0.82)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  confirmCard: {
    maxHeight: '85%',
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  confirmScrollContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  confirmBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flexBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  dangerBtn: {
    backgroundColor: colors.dangerAccent,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
});
