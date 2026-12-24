/**
 * Configurações do teclado › Vídeos na conversa (só iPhone): o tamanho máximo do vídeo que
 * o teclado cola e como ele é copiado. Vídeos maiores ganham uma versão otimizada
 * (src/native/SmartVideo.ts). Serve também para achar, num iPhone de verdade, o maior
 * tamanho que o WhatsApp cola sem falhar: o relatório leva os números dos últimos envios.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Share, Text } from 'react-native';
import { formatBytes } from '../../files/limits';
import { getLanguage, t } from '../../i18n';
import { ChoiceRow } from '../../keyboard/components/KeyboardForm';
import { makeStyles, spacing, typography } from '../../keyboard/theme';
import { SmartVideo } from '../../native/SmartVideo';
import type { SmartVideoConfig, VideoCopyMode, VideoReport } from '../../native/SmartVideo';
import { Repo } from '../../storage/storage';
import { Button, Card, CardText, CardTitle } from './ui';
import { videoReportText } from './videoReport';

/** O máximo é o padrão (24 MB), que entra na lista pelo código nativo. */
const LIMITS_MB = [5, 10, 15, 20];

export function SmartVideoCard() {
  const styles = useStyles();
  const [config, setConfig] = useState<SmartVideoConfig | null>(null);
  const [cache, setCache] = useState({ files: 0, bytes: 0 });
  const [report, setReport] = useState<VideoReport | null>(null);

  const refresh = useCallback(() => {
    SmartVideo?.getConfig().then(setConfig).catch(() => {});
    SmartVideo?.cacheInfo().then(setCache).catch(() => {});
    SmartVideo?.getReport().then(setReport).catch(() => {});
  }, []);
  // Ao voltar da conversa também: o teclado acabou de preparar ou copiar um vídeo
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', state => state === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  if (!SmartVideo || !config) return null;
  const native = SmartVideo;

  const save = (limitMB: number, copyMode: VideoCopyMode) => {
    setConfig({ ...config, limitMB, copyMode });
    native.setConfig(limitMB, copyMode).then(refresh).catch(refresh);
  };
  const limits = [...new Set([...LIMITS_MB, config.defaultLimitMB])].sort((a, b) => a - b);

  return (
    <Card>
      <CardTitle>{t('Vídeos na conversa')}</CardTitle>
      <CardText>
        {t('O teclado cola vídeos até este tamanho. Um vídeo maior ganha uma versão otimizada, e o original continua no Locker como está.')}
      </CardText>
      <ChoiceRow
        onCard
        options={limits.map(mb => ({ value: String(mb), label: mb === config.defaultLimitMB ? t('{mb} MB (padrão)', { mb }) : `${mb} MB` }))}
        value={String(config.limitMB)}
        onChange={v => save(Number(v), config.copyMode)}
      />
      <Text style={styles.label}>{t('Modo de cópia')}</Text>
      <ChoiceRow<VideoCopyMode>
        onCard
        options={[
          { value: 'auto', label: t('Automático') },
          { value: 'data', label: t('Na memória') },
          { value: 'file', label: t('Por arquivo') },
        ]}
        value={config.copyMode}
        onChange={v => save(config.limitMB, v)}
      />
      <Text style={styles.label}>
        {t('Vídeos prontos neste iPhone: {n} ({size})', { n: cache.files, size: formatBytes(cache.bytes, getLanguage()) })}
      </Text>
      {cache.files ? (
        <Button
          testID="kbset-video-clear"
          variant="secondary"
          label={t('Apagar vídeos prontos')}
          onPress={() => {
            // Os que já estavam no Locker não voltam a ser baixados sozinhos (videoWarmup.ts)
            Repo.setVideosClearedAt(new Date().toISOString());
            setCache({ files: 0, bytes: 0 });
            native.clearCache().then(refresh).catch(refresh);
          }}
        />
      ) : null}
      {report?.entries.length ? (
        <Button
          testID="kbset-video-report"
          variant="secondary"
          label={t('Enviar relatório dos últimos vídeos')}
          onPress={() => {
            // O de agora: o app pode ter preparado um vídeo com esta tela aberta
            native
              .getReport()
              .catch(() => report)
              .then(now => Share.share({ message: videoReportText(now, config, Repo.getKeyboardPerf()) }))
              .catch(() => {});
          }}
        />
      ) : null}
    </Card>
  );
}

const useStyles = makeStyles(colors => ({
  label: { ...typography.body, color: colors.text, marginTop: spacing.md, marginBottom: spacing.xs },
}));
