import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CheckCircle2, Lock, Zap } from '@/components/icons';
import { ProgressBar } from '@/components/ui';
import {
  EXECUTIVE_ACTION_CATALOG,
  estimateActionCost,
  getActionCurrentLevel,
} from '@/features/multiplayer/businessAdvisor';
import { COOP_DESK_COLORS, CoopDeskIcon } from '@/features/multiplayer/coopVisuals';
import type {
  CompanyBusinessOverview,
  CompanyDashboard,
  CooperativeDesk,
} from '@/services/multiplayer/contracts/types';
import { useMultiplayerStore } from '@/stores/useMultiplayerStore';
import {
  borderWidths,
  colors,
  financialStyles,
  fontFamilies,
  opacities,
  radii,
  spacing,
  typography,
} from '@/theme';
import { formatMoney } from '@/utils/format';

import { coopStyles } from './coopStyles';

const DESK_TABS: readonly CooperativeDesk[] = ['operations', 'marketing', 'finance', 'ceo'];

export function CoopDepartmentsPanel({
  dashboard,
  overview,
  isOffline,
  initialDesk = 'operations',
}: {
  dashboard: CompanyDashboard;
  overview: CompanyBusinessOverview;
  isOffline: boolean;
  initialDesk?: CooperativeDesk;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('es') ? 'es' : 'en';
  const [selectedDesk, setSelectedDesk] = useState<CooperativeDesk>(initialDesk);
  const [lastCompletedCode, setLastCompletedCode] = useState<string | null>(null);

  const isBusy = useMultiplayerStore((s) => s.isBusy);
  const myUserId = useMultiplayerStore((s) => s.session.userId);
  const executeExecutiveAction = useMultiplayerStore((s) => s.executeExecutiveAction);

  const me = dashboard.members.find((m) => m.userId === myUserId);
  const isCeoOrFounder = Boolean(me?.isFounder || me?.leadDesks.includes('ceo'));
  const deskOwners = dashboard.members.filter((m) => m.leadDesks.includes(selectedDesk));
  const deskAssigned = deskOwners.length > 0;
  const canLeadDesk = Boolean(
    me && (me.leadDesks.includes(selectedDesk) || (!deskAssigned && isCeoOrFounder)),
  );

  const actions = EXECUTIVE_ACTION_CATALOG.filter((a) => a.desk === selectedDesk);
  const bucketKey =
    selectedDesk === 'operations' ? 'ops' : selectedDesk === 'marketing' ? 'mkt' : 'ceo';
  const budgetCap = overview.budgets[bucketKey];
  const budgetSpent =
    bucketKey === 'ops'
      ? overview.budgets.spentOps
      : bucketKey === 'mkt'
        ? overview.budgets.spentMkt
        : overview.budgets.spentCeo;
  const deskColor = COOP_DESK_COLORS[selectedDesk];

  return (
    <View style={{ gap: spacing.sm }}>
      {/* Visual 4-Desk Selector with Icons */}
      <View style={styles.deskGrid}>
        {DESK_TABS.map((desk) => {
          const active = selectedDesk === desk;
          const color = COOP_DESK_COLORS[desk];
          const isMine = Boolean(me?.leadDesks.includes(desk));
          return (
            <Pressable
              key={desk}
              accessibilityRole="button"
              onPress={() => {
                setSelectedDesk(desk);
                setLastCompletedCode(null);
              }}
              style={({ pressed }) => [
                styles.deskPill,
                active && { backgroundColor: colors.surfaceInteractive, borderColor: color },
                pressed && styles.pressed,
              ]}
            >
              <CoopDeskIcon desk={desk} size={15} color={active ? color : colors.textMuted} />
              <Text
                style={[styles.deskPillText, active && { color: colors.textPrimary, fontFamily: fontFamilies.bold }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {t(`multiplayer.desksShort.${desk}`)}
              </Text>
              {isMine ? <View style={[styles.mineDot, { backgroundColor: color }]} /> : null}
            </Pressable>
          );
        })}
      </View>

      {/* Current Desk Lead / Budget Context */}
      <View style={coopStyles.subCard}>
        <View style={coopStyles.rowBetween}>
          <View style={coopStyles.row}>
            <CoopDeskIcon desk={selectedDesk} size={15} color={deskColor} />
            <Text style={coopStyles.sectionTitle}>{t(`multiplayer.desks.${selectedDesk}`)}</Text>
          </View>
          <Text style={coopStyles.metaText}>
            {deskAssigned
              ? deskOwners.map((o) => `@${o.handle}`).join(', ')
              : t('multiplayer.departments.unassignedLead')}
          </Text>
        </View>
        {budgetCap !== '0.00' ? (
          <Text style={coopStyles.metaText}>
            {t('multiplayer.departments.budgetUsage', {
              spent: formatMoney(budgetSpent, locale),
              limit: formatMoney(budgetCap, locale),
            })}
          </Text>
        ) : null}
        {!canLeadDesk ? (
          <View style={coopStyles.row}>
            <Lock size={13} color={colors.warning} />
            <Text style={[coopStyles.warningText, { flex: 1 }]}>
              {t('multiplayer.departments.deskViewOnly', {
                desk: t(`multiplayer.desks.${selectedDesk}`),
              })}
            </Text>
          </View>
        ) : null}
      </View>

      {lastCompletedCode ? (
        <View style={styles.successBanner}>
          <CheckCircle2 size={15} color={colors.successAccent} />
          <Text style={coopStyles.successText}>
            {t('multiplayer.departments.actionCompletedToast', {
              action: t(`multiplayer.executiveActions.${lastCompletedCode}.title`),
            })}
          </Text>
        </View>
      ) : null}

      {/* Solo-style Upgrade / Action Cards */}
      {actions.map((action) => {
        const currentLvl = getActionCurrentLevel(action, overview);
        const isMaxed = Boolean(action.maxLevel && currentLvl >= action.maxLevel);
        const levelLocked = overview.companyLevel < action.minCompanyLevel;
        const estCost = estimateActionCost(action, overview);
        const isActiveNow =
          (action.isCampaign && overview.activeCampaignCode === action.code) ||
          (action.isFocus &&
            overview.strategicFocus === action.code.replace('ceo_focus_', ''));
        const disabled = isOffline || isBusy || !canLeadDesk || isMaxed || levelLocked;

        return (
          <View key={action.code} style={styles.actionCard}>
            <View style={styles.actionTopRow}>
              <View style={[styles.actionIconBox, { backgroundColor: `${deskColor}1F`, borderColor: `${deskColor}4D` }]}>
                <CoopDeskIcon desk={action.desk} size={18} color={deskColor} />
              </View>
              <View style={styles.actionTextWrap}>
                <Text style={coopStyles.sectionTitle} numberOfLines={2}>
                  {t(`multiplayer.executiveActions.${action.code}.title`)}
                </Text>
                <Text style={coopStyles.metaText}>
                  {t(`multiplayer.executiveActions.${action.code}.desc`)}
                </Text>
              </View>
            </View>

            {action.maxLevel ? (
              <ProgressBar
                ratio={Math.min(1, currentLvl / action.maxLevel)}
                tone={isMaxed ? 'success' : 'primary'}
                height={6}
              />
            ) : null}

            <View style={coopStyles.rowBetween}>
              <View style={coopStyles.row}>
                {isMaxed ? (
                  <CheckCircle2 size={14} color={colors.successAccent} />
                ) : isActiveNow ? (
                  <Zap size={14} color={colors.successAccent} />
                ) : null}
                <Text
                  style={
                    isMaxed || isActiveNow
                      ? coopStyles.successText
                      : levelLocked
                        ? coopStyles.warningText
                        : coopStyles.metaText
                  }
                >
                  {isMaxed
                    ? t('multiplayer.departments.maxReached')
                    : levelLocked
                      ? t('multiplayer.departments.requiresLevel', { level: action.minCompanyLevel })
                      : action.maxLevel
                        ? t('multiplayer.departments.levelLabel', {
                            current: currentLvl,
                            max: action.maxLevel,
                          })
                        : isActiveNow
                          ? t('multiplayer.departments.activeNow')
                          : t('multiplayer.departments.readyLabel')}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={disabled}
                onPress={async () => {
                  const ok = await executeExecutiveAction(dashboard.company.id, action.code);
                  if (ok) {
                    setLastCompletedCode(action.code);
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  }
                }}
                style={({ pressed }) => [
                  styles.priceBtn,
                  disabled && styles.disabled,
                  pressed && !disabled && styles.pressed,
                ]}
              >
                <Text style={styles.priceBtnText}>{formatMoney(estCost, locale)}</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  deskGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  deskPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    gap: 3,
    position: 'relative',
  },
  deskPillText: {
    ...typography.micro,
    fontSize: 10.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  mineDot: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.successSubtle,
    borderWidth: borderWidths.hairline,
    borderColor: colors.successBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  actionCard: {
    backgroundColor: colors.surface,
    borderWidth: borderWidths.hairline,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.md,
    gap: spacing.sm,
  },
  actionTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  actionIconBox: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  actionTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  priceBtn: {
    minHeight: 38,
    minWidth: 96,
    backgroundColor: colors.primary,
    borderWidth: borderWidths.hairline,
    borderColor: colors.primaryBorder,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  priceBtnText: {
    ...typography.caption,
    color: colors.textOnPrimary,
    fontFamily: fontFamilies.bold,
    ...financialStyles.tabularValue,
  },
  disabled: {
    opacity: opacities.disabled,
    backgroundColor: colors.surfaceInteractive,
    borderColor: colors.border,
  },
  pressed: {
    opacity: opacities.pressed,
    transform: [{ scale: 0.988 }],
  },
});
