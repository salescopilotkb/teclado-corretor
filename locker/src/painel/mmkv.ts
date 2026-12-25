/**
 * O armazenamento do app (MMKV) no navegador. Na conta de verdade, localStorage; na
 * demonstração, só a memória da aba (não toca nos dados de quem já entrou neste navegador).
 * Outra aba do painel mudou algo: quem escuta aqui também é avisado.
 */
import { PREVIEW } from '../demo';

type Value = string | number | boolean;
const memory = new Map<string, string>();
const disk = {
  get: (k: string) => localStorage.getItem(k),
  set: (k: string, v: string) => localStorage.setItem(k, v),
  del: (k: string) => localStorage.removeItem(k),
  keys: () => Object.keys(localStorage),
};
const ram = {
  get: (k: string) => memory.get(k) ?? null,
  set: (k: string, v: string) => void memory.set(k, v),
  del: (k: string) => void memory.delete(k),
  keys: () => [...memory.keys()],
};
const store = PREVIEW ? ram : disk;

export class MMKV {
  private prefix: string;
  private listeners = new Set<(key: string) => void>();
  constructor(config: { id: string } = { id: 'mmkv.default' }) {
    this.prefix = `${config.id}\\`;
    if (!PREVIEW) {
      addEventListener('storage', e => {
        if (e.key?.startsWith(this.prefix)) this.tell(e.key.slice(this.prefix.length));
      });
    }
  }
  private tell(key: string) {
    this.listeners.forEach(fn => fn(key));
  }
  set(key: string, value: Value) {
    store.set(this.prefix + key, String(value));
    this.tell(key);
  }
  delete(key: string) {
    store.del(this.prefix + key);
    this.tell(key);
  }
  getString(key: string): string | undefined {
    return store.get(this.prefix + key) ?? undefined;
  }
  getNumber(key: string): number | undefined {
    const v = this.getString(key);
    return v === undefined ? undefined : Number(v);
  }
  getBoolean(key: string): boolean | undefined {
    const v = this.getString(key);
    return v === undefined ? undefined : v === 'true';
  }
  contains(key: string): boolean {
    return this.getString(key) !== undefined;
  }
  getAllKeys(): string[] {
    return store.keys().filter(k => k.startsWith(this.prefix)).map(k => k.slice(this.prefix.length));
  }
  clearAll() {
    for (const key of this.getAllKeys()) this.delete(key);
  }
  addOnValueChangedListener(fn: (key: string) => void) {
    this.listeners.add(fn);
    return { remove: () => void this.listeners.delete(fn) };
  }
}
