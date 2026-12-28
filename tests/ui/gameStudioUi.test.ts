import { GAME_STUDIO_CONFIG, GAME_STUDIO_G4_CONFIG } from '@/config/businesses';
import {
  getEngineUpgradeBenefits,
  getFranchiseSequelStatus,
  getGamePlaytestStatus,
  getGenreMasteryInfo,
  getPostLaunchAdvice,
} from '@/engine';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

describe('ui/gameStudioUi (behavioral selectors & EN/ES localization)', () => {
  it('provides accurate engine upgrade benefits instead of opaque $0/hr hints (GS-007)', () => {
    const lv1 = getEngineUpgradeBenefits(1);
    expect(lv1.nextLevel).toBe(2);
    expect(lv1.qualityBonusDelta).toBe(GAME_STUDIO_G4_CONFIG.ENGINE_SCORE_PER_LEVEL);
    expect(lv1.unlockedScope).toBe('aa');
    expect(lv1.maxActiveTitlesAfter).toBe(GAME_STUDIO_CONFIG.BASE_ACTIVE_GAMES_LIMIT + 2);

    const lv5 = getEngineUpgradeBenefits(GAME_STUDIO_CONFIG.MAX_ENGINE_LEVEL);
    expect(lv5.nextLevel).toBeNull();
    expect(lv5.unlockedScope).toBeNull();
  });

  it('computes honest franchise sequel cooldown and hype badges', () => {
    const fr = {
      id: 'fr-1',
      name: 'Starlight',
      genre: 'rpg' as const,
      installments: 2,
      reputationLevel: 3,
      totalCopiesSold: 50000,
      totalRevenueEarned: '500000.00',
      lastReleasedAtMs: 1_000_000,
    };
    const cooling = getFranchiseSequelStatus(fr, 1_000_000 + 60_000);
    expect(cooling.canReleaseWithoutPenalty).toBe(false);
    expect(cooling.cooldownRemainingMs).toBeGreaterThan(0);

    const ready = getFranchiseSequelStatus(fr, 1_000_000 + GAME_STUDIO_G4_CONFIG.SEQUEL_COOLDOWN_MS);
    expect(ready.canReleaseWithoutPenalty).toBe(true);
    expect(ready.cooldownRemainingMs).toBe(0);
    expect(ready.hypeBonusPct).toBeGreaterThan(0);
  });

  it('computes genre mastery stars accurately', () => {
    expect(getGenreMasteryInfo({ genreMastery: {} }, 'rpg').stars).toBe(0);
    expect(getGenreMasteryInfo({ genreMastery: { rpg: 2 } }, 'rpg').stars).toBe(1);
    expect(getGenreMasteryInfo({ genreMastery: { rpg: 5 } }, 'rpg').stars).toBe(2);
    expect(getGenreMasteryInfo({ genreMastery: { rpg: 9 } }, 'rpg').stars).toBe(3);
  });

  it('keeps EN and ES localization keys strictly in parity for all new Game Studio G4 strings', () => {
    const enDetail = (en as { businesses: { detail: Record<string, unknown> } }).businesses.detail;
    const esDetail = (es as { businesses: { detail: Record<string, unknown> } }).businesses.detail;
    const requiredKeys = [
      'newspaperTrendBanner',
      'fitTiers',
      'fitRoleHints',
      'audienceInterestLabel',
      'playtestCardTitle',
      'playtestChoiceNames',
      'skipRevealBtn',
      'criticFacets',
      'commercialTiers',
      'commercialNotes',
      'reviewReasons',
      'adviceTiers',
      'engineBenefitsTitle',
      'retireConfirmTitle',
      'sequelReadyTag',
      'sequelCooldownTag',
    ];
    for (const key of requiredKeys) {
      expect(enDetail[key]).toBeDefined();
      expect(esDetail[key]).toBeDefined();
      if (typeof enDetail[key] === 'object' && enDetail[key] !== null) {
        expect(Object.keys(esDetail[key] as object).sort()).toEqual(
          Object.keys(enDetail[key] as object).sort(),
        );
      }
    }
  });

  it('returns non-blocking unavailable playtest status for legacy active projects', () => {
    const res = getGamePlaytestStatus(
      {
        title: 'Old Project',
        genre: 'rpg',
        scope: 'indie',
        focus: 'story',
        startedAtMs: 0,
        endsAtMs: 45_000,
        modelVersion: 'legacy',
      },
      25_000,
    );
    expect(res.status).toBe('unavailable');
  });

  it('gives differentiated post-launch advice based on game phase and score', () => {
    const baseGame = {
      id: 'g-1',
      title: 'Test',
      genre: 'rpg' as const,
      scope: 'indie' as const,
      focus: 'story' as const,
      score: 6.1,
      copiesSold: 1000,
      hourlyRoyalty: '5000.00',
      peakHourlyRoyalty: '5000.00',
      lifecyclePhase: 'peak' as const,
      reviews: [],
      patchedAtMs: null,
      boostStartedAtMs: null,
      boostEndsAtMs: null,
      dlcReleasedAtMs: null,
      franchiseId: null,
      franchiseName: null,
      installmentNumber: 1,
      totalRevenueEarned: '0.00',
      launchPayout: '20000.00',
      revenueCarry: '0',
      salesCurveHistory: ['5000.00'],
      releasedAtMs: 0,
      archivedAtMs: null,
      modelVersion: 'g4' as const,
    };
    const lowPeak = getPostLaunchAdvice(baseGame, 1000);
    expect(lowPeak.patch).toBe('good_opportunity');
    expect(lowPeak.boost).toBe('low_benefit');
    expect(lowPeak.dlc).toBe('unavailable');

    const hitPeak = getPostLaunchAdvice({ ...baseGame, score: 8.6 }, 1000);
    expect(hitPeak.patch).toBe('low_benefit');
    expect(hitPeak.boost).toBe('good_opportunity');
    expect(hitPeak.dlc).toBe('good_opportunity');

    // Late catalog DLC advice matches decayed demand multiplier (low_benefit)
    const hitLateCatalog = getPostLaunchAdvice(
      { ...baseGame, score: 8.6, lifecyclePhase: 'catalog' },
      12 * 3_600_000,
    );
    expect(hitLateCatalog.dlc).toBe('low_benefit');
  });

  it('returns polishCost and includes {{cost}} in EN/ES playtestPolishDesc (Phase 1.6.5.2)', () => {
    const res = getGamePlaytestStatus(
      {
        title: 'G4 Polish',
        genre: 'rpg',
        scope: 'indie',
        focus: 'story',
        startedAtMs: 0,
        endsAtMs: 45_000,
        modelVersion: 'g4',
      },
      25_000,
    );
    expect(res.status).toBe('available');
    expect(res.polishCost).toBe('840.00');
    expect(res.teaserCost).toBe('1120.00');

    const enDesc = (en as { businesses: { detail: { playtestPolishDesc: string } } }).businesses
      .detail.playtestPolishDesc;
    const esDesc = (es as { businesses: { detail: { playtestPolishDesc: string } } }).businesses
      .detail.playtestPolishDesc;
    expect(enDesc).toContain('{{cost}}');
    expect(esDesc).toContain('{{cost}}');
    expect(enDesc).toContain('{{duration}}');
    expect(esDesc).toContain('{{duration}}');
  });
});
