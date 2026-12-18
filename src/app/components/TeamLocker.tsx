/**
 * Conta empresa (Pro e Enterprise): o espaço de cada funcionário no Locker.
 *  - TeamMembersStrip: as bolinhas com a foto (ou as iniciais) de cada funcionário,
 *    5 na tela; com mais, a faixa rola para o lado e um esmaecido na borda avisa.
 *  - DeleteRequestsCard: os pedidos de exclusão dos funcionários (aprovar ou recusar).
 *  - MemberLockerScreen: o Locker de um funcionário (o que ele pôs), visto pela empresa.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { t } from '../../i18n';
import { fileIcon, Icon } from '../../keyboard/components/Icon';
import { FitImage } from '../../keyboard/components/FitImage';
import { VideoCover } from '../../keyboard/components/VideoCover';
import { makeStyles, radius, spacing, useColors } from '../../keyboard/theme';
import { companyMembers, decideDeleteRequest, memberLocker, pendingDeleteRequests } from '../../files/locker';
import type { CompanyMember, DeleteRequest } from '../../files/locker';
import { filesIn, folderSummary, subfolders } from '../../files/files';
import type { FilesData, SavedFile } from '../../types';
import { Button, Card, CardText, CardTitle, EmptyState, MenuGroup, MenuRow, Page, SubHeader } from './ui';

/** Quantas bolinhas cabem na largura (as outras ficam para o lado). */
const VISIBLE = 5;

const initials = (m: CompanyMember) =>
  (m.name || m.email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('') || '?';

const firstName = (m: CompanyMember) => (m.name || m.email.split('@')[0]).split(/\s+/)[0];

/** Os funcionários da empresa (carrega uma vez; vazio = sem equipe ou sem internet). */
export function useCompanyMembers(enabled: boolean): CompanyMember[] | null {
  const [members, setMembers] = useState<CompanyMember[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    companyMembers().then(list => alive && setMembers(list));
    return () => {
      alive = false;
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
                {m.avatarUrl ? (
                  <Image source={{ uri: m.avatarUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : (
                  <Text style={styles.initials}>{initials(m)}</Text>
                )}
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

export function DeleteRequestsCard({
  requests,
  members,
  onDecided,
}: {
  requests: DeleteRequest[];
  members: CompanyMember[] | null;
  onDecided: () => void;
}) {
  const styles = useStyles();
  const [busy, setBusy] = useState<string | null>(null);
  if (!requests.length) return null;
  const who = (id: string) => {
    const m = members?.find(x => x.id === id);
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
  return (
    <Card>
      <CardTitle>{t('Pedidos para excluir')}</CardTitle>
      <CardText>{t('Funcionários só apagam com a sua permissão. Aprovado, o item vai para a lixeira.')}</CardText>
      {requests.map(r => (
        <View key={r.id} style={styles.request} testID={`delete-request-${r.id}`}>
          <Text style={styles.requestText}>
            {t('{who} quer excluir "{name}"', { who: who(r.memberId), name: r.name })}
          </Text>
          <View style={styles.requestBtns}>
            <View style={styles.flex}>
              <Button label={t('Recusar')} variant="secondary" disabled={busy === r.id} onPress={() => decide(r, false)} />
            </View>
            <View style={styles.flex}>
              <Button label={t('Permitir')} variant="danger" disabled={busy === r.id} onPress={() => decide(r, true)} />
            </View>
          </View>
        </View>
      ))}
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
      <SubHeader title={folder ? folder.name : member.name || member.email} subtitle={folder ? undefined : t('Locker de {name}', { name: firstName(member) })} onBack={back} />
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
    width: 54,
    height: 54,
    borderRadius: 27,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  initials: { fontSize: 18, fontWeight: '800', color: colors.primaryText },
  memberName: { fontSize: 12, color: colors.text, maxWidth: '92%' },
  request: { gap: spacing.sm, paddingTop: spacing.sm },
  requestText: { fontSize: 14, lineHeight: 20, color: colors.text },
  requestBtns: { flexDirection: 'row', gap: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  thumb: { width: '30%', flexGrow: 1, maxWidth: '32%', gap: 4 },
  thumbImage: { width: '100%', aspectRatio: 1, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  center: { alignItems: 'center', justifyContent: 'center' },
  thumbTitle: { fontSize: 12, color: colors.textSecondary },
}));
