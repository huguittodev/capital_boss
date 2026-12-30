import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { ECONOMY_CONFIG } from '@/config/economy';
import { useGameStore } from '@/stores/useGameStore';

/**
 * Centralized single-loop lifecycle manager for Capital Boss.
 * Runs one foreground settlement interval, one autosave interval, and
 * AppState background/foreground offline integration.
 */
export function useGameLoop(): void {
  const bootstrap = useGameStore((s) => s.bootstrap);
  const tickForeground = useGameStore((s) => s.tickForeground);
  const flushActivePlaytime = useGameStore((s) => s.flushActivePlaytime);
  const flushSave = useGameStore((s) => s.flushSave);
  const handleResume = useGameStore((s) => s.handleResume);

  const initialStatus: AppStateStatus =
    AppState.currentState === 'background' || AppState.currentState === 'inactive'
      ? AppState.currentState
      : 'active';
  const appStateRef = useRef<AppStateStatus>(initialStatus);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const tickTimer = setInterval(() => {
      if (appStateRef.current === 'active') {
        tickForeground();
      }
    }, ECONOMY_CONFIG.FOREGROUND_SETTLE_INTERVAL_MS);

    const autosaveTimer = setInterval(() => {
      if (appStateRef.current === 'active') {
        void flushSave();
      }
    }, ECONOMY_CONFIG.AUTOSAVE_INTERVAL_MS);

    const subscription = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (prevState === 'active' && (nextState === 'background' || nextState === 'inactive')) {
        flushActivePlaytime();
        tickForeground();
        void flushSave(true);
      } else if (
        (prevState === 'background' || prevState === 'inactive') &&
        nextState === 'active'
      ) {
        void handleResume();
      }
    });

    return () => {
      clearInterval(tickTimer);
      clearInterval(autosaveTimer);
      subscription.remove();
    };
  }, [flushActivePlaytime, flushSave, handleResume, tickForeground]);
}
