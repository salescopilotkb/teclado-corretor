/**
 * Regras dos atalhos usadas pelo app e pelo teclado: validar, salvar e
 * excluir atalhos de texto, áudio e link, e montar o que vai para a conversa.
 * Os dois lados gravam no mesmo lugar (Repo).
 */
import { t, tSell } from '../i18n';
import { limitError } from '../plans/plan';
import { deleteUploadedMedia } from '../services/mediaUpload';
import { Repo } from '../storage/storage';
import type { AudioShortcut, LinkShortcut, TextShortcut } from '../types';
import { normalizeUrl } from '../utils/formatters';
import { cleanLabel } from '../catalog/catalog';
import { productLink, syncShortLinks } from '../catalog/shortLinks';

export type ShortcutKind = 'text' | 'audio' | 'link';

type Saved<T> = { ok: true; item: T } | { ok: false; error: string };

const newId = (kind: ShortcutKind) => `${kind}-${Date.now()}`;

/** "[Áudio 0:20] Boas-vindas: https://..." — quando o app não recebe o arquivo. */
export function audioLink(a: AudioShortcut): string {
  return `[${tSell('Áudio')}${a.duration ? ` ${a.duration}` : ''}] ${a.title}: ${a.audioUrl}`;
}

/**
 * O que vai para a conversa: o texto da pessoa em negrito na linha de cima (se tiver)
 * e o link (o curto do KEYCON, quando já existe) sozinho na linha dele.
 */
export function linkMessage(l: LinkShortcut): string {
  const url = productLink({ datasheetUrl: l.url, shortUrl: l.shortUrl, shortFor: l.shortFor });
  const label = cleanLabel(l.message);
  return label ? `*${label}*\n${url}` : url;
}

export function saveTextShortcut(id: string | null, title: string, text: string): Saved<TextShortcut> {
  if (!title.trim()) return { ok: false, error: t('Informe o título do atalho.') };
  if (!text.trim()) return { ok: false, error: t('Escreva a mensagem do atalho.') };
  // Plano grátis: 1 atalho de cada formato (supabase/plans.sql)
  const tooMany = id ? null : limitError('text');
  if (tooMany) return { ok: false, error: tooMany };
  const item: TextShortcut = { id: id ?? newId('text'), title: title.trim(), text: text.trim() };
  if (id) Repo.updateTextShortcut(item);
  else Repo.addTextShortcut(item);
  return { ok: true, item };
}

export function saveLinkShortcut(id: string | null, title: string, url: string, message: string, team?: boolean): Saved<LinkShortcut> {
  if (!title.trim()) return { ok: false, error: t('Informe o título do atalho.') };
  const clean = normalizeUrl(url);
  if (!clean) return { ok: false, error: t('O link não parece válido. Ex: https://seusite.com.br/pagina') };
  const tooMany = id ? null : limitError('link');
  if (tooMany) return { ok: false, error: tooMany };
  const old = id ? Repo.getShortcuts().links.find(l => l.id === id) : undefined;
  const item: LinkShortcut = {
    // Mantém o link curto (o código vale para o atalho; trocar o link atualiza o destino)
    ...(old ? { shortUrl: old.shortUrl, shortFor: old.shortFor } : {}),
    id: id ?? newId('link'),
    title: title.trim(),
    url: clean,
    message: cleanLabel(message),
    // Sem o campo (teclado): fica como já estava (Repo)
    ...(team === undefined ? {} : { team }),
  };
  Repo.saveLinkShortcut(item);
  // Link novo ou trocado: gera o link curto em segundo plano
  syncShortLinks();
  return { ok: true, item };
}

/** Áudio já enviado para a nuvem (gravado ou escolhido do celular). */
export interface AudioDraft {
  audioUrl: string;
  storagePath?: string;
  duration: string;
}

/**
 * Salva o atalho de áudio. Trocou o áudio de um atalho que já existia: o
 * arquivo antigo sai da nuvem. A transcrição de antes continua.
 */
export function saveAudioShortcut(previous: AudioShortcut | null, title: string, audio: AudioDraft | null): Saved<AudioShortcut> {
  if (!title.trim()) return { ok: false, error: t('Informe o título do atalho.') };
  if (!audio?.audioUrl) return { ok: false, error: t('Grave ou escolha um áudio.') };
  const tooMany = previous ? null : limitError('audio');
  if (tooMany) return { ok: false, error: tooMany };
  const item: AudioShortcut = {
    id: previous?.id ?? newId('audio'),
    title: title.trim(),
    audioUrl: audio.audioUrl,
    storagePath: audio.storagePath,
    duration: audio.duration,
    transcript: previous?.transcript ?? '',
  };
  if (previous) {
    if (previous.storagePath && previous.storagePath !== audio.storagePath) deleteUploadedMedia(previous.storagePath);
    Repo.updateAudioShortcut(item);
  } else Repo.addAudioShortcut(item);
  return { ok: true, item };
}

export function deleteShortcut(kind: ShortcutKind, id: string): void {
  if (kind === 'text') Repo.deleteTextShortcut(id);
  else if (kind === 'link') Repo.deleteLinkShortcut(id);
  else {
    const audio = Repo.getShortcuts().audios.find(a => a.id === id);
    Repo.deleteAudioShortcut(id);
    deleteUploadedMedia(audio?.storagePath);
  }
}
