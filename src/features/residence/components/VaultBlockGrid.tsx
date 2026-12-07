import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { borderWidths, colors } from '@/theme';

interface VaultBlockGridProps {
  readonly fillRatio: number;
  readonly ownedUnits: number;
  readonly accentColor: string;
}

const TOTAL_BLOCKS = 120;
const COLUMNS = 12;
const ROWS = 10;

const ROW_INDICES = Array.from({ length: ROWS }, (_, idx) => idx);
const COL_INDICES = Array.from({ length: COLUMNS }, (_, idx) => idx);

function VaultBlockGridBase({ fillRatio, ownedUnits, accentColor }: VaultBlockGridProps) {
  const filledBlocks = useMemo(() => {
    if (ownedUnits <= 0 || fillRatio <= 0) {
      return 0;
    }
    return Math.max(1, Math.min(TOTAL_BLOCKS, Math.round(fillRatio * TOTAL_BLOCKS)));
  }, [fillRatio, ownedUnits]);

  return (
    <View style={styles.gridWrap}>
      {ROW_INDICES.map((rowIdx) => (
        <View key={rowIdx} style={styles.row}>
          {COL_INDICES.map((colIdx) => {
            const blockIndex = rowIdx * COLUMNS + colIdx;
            const isFilled = blockIndex < filledBlocks;
            return (
              <View
                key={colIdx}
                style={[
                  styles.block,
                  isFilled ? { backgroundColor: accentColor } : styles.emptyBlock,
                ]}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

export const VaultBlockGrid = React.memo(VaultBlockGridBase);

const styles = StyleSheet.create({
  gridWrap: {
    gap: 4,
    paddingTop: 4,
  },
  row: {
    flexDirection: 'row',
    gap: 4,
  },
  block: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 4,
  },
  emptyBlock: {
    backgroundColor: colors.surfaceInteractive,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
  },
});
