import { isSupportedBusinessSectorId } from '@/config/businesses';
import { ECONOMY_CONFIG } from '@/config/economy';
import {
  SAVE_SCHEMA_VERSION,
  addMoney,
  createInitialMarketState,
  createInitialResidenceState,
  ensureCatalogMarketEntries,
  getTapReward,
  type BusinessEntity,
  type GameState,
  type TransactionRecord,
  type TransactionType,
} from '@/engine';
import type { SupportedLanguage } from '@/locales/i18n';

import { getDatabase } from './client';

const PRIMARY_SLOT_ID = 'main';

let writeQueue: Promise<void> = Promise.resolve();

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(task);
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

export interface UserPreferences {
  readonly sfxEnabled: boolean;
  readonly musicEnabled: boolean;
  readonly hapticsEnabled: boolean;
  readonly language?: SupportedLanguage;
}

interface SaveSlotRow {
  readonly slot_id: string;
  readonly schema_version: number;
  readonly state_json: string;
  readonly updated_at_ms: number;
}

interface TransactionRow {
  readonly id: string;
  readonly type: string;
  readonly amount: string;
  readonly balance_after: string;
  readonly reference_id: string | null;
  readonly created_at_ms: number;
}

interface PreferenceRow {
  readonly key: string;
  readonly value: string;
}

function normalizeLoadedGameState(raw: unknown): GameState | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const candidate = raw as Partial<GameState>;
  if (
    !candidate.profile ||
    typeof candidate.profile.balance !== 'string' ||
    !Array.isArray(candidate.businesses) ||
    !candidate.economy ||
    !candidate.rng
  ) {
    return null;
  }

  const tapLevel =
    typeof candidate.profile.tapLevel === 'number' && candidate.profile.tapLevel >= 1
      ? candidate.profile.tapLevel
      : 1;

  const nowMs = Date.now();
  let nextRng = candidate.rng;
  let market = candidate.market;
  if (!market || !market.stocks || !market.crypto) {
    const [initMarket, updatedRng] = createInitialMarketState(nextRng, nowMs);
    market = initMarket;
    nextRng = updatedRng;
  } else {
    const [patchedMarket, updatedRng] = ensureCatalogMarketEntries(market, nextRng, nowMs);
    market = patchedMarket;
    nextRng = updatedRng;
  }

  let migratedBalance = candidate.profile.balance;
  const supportedBusinesses: BusinessEntity[] = [];
  for (const biz of candidate.businesses) {
    if (biz && typeof biz.sectorId === 'string' && isSupportedBusinessSectorId(biz.sectorId)) {
      supportedBusinesses.push(biz);
    } else if (biz && typeof biz.valuation === 'string') {
      migratedBalance = addMoney(migratedBalance, biz.valuation);
    }
  }

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    profile: {
      id: candidate.profile.id ?? 'player-1',
      bossName: candidate.profile.bossName ?? 'Boss',
      balance: migratedBalance,
      totalEarnedLifetime: candidate.profile.totalEarnedLifetime ?? migratedBalance,
      totalTaps: candidate.profile.totalTaps ?? 0,
      tapLevel,
      baseTapReward: candidate.profile.baseTapReward ?? getTapReward(tapLevel),
      accruedFraction: candidate.profile.accruedFraction ?? '0',
      claimedRewardIds: Array.isArray(candidate.profile.claimedRewardIds)
        ? candidate.profile.claimedRewardIds
        : [],
    },
    businesses: supportedBusinesses,
    ownedFacilities: Array.isArray(candidate.ownedFacilities) ? candidate.ownedFacilities : [],
    ownedItems: Array.isArray(candidate.ownedItems) ? candidate.ownedItems : [],
    ownedCollectionIds: Array.isArray(candidate.ownedCollectionIds)
      ? candidate.ownedCollectionIds
      : [],
    selectedCardId: candidate.selectedCardId ?? 'base',
    market,
    stockHoldings: Array.isArray(candidate.stockHoldings) ? candidate.stockHoldings : [],
    ownedProperties: Array.isArray(candidate.ownedProperties) ? candidate.ownedProperties : [],
    cryptoHoldings: Array.isArray(candidate.cryptoHoldings) ? candidate.cryptoHoldings : [],
    economy: candidate.economy,
    newsFeed: Array.isArray(candidate.newsFeed) ? candidate.newsFeed : [],
    pendingCrisis: candidate.pendingCrisis ?? null,
    lastEventSpawnAtMs:
      typeof candidate.lastEventSpawnAtMs === 'number' ? candidate.lastEventSpawnAtMs : nowMs,
    lastCrisisAtMs:
      typeof candidate.lastCrisisAtMs === 'number' ? candidate.lastCrisisAtMs : nowMs,
    residence:
      candidate.residence && typeof candidate.residence === 'object'
        ? {
            estateId: candidate.residence.estateId ?? null,
            securityLevel:
              typeof candidate.residence.securityLevel === 'number'
                ? candidate.residence.securityLevel
                : 0,
            vaultAssets: {
              gold_bar: candidate.residence.vaultAssets?.gold_bar ?? 0,
              platinum_ingot: candidate.residence.vaultAssets?.platinum_ingot ?? 0,
              diamond_case: candidate.residence.vaultAssets?.diamond_case ?? 0,
            },
          }
        : createInitialResidenceState(),
    rng: nextRng,
    lastTickAtMs:
      typeof candidate.lastTickAtMs === 'number' ? candidate.lastTickAtMs : nowMs,
    lastSavedAtMs:
      typeof candidate.lastSavedAtMs === 'number' ? candidate.lastSavedAtMs : nowMs,
  };
}

export async function loadGameState(): Promise<GameState | null> {
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<SaveSlotRow>(
      'SELECT slot_id, schema_version, state_json, updated_at_ms FROM save_slots WHERE slot_id = ?;',
      [PRIMARY_SLOT_ID],
    );
    if (!row) {
      return null;
    }
    const parsed: unknown = JSON.parse(row.state_json);
    return normalizeLoadedGameState(parsed);
  } catch {
    return null;
  }
}

export function saveGameSnapshot(
  state: GameState,
  newTransactions: readonly TransactionRecord[] = [],
): Promise<void> {
  return enqueueWrite(async () => {
    const db = await getDatabase();
    const savedAtMs = Date.now();
    const stateToPersist: GameState = {
      ...state,
      lastSavedAtMs: savedAtMs,
    };
    const serialized = JSON.stringify(stateToPersist);

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT OR REPLACE INTO save_slots (slot_id, schema_version, state_json, updated_at_ms)
         VALUES (?, ?, ?, ?);`,
        [PRIMARY_SLOT_ID, stateToPersist.schemaVersion, serialized, savedAtMs],
      );

      for (const tx of newTransactions) {
        await db.runAsync(
          `INSERT OR IGNORE INTO transactions (id, type, amount, balance_after, reference_id, created_at_ms)
           VALUES (?, ?, ?, ?, ?, ?);`,
          [tx.id, tx.type, tx.amount, tx.balanceAfter, tx.referenceId ?? null, tx.createdAtMs],
        );
      }

      if (newTransactions.length > 0) {
        await db.runAsync(
          `DELETE FROM transactions
           WHERE id NOT IN (
             SELECT id FROM transactions ORDER BY created_at_ms DESC LIMIT ?
           );`,
          [ECONOMY_CONFIG.MAX_STORED_TRANSACTIONS],
        );
      }
    });
  });
}

export async function loadRecentTransactions(limit: number = 25): Promise<TransactionRecord[]> {
  try {
    const db = await getDatabase();
    const rows = await db.getAllAsync<TransactionRow>(
      `SELECT id, type, amount, balance_after, reference_id, created_at_ms
       FROM transactions
       ORDER BY created_at_ms DESC
       LIMIT ?;`,
      [limit],
    );
    return rows.map((row) => ({
      id: row.id,
      type: row.type as TransactionType,
      amount: row.amount,
      balanceAfter: row.balance_after,
      referenceId: row.reference_id ?? undefined,
      createdAtMs: row.created_at_ms,
    }));
  } catch {
    return [];
  }
}

export async function loadPreferences(): Promise<Partial<UserPreferences>> {
  try {
    const db = await getDatabase();
    const rows = await db.getAllAsync<PreferenceRow>('SELECT key, value FROM user_preferences;');
    const map = new Map(rows.map((r) => [r.key, r.value]));

    const result: {
      sfxEnabled?: boolean;
      musicEnabled?: boolean;
      hapticsEnabled?: boolean;
      language?: SupportedLanguage;
    } = {};

    if (map.has('sfxEnabled')) {
      result.sfxEnabled = map.get('sfxEnabled') === 'true';
    }
    if (map.has('musicEnabled')) {
      result.musicEnabled = map.get('musicEnabled') === 'true';
    }
    if (map.has('hapticsEnabled')) {
      result.hapticsEnabled = map.get('hapticsEnabled') === 'true';
    }
    const lang = map.get('language');
    if (lang === 'en' || lang === 'es') {
      result.language = lang;
    }

    return result;
  } catch {
    return {};
  }
}

export function savePreferences(prefs: UserPreferences): Promise<void> {
  return enqueueWrite(async () => {
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      const entries: (readonly [string, string])[] = [
        ['sfxEnabled', String(prefs.sfxEnabled)],
        ['musicEnabled', String(prefs.musicEnabled)],
        ['hapticsEnabled', String(prefs.hapticsEnabled)],
      ];
      if (prefs.language) {
        entries.push(['language', prefs.language]);
      }
      for (const [key, value] of entries) {
        await db.runAsync(
          'INSERT OR REPLACE INTO user_preferences (key, value) VALUES (?, ?);',
          [key, value],
        );
      }
    });
  });
}

export function clearAllSaveData(): Promise<void> {
  return enqueueWrite(async () => {
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM save_slots;');
      await db.runAsync('DELETE FROM transactions;');
    });
  });
}
