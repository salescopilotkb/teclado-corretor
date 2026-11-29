/**
 * E-mails que a pessoa já digitou: o teclado guarda e sugere de novo quando ela
 * começa a escrever o mesmo e-mail em qualquer lugar (campo de e-mail, conversa,
 * formulário). A sugestão vale mesmo com o corretor e as sugestões desligados.
 *
 * Ficam no armazenamento que o app e o teclado dividem, como as Configurações do
 * teclado: são da CONTA (saem ao trocar de conta e vão na cópia na nuvem, ver
 * keyboardSettings). Nada de campos de senha é guardado (quem chama confere).
 */
import { storage } from '../../storage/storage';

export const EMAILS_KEY = 'keyboard.emails';
/** Quantos e-mails guarda (os menos usados e mais antigos saem primeiro). */
const MAX_EMAILS = 100;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/** e = e-mail (minúsculas), n = vezes que foi usado, t = última vez (ms). */
interface Saved {
  e: string;
  n: number;
  t: number;
}

function read(): Saved[] {
  try {
    const list = JSON.parse(storage.getString(EMAILS_KEY) ?? '[]');
    return Array.isArray(list)
      ? list.filter((x): x is Saved => !!x && typeof x.e === 'string' && typeof x.n === 'number' && typeof x.t === 'number')
      : [];
  } catch {
    return [];
  }
}

const rank = (a: Saved, b: Saved) => b.n - a.n || b.t - a.t;

/**
 * Guarda os e-mails que aparecem em `text`. `used`: a pessoa acabou de escrever
 * (ou escolher) este e-mail, então conta mais um uso; ao reler o campo inteiro
 * só entram os novos (não conta de novo os que já estavam).
 */
export function rememberEmailsIn(text: string, used = false) {
  const found = text.match(EMAIL_RE);
  if (!found) return;
  const list = read();
  let changed = false;
  const now = Date.now();
  for (const raw of found) {
    const e = raw.toLowerCase().replace(/^[._%+-]+/, '');
    if (e.length > 100) continue;
    const old = list.find(x => x.e === e);
    if (old) {
      if (!used) continue;
      old.n += 1;
      old.t = now;
    } else {
      list.push({ e, n: 1, t: now });
    }
    changed = true;
  }
  if (!changed) return;
  list.sort(rank);
  storage.set(EMAILS_KEY, JSON.stringify(list.slice(0, MAX_EMAILS)));
}

/** O começo de e-mail no fim do trecho digitado ("(joao@gm" → "joao@gm"). */
export function emailPrefix(token: string): string {
  const m = /[A-Za-z0-9._%+@-]*$/.exec(token);
  return m ? m[0].replace(/^[._%+-]+/, '') : '';
}

/**
 * O e-mail guardado que começa com o que está sendo digitado. Fora de campo de
 * e-mail só depois de 3 letras ou do @ (para não aparecer a cada palavra).
 */
export function suggestEmail(token: string, emailField: boolean): string | undefined {
  const p = emailPrefix(token).toLowerCase();
  if (!p || (!emailField && !p.includes('@') && p.length < 3)) return undefined;
  return read()
    .filter(x => x.e.startsWith(p) && x.e !== p)
    .sort(rank)[0]?.e;
}

/** Os e-mails guardados (tela Configurações do teclado), dos mais usados para os menos. */
export const savedEmails = (): string[] => read().sort(rank).map(x => x.e);

/** Tira um e-mail guardado (digitado errado, de outra pessoa...). */
export function forgetEmail(email: string) {
  const list = read().filter(x => x.e !== email.toLowerCase());
  if (list.length) storage.set(EMAILS_KEY, JSON.stringify(list));
  else storage.delete(EMAILS_KEY);
}
