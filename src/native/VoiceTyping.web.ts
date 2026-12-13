/**
 * Versão web de testes: ditado com o reconhecimento de voz do navegador (Web Speech API,
 * no Chrome e no Edge). Sem ele no navegador, o botão não aparece.
 * Os erros viram os mesmos códigos do Android (SpeechRecognizer.ERROR_*), para a mesma
 * mensagem.
 */
import { t } from '../i18n';
import type { Lang } from '../i18n';

export type DictationEvent =
  | { type: 'listening' }
  | { type: 'partial'; text: string }
  | { type: 'final'; text: string }
  | { type: 'stopped' }
  | { type: 'error'; code: number };

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

const g = globalThis as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const Ctor = g.SpeechRecognition ?? g.webkitSpeechRecognition;

const LOCALE: Record<Lang, string> = { pt: 'pt-BR', en: 'en-US', es: 'es-US' };
/** Erros do navegador → códigos do Android (as mensagens são as mesmas). */
const ERROR_CODE: Record<string, number> = { 'not-allowed': 9, 'service-not-allowed': 9, network: 2, 'language-not-supported': 12, 'audio-capture': 8 };

const listeners = new Set<(e: DictationEvent) => void>();
const emit = (e: DictationEvent) => listeners.forEach(cb => cb(e));
let current: Recognition | null = null;

export const VoiceTyping = {
  canDictate: !!Ctor,
  isAvailable: (): Promise<boolean> => Promise.resolve(!!Ctor),
  start: (lang: Lang): Promise<boolean> => {
    if (!Ctor) return Promise.resolve(false);
    current?.stop();
    const rec = new Ctor();
    current = rec;
    rec.lang = LOCALE[lang];
    rec.continuous = false;
    rec.interimResults = true;
    // Depois de um erro, o fim não fecha a barra (a mensagem fica à vista)
    let failed = false;
    rec.onstart = () => emit({ type: 'listening' });
    rec.onresult = e => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0].transcript.trim();
        if (!text) continue;
        emit(r.isFinal ? { type: 'final', text } : { type: 'partial', text });
      }
    };
    rec.onerror = e => {
      // Ficou em silêncio: só encerra
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      failed = true;
      emit({ type: 'error', code: ERROR_CODE[e.error] ?? -1 });
    };
    rec.onend = () => {
      if (current === rec) current = null;
      if (!failed) emit({ type: 'stopped' });
    };
    rec.start();
    return Promise.resolve(true);
  },
  stop: () => {
    const rec = current;
    current = null;
    rec?.stop();
  },
  onEvent(cb: (e: DictationEvent) => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
};

export const dictationError = (code: number): string => {
  if (code === 9) return t('Permita o microfone para este site no navegador.');
  if (code === 2) return t('Sem internet para o ditado.');
  return t('Não foi possível usar o ditado agora. Tente de novo.');
};
