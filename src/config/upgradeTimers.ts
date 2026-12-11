import type { SectorId } from '@/engine/types';

/**
 * Escalating upgrade waiting times (in seconds) balancing snappy Session-1
 * progression (5m-15m early upgrades) with multi-hour & multi-day mid/late waits
 * that make voluntary rewarded ad speedups (-50%) rewarding.
 */
const INTRO_WAIT_SECONDS = [
  60,      // 1m
  180,     // 3m
  480,     // 8m
  1200,    // 20m
  2700,    // 45m
] as const;

const STARTER_WAIT_SECONDS = [
  300,     // 5m
  900,     // 15m
  2700,    // 45m
  7200,    // 2h
  18000,   // 5h
  36000,   // 10h
  64800,   // 18h
  86400,   // 24h (1d)
  129600,  // 36h (1d 12h)
  172800,  // 48h (2d)
] as const;

const MID_WAIT_SECONDS = [
  600,     // 10m
  1800,    // 30m
  5400,    // 1h 30m
  14400,   // 4h
  28800,   // 8h
  57600,   // 16h
  86400,   // 24h (1d)
  129600,  // 36h (1d 12h)
  172800,  // 48h (2d)
  216000,  // 60h (2d 12h)
  259200,  // 72h (3d)
] as const;

const LATE_WAIT_SECONDS = [
  900,     // 15m
  2700,    // 45m
  7200,    // 2h
  18000,   // 5h
  36000,   // 10h
  64800,   // 18h
  100800,  // 28h
  144000,  // 40h
  172800,  // 48h (2d)
  216000,  // 60h (2d 12h)
  259200,  // 72h (3d)
  302400,  // 84h (3d 12h)
  345600,  // 96h (4d)
] as const;

export function getBusinessUpgradeDurationSeconds(
  sectorId: SectorId,
  currentLevel: number,
): number {
  const idx = Math.max(0, Math.floor(currentLevel) - 1);
  if (sectorId === 'street_stand') {
    return INTRO_WAIT_SECONDS[Math.min(idx, INTRO_WAIT_SECONDS.length - 1)]!;
  }
  if (sectorId === 'coffee_chain' || sectorId === 'auction_house' || sectorId === 'game_studio') {
    return STARTER_WAIT_SECONDS[Math.min(idx, STARTER_WAIT_SECONDS.length - 1)]!;
  }
  if (
    sectorId === 'global_airline' ||
    sectorId === 'neobank' ||
    sectorId === 'ai_lab' ||
    sectorId === 'entertainment_holding' ||
    sectorId === 'tech_holding' ||
    sectorId === 'mobility_holding'
  ) {
    return LATE_WAIT_SECONDS[Math.min(idx, LATE_WAIT_SECONDS.length - 1)]!;
  }
  return MID_WAIT_SECONDS[Math.min(idx, MID_WAIT_SECONDS.length - 1)]!;
}
