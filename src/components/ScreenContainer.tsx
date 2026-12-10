import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme';
import { useSafeTopInset } from '@/utils/safeArea';

interface ScreenContainerProps {
  readonly children: ReactNode;
  readonly noPadding?: boolean;
  readonly scrollable?: boolean;
  readonly deepBackground?: boolean;
  readonly contentStyle?: StyleProp<ViewStyle>;
}

export function ScreenContainer({
  children,
  noPadding = false,
  scrollable = true,
  deepBackground = false,
  contentStyle,
}: ScreenContainerProps) {
  const insets = useSafeAreaInsets();
  const safeTop = useSafeTopInset();
  const bgStyle = deepBackground ? styles.deepBg : styles.baseBg;
  const edgeStyle = {
    paddingTop: safeTop,
    paddingLeft: insets.left,
    paddingRight: insets.right,
  };

  if (!scrollable) {
    return (
      <View style={[styles.safeArea, bgStyle, edgeStyle]}>
        <View
          style={[
            styles.inner,
            noPadding ? null : styles.padded,
            { paddingBottom: spacing.lg + insets.bottom },
            contentStyle,
          ]}
        >
          {children}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.safeArea, bgStyle, edgeStyle]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          noPadding && styles.noPad,
          { paddingBottom: spacing.xxl + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.inner, contentStyle]}>{children}</View>
      </ScrollView>
    </View>
  );
}

export const AppScreen = ScreenContainer;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  baseBg: {
    backgroundColor: colors.background,
  },
  deepBg: {
    backgroundColor: colors.backgroundDeep,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
  },
  padded: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  noPad: {
    paddingHorizontal: 0,
    paddingTop: 0,
  },
  inner: {
    flex: 1,
    gap: spacing.lg,
  },
});
