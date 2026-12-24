/**
 * Foto de perfil: aparece no topo do app e, no lugar do ícone do KEYCON, na página do
 * link das pastas que a pessoa compartilha com os clientes (Locker web).
 *
 * Fica no bucket público "media" (como as fotos dos produtos) e o endereço vai para o
 * perfil (profiles.avatar_url, supabase/locker-cover.sql).
 *
 * Na criação da conta ainda não há login (o e-mail precisa ser confirmado): a foto
 * escolhida fica guardada no aparelho e sobe no primeiro login (flushPendingAvatar).
 */
import { Platform } from 'react-native';
import { pickFromGallery } from '../native/MediaPicker';
import { deleteUploadedMedia, uploadMedia } from '../services/mediaUpload';
import type { LocalMedia } from '../services/mediaUpload';
import { pushProfile } from '../services/auth';
import { Repo, storage } from '../storage/storage';
import type { SellerProfile } from '../types';

const PENDING_KEY = 'profile.pendingAvatar';
const PATH_KEY = 'profile.avatarPath';

/** Abre a galeria para escolher a foto (null = cancelou). */
export const chooseAvatar = (): Promise<LocalMedia | null> => pickFromGallery('image');

/** Envia a foto e grava no perfil. Devolve o perfil novo. */
export async function saveAvatar(media: LocalMedia): Promise<SellerProfile> {
  const uploaded = await uploadMedia(media);
  const old = storage.getString(PATH_KEY);
  const next = { ...Repo.getSeller(), avatarUrl: uploaded.url };
  await pushProfile(next);
  if (uploaded.storagePath) storage.set(PATH_KEY, uploaded.storagePath);
  // A foto antiga sai do armazenamento
  if (old && old !== uploaded.storagePath) deleteUploadedMedia(old);
  return next;
}

/** Tira a foto do perfil. */
export async function removeAvatar(): Promise<SellerProfile> {
  const { avatarUrl: _old, ...rest } = Repo.getSeller();
  const next: SellerProfile = { ...rest };
  // avatarUrl vazio = apaga a coluna na nuvem; no aparelho fica sem foto
  await pushProfile({ ...next, avatarUrl: '' });
  Repo.setSeller(next);
  const old = storage.getString(PATH_KEY);
  if (old) deleteUploadedMedia(old);
  storage.delete(PATH_KEY);
  return next;
}

/** Criação da conta sem login ainda: guarda a foto para subir no primeiro login. */
export function setPendingAvatar(media: LocalMedia | null) {
  // No navegador o arquivo não sobrevive a recarregar a página
  if (!media || Platform.OS === 'web') storage.delete(PENDING_KEY);
  else storage.set(PENDING_KEY, JSON.stringify({ uri: media.uri, name: media.name, mimeType: media.mimeType, size: media.size }));
}

/** Endereço da foto que ainda espera o primeiro login (a limpeza de arquivos não a apaga). */
export function pendingAvatarUri(): string | null {
  const raw = storage.getString(PENDING_KEY);
  if (!raw) return null;
  try {
    return (JSON.parse(raw) as LocalMedia).uri ?? null;
  } catch {
    return null;
  }
}

/** Primeiro login depois de criar a conta: sobe a foto escolhida (null = nada a subir). */
export async function flushPendingAvatar(): Promise<SellerProfile | null> {
  const raw = storage.getString(PENDING_KEY);
  if (!raw) return null;
  try {
    const media = JSON.parse(raw) as LocalMedia;
    const next = await saveAvatar(media);
    storage.delete(PENDING_KEY);
    return next;
  } catch {
    // Sem internet agora: tenta de novo no próximo início; arquivo sumiu: desiste
    return null;
  }
}
