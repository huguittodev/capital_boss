import {
  applySoloToCoopContribution,
  claimCoopDividendBridge,
  computeCoopAllianceBonusRatio,
  createInitialGameState,
  migrateRawGameState,
} from '@/engine';
import type { CoopDividendBridgeReceipt } from '@/engine/types';

const BASE_NOW = 1_800_000_000_000;

describe('Phase 2.5A Hybrid Co-op Wallet Bridge (pure engine)', () => {
  it('credits explicit coop_to_solo_withdrawal receipts exactly once with exact MoneyDecimal math', () => {
    const base = createInitialGameState(12345, BASE_NOW);
    const receipts: readonly CoopDividendBridgeReceipt[] = [
      {
        entryId: 101,
        txId: 'wd-tx-101',
        amount: '250.35',
        category: 'coop_to_solo_withdrawal',
      },
      {
        entryId: 102,
        txId: 'wd-tx-102',
        amount: '0.15',
        category: 'coop_to_solo_withdrawal',
      },
    ];

    const first = claimCoopDividendBridge(base, 'user-hybrid-1', receipts, BASE_NOW + 1000);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.newlyClaimedCount).toBe(2);
    expect(first.creditedTotal).toBe('250.50');
    expect(first.state.profile.coopDividendBridge?.totalBridgedToSolo).toBe('250.50');

    // Replaying exact same withdrawal receipts is a strict no-op
    const replay = claimCoopDividendBridge(first.state, 'user-hybrid-1', receipts, BASE_NOW + 2000);
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.newlyClaimedCount).toBe(0);
    expect(replay.creditedTotal).toBe('0.00');
    expect(replay.state.profile.balance).toBe(first.state.profile.balance);
  });

  it('debits Solo -> Co-op contribution atomically and enforces idempotency + balance guard', () => {
    const base = createInitialGameState(12345, BASE_NOW);
    const funded = {
      ...base,
      profile: {
        ...base.profile,
        balance: '1000.00',
      },
    };

    const badEmptyOp = applySoloToCoopContribution(funded, '   ', '100.00', BASE_NOW + 1000);
    expect(badEmptyOp.ok).toBe(false);

    const badNeg = applySoloToCoopContribution(funded, 'op-neg', '-50.00', BASE_NOW + 1000);
    expect(badNeg.ok).toBe(false);

    const overBalance = applySoloToCoopContribution(funded, 'op-over', '1500.00', BASE_NOW + 1000);
    expect(overBalance.ok).toBe(false);
    if (!overBalance.ok) {
      expect(overBalance.reason).toBe('insufficient_funds');
    }

    const ok1 = applySoloToCoopContribution(funded, 'op-123', '350.25', BASE_NOW + 1000);
    expect(ok1.ok).toBe(true);
    if (!ok1.ok) return;
    expect(ok1.alreadyApplied).toBe(false);
    expect(ok1.debitedAmount).toBe('350.25');
    expect(ok1.state.profile.balance).toBe('649.75');
    expect(ok1.state.profile.coopDividendBridge?.totalContributedToCoop).toBe('350.25');
    expect(ok1.transaction?.type).toBe('coop_solo_contribution');

    // Replay with same operationId does NOT debit a second time
    const replay = applySoloToCoopContribution(ok1.state, 'op-123', '350.25', BASE_NOW + 2000);
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.alreadyApplied).toBe(true);
    expect(replay.debitedAmount).toBe('0.00');
    expect(replay.state.profile.balance).toBe('649.75');

    // Migration preserves totalContributedToCoop cleanly
    const migrated = migrateRawGameState(ok1.state, BASE_NOW + 3000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.state.profile.coopDividendBridge?.totalContributedToCoop).toBe('350.25');
  });

  it('bounds Co-op alliance bonus ratio strictly within [0, 0.15]', () => {
    expect(computeCoopAllianceBonusRatio(1, 0)).toBe(0);
    expect(computeCoopAllianceBonusRatio(20, 0)).toBe(0);
    expect(computeCoopAllianceBonusRatio(1, 1)).toBe(0.015);
    expect(computeCoopAllianceBonusRatio(5, 2)).toBeCloseTo(0.054, 4);
    expect(computeCoopAllianceBonusRatio(20, 3)).toBe(0.15);
    expect(computeCoopAllianceBonusRatio(99, 99)).toBe(0.15);
  });
});
