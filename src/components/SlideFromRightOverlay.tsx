import type { ComponentType, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, SlideInRight } from 'react-native-reanimated';

import { colors } from '@/theme';

const SLIDE_DURATION_MS = 165;

interface SlideFromRightOverlayProps {
  readonly children: ReactNode;
}

export function SlideFromRightOverlay({ children }: SlideFromRightOverlayProps) {
  return (
    <View style={styles.root}>
      <Animated.View
        pointerEvents="none"
        entering={FadeIn.duration(120)}
        style={styles.scrim}
      />
      <Animated.View
        entering={SlideInRight.duration(SLIDE_DURATION_MS).easing(Easing.out(Easing.cubic))}
        style={styles.sheet}
      >
        {children}
      </Animated.View>
    </View>
  );
}

export function withSlideFromRight<P extends object>(Component: ComponentType<P>) {
  function WrappedSlideScreen(props: P) {
    return (
      <SlideFromRightOverlay>
        <Component {...props} />
      </SlideFromRightOverlay>
    );
  }
  return WrappedSlideScreen;
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'transparent',
  },
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.14)',
  },
  sheet: {
    flex: 1,
    backgroundColor: colors.background,
    shadowColor: '#000000',
    shadowOffset: { width: -4, height: 0 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 16,
  },
});
