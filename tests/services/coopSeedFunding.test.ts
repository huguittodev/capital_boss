import { applySoloToCoopContribution, createInitialGameState } from '@/engine';
import { createMultiplayerApi, mapRpcError } from '@/services/multiplayer/api/multiplayerApi';
import type { SupabaseClient } from '@supabase/supabase-js';

describe('Phase 2.6.1 Co-op Launch Seed Funding & Anti-Soft-Lock', () => {
  it('maps all 7 new seed funding and backup gig RPC error codes', () => {
    const expected = [
      'seed_wallet_ceiling_reached',
      'seed_daily_cap_reached',
      'seed_amount_exceeds_limit',
      'backup_gig_not_eligible',
      'backup_gig_daily_cap_reached',
      'backup_gig_not_ready',
      'starter_order_available',
    ] as const;

    for (const code of expected) {
      const mapped = mapRpcError({ message: code });
      expect(mapped.code).toBe(code);
      expect(mapped.retryable).toBe(false);
    }
  });

  it('parses rpc_get_coop_seed_funding_status, fund, start and claim responses', async () => {
    const rpcMock = jest.fn(async (name: string) => {
      if (name === 'rpc_get_coop_seed_funding_status') {
        return {
          data: {
            ok: true,
            enabled: true,
            server_now: '2027-01-02T02:00:00.000Z',
            utc_day: '2027-01-02',
            wallet_balance: '350.00',
            wallet_ceiling: '1250.00',
            daily_cap: '1250.00',
            min_amount: '1.00',
            used_today: '0.00',
            daily_remaining: '1250.00',
            max_fundable: '900.00',
            starter_claimed: true,
            has_operational_company: false,
            backup_gig: {
              enabled: true,
              eligible: true,
              reward_amount: '350.00',
              duration_seconds: 30,
              claimed_today: 1,
              daily_cap_count: 4,
              active_gig: {
                id: 'gig-1',
                status: 'in_progress',
                reward_amount: '350.00',
                started_at: '2027-01-02T01:59:45.000Z',
                completes_at: '2027-01-02T02:00:15.000Z',
                claimed_at: null,
                is_ready: false,
              },
            },
          },
          error: null,
          status: 200,
        };
      }
      if (name === 'rpc_fund_coop_wallet_from_solo') {
        return {
          data: {
            ok: true,
            tx_id: 'tx-1',
            amount: '900.00',
            wallet_balance: '1250.00',
            wallet_ceiling: '1250.00',
            daily_cap: '1250.00',
            used_today: '900.00',
            daily_remaining: '350.00',
            max_fundable: '0.00',
            utc_day: '2027-01-02',
          },
          error: null,
          status: 200,
        };
      }
      if (name === 'rpc_start_backup_gig') {
        return {
          data: {
            ok: true,
            id: 'gig-2',
            status: 'in_progress',
            reward_amount: '350.00',
            started_at: '2027-01-02T02:00:00.000Z',
            completes_at: '2027-01-02T02:00:30.000Z',
            is_ready: false,
          },
          error: null,
          status: 200,
        };
      }
      if (name === 'rpc_claim_backup_gig') {
        return {
          data: {
            ok: true,
            gig_id: 'gig-2',
            tx_id: 'tx-2',
            reward_amount: '350.00',
            wallet_balance: '700.00',
            claimed_today: 2,
          },
          error: null,
          status: 200,
        };
      }
      return { data: null, error: { message: 'unknown' }, status: 400 };
    });

    const api = createMultiplayerApi({ rpc: rpcMock } as unknown as SupabaseClient);

    const status = await api.getCoopSeedFundingStatus!();
    expect(status.ok).toBe(true);
    if (status.ok) {
      expect(status.data.maxFundable).toBe('900.00');
      expect(status.data.backupGig.activeGig?.id).toBe('gig-1');
    }

    const fund = await api.fundCoopWalletFromSolo!('900.00', 'op-1');
    expect(fund.ok).toBe(true);
    if (fund.ok) {
      expect(fund.data.walletBalance).toBe('1250.00');
    }

    const start = await api.startBackupGig!();
    expect(start.ok).toBe(true);
    if (start.ok) {
      expect(start.data.id).toBe('gig-2');
    }

    const claim = await api.claimBackupGig!('op-2');
    expect(claim.ok).toBe(true);
    if (claim.ok) {
      expect(claim.data.walletBalance).toBe('700.00');
      expect(claim.data.claimedToday).toBe(2);
    }
  });

  it('reuses applySoloToCoopContribution idempotently for wallet seed funding', () => {
    const base = createInitialGameState(12345, 1_700_000_000_000);
    const funded = {
      ...base,
      profile: { ...base.profile, balance: '2000.00' },
    };

    const first = applySoloToCoopContribution(funded, 'wallet-seed-op-1', '1250.00', 1_700_000_005_000);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.alreadyApplied).toBe(false);
    expect(first.state.profile.balance).toBe('750.00');

    const replay = applySoloToCoopContribution(first.state, 'wallet-seed-op-1', '1250.00', 1_700_000_010_000);
    expect(replay.ok).toBe(true);
    if (!replay.ok) return;
    expect(replay.alreadyApplied).toBe(true);
    expect(replay.state.profile.balance).toBe('750.00');
  });
});
