/**
 * Escolher, trocar ou tirar a foto de perfil (cartão dos Ajustes e "Seus dados"): Galeria,
 * Tirar foto ou Arquivos, com o andamento do envio e o erro logo embaixo.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { t } from '../../i18n';
import { Icon } from '../../keyboard/components/Icon';
import { makeStyles, spacing, touchTarget, useColors } from '../../keyboard/theme';
import { canUseCamera, captureWithCamera, pickFromGallery, pickImageFile } from '../../native/MediaPicker';
import { removeAvatar, saveAvatar } from '../../profile/avatar';
import type { LocalMedia } from '../../services/mediaUpload';
import type { SellerProfile } from '../../types';
import { SourceButtons } from './MediaUpload';

interface Props {
  photo?: string;
  /** A foto mudou (já gravada na nuvem). */
  onChange: (seller: SellerProfile) => void;
  /** Enviando ou tirando a foto. */
  onBusy?: (busy: boolean) => void;
}

export function ProfilePhotoEditor({ photo, onChange, onBusy }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = async (kind: 'save' | 'remove', job: () => Promise<SellerProfile>) => {
    setBusy(kind);
    setError(null);
    onBusy?.(true);
    try {
      onChange(await job());
    } catch (e) {
      if (!mounted.current) return;
      setError(
        kind === 'remove'
          ? t('Não foi possível tirar a foto agora. Tente de novo.')
          : e instanceof Error && e.message
            ? e.message
            : t('Não foi possível enviar a foto.'),
      );
    } finally {
      if (mounted.current) {
        setBusy(null);
        onBusy?.(false);
      }
    }
  };

  const choose = async (pick: () => Promise<LocalMedia | null>) => {
    setError(null);
    let media: LocalMedia | null = null;
    try {
      media = await pick();
    } catch (e) {
      // Sem permissão da câmera ou arquivo que não é imagem: o seletor já diz o motivo
      if (mounted.current) setError(e instanceof Error && e.message ? e.message : t('Não foi possível enviar a foto.'));
      return;
    }
    const chosen = media;
    if (chosen) await run('save', () => saveAvatar(chosen));
  };

  return (
    <View style={styles.box}>
      <SourceButtons
        disabled={!!busy}
        options={[
          { key: 'avatar-gallery', icon: 'galeria', label: t('Galeria'), onPress: () => choose(() => pickFromGallery('image')) },
          ...(canUseCamera ? [{ key: 'avatar-camera', icon: 'camera' as const, label: t('Tirar foto'), onPress: () => choose(() => captureWithCamera('image')) }] : []),
          { key: 'avatar-files', icon: 'arquivos' as const, label: t('Arquivos'), onPress: () => choose(pickImageFile) },
        ]}
      />
      {busy === 'save' ? <Text style={styles.status}>{t('Enviando…')}</Text> : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {photo && !busy ? (
        <Pressable
          testID="avatar-remove"
          accessibilityRole="button"
          onPress={() => run('remove', removeAvatar)}
          style={({ pressed }) => [styles.remove, pressed && styles.pressed]}>
          <Icon name="lixeira" size={16} color={colors.danger} />
          <Text style={styles.removeText}>{t('Remover foto')}</Text>
        </Pressable>
      ) : null}
      <Text style={styles.note}>{t('Aparece no topo do app e nos links das pastas que você envia aos clientes.')}</Text>
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  box: { gap: spacing.sm },
  status: { fontSize: 13, color: colors.textSecondary, textAlign: 'center' },
  error: { fontSize: 13, lineHeight: 18, color: colors.danger, textAlign: 'center' },
  remove: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: touchTarget - 6 },
  removeText: { fontSize: 13.5, fontWeight: '600', color: colors.danger },
  pressed: { opacity: 0.6 },
  note: { fontSize: 12, lineHeight: 17, color: colors.textMuted, textAlign: 'center' },
}));
