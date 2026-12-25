/**
 * Conta empresa (Pro e Enterprise): o espaço de cada funcionário no Locker.
 *  - TeamMembersStrip: as bolinhas com a foto (ou as iniciais) de cada funcionário,
 *    5 na tela; com mais, a faixa rola para o lado e um esmaecido na borda avisa.
 *  - DeleteRequestsCard: os pedidos de exclusão dos funcionários (aprovar ou recusar).
 *  - MemberLockerScreen: o Locker de um funcionário (o que ele pôs), visto pela empresa.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { getLanguage, t } from '../../i18n';
import { formatBytes } from '../../files/limits';
import { fileIcon, Icon } from '../../keyboard/components/Icon';
import { FitImage } from '../../keyboard/components/FitImage';
import { VideoCover } from '../../keyboard/components/VideoCover';
import { makeStyles, radius, spacing, useColors } from '../../keyboard/theme';
import { companyMembers, decideDeleteRequest, memberLocker, pendingDeleteRequests } from '../../files/locker';
import type { CompanyMember, DeleteRequest } from '../../files/locker';
import { filesIn, folderSummary, subfolders } from '../../files/files';
import type { FileFolder, FilesData, SavedFile } from '../../types';
import { ProfilePhoto } from './ProfilePhoto';
import { Button, Card, CardText, CardTitle, EmptyState, MenuGroup, MenuRow, Page, SubHeader } from './ui';

/** Quantas bolinhas cabem na largura (as outras ficam para o lado). */
const VISIBLE = 5;

const firstName = (m: CompanyMember) => (m.name || m.email.split('@')[0]).split(/\s+/)[0];

/**
 * Os funcionários da empresa (vazio = sem equipe ou sem internet). Voltar para o app lê de
 * novo: a foto que alguém da equipe acabou de pôr aparece sem precisar fechar o KEYCON.
 */
export function useCompanyMembers(enabled: boolean): CompanyMember[] | null {
  const [members, setMembers] = useState<CompanyMember[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () => companyMembers().then(list => alive && setMembers(prev => (list.length || !prev ? list : prev)));
    load();
    const sub = AppState.addEventListener('change', s => s === 'active' && load());
    return () => {
      alive = false;
      sub.remove();
    };
  }, [enabled]);
  return enabled ? members : null;
}

export function TeamMembersStrip({ members, onOpen }: { members: CompanyMember[]; onOpen: (m: CompanyMember) => void }) {
  const colors = useColors();
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(members.length <= VISIBLE);
  const item = width ? width / VISIBLE : 64;
  const more = members.length > VISIBLE;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    setAtStart(contentOffset.x <= 2);
    setAtEnd(contentOffset.x + layoutMeasurement.width >= contentSize.width - 2);
  };

  return (
    <View style={styles.stripCard} testID="team-members-strip">
      <Text style={styles.stripTitle}>{t('Locker da equipe')}</Text>
      <View onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={32}>
          {members.map(m => (
            <Pressable
              key={m.id}
              testID={`team-member-${m.id}`}
              accessibilityRole="button"
              accessibilityLabel={t('Locker de {name}', { name: m.name || m.email })}
              onPress={() => onOpen(m)}
              style={({ pressed }) => [styles.member, { width: item }, pressed && styles.pressed]}>
              <View style={styles.avatar}>
                <ProfilePhoto uri={m.avatarUrl ?? undefined} name={m.name || m.email} size={52} />
              </View>
              <Text style={styles.memberName} numberOfLines={1}>
                {firstName(m)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        {/* Esmaecido nas bordas: tem mais gente para o lado */}
        {more && !atEnd ? <Fade side="right" color={colors.canvas} /> : null}
        {more && !atStart ? <Fade side="left" color={colors.canvas} /> : null}
      </View>
    </View>
  );
}

function Fade({ side, color }: { side: 'left' | 'right'; color: string }) {
  const id = `fade-${side}`;
  return (
    <View pointerEvents="none" style={[fadeStyles.fade, side === 'right' ? fadeStyles.right : fadeStyles.left]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1={side === 'right' ? '0' : '1'} y1="0" x2={side === 'right' ? '1' : '0'} y2="0">
            <Stop offset="0" stopColor={color} stopOpacity="0" />
            <Stop offset="1" stopColor={color} stopOpacity="0.95" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const fadeStyles = StyleSheet.create({
  fade: { position: 'absolute', top: 0, bottom: 0, width: 44 },
  right: { right: 0 },
  left: { left: 0 },
});

/** Os pedidos de exclusão abertos (todos, ou só os de um funcionário). */
export function useDeleteRequests(enabled: boolean): [DeleteRequest[], () => void] {
  const [list, setList] = useState<DeleteRequest[]>([]);
  const load = useCallback(() => {
    if (enabled) pendingDeleteRequests().then(setList);
  }, [enabled]);
  useEffect(load, [load]);
  return [list, load];
}

/** Onde o item está: "Locker de Ana › Pasta › Subpasta" (a pasta do próprio item fica de fora). */
function placeOf(data: FilesData, folderId: string | null, member: string): string {
  const names: string[] = [];
  let id = folderId;
  for (let i = 0; id && i < 20; i++) {
    const f: FileFolder | undefined = data.folders.find(x => x.id === id);
    if (!f) break;
    names.unshift(f.name);
    id = f.parentId;
  }
  return [t('Locker de {name}', { name: member }), ...names].join(' › ');
}

/** O Locker de cada funcionário com pedido aberto (para mostrar a prévia e onde o item está). */
function useRequestData(requests: DeleteRequest[]): Record<string, FilesData> {
  const [byMember, setByMember] = useState<Record<string, FilesData>>({});
  const ids = Array.from(new Set(requests.map(r => r.memberId))).sort().join(',');
  useEffect(() => {
    if (!ids) return;
    let alive = true;
    Promise.all(ids.split(',').map(id => memberLocker(id).then(d => [id, d] as const).catch(() => null))).then(list => {
      if (!alive) return;
      const out: Record<string, FilesData> = {};
      for (const item of list) if (item) out[item[0]] = item[1];
      setByMember(out);
    });
    return () => {
      alive = false;
    };
  }, [ids]);
  return byMember;
}

export function DeleteRequestsCard({
  requests,
  members,
  onDecided,
}: {
  requests: DeleteRequest[];
  members: CompanyMember[] | null;
  onDecided: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<SavedFile | null>(null);
  const byMember = useRequestData(requests);
  if (!requests.length) return null;
  const memberOf = (id: string) => members?.find(x => x.id === id);
  const who = (id: string) => {
    const m = memberOf(id);
    return m ? m.name || m.email : t('Um funcionário');
  };
  const decide = async (r: DeleteRequest, approve: boolean) => {
    setBusy(r.id);
    try {
      await decideDeleteRequest(r.id, approve);
      onDecided();
    } catch (e) {
      Alert.alert(t('Atenção'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const openFile = (f: SavedFile) => {
    if (f.type === 'image' && f.url) setPreview(f);
    else if (f.url) Linking.openURL(f.url).catch(() => {});
  };
  const when = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(getLanguage() === 'en' ? 'en-US' : getLanguage() === 'es' ? 'es' : 'pt-BR', { day: 'numeric', month: 'short' });
  };
  return (
    <Card>
      <CardTitle>{t('Pedidos para excluir')}</CardTitle>
      <CardText>{t('Funcionários só apagam com a sua permissão. Aprovado, o item vai para a lixeira.')}</CardText>
      {requests.map(r => {
        const data = byMember[r.memberId];
        const m = memberOf(r.memberId);
        const memberName = m ? firstName(m) : who(r.memberId);
        const file = data && r.fileId ? data.files.find(f => f.id === r.fileId) : undefined;
        const folder = data && r.folderId ? data.folders.find(f => f.id === r.folderId) : undefined;
        const place = data ? placeOf(data, file ? file.folderId ?? null : folder ? folder.parentId : null, memberName) : '';
        const meta = [
          file?.size ? formatBytes(file.size, getLanguage()) : '',
          folder && data ? folderSummary(data, folder.id) : '',
          when(r.createdAt) ? t('pedido em {date}', { date: when(r.createdAt) }) : '',
        ].filter(Boolean).join(' · ');
        return (
          <View key={r.id} style={styles.request} testID={`delete-request-${r.id}`}>
            <Text style={styles.requestText}>{t('{who} quer excluir:', { who: who(r.memberId) })}</Text>
            <View style={styles.requestItem}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Ver {name}', { name: r.name })}
                disabled={!file?.url}
                onPress={() => file && openFile(file)}
                style={({ pressed }) => [styles.requestThumb, pressed && styles.pressed]}>
                {!data ? (
                  <ActivityIndicator color={colors.primary} />
                ) : file?.type === 'image' ? (
                  <FitImage uri={file.url} style={styles.requestThumbImage} />
                ) : file?.type === 'video' ? (
                  <VideoCover file={file} style={styles.requestThumbImage} iconSize={22} />
                ) : (
                  <Icon name={folder || r.folderId ? 'pasta' : fileIcon(file?.type ?? 'document')} size={26} color={colors.textSecondary} />
                )}
              </Pressable>
              <View style={styles.flex}>
                <Text style={styles.requestName} numberOfLines={2}>
                  {r.name}
                </Text>
                {place ? (
                  <Text style={styles.requestMeta} numberOfLines={2}>
                    {t('Em {place}', { place })}
                  </Text>
                ) : null}
                {meta ? (
                  <Text style={styles.requestMeta} numberOfLines={1}>
                    {meta}
                  </Text>
                ) : null}
                {file?.url ? (
                  <Text style={styles.requestLink} onPress={() => openFile(file)}>
                    {t('Ver o arquivo')}
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={styles.requestBtns}>
              <View style={styles.flex}>
                <Button label={t('Recusar')} variant="secondary" disabled={busy === r.id} onPress={() => decide(r, false)} />
              </View>
              <View style={styles.flex}>
                <Button label={t('Permitir')} variant="danger" disabled={busy === r.id} onPress={() => decide(r, true)} />
              </View>
            </View>
          </View>
        );
      })}
      {/* Prévia grande da foto (toque fora ou em Fechar para sair) */}
      <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <Pressable style={styles.previewBackdrop} onPress={() => setPreview(null)}>
          {preview ? <FitImage uri={preview.url} shape style={styles.previewImage} /> : null}
          <Text style={styles.previewClose}>{t('Fechar')}</Text>
        </Pressable>
      </Modal>
    </Card>
  );
}

/** A empresa abre o Locker de um funcionário: só o que ele pôs (separado do da empresa). */
export function MemberLockerScreen({ member, members, onBack }: { member: CompanyMember; members: CompanyMember[]; onBack: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const [data, setData] = useState<FilesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [requests, reloadRequests] = useDeleteRequests(true);
  const load = useCallback(() => {
    setError(null);
    memberLocker(member.id)
      .then(setData)
      .catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, [member.id]);
  useEffect(load, [load]);

  const folder = folderId && data ? data.folders.find(f => f.id === folderId) : undefined;
  const back = () => (folder ? setFolderId(folder.parentId) : onBack());
  const open = (f: SavedFile) => f.url && Linking.openURL(f.url).catch(() => {});
  const mine = requests.filter(r => r.memberId === member.id);

  return (
    <Page>
      <SubHeader title={folder ? folder.name : member.name || member.email} subtitle={folder ? undefined : t('Locker de {name}', { name: firstName(member) })} person={folder ? undefined : { photo: member.avatarUrl, name: member.name || member.email }} onBack={back} />
      {!folder ? (
        <DeleteRequestsCard
          requests={mine}
          members={members}
          onDecided={() => {
            reloadRequests();
            load();
          }}
        />
      ) : null}
      {error ? (
        <Card>
          <CardText>{error}</CardText>
          <Button label={t('Tentar de novo')} variant="secondary" onPress={load} />
        </Card>
      ) : !data ? (
        <ActivityIndicator color={colors.primary} style={styles.loading} />
      ) : (
        <>
          {subfolders(data, folderId).length ? (
            <MenuGroup>
              {subfolders(data, folderId).map(f => (
                <MenuRow key={f.id} icon="pasta" title={f.name} subtitle={folderSummary(data, f.id)} onPress={() => setFolderId(f.id)} />
              ))}
            </MenuGroup>
          ) : null}
          {filesIn(data, folderId).length ? (
            <View style={styles.grid}>
              {filesIn(data, folderId).map(f => (
                <Pressable key={f.id} accessibilityRole="button" accessibilityLabel={f.title} style={({ pressed }) => [styles.thumb, pressed && styles.pressed]} onPress={() => open(f)}>
                  {f.type === 'image' ? (
                    <FitImage uri={f.url} style={styles.thumbImage} />
                  ) : f.type === 'video' ? (
                    <VideoCover file={f} style={styles.thumbImage} iconSize={28} />
                  ) : (
                    <View style={[styles.thumbImage, styles.center]}>
                      <Icon name={fileIcon(f.type)} size={28} color={colors.textSecondary} />
                    </View>
                  )}
                  <Text style={styles.thumbTitle} numberOfLines={1}>
                    {f.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {!subfolders(data, folderId).length && !filesIn(data, folderId).length ? (
            <EmptyState
              icon="pasta"
              title={folder ? t('Pasta vazia') : t('Nada por aqui ainda')}
              text={t('O que {name} adicionar no Locker aparece aqui, separado do Locker da empresa.', { name: firstName(member) })}
            />
          ) : null}
        </>
      )}
    </Page>
  );
}

const useStyles = makeStyles(colors => ({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  loading: { marginTop: spacing.xl },
  stripCard: { gap: spacing.sm },
  stripTitle: { fontSize: 13, fontWeight: '700', letterSpacing: 0.4, color: colors.textSecondary },
  member: { alignItems: 'center', gap: 6, paddingVertical: 2 },
  avatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  memberName: { fontSize: 12, color: colors.text, maxWidth: '92%' },
  request: { gap: spacing.sm, paddingTop: spacing.sm },
  requestText: { fontSize: 14, lineHeight: 20, color: colors.text },
  requestItem: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  requestThumb: { width: 72, height: 72, borderRadius: radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas },
  requestThumbImage: { width: '100%', height: '100%' },
  requestName: { fontSize: 15, fontWeight: '700', color: colors.text },
  requestMeta: { fontSize: 12, lineHeight: 17, color: colors.textSecondary },
  requestLink: { fontSize: 13, fontWeight: '600', color: colors.primaryText, marginTop: 2 },
  previewBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.88)', alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
  previewImage: { width: '100%', borderRadius: radius.md },
  previewClose: { fontSize: 15, fontWeight: '700', color: '#fff', padding: spacing.sm },
  requestBtns: { flexDirection: 'row', gap: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  thumb: { width: '30%', flexGrow: 1, maxWidth: '32%', gap: 4 },
  thumbImage: { width: '100%', aspectRatio: 1, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  center: { alignItems: 'center', justifyContent: 'center' },
  thumbTitle: { fontSize: 12, color: colors.textSecondary },
}));
