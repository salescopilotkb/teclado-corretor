/**
 * Saúde do teclado no iPhone, medida pelo próprio teclado: quanta memória ele usa (e o
 * limite que o iPhone dá aos teclados) e quanto cada letra demora do dedo ao campo.
 * O app mostra os números em Configurações do teclado.
 *
 * Só números: nada do que a pessoa digita é guardado. No Android não mede nada.
 */
import { NativeModules, Platform } from 'react-native';
import { Repo } from '../../storage/storage';
import { runWhenIdle } from './idle';

interface KeyconPerfNative {
  getMemory(): Promise<{ usedMb: number; peakMb: number; limitMb: number }>;
  /** Quantos ms se passaram desde o toque (a letra dele já entrou no campo). */
  sinceTouch(timestamp: number): Promise<number>;
}

const Native: KeyconPerfNative | undefined = Platform.OS === 'ios' ? NativeModules.KeyconPerf : undefined;

/** Mede uma letra a cada tantas (medir também custa). */
const EVERY = 8;
const KEEP = 60;

let count = 0;
const samples: number[] = [];
/** Teclado que está medindo (iPhone: o clássico ou o novo, em teste). */
let engine: 'native' | 'classic' = 'classic';

const percentile = (p: number) => {
  const sorted = [...samples].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]);
};

async function save() {
  if (!Native) return;
  const memory = await Native.getMemory();
  const last = Repo.getKeyboardPerf();
  Repo.setKeyboardPerf({
    at: Date.now(),
    ...memory,
    ...(samples.length >= 5
      ? { keyMs: percentile(0.5), keySlowMs: percentile(0.9), engine }
      : { keyMs: last?.keyMs, keySlowMs: last?.keySlowMs, engine: last?.engine }),
  });
}

function record(ms: number) {
  if (!(ms >= 0 && ms < 5000)) return;
  samples.push(ms);
  if (samples.length > KEEP) samples.shift();
  runWhenIdle('keyboardPerf', () => save().catch(() => {}), 1000);
}

/** Qual teclado digita agora: trocou, as medidas do outro não se misturam. */
export function setKeyEngine(next: 'native' | 'classic') {
  if (next === engine) return;
  engine = next;
  samples.length = 0;
  count = 0;
}

/** Uma tecla acabou de ser solta (`timestamp` do toque, no relógio do iPhone). */
export function sampleKey(timestamp: number) {
  if (!Native || ++count % EVERY) return;
  Native.sinceTouch(timestamp)
    .then(record)
    .catch(() => {});
}

/** Teclado novo (teste): o próprio iPhone já mediu (do dedo até a letra no campo). */
export function recordKeyMs(ms: number) {
  if (Native) record(ms);
}

/** O teclado abriu: mede a memória quando a pessoa parar de digitar. */
export function measureMemory() {
  if (Native) runWhenIdle('keyboardPerf', () => save().catch(() => {}), 3000);
}
