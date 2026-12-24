/**
 * Tocador dos áudios dos atalhos — versão WEB (site de testes): o <audio> do
 * navegador. Mesma API do AudioPlayer.ts. Um áudio por vez.
 */
const g = globalThis as { Audio?: new (src?: string) => any };

export const canPlay = !!g.Audio;
export const canSeek = canPlay;

let current: { el: any; done: (ended: boolean) => void } | null = null;

export function playAudio(uri: string): Promise<boolean> {
  if (!g.Audio) return Promise.resolve(false);
  current?.done(false);
  return new Promise((resolve, reject) => {
    const el = new g.Audio!(uri);
    const done = (ended: boolean) => {
      if (current?.el !== el) return;
      current = null;
      el.pause();
      resolve(ended);
    };
    current = { el, done };
    el.onended = () => done(true);
    el.onerror = () => {
      if (current?.el === el) current = null;
      reject(new Error('Não foi possível tocar o áudio.'));
    };
    el.play().catch((e: unknown) => {
      if (current?.el === el) current = null;
      reject(e);
    });
  });
}

export async function stopAudio(): Promise<void> {
  current?.done(false);
}

export async function pauseAudio(): Promise<void> {
  current?.el.pause();
}

export async function resumeAudio(): Promise<void> {
  await current?.el.play().catch(() => {});
}

export async function seekAudio(ms: number): Promise<void> {
  if (current) current.el.currentTime = ms / 1000;
}

export async function audioStatus(): Promise<{ position: number; duration: number } | null> {
  if (!current) return null;
  const { currentTime, duration } = current.el;
  return { position: currentTime * 1000, duration: Number.isFinite(duration) ? duration * 1000 : 0 };
}
