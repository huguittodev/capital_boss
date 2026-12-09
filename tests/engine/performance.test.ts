jest.mock('@/database/client', () => ({
  getDatabase: jest.fn(),
}));

import { BUSINESS_CATEGORIES } from '@/config/businesses';
import type { SqlDatabaseLike, SqlParam } from '@/database/saveRepository';
import {
  BACKUP_SLOT_ID,
  PRIMARY_SLOT_ID,
  saveGameSnapshot,
} from '@/database/saveRepository';
import {
  buyBusiness,
  buyRealEstateProperty,
  buyStockShares,
  computeAllBusinessesHourly,
  createInitialGameState,
  getBusinessHourlyNumbers,
  settleTimeElapsed,
  syncEmpireProgression,
  type GameState,
} from '@/engine';
import { formatMoney } from '@/utils/format';

import { FIXTURE_BASE_MS } from '../fixtures/saves';

function createHeavyLateGameState(startMs: number): GameState {
  let state = createInitialGameState(4242, startMs, 'MegaTycoon');
  // Seed $600B balance & lifetime so all 25 business slots unlock cleanly (Capital Boss rank >= $500B)
  state = {
    ...state,
    profile: {
      ...state.profile,
      balance: '600000000000.00',
      totalEarnedLifetime: '600000000000.00',
    },
  };
  state = syncEmpireProgression(state, startMs);

  // Open 25 businesses rotating across all 11 sectors
  for (let i = 0; i < 25; i += 1) {
    const sector = BUSINESS_CATEGORIES[i % BUSINESS_CATEGORIES.length]!.sectorId;
    const bought = buyBusiness(state, sector, `Corp-${i + 1}`, startMs + i);
    if (!bought.ok) {
      throw new Error(`Failed buying slot ${i + 1} (${sector}): ${bought.reason}`);
    }
    state = bought.state;
  }

  // Add real estate & stock holdings to exercise passive dividend & rent loops too
  const stockBuy = buyStockShares(state, 'naek', 100, startMs + 100);
  if (stockBuy.ok) state = stockBuy.state;
  const propBuy = buyRealEstateProperty(state, 'studio_apt', startMs + 101);
  if (propBuy.ok) state = propBuy.state;

  return state;
}

function createInMemorySqliteDb(): SqlDatabaseLike & {
  getSlotRaw: (slotId: string) => { state_json: string; schema_version: number } | undefined;
} {
  const slots = new Map<
    string,
    { slot_id: string; schema_version: number; state_json: string; updated_at_ms: number }
  >();

  return {
    getSlotRaw: (slotId: string) => slots.get(slotId),
    async getFirstAsync<T>(source: string, params: readonly SqlParam[] = []): Promise<T | null> {
      if (source.includes('FROM save_slots')) {
        const row = slots.get(String(params[0]));
        return (row as unknown as T) ?? null;
      }
      return null;
    },
    async getAllAsync<T>(): Promise<T[]> {
      return [];
    },
    async runAsync(source: string, params: readonly SqlParam[] = []): Promise<unknown> {
      if (source.includes('INSERT OR REPLACE INTO save_slots')) {
        const [slotId, schemaVersion, stateJson, updatedAt] = params;
        slots.set(String(slotId), {
          slot_id: String(slotId),
          schema_version: Number(schemaVersion),
          state_json: String(stateJson),
          updated_at_ms: Number(updatedAt),
        });
      }
      return undefined;
    },
    async withTransactionAsync(task: () => Promise<void>): Promise<void> {
      await task();
    },
  };
}

describe('engine/performance (Late-Game Optimization)', () => {
  const START_MS = FIXTURE_BASE_MS;

  it('preserves object references for market, businesses, and progression across normal 1s ticks with 25 businesses', () => {
    const heavy = createHeavyLateGameState(START_MS);
    expect(heavy.businesses).toHaveLength(25);

    const tick1 = settleTimeElapsed(heavy, START_MS + 1000);
    // Neither 15s market tick nor 180s bank tick nor macro cycle boundary fired on 1s step
    expect(tick1.state.market).toBe(heavy.market);
    expect(tick1.state.businesses).toBe(heavy.businesses);
    expect(tick1.state.empireProgression).toBe(heavy.empireProgression);
  });

  it('computes identical hourly numbers via O(N) computeAllBusinessesHourly batch selector across 25 businesses', () => {
    const heavy = createHeavyLateGameState(START_MS);
    const batch = computeAllBusinessesHourly(
      heavy.businesses,
      heavy.economy,
      START_MS + 500,
      heavy.businesses.length > 0 ? heavy.holdings : [],
      heavy.ecosystemLinks,
    );

    expect(batch.byId.size).toBe(25);
    for (const biz of heavy.businesses) {
      const expected = getBusinessHourlyNumbers(
        biz,
        heavy.economy,
        START_MS + 500,
        heavy.businesses,
        heavy.holdings,
        heavy.ecosystemLinks,
      );
      expect(batch.byId.get(biz.id)).toEqual(expected);
    }
  });

  it('simulates 500 consecutive 1s foreground ticks across 25 businesses cleanly under budget', () => {
    let state = createHeavyLateGameState(START_MS);
    const startBalance = Number(state.profile.balance);
    const t0 = Date.now();
    for (let i = 1; i <= 500; i += 1) {
      state = settleTimeElapsed(state, START_MS + i * 1000).state;
    }
    const elapsedMs = Date.now() - t0;
    expect(Number(state.profile.balance)).toBeGreaterThan(startBalance);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it('skips redundant backup validation only for identical known-valid JSON and still blocks corrupted main rows', async () => {
    const db = createInMemorySqliteDb();
    const s1 = createHeavyLateGameState(START_MS);
    await saveGameSnapshot(s1, [], db);
    const validMainJson = db.getSlotRaw(PRIMARY_SLOT_ID)!.state_json;

    // Second write promotes identical validMainJson via cached hash/reference match
    const s2 = settleTimeElapsed(s1, START_MS + 5000).state;
    await saveGameSnapshot(s2, [], db);
    expect(db.getSlotRaw(BACKUP_SLOT_ID)!.state_json).toBe(validMainJson);

    // Externally corrupt PRIMARY_SLOT_ID -> must NOT overwrite healthy BACKUP_SLOT_ID
    const healthyBackupBefore = db.getSlotRaw(BACKUP_SLOT_ID)!.state_json;
    await db.runAsync(
      `INSERT OR REPLACE INTO save_slots (slot_id, schema_version, state_json, updated_at_ms)
       VALUES (?, ?, ?, ?);`,
      [PRIMARY_SLOT_ID, s2.schemaVersion, '{corrupted_json', START_MS + 6000],
    );

    const s3 = settleTimeElapsed(s2, START_MS + 9000).state;
    await saveGameSnapshot(s3, [], db);
    expect(db.getSlotRaw(BACKUP_SLOT_ID)!.state_json).toBe(healthyBackupBefore);
  });

  it('keeps fast formatMoney output exact across everyday, compact boundary, and large astronomical values', () => {
    expect(formatMoney('50000000000.00', 'en')).toBe('$50.00B');
    expect(formatMoney('999950.00', 'en')).toBe('$1.00M');
    expect(formatMoney('-123456.78', 'en', { compact: false })).toBe('-$123,456.78');
    expect(formatMoney('1250.50', 'en', { showSign: true })).toBe('+$1,250.50');
    expect(formatMoney('1000000000000000000000000000000000000.00', 'en')).toBe('$1.00e+36');
  });
});
