/**
 * iPhone: o teclado não teve memória para preparar um vídeo e mandou a pessoa abrir o app.
 * Aqui ela vê o andamento e sabe quando pode voltar para a conversa (src/native/videoWarmup.ts).
 */
import React, { useEffect, useState } from 'react';
import { t } from '../../i18n';
import { dismissVideoPrep, onVideoPrep } from '../../native/videoWarmup';
import type { VideoPrep } from '../../native/videoWarmup';
import { StatusBanner } from './StatusBanner';

export function VideoPrepBanner() {
  const [prep, setPrep] = useState<VideoPrep | null>(null);
  useEffect(() => onVideoPrep(setPrep), []);
  if (!prep) return null;
  const { title, state, phase, progress, reason } = prep;
  const pct = Math.round(progress * 100);
  if (state === 'ready') {
    return <StatusBanner testID="video-prep" icon="check" text={t('{title} está pronto. Volte à conversa e toque nele no teclado.', { title })} onClose={dismissVideoPrep} />;
  }
  if (state === 'failed') {
    return <StatusBanner testID="video-prep" icon="info" danger text={`${title}: ${t(reason || 'Não foi possível preparar o vídeo. Tente de novo.')}`} onClose={dismissVideoPrep} />;
  }
  if (state === 'waiting') {
    return <StatusBanner testID="video-prep" text={t('{title}: esperando a internet para continuar. Deixe o app aberto.', { title })} />;
  }
  return (
    <StatusBanner
      testID="video-prep"
      progress={progress}
      text={
        phase === 'download'
          ? t('Baixando {title} para preparar... {pct}%. Deixe o app aberto.', { title, pct })
          : t('Preparando {title} para o teclado... {pct}%. Deixe o app aberto.', { title, pct })
      }
    />
  );
}
