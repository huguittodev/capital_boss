import { type ComponentType, type ReactNode, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  StyleSheet,
  View,
} from 'react-native';

import { colors, durations } from '@/theme';

const SLIDE_DURATION_MS = durations.normal;

interface SlideFromRightOverlayProps {
  readonly children: ReactNode;
}

export function SlideFromRightOverlay({ children }: SlideFromRightOverlayProps) {
  const [scrimOpacity] = useState(() => new Animated.Value(0));
  const [translateX] = useState(() => new Animated.Value(Dimensions.get('window').width));

  useEffect(() => {
    let active = true;
    let running: Animated.CompositeAnimation | null = null;

    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reducedMotion) => {
        if (!active) {
          return;
        }
        if (reducedMotion) {
          scrimOpacity.setValue(1);
          translateX.setValue(0);
          return;
        }

        running = Animated.parallel([
          Animated.timing(scrimOpacity, {
            toValue: 1,
            duration: durations.immediate,
            useNativeDriver: true,
          }),
          Animated.timing(translateX, {
            toValue: 0,
            duration: SLIDE_DURATION_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]);
        running.start();
      });

    return () => {
      active = false;
      running?.stop();
    };
  }, [scrimOpacity, translateX]);

  return (
    <View style={styles.root}>
      <Animated.View
        pointerEvents="none"
        style={[styles.scrim, { opacity: scrimOpacity }]}
      />
      <Animated.View
        style={[styles.sheet, { transform: [{ translateX }] }]}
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
    backgroundColor: colors.scrim,
  },
  sheet: {
    flex: 1,
    backgroundColor: colors.background,
    shadowColor: '#000000',
    shadowOffset: { width: -4, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 18,
  },
});
