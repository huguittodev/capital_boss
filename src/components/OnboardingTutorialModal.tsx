import { Building2, Coins, PlayCircle, Sparkles, TrendingUp } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { useGameStore } from '@/stores/useGameStore';
import { colors, radii, spacing, typography } from '@/theme';

const STEPS = [
  { key: 'step1', Icon: Coins, color: '#059669' },
  { key: 'step2', Icon: Building2, color: '#2563EB' },
  { key: 'step3', Icon: PlayCircle, color: '#7C3AED' },
  { key: 'step4', Icon: TrendingUp, color: '#D97706' },
] as const;

export function OnboardingTutorialModal() {
  const { t } = useTranslation();
  const isHydrated = useGameStore((s) => s.isHydrated);
  const tutorialCompleted = useGameStore((s) => s.preferences.tutorialCompleted);
  const completeTutorial = useGameStore((s) => s.completeTutorial);
  const [stepIdx, setStepIdx] = useState(0);

  if (!isHydrated || tutorialCompleted) {
    return null;
  }

  const step = STEPS[stepIdx] ?? STEPS[0]!;
  const Icon = step.Icon;
  const isLast = stepIdx >= STEPS.length - 1;

  const handleClose = (skipped: boolean) => {
    setStepIdx(0);
    void completeTutorial(skipped);
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => handleClose(true)}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.badge}>
            <Sparkles size={14} color={colors.primary} />
            <Text style={styles.badgeText}>
              {t('tutorial.stepCounter', { current: stepIdx + 1, total: STEPS.length })}
            </Text>
          </View>

          <View style={[styles.iconCircle, { backgroundColor: `${step.color}1A` }]}>
            <Icon size={32} color={step.color} />
          </View>

          <Text style={styles.title}>{t(`tutorial.steps.${step.key}.title`)}</Text>
          <Text style={styles.desc}>{t(`tutorial.steps.${step.key}.desc`)}</Text>

          <View style={styles.dotsRow}>
            {STEPS.map((item, idx) => (
              <View
                key={item.key}
                style={[styles.dot, idx === stepIdx && styles.dotActive]}
              />
            ))}
          </View>

          <View style={styles.btnRow}>
            <Pressable
              onPress={() => handleClose(true)}
              style={({ pressed }) => [styles.skipBtn, pressed && styles.pressed]}
            >
              <Text style={styles.skipBtnText}>{t('tutorial.skipBtn')}</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                if (isLast) {
                  handleClose(false);
                } else {
                  setStepIdx((prev) => Math.min(STEPS.length - 1, prev + 1));
                }
              }}
              style={({ pressed }) => [styles.nextBtn, pressed && styles.pressed]}
            >
              <Text style={styles.nextBtnText}>
                {isLast ? t('tutorial.finishBtn') : t('tutorial.nextBtn')}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.background,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  badgeText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  title: {
    ...typography.h1,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  desc: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 6,
    marginVertical: spacing.xs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radii.full,
    backgroundColor: colors.borderAccent,
  },
  dotActive: {
    width: 20,
    backgroundColor: colors.primary,
  },
  btnRow: {
    width: '100%',
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  skipBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  skipBtnText: {
    ...typography.body,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  nextBtn: {
    flex: 2,
    paddingVertical: 13,
    borderRadius: radii.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  nextBtnText: {
    ...typography.body,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.85,
  },
});
