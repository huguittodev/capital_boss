import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type {
  CompanyVisibility,
  CooperativeSectorId,
  PlayStyle,
} from '@/services/multiplayer/contracts/types';
import {
  createOperationId,
  validateCompanyNameInput,
} from '@/services/multiplayer/contracts/validation';
import { colors, spacing } from '@/theme';

import { coopStyles } from './coopStyles';

interface Props {
  visible: boolean;
  isBusy: boolean;
  isOffline: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    sectorId: CooperativeSectorId;
    visibility: CompanyVisibility;
    maxMembers: 2 | 3 | 4;
    preferredLang: 'en' | 'es';
    playStyle: PlayStyle;
  }, operationId: string) => Promise<string | null>;
}

const SECTORS: readonly CooperativeSectorId[] = [
  'tech_studio',
  'artisan_roastery',
  'clean_manufacturing',
];
const SIZES: readonly (2 | 3 | 4)[] = [2, 3, 4];
const STYLES: readonly PlayStyle[] = ['casual', 'balanced', 'active'];

export function CoopCreateCompanyModal({ visible, isBusy, isOffline, onClose, onCreate }: Props) {
  const { t, i18n } = useTranslation();
  const [name, setName] = useState('');
  const [sectorId, setSectorId] = useState<CooperativeSectorId>('tech_studio');
  const [maxMembers, setMaxMembers] = useState<2 | 3 | 4>(4);
  const [visibility, setVisibility] = useState<CompanyVisibility>('private');
  const [playStyle, setPlayStyle] = useState<PlayStyle>('balanced');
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
      },
      opId,
    );
    if (createdId) {
      setName('');
      setPendingOpId(null);
      onClose();
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={coopStyles.card}>
            <Text style={coopStyles.title}>{t('multiplayer.company.createTitle')}</Text>
            <Text style={coopStyles.body}>{t('multiplayer.company.createSubtitle')}</Text>

            <Text style={coopStyles.label}>{t('multiplayer.company.nameLabel')}</Text>
            <TextInput
              value={name}
              onChangeText={(txt) => {
                setName(txt);
                setPendingOpId(null);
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

            <View style={coopStyles.subCard}>
              <Text style={coopStyles.metaText}>{t('multiplayer.company.creationFeeNotice')}</Text>
              <Text style={coopStyles.metaText}>{t('multiplayer.company.ownershipEqualNotice')}</Text>
            </View>

            {localError ? <Text style={coopStyles.errorText}>{localError}</Text> : null}

            <View style={coopStyles.row}>
              <Pressable
                accessibilityRole="button"
                disabled={isBusy || isOffline}
                onPress={() => void handleSubmit()}
                style={[coopStyles.primaryButton, styles.flex1, (isBusy || isOffline) && coopStyles.disabled]}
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
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.lg,
  },
  flex1: {
    flex: 1,
  },
});
