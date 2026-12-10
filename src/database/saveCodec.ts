import { migrateRawGameState, type GameState, type RawMigrationFailureReason } from '@/engine';

export const EXPORT_BUNDLE_FORMAT = 'capital_boss_save' as const;
export const EXPORT_BUNDLE_VERSION = 1 as const;

export interface ExportedSaveBundle {
  readonly format: typeof EXPORT_BUNDLE_FORMAT;
  readonly bundleVersion: typeof EXPORT_BUNDLE_VERSION;
  readonly schemaVersion: number;
  readonly exportedAtMs: number;
  /**
   * Non-cryptographic integrity checksum detecting file truncation, editing errors,
   * or JSON corruption during manual export/import. Not intended as anti-cheat.
   */
  readonly checksum: string;
  readonly state: GameState;
}

export type StoredSaveParseResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly fromVersion: number;
      readonly migrated: boolean;
      readonly retroactiveUnlockedIds?: readonly string[];
    }
  | {
      readonly ok: false;
      readonly status: RawMigrationFailureReason;
      readonly detectedVersion?: number;
      readonly message: string;
    };

export type ImportParseFailureReason =
  | RawMigrationFailureReason
  | 'invalid_json'
  | 'invalid_bundle_format'
  | 'checksum_mismatch';

export type ImportParseResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly fromVersion: number;
      readonly exportedAtMs: number;
    }
  | {
      readonly ok: false;
      readonly reason: ImportParseFailureReason;
      readonly detectedVersion?: number;
      readonly message: string;
    };

function fnv1a32(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Pure TypeScript 64-bit (dual FNV-1a) integrity checksum used solely to catch
 * truncated or corrupted backup strings on export/import.
 */
export function computeIntegrityChecksum(payload: string): string {
  const hi = fnv1a32(payload, 0x811c9dc5).toString(16).padStart(8, '0');
  const lo = fnv1a32(payload, 0x9e3779b9).toString(16).padStart(8, '0');
  return `${hi}${lo}`;
}

export function parseStoredSaveJson(rawJson: string, nowMs: number): StoredSaveParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      status: 'corrupted',
      message: err instanceof Error ? err.message : 'Invalid JSON in save slot.',
    };
  }

  const migrated = migrateRawGameState(parsed, nowMs);
  if (!migrated.ok) {
    return {
      ok: false,
      status: migrated.reason,
      detectedVersion: migrated.detectedVersion,
      message: migrated.message,
    };
  }

  return {
    ok: true,
    state: migrated.state,
    fromVersion: migrated.fromVersion,
    migrated: migrated.migrated,
    retroactiveUnlockedIds: migrated.retroactiveUnlockedIds,
  };
}

export function serializeExportBundle(state: GameState, exportedAtMs: number): string {
  const canonicalStateJson = JSON.stringify(state);
  const bundle: ExportedSaveBundle = {
    format: EXPORT_BUNDLE_FORMAT,
    bundleVersion: EXPORT_BUNDLE_VERSION,
    schemaVersion: state.schemaVersion,
    exportedAtMs,
    checksum: computeIntegrityChecksum(canonicalStateJson),
    state,
  };
  return JSON.stringify(bundle);
}

export function parseAndValidateImport(rawJson: string, nowMs: number): ImportParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      reason: 'invalid_json',
      message: err instanceof Error ? err.message : 'Backup string is not valid JSON.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      reason: 'invalid_bundle_format',
      message: 'Backup root must be a JSON object.',
    };
  }

  const candidate = parsed as Partial<ExportedSaveBundle>;
  if (
    candidate.format !== EXPORT_BUNDLE_FORMAT ||
    candidate.bundleVersion !== EXPORT_BUNDLE_VERSION ||
    typeof candidate.checksum !== 'string' ||
    typeof candidate.exportedAtMs !== 'number' ||
    !Number.isFinite(candidate.exportedAtMs) ||
    !candidate.state ||
    typeof candidate.state !== 'object' ||
    Array.isArray(candidate.state)
  ) {
    return {
      ok: false,
      reason: 'invalid_bundle_format',
      message: 'Backup envelope is missing required format, version, checksum, or state fields.',
    };
  }

  const expectedChecksum = computeIntegrityChecksum(JSON.stringify(candidate.state));
  if (candidate.checksum.toLowerCase() !== expectedChecksum) {
    return {
      ok: false,
      reason: 'checksum_mismatch',
      message: 'Backup integrity checksum mismatch.',
    };
  }

  const migrated = migrateRawGameState(candidate.state, nowMs);
  if (!migrated.ok) {
    return {
      ok: false,
      reason: migrated.reason,
      detectedVersion: migrated.detectedVersion,
      message: migrated.message,
    };
  }

  return {
    ok: true,
    state: migrated.state,
    fromVersion: migrated.fromVersion,
    exportedAtMs: candidate.exportedAtMs,
  };
}
