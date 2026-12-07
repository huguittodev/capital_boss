import type { SectorId } from '@/engine/types';

/**
 * Escalating upgrade waiting times (in seconds) inspired by Business Empire's pacing:
 * short minutes in early stages scaling smoothly to multi-hour & multi-day waits
 * in high stages to encourage long-term planning and optional rewarded ad speedups.
 */
const STARTER_WAIT_SECONDS = [
  120,     // 2m
  300,     // 5m
  900,     // 15m
  2400,    // 40m
  5400,    // 1h 30m
  10800,   // 3h
  21600,   // 6h
  43200,   // 12h
  86400,   // 24h (1d)
  129600,  // 36h (1d 12h)
  172800,  // 48h (2d)
] as const;

const MID_WAIT_SECONDS = [
  300,     // 5m
  900,     // 15m
  2700,    // 45m
  7200,    // 2h
  14400,   // 4h
  28800,   // 8h
  57600,   // 16h
  86400,   // 24h (1d)
  129600,  // 36h (1d 12h)
  172800,  // 48h (2d)
  216000,  // 60h (2d 12h)
] as const;

const LATE_WAIT_SECONDS = [
  600,     // 10m
  1800,    // 30m
  5400,    // 1h 30m
  14400,   // 4h
  28800,   // 8h
  57600,   // 16h
  86400,   // 24h (1d)
  129600,  // 36h (1d 12h)
  172800,  // 48h (2d)
  259200,  // 72h (3d)
] as const;

export function getBusinessUpgradeDurationSeconds(
  sectorId: SectorId,
  currentLevel: number,
): number {
  const idx = Math.max(0, Math.floor(currentLevel) - 1);
  if (sectorId === 'coffee_chain' || sectorId === 'game_studio') {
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
