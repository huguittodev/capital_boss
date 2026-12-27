import { CheckCircle2, Minus, Plus, Sparkles, TrendingUp, X } from '@/components/icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { GAME_STUDIO_CONFIG } from '@/config/businesses';
import {
  addMoney,
  getGamePostLaunchCosts,
  getGameStudioMetrics,
  gteMoney,
  type EngineFailureReason,
  type GameFocusId,
  type GameGenreId,
  type GameScopeId,
} from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors } from '@/theme';
import { formatDecimalNumber, formatDuration, formatInteger, formatMoney } from '@/utils/format';

import { GameSalesCurveChart } from '../components/GameSalesCurveChart';
import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

type StudioTab = 'live' | 'create' | 'studio';
const STUDIO_TABS: readonly StudioTab[] = ['live', 'create', 'studio'];

type ReleaseFeedbackState =
  | {
      readonly kind: 'success';
      readonly gameId: string;
      readonly title: string;
      readonly score: number;
      readonly payout: string;
      readonly copiesSold: number;
      readonly fansGained: number;
      readonly peakHourlyRoyalty: string;
      readonly franchiseCreated: boolean;
      readonly franchiseName: string | null;
    }
  | {
      readonly kind: 'error';
      readonly reason: EngineFailureReason;
    };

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
  const hireGameStudioStaff = useGameStore((s) => s.hireGameStudioStaff);
  const fireGameStudioStaff = useGameStore((s) => s.fireGameStudioStaff);
  const startGameProject = useGameStore((s) => s.startGameProject);
  const releaseGameProjectDetailed = useGameStore((s) => s.releaseGameProjectDetailed);
  const patchPublishedGame = useGameStore((s) => s.patchPublishedGame);
  const boostPublishedGame = useGameStore((s) => s.boostPublishedGame);
  const releaseGameDlc = useGameStore((s) => s.releaseGameDlc);
  const retirePublishedGame = useGameStore((s) => s.retirePublishedGame);
  const dismissGameStudioDigest = useGameStore((s) => s.dismissGameStudioDigest);

  const [tab, setTab] = useState<StudioTab>('live');
  const [gameTitle, setGameTitle] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<GameGenreId>('rpg');
  const [selectedScope, setSelectedScope] = useState<GameScopeId>('indie');
  const [selectedFocus, setSelectedFocus] = useState<GameFocusId>('story');
  const [selectedFranchiseId, setSelectedFranchiseId] = useState<string | null>(null);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [releaseFeedback, setReleaseFeedback] = useState<ReleaseFeedbackState | null>(null);
  const isReleasingRef = useRef(false);

  const studio = business.gameStudioState;
  if (!studio) return null;

  const active = studio.activeProject;
  const metrics = getGameStudioMetrics(studio, nowMs);
  const liveGames = studio.publishedGames.filter((g) => g.lifecyclePhase !== 'legacy_archived');
  const selectedGame = liveGames.find((g) => g.id === selectedGameId) ?? liveGames[0] ?? null;

  const remainingMs = active ? Math.max(0, active.endsAtMs - nowMs) : 0;
  const readyToRelease = active !== null && remainingMs === 0;
  const digest = studio.lastOfflineDigest;

  const scopeSpec =
    GAME_STUDIO_CONFIG.SCOPES.find((s) => s.id === selectedScope) ??
    GAME_STUDIO_CONFIG.SCOPES[0]!;
  const meetsScopeReqs =
    studio.developers >= scopeSpec.minDevs &&
    studio.artists >= scopeSpec.minArtists &&
    studio.engineLevel >= scopeSpec.minEngineLevel;
  const hasActiveSlot = metrics.activeTitlesCount < metrics.maxActiveTitles;
  const canStartGame =
    active === null &&
    hasActiveSlot &&
    meetsScopeReqs &&
    gteMoney(balance, scopeSpec.budgetCost);

  const selectedFranchise = selectedFranchiseId
    ? studio.franchises.find((f) => f.id === selectedFranchiseId) ?? null
    : null;

  const handleLaunchGameDev = () => {
    const effectiveGenre = selectedFranchise ? selectedFranchise.genre : selectedGenre;
    const ok = startGameProject(
      business.id,
      gameTitle,
      effectiveGenre,
      selectedScope,
      selectedFocus,
      selectedFranchise?.id ?? null,
    );
    if (ok) {
      setGameTitle('');
      setReleaseFeedback(null);
      setTab('live');
    }
  };

  const handleReleaseGame = () => {
    if (isReleasingRef.current) return;
    isReleasingRef.current = true;
    try {
      const res = releaseGameProjectDetailed(business.id);
      if (res.ok) {
        setSelectedGameId(res.game.id);
        setReleaseFeedback({
          kind: 'success',
          gameId: res.game.id,
          title: res.game.title,
          score: res.game.score,
          payout: res.payout,
          copiesSold: res.game.copiesSold,
          fansGained: res.fansGained,
          peakHourlyRoyalty: res.game.peakHourlyRoyalty,
          franchiseCreated: res.franchiseCreated,
          franchiseName: res.game.franchiseName,
        });
      } else {
        setReleaseFeedback({ kind: 'error', reason: res.reason });
      }
    } finally {
      isReleasingRef.current = false;
    }
  };

  const releaseErrorKey =
    releaseFeedback?.kind === 'error'
      ? releaseFeedback.reason === 'project_not_ready'
        ? 'businesses.detail.releaseErrorNotReady'
        : releaseFeedback.reason === 'invalid_action'
          ? 'businesses.detail.releaseErrorInvalid'
          : 'businesses.detail.releaseErrorGeneric'
      : null;

  return (
    <>
      <View style={styles.sectorTabBar}>
        {STUDIO_TABS.map((key) => {
          const badge =
            key === 'live' && liveGames.length > 0 ? ` (${liveGames.length})` : '';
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
          {releaseFeedback?.kind === 'success' ? (
            <View style={styles.activeProjectCard}>
              <View style={styles.rowBetween}>
                <View style={styles.headerTitleRow}>
                  <CheckCircle2 size={18} color={colors.successAccent} />
                  <Text
                    style={[styles.cardTitle, styles.flexTitle]}
                    numberOfLines={2}
                  >
                    {t('businesses.detail.launchSuccessTitle', {
                      title: releaseFeedback.title,
                    })}
                  </Text>
                </View>
                <Pressable onPress={() => setReleaseFeedback(null)} hitSlop={8}>
                  <X size={18} color={colors.textSecondary} />
                </Pressable>
              </View>
              <Text style={styles.emeraldCaption}>
                {t('businesses.detail.launchPayoutStat', {
                  amount: formatMoney(releaseFeedback.payout, i18n.language, { compact: true }),
                })}
              </Text>
              <Text style={styles.mutedText}>
                {t('businesses.detail.launchRoyaltyStat', {
                  amount: formatMoney(releaseFeedback.peakHourlyRoyalty, i18n.language, {
                    compact: true,
                  }),
                })}
              </Text>
              <Text style={styles.mutedText}>
                {t('businesses.detail.launchCopiesStat', {
                  copies: formatInteger(releaseFeedback.copiesSold, i18n.language),
                  score: formatDecimalNumber(releaseFeedback.score, i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
                })}
              </Text>
              <Text style={styles.mutedText}>
                {t('businesses.detail.launchFansStat', {
                  fans: formatInteger(releaseFeedback.fansGained, i18n.language),
                })}
              </Text>
              {releaseFeedback.franchiseCreated && releaseFeedback.franchiseName ? (
                <Text style={styles.emeraldCaption}>
                  {t('businesses.detail.launchFranchiseCreated', {
                    name: releaseFeedback.franchiseName,
                  })}
                </Text>
              ) : null}
              <Pressable
                onPress={() => setReleaseFeedback(null)}
                style={styles.smallSecondaryBtn}
              >
                <Text style={styles.smallSecondaryText}>
                  {t('businesses.detail.dismissNoticeBtn')}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {releaseFeedback?.kind === 'error' && releaseErrorKey ? (
            <View style={styles.elevatedCard}>
              <View style={styles.rowBetween}>
                <Text style={[styles.dangerCaption, styles.flexTitle]}>{t(releaseErrorKey)}</Text>
                <Pressable onPress={() => setReleaseFeedback(null)} hitSlop={8}>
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
            {active ? (
              <>
                <Text style={styles.listItemTitle}>
                  {active.title} ({t(`businesses.detail.gameScopes.${active.scope}`)} •{' '}
                  {t(`businesses.detail.gameGenres.${active.genre}`)})
                </Text>
                {readyToRelease ? (
                  <Pressable onPress={handleReleaseGame} style={styles.claimBtn}>
                    <CheckCircle2 size={18} color="#FFFFFF" />
                    <Text style={styles.claimBtnText}>
                      {t('businesses.detail.releaseGameBtn')}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={styles.countdownText}>
                    {t('businesses.detail.timeRemaining', {
                      duration: formatDuration(remainingMs, i18n.language),
                    })}
                  </Text>
                )}
              </>
            ) : (
              <Pressable onPress={() => setTab('create')} style={styles.secondaryBtn}>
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
                  count: studio.compactHistory.length,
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
                    onRetire={() => retirePublishedGame(business.id, selectedGame.id)}
                  />
                ) : null}
              </>
            )}
          </View>
        </>
      ) : null}

      {tab === 'create' ? (
        <>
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
                        style={[styles.chipBtn, selectedFranchiseId === null && styles.chipBtnActive]}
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
                      {studio.franchises.map((fr) => (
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
                            })}
                          </Text>
                        </Pressable>
                      ))}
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
                <View style={styles.chipWrap}>
                  {GAME_STUDIO_CONFIG.GENRES.map((genre) => {
                    const isSelected = selectedFranchise
                      ? selectedFranchise.genre === genre
                      : selectedGenre === genre;
                    return (
                      <Pressable
                        key={genre}
                        disabled={selectedFranchise !== null}
                        onPress={() => setSelectedGenre(genre)}
                        style={[styles.chipBtn, isSelected && styles.chipBtnActive]}
                      >
                        <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                          {t(`businesses.detail.gameGenres.${genre}`)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.subTitle}>{t('businesses.detail.focusLabel')}</Text>
                <View style={styles.chipWrap}>
                  {GAME_STUDIO_CONFIG.FOCUSES.map((focus) => (
                    <Pressable
                      key={focus}
                      onPress={() => setSelectedFocus(focus)}
                      style={[styles.chipBtn, selectedFocus === focus && styles.chipBtnActive]}
                    >
                      <Text
                        style={[styles.chipText, selectedFocus === focus && styles.chipTextActive]}
                      >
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
                      <Text
                        style={[styles.chipText, selectedScope === sc.id && styles.chipTextActive]}
                      >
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
                    duration: formatDuration(scopeSpec.durationSeconds * 1000, i18n.language),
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
              </>
            )}
          </View>
        </>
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
                <Text style={styles.smallActionText}>
                  {formatMoney(GAME_STUDIO_CONFIG.STAFF.artist.hireCost, i18n.language, {
                    compact: true,
                  })}
                </Text>
              </Pressable>
            </View>
          </View>

          {studio.franchises.length > 0 ? (
            <View style={styles.elevatedCard}>
              <Text style={styles.cardTitle}>{t('businesses.detail.franchisesTitle')}</Text>
              {studio.franchises.map((fr) => (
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
                  </View>
                  <Text style={[styles.emeraldCaption, styles.noShrink]}>
                    {formatMoney(fr.totalRevenueEarned, i18n.language, { compact: true })}
                  </Text>
                </View>
              ))}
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
                        score: formatDecimalNumber(game.score, i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
                      })}
                    </Text>
                  </View>
                  <Text style={[styles.mutedText, styles.noShrink]}>
                    {t('businesses.detail.totalRevLabel', {
                      amount: formatMoney(game.totalRevenueEarned, i18n.language, {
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
  readonly game: NonNullable<SectorDetailViewProps['business']['gameStudioState']>['publishedGames'][number];
  readonly balance: string;
  readonly nowMs: number;
  readonly accentColor: string;
  readonly locale: string;
  readonly onPatch: () => void;
  readonly onBoost: () => void;
  readonly onDlc: () => void;
  readonly onRetire: () => void;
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
  onRetire,
}: SpotlightProps) {
  const { t } = useTranslation();
  const { patchCost, boostCost, dlcCost } = getGamePostLaunchCosts(game);
  const boostRemainingMs =
    game.boostEndsAtMs !== null && nowMs < game.boostEndsAtMs ? game.boostEndsAtMs - nowMs : 0;
  const revealedReviews = game.reviews.filter((r) => nowMs >= r.revealsAtMs);
  const nextReview = game.reviews.find((r) => nowMs < r.revealsAtMs);

  const canPatch = game.patchedAtMs === null && gteMoney(balance, patchCost);
  const canBoost = boostRemainingMs === 0 && gteMoney(balance, boostCost);
  const canDlc =
    game.dlcReleasedAtMs === null &&
    game.score >= GAME_STUDIO_CONFIG.DLC_MIN_SCORE &&
    gteMoney(balance, dlcCost);

  return (
    <View style={styles.subCardBox}>
      <View style={styles.listItemMeta}>
        <Text style={styles.listItemTitle} numberOfLines={2}>
          {game.title}
        </Text>
        <Text style={styles.mutedText} numberOfLines={2}>
          {t('businesses.detail.copiesSold', {
            copies: formatInteger(game.copiesSold, locale),
            score: formatDecimalNumber(game.score, locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
          })}
        </Text>
      </View>

      <View style={styles.actionWrapRow}>
        {game.wasTrendingLaunch ? (
          <View style={styles.unlockedPill}>
            <Text style={styles.unlockedPillText}>{t('businesses.detail.trendingLaunchTag')}</Text>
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

      {game.launchPayout !== undefined ? (
        <View style={styles.rowBetween}>
          <Text style={styles.mutedText}>
            {t('businesses.detail.launchRevenueLabel', {
              amount: formatMoney(game.launchPayout, locale, { compact: true }),
            })}
          </Text>
          <Text style={styles.emeraldCaption}>
            {t('businesses.detail.totalRevenueCombinedLabel', {
              amount: formatMoney(
                addMoney(game.launchPayout, game.totalRevenueEarned),
                locale,
                { compact: true },
              ),
            })}
          </Text>
        </View>
      ) : null}

      <GameSalesCurveChart
        history={game.salesCurveHistory}
        accentColor={accentColor}
        locale={locale}
        title={t('businesses.detail.salesCurveTitle')}
        perHourLabel={t('common.perHour')}
      />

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
            <Text style={[styles.emeraldCaption, styles.noShrink]}>★ {formatDecimalNumber(rev.score, locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</Text>
          </View>
        ))
      )}

      <View style={styles.actionWrapRow}>
        {game.patchedAtMs !== null ? (
          <View style={styles.unlockedPill}>
            <Text style={styles.unlockedPillText}>{t('businesses.detail.patchedTag')}</Text>
          </View>
        ) : (
          <Pressable
            onPress={onPatch}
            disabled={!canPatch}
            style={[styles.smallActionBtn, !canPatch && styles.disabledBtn]}
          >
            <Text style={styles.smallActionText}>
              {t('businesses.detail.patchBtn', {
                cost: formatMoney(patchCost, locale, { compact: true }),
              })}
            </Text>
          </Pressable>
        )}

        {boostRemainingMs > 0 ? (
          <View style={styles.unlockedPill}>
            <Text style={styles.unlockedPillText}>
              {t('businesses.detail.boostActiveTag', {
                duration: formatDuration(boostRemainingMs, locale),
              })}
            </Text>
          </View>
        ) : (
          <Pressable
            onPress={onBoost}
            disabled={!canBoost}
            style={[styles.smallActionBtn, !canBoost && styles.disabledBtn]}
          >
            <TrendingUp size={13} color="#FFFFFF" />
            <Text style={styles.smallActionText}>
              {t('businesses.detail.boostBtn', {
                cost: formatMoney(boostCost, locale, { compact: true }),
              })}
            </Text>
          </Pressable>
        )}

        {game.dlcReleasedAtMs !== null ? (
          <View style={styles.unlockedPill}>
            <Text style={styles.unlockedPillText}>{t('businesses.detail.dlcLaunchedTag')}</Text>
          </View>
        ) : (
          <Pressable
            onPress={onDlc}
            disabled={!canDlc}
            style={[styles.smallSecondaryBtn, !canDlc && styles.disabledBtn]}
          >
            <Text style={styles.smallSecondaryText}>
              {game.score < GAME_STUDIO_CONFIG.DLC_MIN_SCORE
                ? t('businesses.detail.dlcNeedScore')
                : t('businesses.detail.dlcBtn', {
                    cost: formatMoney(dlcCost, locale, { compact: true }),
                  })}
            </Text>
          </Pressable>
        )}

        {game.lifecyclePhase === 'catalog' ? (
          <Pressable onPress={onRetire} style={styles.smallSecondaryBtn}>
            <Text style={styles.smallSecondaryText}>
              {t('businesses.detail.retireGameBtn')}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
