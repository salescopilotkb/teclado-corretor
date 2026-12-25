/**
 * Adicionar fotos, vídeos e áudios no app: botões de origem (galeria, câmera,
 * link) e o andamento do envio para a nuvem.
 */
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { glassBorder, makeStyles, radius, spacing, useColors } from '../../keyboard/theme';
import { glassField, iconCoral } from './GlassBits';
import { DESKTOP_PANEL } from '../../config/panel';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import { PickError } from '../../native/MediaPicker';
import { UploadError, uploadMedia } from '../../services/mediaUpload';
import type { LocalMedia, PickBatch, UploadedMedia } from '../../services/mediaUpload';
import { t } from '../../i18n';
import { unsendableReason } from '../../files/sendable';
import { keepAwake } from '../../native/keepAwake';
import { prepareWhileUploading } from '../../native/SmartVideo';

export interface SourceOption {
  key: string;
  icon: IconName;
  label: string;
  onPress: () => void;
}

/** Fileira de botões de origem ("Galeria", "Câmera", "Link"...). */
export function SourceButtons({ options: all, disabled }: { options: SourceOption[]; disabled?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  const options = DESKTOP_PANEL ? forComputer(all) : all;
  const buttons = (
    <View style={styles.sources}>
      {options.map(o => (
        <Pressable
          key={o.key}
          testID={`source-${o.key}`}
          accessibilityRole="button"
          disabled={disabled}
          onPress={o.onPress}
          style={({ pressed }) => [styles.source, pressed && styles.pressed, disabled && styles.disabled]}>
          <Icon name={o.icon} size={18} color={iconCoral(colors)} />
          <Text style={styles.sourceText}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
  if (!DESKTOP_PANEL) return buttons;
  return (
    <View style={styles.drop}>
      {buttons}
      <Text style={styles.dropText}>{t('Ou arraste o arquivo para cá.')}</Text>
    </View>
  );
}

/** No computador, galeria, câmera e arquivos são a mesma janela: fica um botão só (e o de gravar). */
function forComputer(options: SourceOption[]): SourceOption[] {
  const isFiles = (o: SourceOption) => /files?$/.test(o.key);
  if (!options.some(isFiles)) return options;
  return options
    .filter(o => !/gallery$|camera$/.test(o.key))
    .map(o => (isFiles(o) ? { ...o, label: t('Escolher do computador') } : o));
}

interface UploadState {
  name: string;
  progress: number;
  /** Vários arquivos de uma vez: qual está indo (1 = o primeiro) e quantos são. */
  index?: number;
  total?: number;
  /** iPhone: ainda esperando a galeria entregar o que a pessoa escolheu. */
  picking?: boolean;
}

/** O que o seletor devolve: um arquivo, vários (lote) ou nada (cancelou). */
export type PickOutcome = LocalMedia | LocalMedia[] | PickBatch | null;

function toBatch(picked: PickOutcome): PickBatch {
  if (!picked) return { files: [] };
  if (Array.isArray(picked)) return { files: picked };
  if ('files' in picked && Array.isArray(picked.files)) return picked;
  return { files: [picked as LocalMedia] };
}

/**
 * Envio com andamento. `run(pegar, aoTerminar)` abre o seletor, envia o arquivo
 * (ou os arquivos, um depois do outro) e chama aoTerminar com o link de cada um;
 * erros viram a mensagem `error`. Um arquivo que falha não impede os outros.
 */
export function useUploader() {
  const [uploading, setUploading] = useState<UploadState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  /** Cada envio tem um número: cancelado (ou trocado por outro), o resultado atrasado é ignorado. */
  const runId = useRef(0);
  /** iPhone: desiste da versão do vídeo que está subindo (Cancelar não espera o envio terminar). */
  const dropVideo = useRef<(() => void) | null>(null);
  /** iPhone: a tela não apaga durante o envio. */
  const sleep = useRef<(() => void) | null>(null);

  const release = useCallback(() => {
    busy.current = false;
    setUploading(null);
    KeyboardBridge.setMediaUploading?.(false);
    sleep.current?.();
    sleep.current = null;
  }, []);

  const run = useCallback(
    async (
      pick: () => Promise<PickOutcome>,
      onDone: (uploaded: UploadedMedia, media: LocalMedia) => void,
      /** Para onde vai (padrão: bucket "media"; Arquivos usa o Locker, no R2). */
      upload: typeof uploadMedia = uploadMedia,
    ) => {
      // Antes: tocar com um envio em andamento não fazia nada (os botões pareciam quebrados)
      if (busy.current) {
        setError(t('Um envio ainda está em andamento. Espere terminar ou toque em Cancelar.'));
        return;
      }
      const id = ++runId.current;
      busy.current = true;
      setError(null);
      KeyboardBridge.setMediaUploading?.(true);
      sleep.current = keepAwake();
      try {
        // iPhone: a galeria fecha antes de entregar o vídeo (ele converte, ou busca no iCloud), e sem
        // aviso parecia que nada tinha acontecido
        if (Platform.OS === 'ios') setUploading({ name: '', progress: 0, picking: true });
        const { files, problem } = toBatch(await pick());
        if (id !== runId.current) return;
        const total = files.length;
        const failed: string[] = [];
        for (let i = 0; i < total; i++) {
          const media = files[i];
          // Formato que não dá para colar na conversa (no iPhone): nem sobe
          const blocked = unsendableReason(media.mimeType, media.name);
          if (blocked) {
            failed.push(blocked);
            continue;
          }
          const count = total > 1 ? { index: i + 1, total } : {};
          setUploading({ name: media.name, progress: 0, ...count });
          // iPhone: enquanto o vídeo sobe, já prepara a versão que o teclado cola na conversa
          const uploadedVideo = prepareWhileUploading(media);
          dropVideo.current = () => uploadedVideo(null);
          try {
            const uploaded = await upload(media, progress => {
              if (id === runId.current) setUploading({ name: media.name, progress, ...count });
            });
            if (id !== runId.current) {
              uploadedVideo(null);
              return;
            }
            onDone(uploaded, media);
            uploadedVideo(uploaded);
          } catch (e) {
            uploadedVideo(null);
            if (id !== runId.current) return;
            failed.push(errorText(e));
          }
        }
        const messages = [...(problem ? [t(problem)] : []), ...failed];
        if (!messages.length) return;
        // Um só arquivo: a mensagem dele. Vários: quantos ficaram de fora e o primeiro motivo
        setError(
          total > 1 && failed.length
            ? t('{n} de {total} arquivos não foram enviados. {reason}', { n: failed.length, total, reason: messages[0] })
            : messages[0],
        );
      } catch (e) {
        if (id !== runId.current) return;
        setError(errorText(e));
      } finally {
        if (id === runId.current) release();
      }
    },
    [release],
  );

  /** "Cancelar": libera os botões na hora (o que ainda chegar depois é ignorado). */
  const cancel = useCallback(() => {
    runId.current++;
    dropVideo.current?.();
    release();
  }, [release]);

  return { run, uploading, error, cancel, clearError: () => setError(null), fail: (message: string) => setError(message) };
}

/** t(): as mensagens do Android (galeria do teclado) chegam em português. */
function errorText(e: unknown): string {
  return e instanceof UploadError || e instanceof PickError || e instanceof Error ? t(e.message) : t('Não foi possível enviar o arquivo.');
}

/** Faixa de "Enviando… 45%" e mensagem de erro. */
export function UploadStatus({ uploading, error, onCancel }: { uploading: UploadState | null; error: string | null; onCancel?: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  if (uploading) {
    const pct = Math.round(uploading.progress * 100);
    return (
      <View testID="upload-status" style={styles.status} accessibilityLiveRegion="polite">
        <ActivityIndicator size="small" color={colors.primaryText} />
        <View style={styles.flex}>
          <Text style={styles.statusTitle} numberOfLines={uploading.picking ? undefined : 1}>
            {uploading.picking
              ? t('Preparando o que você escolheu. Um vídeo grande pode levar alguns minutos.')
              : uploading.total
                ? t('Enviando {index} de {total}: {name}', { index: uploading.index ?? 1, total: uploading.total, name: uploading.name })
                : t('Enviando {name}', { name: uploading.name })}
          </Text>
          {!uploading.picking && (
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.max(4, pct)}%` }]} />
            </View>
          )}
        </View>
        {!uploading.picking && <Text style={styles.pct}>{pct}%</Text>}
        {onCancel ? (
          <Pressable testID="upload-cancel" accessibilityRole="button" hitSlop={8} onPress={onCancel} style={styles.cancel}>
            <Text style={styles.cancelText}>{t('Cancelar')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  if (error) {
    return (
      <View style={[styles.status, styles.statusError]} accessibilityLiveRegion="polite">
        <Icon name="info" size={18} color={colors.danger} />
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }
  return null;
}

const useStyles = makeStyles(colors => ({
  flex: { flex: 1, gap: 6 },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  drop: {
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.scheme === 'dark' ? 'rgba(255, 255, 255, 0.22)' : 'rgba(36, 40, 51, 0.22)',
  },
  dropText: { fontSize: 13, color: colors.textSecondary },
  source: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    ...glassBorder(colors),
  },
  sourceText: { fontSize: 14, fontWeight: '600', color: colors.text },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    ...glassField(colors),
  },
  statusError: { backgroundColor: colors.dangerBg },
  statusTitle: { fontSize: 13, fontWeight: '600', color: colors.text },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.divider, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.primary },
  pct: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  cancel: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt },
  cancelText: { fontSize: 12, fontWeight: '700', color: colors.text },
  errorText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.danger },
}));
