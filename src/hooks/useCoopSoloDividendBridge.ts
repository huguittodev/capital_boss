import { useEffect } from 'react';

import { useGameStore } from '@/stores/useGameStore';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';

/**
 * Strictly one-way Co-op -> Solo dividend bridge hook.
 * Lives outside `useMultiplayerStore` and `MultiplayerFoundationView` to preserve
 * strict module isolation boundaries while ensuring earned online dividends
 * automatically credit the player's local Solo balance & net worth exactly once.
 */
export function useCoopSoloDividendBridge(): void {
  const isHydrated = useGameStore((s) => s.isHydrated);
  const sessionStatus = useMultiplayerStore((s) => s.session.status);
  const coopUserId = useMultiplayerStore((s) => s.session.userId);
  const receipts = useMultiplayerStore((s) => s.dividendBridgeReceipts);

  useEffect(() => {
    if (!isHydrated || sessionStatus !== 'signed_in' || !coopUserId || receipts.length === 0) {
      return;
    }
    useGameStore.getState().applyCoopDividendBridge(coopUserId, receipts);
  }, [isHydrated, sessionStatus, coopUserId, receipts]);
}
