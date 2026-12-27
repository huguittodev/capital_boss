import { Star } from '@/components/icons';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';

import { colors, opacities, radii } from '@/theme';

interface WatchlistButtonProps {
  readonly assetName: string;
  readonly isWatchlisted: boolean;
  readonly onPress: () => void;
  readonly size?: number;
  readonly compact?: boolean;
}

function WatchlistButtonBase({
  assetName,
  isWatchlisted,
  onPress,
  size = 18,
  compact = false,
}: WatchlistButtonProps) {
  const { t } = useTranslation();

  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityState={{ selected: isWatchlisted }}
      accessibilityLabel={
        isWatchlisted
          ? t('investing.watchlist.removeAria', { name: assetName })
          : t('investing.watchlist.addAria', { name: assetName })
      }
      style={({ pressed }) => [
        styles.btn,
        compact && styles.compact,
        isWatchlisted && styles.btnActive,
        pressed && styles.pressed,
      ]}
    >
      <Star
        size={size}
        color={isWatchlisted ? colors.gold : colors.textMuted}
        fill={isWatchlisted ? colors.gold : 'transparent'}
        strokeWidth={2}
      />
    </Pressable>
  );
}

export const WatchlistButton = React.memo(WatchlistButtonBase);

const styles = StyleSheet.create({
  btn: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  compact: {
    width: 32,
    height: 32,
  },
  btnActive: {
    backgroundColor: colors.goldSoft,
  },
  pressed: {
    opacity: opacities.pressed,
    transform: [{ scale: 0.94 }],
  },
});
