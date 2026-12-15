/**
 * Capa da página do link da pasta (locker.keyconapp.com/d/...): a pessoa escolhe uma
 * imagem ao criar ou editar a pasta. Formato das capas do Facebook (820 × 312) e,
 * por cima, o mesmo degradê preto da esquerda para a direita da página do link, com
 * a foto de perfil e o nome da pasta — a prévia é como o cliente vai ver.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { t } from '../../i18n';
import { Icon } from '../../keyboard/components/Icon';
import { makeStyles, radius, spacing, useColors } from '../../keyboard/theme';
import { pickFromGallery } from '../../native/MediaPicker';
import { uploadMedia } from '../../services/mediaUpload';
import { Repo } from '../../storage/storage';
import { ProfilePhoto } from './ProfilePhoto';

/** Proporção das capas do Facebook. */
export const COVER_RATIO = 820 / 312;

export interface CoverValue {
  url: string;
  path?: string;
}

export function FolderCoverPicker({
  value,
  folderName,
  onChange,
}: {
  value: CoverValue | null;
  folderName: string;
  onChange: (next: CoverValue | null) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seller = Repo.getSeller();

  const pick = async () => {
    setError(null);
    const media = await pickFromGallery('image').catch(() => null);
    if (!media) return;
    setBusy(true);
    try {
      const up = await uploadMedia(media);
      onChange({ url: up.url, path: up.storagePath });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Não foi possível enviar a imagem.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{t('Capa da página do link (opcional)')}</Text>
      <Pressable testID="folder-cover-pick" accessibilityRole="button" onPress={pick} disabled={busy} style={styles.cover}>
        {value ? <Image resizeMethod="resize" source={{ uri: value.url }} style={styles.img} resizeMode="cover" /> : <View style={[styles.img, styles.empty]} />}
        {/* O degradê da página do link: preto à esquerda indo para o transparente */}
        <Svg style={styles.img} width="100%" height="100%">
          <Defs>
            <LinearGradient id="shade" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#000" stopOpacity={0.78} />
              <Stop offset="0.45" stopColor="#000" stopOpacity={0.45} />
              <Stop offset="1" stopColor="#000" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#shade)" />
        </Svg>
        <View style={styles.content}>
          <ProfilePhoto uri={seller.avatarUrl} name={seller.business || seller.name} size={36} />
          <Text style={styles.title} numberOfLines={1}>
            {folderName.trim() || t('Nome da pasta')}
          </Text>
        </View>
        <View style={styles.badge}>
          {busy ? <ActivityIndicator size="small" color="#fff" /> : <Icon name={value ? 'editar' : 'foto'} size={16} color="#fff" />}
          <Text style={styles.badgeText}>{busy ? t('Enviando…') : value ? t('Trocar capa') : t('Escolher capa')}</Text>
        </View>
      </Pressable>
      {value && !busy ? (
        <Pressable testID="folder-cover-remove" accessibilityRole="button" hitSlop={8} onPress={() => onChange(null)} style={styles.remove}>
          <Text style={[styles.removeText, { color: colors.danger }]}>{t('Tirar capa')}</Text>
        </Pressable>
      ) : null}
      <Text style={styles.hint}>
        {error ?? t('Aparece no topo da página que o cliente abre pelo link da pasta. Formato de capa do Facebook (820 × 312).')}
      </Text>
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  wrap: { gap: spacing.xs },
  label: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  cover: { width: '100%', aspectRatio: COVER_RATIO, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  img: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  empty: { backgroundColor: colors.surfaceAlt },
  content: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, fontSize: 17, fontWeight: '700', color: '#fff' },
  badge: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  badgeText: { fontSize: 12, fontWeight: '600', color: '#fff' },
  remove: { alignSelf: 'flex-start' },
  removeText: { fontSize: 13, fontWeight: '600' },
  hint: { fontSize: 12, color: colors.textMuted },
}));
