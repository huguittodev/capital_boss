/**
 * Monotonic foreground session clock anchored on initial hydration and resume.
 * Protects active gameplay from backward device clock jumps while allowing genuine
 * offline/resume wall-clock shifts to pass through to engine clockGuard.
 */
export interface SessionClock {
  nowMs: () => number;
  monotonicNowMs: () => number;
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
  let lastMonotonicMs = anchorMonoMs;

  return {
    nowMs: () => {
      const currentMono = monotonicNow();
      const safeMono = currentMono >= lastRawMonoMs ? currentMono : lastRawMonoMs;
      lastRawMonoMs = safeMono;
      if (safeMono > lastMonotonicMs) {
        lastMonotonicMs = safeMono;
      }

      const deltaMs = Math.max(0, Math.floor(safeMono - anchorMonoMs));
      const candidate = anchorWallMs + deltaMs;
      if (candidate > lastReturnedMs) {
        lastReturnedMs = candidate;
      }
      return lastReturnedMs;
    },
    monotonicNowMs: () => {
      const currentMono = monotonicNow();
      if (currentMono > lastMonotonicMs) {
        lastMonotonicMs = currentMono;
      }
      return lastMonotonicMs;
    },
    syncOnResume: () => {
      const nextWall = wallNow();
      const nextMono = monotonicNow();
      if (nextMono > lastMonotonicMs) {
        lastMonotonicMs = nextMono;
      }
      anchorWallMs = nextWall;
      anchorMonoMs = nextMono;
      lastRawMonoMs = nextMono;
      lastReturnedMs = nextWall;
      return nextWall;
    },
  };
}

export const sessionClock: SessionClock = createSessionClock();
