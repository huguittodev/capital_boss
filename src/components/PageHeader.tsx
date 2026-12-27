import { useRouter } from 'expo-router';
import { ArrowLeft } from '@/components/icons';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { borderWidths, colors, iconSizes, opacities, radii, spacing, typography } from '@/theme';

interface PageHeaderProps {
  readonly title: string;
  readonly rightSlot?: ReactNode;
}

export function PageHeader({ title, rightSlot }: PageHeaderProps) {
  const router = useRouter();
  const { t } = useTranslation();

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => router.back()}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
      >
        <ArrowLeft size={iconSizes.md} color={colors.textPrimary} />
      </Pressable>
      <Text
        style={styles.title}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.78}
        maxFontSizeMultiplier={1.3}
      >
        {title}
      </Text>
      <View style={styles.rightWrap}>{rightSlot}</View>
    </View>
  );
}

export const AppHeader = PageHeader;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
    gap: spacing.md,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typography.h2,
    color: colors.textPrimary,
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
  },
  rightWrap: {
    minWidth: 40,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  pressed: {
    backgroundColor: colors.surfaceInteractive,
    opacity: opacities.pressed,
  },
});
