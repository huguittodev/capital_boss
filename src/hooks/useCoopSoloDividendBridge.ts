import { useEffect } from 'react';

import { useGameStore } from '@/stores/useGameStore';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';

/**
 * Safe 1:1 Co-op -> Solo withdrawal bridge hook.
 * Lives outside `useMultiplayerStore` and `MultiplayerFoundationView` to preserve
 * strict module isolation boundaries.
 *
 * Anti-double-count invariant (Phase 2.5A Hybrid Wallet):
 * - Earned dividends land in the Co-op Wallet (`player_wallet`) so players can keep them
 *   in Co-op or withdraw them 1:1 to Solo.
 * - Only explicit `coop_to_solo_withdrawal` debit receipts credit the local Solo balance
 *   (idempotently, once per monotonic `entryId` + `txId`), guaranteeing zero double-counting.
 */
export function useCoopSoloDividendBridge(): void {
  const isHydrated = useGameStore((s) => s.isHydrated);
  const sessionStatus = useMultiplayerStore((s) => s.session.status);
  const coopUserId = useMultiplayerStore((s) => s.session.userId);
  const receipts = useMultiplayerStore((s) => s.withdrawalBridgeReceipts);

  useEffect(() => {
    if (!isHydrated || sessionStatus !== 'signed_in' || !coopUserId || receipts.length === 0) {
      return;
    }
    useGameStore.getState().applyCoopDividendBridge(coopUserId, receipts);
  }, [isHydrated, sessionStatus, coopUserId, receipts]);
}
