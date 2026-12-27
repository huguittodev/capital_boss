import type { SectorId } from './types';

/**
 * Pure, idempotent ownership-history helpers.
 * Completely independent of Google Play Games account ownership (`playGamesSync`).
 */
export function appendUniqueSectorHistory(
  existing: readonly SectorId[] | undefined,
  ...sectorIds: readonly SectorId[]
): readonly SectorId[] {
  const result: SectorId[] = [];
  const seen = new Set<SectorId>();

  if (existing) {
    for (let i = 0; i < existing.length; i += 1) {
      const id = existing[i]!;
      if (!seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
  }

  let added = false;
  for (let i = 0; i < sectorIds.length; i += 1) {
    const id = sectorIds[i]!;
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
      added = true;
    }
  }

  if (existing && !added && result.length === existing.length) {
    return existing;
  }

  return result;
}

export function appendUniquePropertyHistory(
  existing: readonly string[] | undefined,
  ...propertyIds: readonly string[]
): readonly string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  if (existing) {
    for (let i = 0; i < existing.length; i += 1) {
      const raw = existing[i];
      if (typeof raw !== 'string') continue;
      const trimmed = raw.trim();
      if (trimmed.length > 0 && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
  }

  let added = false;
  for (let i = 0; i < propertyIds.length; i += 1) {
    const trimmed = propertyIds[i]!.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
      added = true;
    }
  }

  if (existing && !added && result.length === existing.length) {
    return existing;
  }

  return result;
}
