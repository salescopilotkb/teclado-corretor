/**
 * Relatório dos testes de vídeo (iPhone), em texto para mandar numa conversa: cada vídeo
 * preparado ou copiado, com tamanho, formato, tempo e memória livre do teclado. Com ele e o
 * "colou / não colou" de quem testou dá para escolher o tamanho máximo certo.
 * Só números: nada do nome nem do conteúdo dos vídeos.
 */
import { BUILD_INFO } from '../../config/buildInfo';
import type { SmartVideoConfig, VideoFacts, VideoReport, VideoReportEntry } from '../../native/SmartVideo';
import type { KeyboardPerf } from '../../types';

const MB = 1024 * 1024;
const num = (value: number, digits = 1) => value.toFixed(digits).replace('.', ',');
const mb = (bytes: number) => `${num(bytes / MB)} MB`;
const two = (n: number) => String(n).padStart(2, '0');

const MODES = { auto: 'automática', data: 'na memória', file: 'por arquivo' } as const;
/** KeyconVideoError (ios/Shared/KeyconVideoEncoder.h) */
const ERRORS: Record<number, string> = {
  1: 'falhou',
  2: 'o iPhone não leu',
  3: 'sem espaço',
  4: 'interrompido (saiu do app)',
  5: 'sem memória no teclado',
  6: 'cancelado',
};

function facts(v: VideoFacts): string {
  const codecs = [v.videoCodec, v.audioCodec?.trim()].filter(Boolean).join('/');
  return `${mb(v.size)}, ${v.width ?? '?'}x${v.height ?? '?'}, ${Math.round(v.fps ?? 0)} fps, ${num((v.videoBitrate ?? 0) / 1e6)} Mbps, ${codecs}, ${Math.round(v.duration)} s`;
}

function line(e: VideoReportEntry): string {
  const d = new Date(e.at);
  const when = `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
  if (e.step === 'copy') {
    const items = (e.count ?? 1) > 1 ? `${e.count} arquivos, ` : '';
    return `${when} copiou ${items}${mb(e.size ?? 0)} ${MODES[e.mode ?? 'auto']} (livre ${e.freeMB ?? 0} MB)${e.ok ? '' : ': NÃO GUARDOU'}`;
  }
  if (e.step === 'served') {
    return `${when} o iPhone pegou o arquivo (${mb(e.size ?? 0)}) ${num(e.seconds ?? 0)} s depois da cópia${e.ok ? '' : ': ELE JÁ NÃO EXISTIA'}`;
  }
  if (e.step === 'refused') return `${when} o iPhone NÃO DEIXOU o teclado converter: ficou para o app`;
  if (e.step === 'closed') return `${when} o iPhone FECHOU O TECLADO no meio do preparo${e.side ? ` (${e.side}p)` : ''}`;
  const extra = [
    `${num(e.seconds ?? 0)} s`,
    ...((e.attempts ?? 1) > 1 ? [`${e.attempts} tentativas`] : []),
    ...(e.minFreeMB !== undefined ? [`menor memória livre ${e.minFreeMB} MB`] : []),
    ...(e.maxDropMB ? [`maior queda ${e.maxDropMB} MB`] : []),
    `limite ${e.limitMB ?? 0} MB`,
  ].join(', ');
  return [
    `${when} preparou no ${e.step === 'keyboard' ? 'teclado' : 'app'} (${extra})`,
    ...(e.source ? [`  de: ${facts(e.source)}`] : []),
    e.error ? `  ERRO: ${ERRORS[e.error] ?? e.error}${e.cause ? ` [${e.cause}]` : ''}` : e.result ? `  para: ${facts(e.result)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function videoReportText(report: VideoReport, config: SmartVideoConfig, perf: KeyboardPerf | null): string {
  return [
    `KEYCON ${BUILD_INFO.version}, ${report.device}, iOS ${report.system.replace(/^Version /, '')}`,
    `Limite ${config.limitMB} MB, cópia ${MODES[config.copyMode]}`,
    ...(perf ? [`Memória do teclado: pico de ${perf.peakMb} MB, limite de ${perf.limitMb} MB`] : []),
    '',
    ...report.entries.map(line),
  ].join('\n');
}
