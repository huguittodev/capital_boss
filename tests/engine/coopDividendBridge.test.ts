import {
  claimCoopDividendBridge,
  createInitialGameState,
  migrateRawGameState,
  type CoopDividendBridgeReceipt,
} from '@/engine';

describe('Safe one-way Co-op -> Solo dividend bridge', () => {
  const BASE_SEED = 12345;
  const BASE_NOW = 1_798_838_000_000;

  it('credits exact cent sums from whitelisted dividend categories and records transaction', () => {
    const base = createInitialGameState(BASE_SEED, BASE_NOW);
    const receipts: readonly CoopDividendBridgeReceipt[] = [
      { entryId: 10, txId: 'tx-div-1', amount: '0.29', category: 'auto_dividend_payout' },
      { entryId: 14, txId: 'tx-div-2', amount: '179.56', category: 'dividend_distribution' },
    ];

    const res = claimCoopDividendBridge(base, 'coop-user-1', receipts, BASE_NOW + 1000);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.newlyClaimedCount).toBe(2);
    expect(res.creditedTotal).toBe('179.85');
    expect(res.state.profile.balance).toBe('179.85');
    expect(res.state.profile.totalEarnedLifetime).toBe('179.85');
    expect(res.state.profile.coopDividendBridge?.totalBridgedToSolo).toBe('179.85');
    expect(res.state.profile.coopDividendBridge?.watermarksByUserId['coop-user-1']).toBe(14);
    expect(res.transaction?.type).toBe('coop_dividend_bridge');
    expect(res.transaction?.amount).toBe('179.85');
  });

  it('is strictly idempotent and survives >100 claimedRewardIds evictions via monotonic watermark', () => {
    const base = createInitialGameState(BASE_SEED, BASE_NOW);
    const receipt: CoopDividendBridgeReceipt = {
      entryId: 42,
      txId: 'tx-div-42',
      amount: '25.50',
      category: 'dividend_distribution',
    };

    const first = claimCoopDividendBridge(base, 'coop-user-1', [receipt], BASE_NOW + 1000);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // Simulate >100 unrelated ad/contract reward claims evicting claimedRewardIds
    const evictedState = {
      ...first.state,
      profile: {
        ...first.state.profile,
        claimedRewardIds: Array.from({ length: 100 }, (_, i) => `ad-reward-${i}`),
      },
    };

    const replay = claimCoopDividendBridge(evictedState, 'coop-user-1', [receipt], BASE_NOW + 2000);
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.newlyClaimedCount).toBe(0);
    expect(replay.creditedTotal).toBe('0.00');
    expect(replay.state).toBe(evictedState);
    expect(replay.state.profile.balance).toBe('25.50');
  });

  it('isolates watermarks per co-op account and ignores non-dividend or invalid receipts', () => {
    const base = createInitialGameState(BASE_SEED, BASE_NOW);
    const invalidMixed = [
      {
        entryId: 5,
        txId: 'tx-seed',
        amount: '5999.71',
        category: 'staging_qa_tech_seed' as unknown as CoopDividendBridgeReceipt['category'],
      },
      {
        entryId: 6,
        txId: 'tx-starter',
        amount: '500.00',
        category: 'starter_work_order' as unknown as CoopDividendBridgeReceipt['category'],
      },
      { entryId: 7, txId: 'tx-neg', amount: '-10.00', category: 'dividend_distribution' as const },
      { entryId: 8, txId: 'tx-zero', amount: '0.00', category: 'auto_dividend_payout' as const },
      { entryId: 9, txId: 'tx-ok-a', amount: '1.25', category: 'auto_dividend_payout' as const },
      { entryId: 9, txId: 'tx-dup-entry', amount: '999.00', category: 'auto_dividend_payout' as const },
    ];

    const resA = claimCoopDividendBridge(base, 'coop-a', invalidMixed, BASE_NOW + 1000);
    expect(resA.ok).toBe(true);
    if (!resA.ok) return;
    expect(resA.creditedTotal).toBe('1.25');
    expect(resA.newlyClaimedCount).toBe(1);

    // Different co-op user gets its own watermark (still blocks reused txId!)
    const resB = claimCoopDividendBridge(
      resA.state,
      'coop-b',
      [
        { entryId: 9, txId: 'tx-ok-a', amount: '1.25', category: 'auto_dividend_payout' },
        { entryId: 3, txId: 'tx-ok-b', amount: '2.50', category: 'dividend_distribution' },
      ],
      BASE_NOW + 2000,
    );
    expect(resB.ok).toBe(true);
    if (!resB.ok) return;
    expect(resB.creditedTotal).toBe('2.50');
    expect(resB.state.profile.balance).toBe('3.75');
    expect(resB.state.profile.coopDividendBridge?.watermarksByUserId['coop-a']).toBe(9);
    expect(resB.state.profile.coopDividendBridge?.watermarksByUserId['coop-b']).toBe(3);
  });

  it('preserves coopDividendBridge state through migrateRawGameState', () => {
    const base = createInitialGameState(BASE_SEED, BASE_NOW);
    const res = claimCoopDividendBridge(
      base,
      'coop-user-1',
      [{ entryId: 77, txId: 'tx-77', amount: '12.34', category: 'auto_dividend_payout' }],
      BASE_NOW + 1000,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const migrated = migrateRawGameState(res.state, BASE_NOW + 5000);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.state.profile.coopDividendBridge).toEqual({
      watermarksByUserId: { 'coop-user-1': 77 },
      totalBridgedToSolo: '12.34',
      recentTxIds: ['tx-77'],
    });
  });
});
