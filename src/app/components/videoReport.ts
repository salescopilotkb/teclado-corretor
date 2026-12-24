/**
 * Relatório dos testes de vídeo (iPhone), em texto para mandar numa conversa: cada vídeo
 * preparado ou copiado, com tamanho, formato, tempo e memória livre do teclado. Com ele e o
 * "colou / não colou" de quem testou dá para escolher o tamanho máximo certo.
 * Só números: nada do nome nem do conteúdo dos vídeos.
 */
import { BUILD_INFO } from '../../config/buildInfo';
import type { SmartVideoConfig, VideoFacts, VideoReport, VideoReportEntry, VideoReportWay } from '../../native/SmartVideo';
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
  4: 'o iPhone parou',
  5: 'sem memória no teclado',
  6: 'cancelado',
};

function facts(v: VideoFacts): string {
  const codecs = [v.videoCodec, v.audioCodec?.trim()].filter(Boolean).join('/');
  return `${mb(v.size)}, ${v.width ?? '?'}x${v.height ?? '?'}, ${Math.round(v.fps ?? 0)} fps, ${num((v.videoBitrate ?? 0) / 1e6)} Mbps, ${codecs}, ${Math.round(v.duration)} s`;
}

/** De que forma foi, quanto levou e quanta memória sobrou ao teclado. */
function how(w: VideoReportWay): string {
  return [
    ...(w.way ? [w.way] : []),
    `${num(w.seconds ?? 0)} s`,
    ...((w.attempts ?? 1) > 1 ? [`${w.attempts} tentativas`] : []),
    ...(w.freeMB !== undefined ? [`memória livre ${w.freeMB} MB`] : []),
    ...(w.minFreeMB !== undefined ? [`a menor ${w.minFreeMB} MB`] : []),
    ...(w.maxDropMB ? [`maior queda ${w.maxDropMB} MB`] : []),
  ].join(', ');
}

const why = (w: VideoReportWay) => `${ERRORS[w.error ?? 0] ?? w.error}${w.cause ? ` [${w.cause}]` : ''}`;

function line(e: VideoReportEntry): string {
  const d = new Date(e.at);
  const when = `${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
  if (e.step === 'copy') {
    const items = (e.count ?? 1) > 1 ? `${e.count} arquivos, ` : '';
    if (e.late) return `${when} a cópia (${items}${mb(e.size ?? 0)}) entrou DEPOIS da resposta do iPhone`;
    return `${when} copiou ${items}${mb(e.size ?? 0)} ${MODES[e.mode ?? 'auto']} (livre ${e.freeMB ?? 0} MB)${e.ok ? '' : ': NÃO GUARDOU'}`;
  }
  if (e.step === 'served') {
    return `${when} o iPhone pegou o arquivo (${mb(e.size ?? 0)}) ${num(e.seconds ?? 0)} s depois da cópia${e.ok ? '' : ': ELE JÁ NÃO EXISTIA'}`;
  }
  if (e.step === 'refused') return `${when} o iPhone NÃO DEIXOU o teclado converter (versão 1.0.169)`;
  if (e.step === 'closed') {
    return `${when} o iPhone FECHOU O TECLADO no meio do preparo${e.away ? ', FORA DA TELA' : ''}${e.seconds === undefined ? '' : ` (${how(e)})`}`;
  }
  return [
    `${when} preparou no ${e.step === 'keyboard' ? 'teclado' : 'app'} (${how(e)}, limite ${e.limitMB ?? 0} MB)`,
    ...(e.source ? [`  de: ${facts(e.source)}`] : []),
    ...(e.skipped ? [`  PULOU (já tinham falhado): ${e.skipped}`] : []),
    ...(e.failures ?? []).map(f => `  NÃO DEU: ${how(f)}: ${why(f)}`),
    e.error ? `  ERRO: ${why(e)}` : e.original ? '  FOI O ORIGINAL' : e.result ? `  para: ${facts(e.result)}` : '',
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
