import { Image as ExpoImage } from 'expo-image';
import { Image as RNImage } from 'react-native';

import { PROPERTY_PHOTOS, REAL_ESTATE_BANNERS } from '@/features/investing/propertyPhotos';
import {
  COLLECTION_ITEM_PHOTOS,
  FACILITY_PHOTOS,
  VEHICLE_PHOTOS,
} from '@/features/items/itemPhotos';
import { warmFormatters } from '@/utils/format';

const BATCH_SIZE = 6;
const STARTUP_DELAY_MS = 300;

let hasPreloaded = false;

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Warms Intl formatters synchronously at boot and prefetches all 51 local bundled
 * photos in calm batches into expo-image's memory/disk cache so navigation stays instant.
 */
export async function preloadAppAssets(): Promise<void> {
  if (hasPreloaded) {
    return;
  }
  hasPreloaded = true;

  warmFormatters();

  const sources: readonly unknown[] = [
    ...Object.values(PROPERTY_PHOTOS),
    REAL_ESTATE_BANNERS.market,
    REAL_ESTATE_BANNERS.myProperty,
    ...Object.values(FACILITY_PHOTOS),
    ...Object.values(VEHICLE_PHOTOS),
    ...Object.values(COLLECTION_ITEM_PHOTOS),
  ];

  const uris = new Set<string>();
  for (const src of sources) {
    try {
      const resolved = RNImage.resolveAssetSource(src as number);
      if (resolved?.uri) {
        uris.add(resolved.uri);
      }
    } catch {
      // Ignore asset resolution errors on web or test runtimes.
    }
  }

  const uniqueUris = [...uris];
  if (uniqueUris.length === 0) {
    return;
  }

  await waitMs(STARTUP_DELAY_MS);

  for (let i = 0; i < uniqueUris.length; i += BATCH_SIZE) {
    const batch = uniqueUris.slice(i, i + BATCH_SIZE);
    try {
      await ExpoImage.prefetch(batch, 'memory-disk');
    } catch {
      // Non-fatal; expo-image falls back to on-demand decoding.
    }
  }
}
