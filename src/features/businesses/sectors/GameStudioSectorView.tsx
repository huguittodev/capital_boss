import { CheckCircle2, Minus, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { GAME_STUDIO_CONFIG } from '@/config/businesses';
import { gteMoney, type GameFocusId, type GameGenreId, type GameScopeId } from '@/engine';
import { useGameStore } from '@/stores/useGameStore';
import { colors } from '@/theme';
import { formatDuration, formatMoney } from '@/utils/format';

import { PrimaryExpansionCard } from '../components/PrimaryExpansionCard';
import { businessDetailStyles as styles } from '../components/businessDetailStyles';
import type { SectorDetailViewProps } from './types';

export function GameStudioSectorView({
  business,
  balance,
  activeTab,
  setActiveTab,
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
  const releaseGameProject = useGameStore((s) => s.releaseGameProject);

  const [gameTitle, setGameTitle] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<GameGenreId>('rpg');
  const [selectedScope, setSelectedScope] = useState<GameScopeId>('indie');
  const [selectedFocus, setSelectedFocus] = useState<GameFocusId>('story');

  const studio = business.gameStudioState;
  if (!studio) return null;

  const active = studio.activeProject;

  if (activeTab === 'overview') {
    const remainingMs = active ? Math.max(0, active.endsAtMs - nowMs) : 0;
    const readyToRelease = active !== null && remainingMs === 0;

    return (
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
  }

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
}
