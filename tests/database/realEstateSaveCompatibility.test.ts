import type { SqlDatabaseLike, SqlParam } from '@/database/saveRepository';

let mockDb: SqlDatabaseLike;

jest.mock('@/database/client', () => ({
  getDatabase: jest.fn(async () => mockDb),
}));

import {
  exportSaveData,
  importSaveData,
  loadGameStateDetailed,
  restorePreImportBackup,
  saveGameSnapshot,
} from '@/database/saveRepository';
import { REAL_ESTATE_CATALOG } from '@/config/markets';
import {
  SAVE_SCHEMA_VERSION,
  buyRealEstateProperty,
  createInitialGameState,
  getPropertyCurrentMetrics,
  migrateRawGameState,
  normalizeOwnedProperties,
  toDecimal,
  toMoneyString,
  upgradeRealEstateProperty,
} from '@/engine';

interface FakeSlotRow {
  slot_id: string;
  schema_version: number;
  state_json: string;
  updated_at_ms: number;
}

class InMemorySqlDatabase implements SqlDatabaseLike {
  public saveSlots = new Map<string, FakeSlotRow>();

  async getFirstAsync<T>(source: string, params: readonly SqlParam[] = []): Promise<T | null> {
    if (source.includes('FROM save_slots')) {
      const row = this.saveSlots.get(String(params[0] ?? ''));
      return row ? ({ ...row } as unknown as T) : null;
    }
    return null;
  }

  async getAllAsync<T>(): Promise<T[]> {
    return [];
  }

  async runAsync(source: string, params: readonly SqlParam[] = []): Promise<unknown> {
    if (source.includes('INSERT OR REPLACE INTO save_slots')) {
      const [slot_id, schema_version, state_json, updated_at_ms] = params;
      this.saveSlots.set(String(slot_id), {
        slot_id: String(slot_id),
        schema_version: Number(schema_version),
        state_json: String(state_json),
        updated_at_ms: Number(updated_at_ms),
      });
    } else if (source.includes('DELETE FROM save_slots')) {
      this.saveSlots.delete(String(params[0] ?? ''));
    }
    return {};
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    await task();
  }
}

describe('Phase 1.6.4.1 — Real Estate Save Compatibility & RE-005 Normalization', () => {
  const T0 = 1_760_000_000_000;

  beforeEach(() => {
    mockDb = new InMemorySqlDatabase();
  });

  it('preserves SAVE_SCHEMA_VERSION = 17 and grandfathers 100% of legacy properties across all 10 IDs and Lv0-Lv3', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(17);
    const base = createInitialGameState(444, T0);

    for (const spec of REAL_ESTATE_CATALOG) {
      for (let level = 0; level <= 3; level += 1) {
        let investedDec = toDecimal(spec.price);
        for (let l = 1; l <= level; l += 1) {
          investedDec = investedDec.plus(
            toDecimal(spec.price).times(toDecimal(spec.upgradeCostRatio)).times(l),
          );
        }
        const legacyBaseRent = spec.legacyBaseHourlyRent ?? spec.baseHourlyRent;
        expect(toDecimal(legacyBaseRent).greaterThan(toDecimal(spec.baseHourlyRent))).toBe(true);
        const expectedLegacyRent = toMoneyString(
          toDecimal(legacyBaseRent).times(toDecimal(1).plus(toDecimal(spec.rentBoostPerUpgrade).times(level))),
        );
        const expectedLegacyResale = toMoneyString(investedDec.times(toDecimal('0.90')));

        const legacyRaw = {
          ...JSON.parse(JSON.stringify(base)),
          realEstateSeed: undefined,
          ownedProperties: [
            {
              propertyId: spec.id,
              upgradeLevel: level,
              investedTotal: toMoneyString(investedDec),
              purchasedAtMs: T0 - 5000,
            },
          ],
        };

        const migrated = migrateRawGameState(legacyRaw, T0 + 100);
        expect(migrated.ok).toBe(true);
        if (!migrated.ok) continue;

        const prop = migrated.state.ownedProperties[0]!;
        expect(prop.economicModel).toBe('legacy_v1');
        expect(prop.legacyUpgradeCount).toBe(level);
        expect(prop.upgradeLevel).toBe(level);
        const metrics = getPropertyCurrentMetrics(prop)!;
        expect(metrics.hourlyRent).toBe(expectedLegacyRent);
        expect(metrics.resaleValue).toBe(expectedLegacyResale);
        expect(metrics.isLegacy).toBe(true);

        // Idempotent on repeated migration/normalization.
        const secondPass = migrateRawGameState(JSON.parse(JSON.stringify(migrated.state)), T0 + 200);
        expect(secondPass.ok).toBe(true);
        if (secondPass.ok) {
          expect(secondPass.state.ownedProperties).toEqual(migrated.state.ownedProperties);
        }
      }
    }
  });

  it('repairs corrupt, duplicate, unknown, negative, and out-of-range ownedProperties records safely (RE-005)', () => {
    const cleaned = normalizeOwnedProperties(
      [
        null,
        'invalid',
        { propertyId: 'unknown_city', upgradeLevel: 1, investedTotal: '500.00', purchasedAtMs: T0 },
        {
          propertyId: ' re_madrid_loft ',
          upgradeLevel: 99,
          investedTotal: '-999.00',
          purchasedAtMs: -1,
        },
        {
          propertyId: 're_madrid_loft',
          upgradeLevel: 3,
          investedTotal: '999999999.00',
          purchasedAtMs: T0,
        },
        {
          propertyId: 're_tokyo_mall',
          economicModel: 'r2_v1',
          upgradeLevel: 5,
          investedTotal: '38000000.00',
          purchasedAtMs: T0,
          rentalMultiplier: '9.99', // invalid -> must re-derive deterministically in [0.88, 1.12]
          demandAtPurchase: 'bogus', // invalid -> falls back to catalog demand
          contractedBaseRent: 'NaN', // invalid -> recomputed
          renovations: ['rental', 'bogus', 'value', 'rental', 'value'], // truncated to 3
        },
      ],
      123456,
      T0,
    );

    expect(cleaned).toHaveLength(2);
    // First valid entry kept; never merged with duplicate.
    expect(cleaned[0]!.propertyId).toBe('re_madrid_loft');
    expect(cleaned[0]!.economicModel).toBe('legacy_v1');
    expect(cleaned[0]!.upgradeLevel).toBe(3);
    expect(cleaned[0]!.investedTotal).toBe('120000.00');
    expect(cleaned[0]!.purchasedAtMs).toBe(T0);

    // Corrupt R2 metadata repaired deterministically.
    expect(cleaned[1]!.propertyId).toBe('re_tokyo_mall');
    expect(cleaned[1]!.economicModel).toBe('r2_v1');
    expect(cleaned[1]!.upgradeLevel).toBe(3);
    expect(cleaned[1]!.renovations).toEqual(['rental', 'value', 'rental']);
    const mult = Number(cleaned[1]!.rentalMultiplier);
    expect(mult).toBeGreaterThanOrEqual(0.88);
    expect(mult).toBeLessThanOrEqual(1.12);
    expect(cleaned[1]!.demandAtPurchase).toBe('high');

    // Idempotent second normalization.
    expect(normalizeOwnedProperties(cleaned, 123456, T0)).toEqual(cleaned);
  });

  it('persists R2 property fields & lease invariance across save, load, export, import, and backup restore', async () => {
    let state = {
      ...createInitialGameState(98765, T0),
      profile: {
        ...createInitialGameState(98765, T0).profile,
        balance: '50000000.00',
        totalEarnedLifetime: '50000000.00',
      },
    };
    const bought = buyRealEstateProperty(state, 're_madrid_loft', T0 + 100);
    expect(bought.ok).toBe(true);
    if (!bought.ok) return;
    const upg1 = upgradeRealEstateProperty(bought.state, 're_madrid_loft', T0 + 200, 'rental');
    expect(upg1.ok).toBe(true);
    if (!upg1.ok) return;
    const upg2 = upgradeRealEstateProperty(upg1.state, 're_madrid_loft', T0 + 300, 'value');
    expect(upg2.ok).toBe(true);
    if (!upg2.ok) return;
    state = upg2.state;

    await saveGameSnapshot(state, []);

    const loaded = await loadGameStateDetailed(T0 + 500);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.state.realEstateSeed).toBe(98765);
      expect(loaded.state.ownedProperties).toEqual(state.ownedProperties);
    }

    const exported = await exportSaveData(T0 + 600);
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;

    // Overwrite save with empty state, then import exported bundle.
    await saveGameSnapshot(createInitialGameState(1, T0 + 700), []);
    const imported = await importSaveData(exported.json, T0 + 800);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.ownedProperties).toEqual(state.ownedProperties);
      expect(imported.state.realEstateSeed).toBe(98765);
    }

    // Restore pre-import backup restores the empty state cleanly.
    const restored = await restorePreImportBackup(T0 + 900);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.state.ownedProperties).toHaveLength(0);
    }
  });

  it('loads previously completed Luxury [value, value, value] saves cleanly without removing entitlements', () => {
    const base = createInitialGameState(777, T0);
    const completedRaw = {
      ...JSON.parse(JSON.stringify(base)),
      ownedProperties: [
        {
          propertyId: 're_miami_villa',
          economicModel: 'r2_v1',
          upgradeLevel: 3,
          investedTotal: '5400000.00',
          purchasedAtMs: T0 - 5000,
          demandAtPurchase: 'high',
          rentalMultiplier: '1.0000',
          contractedBaseRent: '109604.00',
          legacyUpgradeCount: 0,
          renovations: ['value', 'value', 'value'],
        },
      ],
    };

    const migrated = migrateRawGameState(completedRaw, T0 + 100);
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;

    const prop = migrated.state.ownedProperties[0]!;
    expect(prop.upgradeLevel).toBe(3);
    expect(prop.renovations).toEqual(['value', 'value', 'value']);
    const metrics = getPropertyCurrentMetrics(prop)!;
    // 109,604 * (1 + 3 * 0.14) = 155,637.68; resale = 5,400,000 * 0.95 = 5,130,000.00
    expect(metrics.hourlyRent).toBe('155637.68');
    expect(metrics.resaleValue).toBe('5130000.00');
    expect(metrics.resaleRecoveryPct).toBeCloseTo(95, 5);
    expect(metrics.valueUpgradeCount).toBe(3);

    // Repeated normalization is idempotent.
    const second = migrateRawGameState(JSON.parse(JSON.stringify(migrated.state)), T0 + 200);
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.state.ownedProperties).toEqual(migrated.state.ownedProperties);
    }
  });
});
