/**
 * Monotonic foreground session clock anchored on initial hydration and resume.
 * Protects active gameplay from backward device clock jumps while allowing genuine
 * offline/resume wall-clock shifts to pass through to engine clockGuard.
 */
export interface SessionClock {
  nowMs: () => number;
  syncOnResume: () => number;
}

function defaultMonotonicNow(): number {
  if (typeof globalThis.performance !== 'undefined' && typeof globalThis.performance.now === 'function') {
    return globalThis.performance.now();
  }
  return Date.now();
}

export function createSessionClock(
  wallNow: () => number = () => Date.now(),
  monotonicNow: () => number = defaultMonotonicNow,
): SessionClock {
  let anchorWallMs = wallNow();
  let anchorMonoMs = monotonicNow();
  let lastReturnedMs = anchorWallMs;
  let lastRawMonoMs = anchorMonoMs;

  return {
    nowMs: () => {
      const currentMono = monotonicNow();
      const safeMono = currentMono >= lastRawMonoMs ? currentMono : lastRawMonoMs;
      lastRawMonoMs = safeMono;

      const deltaMs = Math.max(0, Math.floor(safeMono - anchorMonoMs));
      const candidate = anchorWallMs + deltaMs;
      if (candidate > lastReturnedMs) {
        lastReturnedMs = candidate;
      }
      return lastReturnedMs;
    },
    syncOnResume: () => {
      const nextWall = wallNow();
      const nextMono = monotonicNow();
      anchorWallMs = nextWall;
      anchorMonoMs = nextMono;
      lastRawMonoMs = nextMono;
      lastReturnedMs = nextWall;
      return nextWall;
    },
  };
}

export const sessionClock: SessionClock = createSessionClock();
