import { Image, type ImageProps } from 'expo-image';
import { memo } from 'react';

export interface StableImageProps {
  readonly source: ImageProps['source'];
  readonly style: ImageProps['style'];
  readonly contentFit?: ImageProps['contentFit'];
  readonly cachePolicy?: ImageProps['cachePolicy'];
  readonly accessibilityLabel?: string;
}

/**
 * Memoized wrapper around `expo-image` with zero transition duration so static
 * bundled artwork never crossfades or flickers when sibling state updates.
 */
export const StableImage = memo(function StableImage({
  source,
  style,
  contentFit = 'cover',
  cachePolicy = 'memory-disk',
  accessibilityLabel,
}: StableImageProps) {
  return (
    <Image
      source={source}
      style={style}
      contentFit={contentFit}
      cachePolicy={cachePolicy}
      transition={0}
      accessibilityLabel={accessibilityLabel}
    />
  );
});
