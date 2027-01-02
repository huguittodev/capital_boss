import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Lock, Users } from '@/components/icons';
import { CoopSectorBadgeIcon } from '@/features/multiplayer/coopVisuals';
import type {
  CompanyGovernanceMode,
  CompanyVisibility,
  CooperativeSectorId,
  PlayStyle,
} from '@/services/multiplayer/contracts/types';
import {
  createOperationId,
  validateCompanyNameInput,
} from '@/services/multiplayer/contracts/validation';
import { colors, fontFamilies, radii, spacing, typography } from '@/theme';

import { coopStyles } from './coopStyles';

interface Props {
  visible: boolean;
  initialSectorId?: CooperativeSectorId;
  isBusy: boolean;
  isOffline: boolean;
  onClose: () => void;
  onCreate: (
    input: {
      name: string;
      sectorId: CooperativeSectorId;
      visibility: CompanyVisibility;
      maxMembers: 2 | 3 | 4;
      preferredLang: 'en' | 'es';
      playStyle: PlayStyle;
      governanceMode: CompanyGovernanceMode;
    },
    operationId: string,
  ) => Promise<string | null>;
}

const SECTORS: readonly CooperativeSectorId[] = [
  'maritime_fleet',
  'tech_studio',
];
const SIZES: readonly (2 | 3 | 4)[] = [2, 3, 4];
const STYLES: readonly PlayStyle[] = ['casual', 'balanced', 'active'];
const GOV_MODES: readonly CompanyGovernanceMode[] = [
  'one_partner_one_vote',
  'ownership_weighted',
];

export function CoopCreateCompanyModal({
  visible,
  initialSectorId = 'maritime_fleet',
  isBusy,
  isOffline,
  onClose,
  onCreate,
}: Props) {
  const { t, i18n } = useTranslation();
  const [name, setName] = useState('');
  const [sectorId, setSectorId] = useState<CooperativeSectorId>(initialSectorId);
  const [maxMembers, setMaxMembers] = useState<2 | 3 | 4>(2);
  const [visibility, setVisibility] = useState<CompanyVisibility>('private');
  const [playStyle, setPlayStyle] = useState<PlayStyle>('balanced');
  const [governanceMode, setGovernanceMode] = useState<CompanyGovernanceMode>('one_partner_one_vote');
  const [localError, setLocalError] = useState<string | null>(null);
  const [pendingOpId, setPendingOpId] = useState<string | null>(null);

  const handleSubmit = async () => {
    const check = validateCompanyNameInput(name);
    if (!check.ok) {
      setLocalError(t(`multiplayer.errors.${check.reason}`));
      return;
    }
    setLocalError(null);
    const opId = pendingOpId ?? createOperationId();
    setPendingOpId(opId);
    const lang = i18n.language.startsWith('es') ? 'es' : 'en';
    const createdId = await onCreate(
      {
        name: check.cleaned,
        sectorId,
        visibility,
        maxMembers,
        preferredLang: lang,
        playStyle,
        governanceMode,
      },
      opId,
    );
    if (createdId) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setName('');
      setPendingOpId(null);
      onClose();
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.modalCard}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            <View style={styles.headerRow}>
              <CoopSectorBadgeIcon sectorId={sectorId} size={22} circleSize={44} />
              <View style={styles.flex1}>
                <Text style={coopStyles.title}>{t('multiplayer.company.createTitle')}</Text>
                <Text style={coopStyles.metaText}>{t(`multiplayer.sectors.${sectorId}`)}</Text>
              </View>
            </View>

            <Text style={coopStyles.label}>{t('multiplayer.company.nameLabel')}</Text>
            <TextInput
              testID="coop-create-name-input"
              value={name}
              onChangeText={(txt) => {
                setName(txt);
                setPendingOpId(null);
                if (localError) setLocalError(null);
              }}
              placeholder={t('multiplayer.company.namePlaceholder')}
              placeholderTextColor={colors.textMuted}
              style={coopStyles.input}
              maxLength={40}
              accessibilityLabel={t('multiplayer.company.nameLabel')}
            />

            <Text style={coopStyles.label}>{t('multiplayer.company.sectorLabel')}</Text>
            <View style={coopStyles.row}>
              {SECTORS.map((s) => (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  onPress={() => setSectorId(s)}
                  style={[coopStyles.chip, sectorId === s && coopStyles.chipActive]}
                >
                  <Text style={[coopStyles.chipText, sectorId === s && coopStyles.chipTextActive]}>
                    {t(`multiplayer.sectors.${s}`)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={coopStyles.label}>{t('multiplayer.company.capacityLabel')}</Text>
            <View style={coopStyles.row}>
              {SIZES.map((size) => (
                <Pressable
                  key={size}
                  accessibilityRole="button"
                  onPress={() => setMaxMembers(size)}
                  style={[coopStyles.chip, maxMembers === size && coopStyles.chipActive]}
                >
                  <Users size={12} color={maxMembers === size ? colors.primaryAccent : colors.textMuted} />
                  <Text style={[coopStyles.chipText, maxMembers === size && coopStyles.chipTextActive]}>
                    {t('multiplayer.company.playersCount', { count: size })}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={coopStyles.label}>{t('multiplayer.company.visibilityLabel')}</Text>
            <View style={coopStyles.row}>
              {(['private', 'public'] as const).map((v) => (
                <Pressable
                  key={v}
                  accessibilityRole="button"
                  onPress={() => setVisibility(v)}
                  style={[coopStyles.chip, visibility === v && coopStyles.chipActive]}
                >
                  {v === 'private' ? (
                    <Lock size={12} color={visibility === v ? colors.primaryAccent : colors.textMuted} />
                  ) : null}
                  <Text style={[coopStyles.chipText, visibility === v && coopStyles.chipTextActive]}>
                    {t(`multiplayer.visibility.${v}`)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={coopStyles.label}>{t('multiplayer.company.playStyleLabel')}</Text>
            <View style={coopStyles.row}>
              {STYLES.map((st) => (
                <Pressable
                  key={st}
                  accessibilityRole="button"
                  onPress={() => setPlayStyle(st)}
                  style={[coopStyles.chip, playStyle === st && coopStyles.chipActive]}
                >
                  <Text style={[coopStyles.chipText, playStyle === st && coopStyles.chipTextActive]}>
                    {t(`multiplayer.playStyles.${st}`)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={coopStyles.label}>{t('multiplayer.company.governanceLabel')}</Text>
            <View style={coopStyles.row}>
              {GOV_MODES.map((gm) => (
                <Pressable
                  key={gm}
                  accessibilityRole="button"
                  onPress={() => setGovernanceMode(gm)}
                  style={[coopStyles.chip, governanceMode === gm && coopStyles.chipActive]}
                >
                  <Text style={[coopStyles.chipText, governanceMode === gm && coopStyles.chipTextActive]}>
                    {t(`multiplayer.governanceModes.${gm}`)}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={coopStyles.subCard}>
              <Text style={coopStyles.metaText}>{t('multiplayer.company.creationFeeNotice')}</Text>
              <Text style={coopStyles.metaText}>{t('multiplayer.company.ownershipEqualNotice')}</Text>
            </View>

            {localError ? <Text style={coopStyles.errorText}>{localError}</Text> : null}

            <View style={styles.actions}>
              <Pressable
                testID="coop-create-submit-btn"
                accessibilityRole="button"
                disabled={isBusy || isOffline}
                onPress={() => void handleSubmit()}
                style={[coopStyles.primaryButton, (isBusy || isOffline) && coopStyles.disabled]}
              >
                <Text style={coopStyles.primaryButtonText}>{t('multiplayer.company.createSubmit')}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={onClose}
                style={coopStyles.secondaryButton}
              >
                <Text style={coopStyles.secondaryButtonText}>{t('multiplayer.actions.cancel')}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    maxHeight: '90%',
    backgroundColor: colors.glassElevated,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.xxl,
    overflow: 'hidden',
  },
  scrollContent: {
    padding: spacing.xl,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  actions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});

// Keep typography/fontFamilies referenced cleanly
void typography;
void fontFamilies;
