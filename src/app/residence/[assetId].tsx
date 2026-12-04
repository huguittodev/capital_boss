import { useLocalSearchParams } from 'expo-router';

import type { VaultAssetId } from '@/engine';
import { VaultChamberScreen } from '@/features/residence/VaultChamberScreen';

const VALID_CHAMBER_IDS = new Set<VaultAssetId>(['gold', 'silver', 'diamond']);

export default function VaultChamberRoute() {
  const { assetId } = useLocalSearchParams<{ assetId?: string }>();
  const resolved: VaultAssetId =
    assetId && VALID_CHAMBER_IDS.has(assetId as VaultAssetId)
      ? (assetId as VaultAssetId)
      : 'gold';

  return <VaultChamberScreen assetId={resolved} />;
}
