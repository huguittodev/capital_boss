import { Platform, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Pure helper computing a reliable top safe inset.
 * On Android (especially inside transparentModal routes or Expo Go),
 * `useSafeAreaInsets().top` can momentarily or persistently report `0`
 * even when the translucent status bar occupies vertical space. Falling
 * back to `Math.max(insetsTop, StatusBar.currentHeight ?? 0)` guarantees
 * headers never slide under the Android status bar without double-padding
 * when native insets are already reported.
 */
export function resolveSafeTopInset(
  insetsTop: number,
  platformOs: string = Platform.OS,
  statusBarCurrentHeight: number | null | undefined = StatusBar.currentHeight,
): number {
  const safeInset = Number.isFinite(insetsTop) && insetsTop > 0 ? insetsTop : 0;
  if (platformOs === 'android') {
    const sbHeight =
      typeof statusBarCurrentHeight === 'number' &&
      Number.isFinite(statusBarCurrentHeight) &&
      statusBarCurrentHeight > 0
        ? statusBarCurrentHeight
        : 0;
    return Math.max(safeInset, sbHeight);
  }
  return safeInset;
}

export function useSafeTopInset(): number {
  const insets = useSafeAreaInsets();
  return resolveSafeTopInset(insets.top);
}
