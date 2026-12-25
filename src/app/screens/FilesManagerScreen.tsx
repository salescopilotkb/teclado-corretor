/**
 * Arquivos no app: pastas e subpastas com fotos e vídeos do dia a dia, os
 * mesmos do teclado (Repo). Volta a ler ao reabrir o app, para mostrar o que
 * foi feito pelo teclado nesse meio-tempo.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, AppState, Linking, Pressable, Switch, Text, TextInput, View } from 'react-native';
import { VideoCover } from '../../keyboard/components/VideoCover';
import { getLanguage, t } from '../../i18n';
import { formatBytes } from '../../files/limits';
import { useAppBack } from '../../navigation/back';
import {
  descendantIds,
  filesIn,
  folderPath,
  folderSummary,
  moveTargets,
  newFileFolderId,
  savedFileFrom,
  subfolders,
  LOCKER_NAME,
} from '../../files/files';
import {
  lockerFileLink,
  lockerStar,
  lockerTrashFile,
  lockerTrashFolder,
  myMemberId,
  openLockerWeb,
  requestDeletion,
  lockerFolderLink,
  lockerReplaceFile,
  lockerSaveFile,
  lockerSaveFolder,
  onLockerChange,
  LOCKER_WEB_URL,
  setFolderVisibility,
  uploadToLocker,
} from '../../files/locker';
import Clipboard from '@react-native-clipboard/clipboard';
import { ChoiceRow } from '../../keyboard/components/KeyboardForm';
import { glassField, glassSelected, iconCoral } from '../components/GlassBits';
import { EmptyArt } from '../components/HomeScenes';
import { fileIcon, Icon } from '../../keyboard/components/Icon';
import { makeStyles, radius, spacing, touchTarget, typography, useColors } from '../../keyboard/theme';
import { canUseCamera, captureWithCamera, pickDocuments, pickPhotoOrVideo, pickPhotosOrVideos } from '../../native/MediaPicker';
import { deleteUploadedMedia } from '../../services/mediaUpload';
import type { LocalMedia, PickBatch } from '../../services/mediaUpload';
import { Repo } from '../../storage/storage';
import type { FileFolder, FilesData, FolderVisibility, SavedFile } from '../../types';
import { SourceButtons, UploadStatus, useUploader } from '../components/MediaUpload';
import { LockerUsageCard } from '../components/LockerUsageCard';
import { OverLimitBanner } from '../components/OverLimitBanner';
import { fitToLimit, limitError } from '../../plans/plan';
import { alertPlanLimit } from '../components/planAlert';
import { usePlan } from '../../plans/usePlan';
import { LockerKeyboardPreview } from './LockerKeyboardPreview';
import { Button, Card, CardText, CardTitle, EmptyState, MenuGroup, MenuRow, Page, ScreenTitle, SubHeader } from '../components/ui';
import { FolderCoverPicker } from '../components/FolderCoverPicker';
import type { CoverValue } from '../components/FolderCoverPicker';
import { FitImage } from '../../keyboard/components/FitImage';
import { LockerMenu, SORT_LABELS } from '../components/LockerMenu';
import type { LockerLayout, LockerSort, LockerView } from '../components/LockerMenu';
import { LockerTrashView } from '../components/LockerTrashView';
import type { CompanyMember } from '../../files/locker';
import { hasCompany, isTeamsOwner, openCompany } from '../../plans/plan';
import { DeleteRequestsCard, MemberLockerScreen, TeamMembersStrip, useCompanyMembers, useDeleteRequests } from '../components/TeamLocker';
import { storage } from '../../storage/storage';
import type { IconName } from '../../keyboard/components/Icon';

/** Ordem e jeito de mostrar escolhidos no menu do Locker (ficam no aparelho). */
const SORT_KEY = 'locker.app.sort';
const LAYOUT_KEY = 'locker.app.layout';
const readSort = (): LockerSort => {
  const v = storage.getString(SORT_KEY);
  return v === 'name' || v === 'newest' || v === 'size' ? v : 'manual';
};
const readLayout = (): LockerLayout => (storage.getString(LAYOUT_KEY) === 'list' ? 'list' : 'grid');

/** A ordem escolhida (a "minha ordem" é a do teclado: a que já vem da lista). */
function sorted<T extends { name?: string; title?: string; createdAt: string; size?: number }>(list: T[], sort: LockerSort): T[] {
  if (sort === 'manual') return list;
  const label = (x: T) => (x.name ?? x.title ?? '').toLocaleLowerCase();
  const copy = [...list];
  if (sort === 'name') copy.sort((a, b) => label(a).localeCompare(label(b)));
  else if (sort === 'newest') copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  else copy.sort((a, b) => (b.size ?? 0) - (a.size ?? 0));
  return copy;
}

/** Sem acento e em minúsculas (a busca acha "Promoção" digitando "promocao"). */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

type Mode = null | 'add' | 'new-folder' | 'rename-folder' | 'move-folder';

/** onBack: aberta de dentro de outra tela (sem ele, é a aba Arquivos do menu). */
export function FilesManagerScreen({ onBack }: { onBack?: () => void } = {}) {
  const styles = useStyles();
  const colors = useColors();
  const [allData, setData] = useState<FilesData>(() => Repo.getFiles());
  const [folderId, setFolderId] = useState<string | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [name, setName] = useState('');
  /** Capa da página do link da pasta (criar/editar pasta). */
  const [cover, setCover] = useState<CoverValue | null>(null);
  const uploader = useUploader();
  // Funcionário (dependente) da conta empresa: o Locker da empresa só para ver e baixar,
  // e o espaço dele ("Meu espaço"), onde ele põe os arquivos dele (só ele e a empresa veem)
  const plan = usePlan();
  const dependent = plan.role === 'dependent';
  const [memberId, setMemberId] = useState<string | null>(null);
  useEffect(() => {
    if (dependent) myMemberId().then(setMemberId);
  }, [dependent]);
  const [scope, setScope] = useState<'company' | 'mine'>('company');
  const mine = dependent && scope === 'mine' && !!memberId;
  const readOnly = dependent && !mine;
  /** O que esta tela mostra: tudo (empresa/conta comum) ou só o da empresa ou só o dele. */
  const data = useMemo<FilesData>(() => {
    if (!dependent) return allData;
    const keep = (x: { memberId?: string }) => (mine ? x.memberId === memberId : !x.memberId);
    return { folders: allData.folders.filter(keep), files: allData.files.filter(keep) };
  }, [allData, dependent, mine, memberId]);
  /** Conta empresa: os funcionários (bolinhas) e os pedidos deles para excluir. */
  const teamsLocker = !dependent && hasCompany(plan);
  const members = useCompanyMembers(teamsLocker);
  const [requests, reloadRequests] = useDeleteRequests(teamsLocker);
  const [member, setMember] = useState<CompanyMember | null>(null);
  useAppBack(() => setMember(null), !!member);

  const reload = useCallback(() => setData(Repo.getFiles()), []);

  /** Funcionário: pede à empresa para excluir (ele não apaga sozinho). */
  const askCompanyToDelete = (item: { kind: 'file'; file: SavedFile } | { kind: 'folder'; folder: FileFolder }) => {
    const name = item.kind === 'file' ? item.file.title : item.folder.name;
    Alert.alert(t('Pedir para excluir'), t('Só a empresa exclui arquivos. Mandar um pedido para ela excluir "{name}"?', { name }), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Pedir'),
        onPress: () =>
          requestDeletion(item)
            .then(() => Alert.alert(t('Pedido enviado'), t('A empresa vai aprovar ou recusar. Até lá, o item continua no seu espaço.')))
            .catch(e => Alert.alert(t('Atenção'), e instanceof Error ? e.message : String(e))),
      },
    ]);
  };
  /** Menu do Locker (o mesmo do Locker web): o que ver, a ordem e o jeito de mostrar. */
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState<LockerView>('drive');
  const [sort, setSortState] = useState<LockerSort>(readSort);
  const [layout, setLayoutState] = useState<LockerLayout>(readLayout);
  const [query, setQuery] = useState('');
  const setSort = (v: LockerSort) => {
    storage.set(SORT_KEY, v);
    setSortState(v);
  };
  const setLayout = (v: LockerLayout) => {
    storage.set(LAYOUT_KEY, v);
    setLayoutState(v);
  };
  useAppBack(() => setView('drive'), view !== 'drive' && !folderId);
  const teamsOwner = isTeamsOwner(plan);
  /** Prévia do teclado aberta (organizar o que aparece e a ordem). */
  const [organizing, setOrganizing] = useState(false);
  useAppBack(() => setOrganizing(false), organizing);
  // Mudou no Locker (outro aparelho, o Locker web ou o teclado): mostra na hora
  useEffect(() => onLockerChange(reload), [reload]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => s === 'active' && reload());
    return () => sub.remove();
  }, [reload]);

  const folder = folderId ? data.folders.find(f => f.id === folderId) : undefined;
  // "Voltar" do celular com "Nova pasta" ou "Adicionar" aberto no início: fecha o formulário
  // (dentro de uma pasta, o Voltar da pasta já fecha o formulário antes)
  useAppBack(() => setMode(null), !!mode && !folder);
  // Pasta excluída pelo teclado: volta ao início
  useEffect(() => {
    if (folderId && !folder) setFolderId(null);
  }, [folderId, folder]);

  if (member && members) {
    return (
      <MemberLockerScreen
        member={member}
        members={members}
        onBack={() => {
          setMember(null);
          reloadRequests();
        }}
      />
    );
  }

  if (organizing) {
    return <LockerKeyboardPreview data={data} onBack={() => setOrganizing(false)} onChanged={reload} />;
  }

  const file = fileId ? data.files.find(f => f.id === fileId) : undefined;
  if (file) {
    return (
      <FileDetail
        file={file}
        data={data}
        readOnly={readOnly}
        askToDelete={mine}
        team={teamsLocker && !file.memberId}
        onBack={() => setFileId(null)}
        onChanged={reload}
        onMoved={to => {
          setFolderId(to);
          setView('drive');
        }}
      />
    );
  }

  const open = (id: string | null) => {
    setFolderId(id);
    setMode(null);
    setView('drive');
    setQuery('');
  };
  /** Plano grátis: avisa antes de abrir o formulário (true = não pode criar). */
  const blockedBy = (what: 'files' | 'fileFolders') => {
    const tooMany = limitError(what);
    if (tooMany) alertPlanLimit(tooMany);
    return !!tooMany;
  };
  const startName = (m: 'new-folder' | 'rename-folder') => {
    if (m === 'new-folder' && blockedBy('fileFolders')) return;
    setName(m === 'rename-folder' ? folder?.name ?? '' : '');
    setCover(m === 'rename-folder' && folder?.coverUrl ? { url: folder.coverUrl, path: folder.coverPath } : null);
    setMode(m);
  };
  const saveName = () => {
    const clean = name.trim();
    if (!clean) return;
    // Capa da página do link ("" = tirou a capa)
    const coverFields = { coverUrl: cover?.url ?? '', coverPath: cover?.path };
    if (mode === 'rename-folder' && folder) {
      // Trocou ou tirou a capa: a antiga sai do armazenamento
      if (folder.coverPath && folder.coverPath !== cover?.path) deleteUploadedMedia(folder.coverPath);
      lockerSaveFolder({ ...folder, name: clean, ...(folder.coverUrl || cover ? coverFields : {}) });
    } else {
      const id = newFileFolderId();
      lockerSaveFolder({
        id,
        name: clean,
        parentId: folderId,
        createdAt: new Date().toISOString(),
        ...(cover ? coverFields : {}),
        // Funcionário: a pasta é do espaço dele
        ...(mine && memberId ? { memberId } : {}),
      });
      setFolderId(id);
    }
    setMode(null);
    reload();
  };

  const add = (pick: () => Promise<LocalMedia | PickBatch | null>) => {
    const target = folderId;
    setMode(null);
    uploader.run(
      async () => {
        const picked = await pick();
        if (!picked || !('files' in picked)) return picked;
        // Vários de uma vez: os que passam do limite do plano ficam de fora, com o aviso
        const fit = fitToLimit('files', picked.files);
        return { files: fit.items, problem: fit.problem ?? picked.problem };
      },
      (uploaded, media) => {
        lockerSaveFile({ ...savedFileFrom(media, uploaded, target), ...(mine && memberId ? { memberId } : {}) });
        reload();
      },
      // Arquivos vão para o Locker (Cloudflare R2)
      uploadToLocker,
    );
  };

  const deleteFolder = () => {
    if (!folder) return;
    // Funcionário: só a empresa apaga; vai um pedido para ela aprovar
    if (mine) {
      askCompanyToDelete({ kind: 'folder', folder });
      return;
    }
    Alert.alert(t('Excluir pasta'), t('Mover "{name}" para a lixeira, com tudo o que tem dentro? Dá para restaurar pela Lixeira do menu.', { name: folder.name }), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Excluir'),
        style: 'destructive',
        onPress: () => {
          // Para a lixeira, como no Locker web (volta pela Lixeira do menu)
          lockerTrashFolder(folder.id);
          setFolderId(folder.parentId);
          setMode(null);
          reload();
        },
      },
    ]);
  };

  const path = folderPath(data, folderId);
  const searching = !!query.trim();
  const q = plain(query.trim());
  // O que aparece: a pasta aberta, a busca (no Locker todo), Recentes ou Com estrela
  const folders = sorted(
    searching
      ? data.folders.filter(f => plain(f.name).includes(q))
      : view === 'starred'
        ? data.folders.filter(f => f.starred)
        : view === 'recent' || view === 'trash'
          ? []
          : subfolders(data, folderId),
    sort,
  );
  const items = searching
    ? sorted(data.files.filter(f => plain(f.title).includes(q)), sort)
    : view === 'recent'
      ? sorted(data.files, 'newest').slice(0, 60)
      : view === 'starred'
        ? sorted(data.files.filter(f => f.starred), sort)
        : view === 'trash'
          ? []
          : sorted(filesIn(data, folderId), sort);
  const viewTitle = view === 'recent' ? t('Recentes') : view === 'starred' ? t('Com estrela') : view === 'trash' ? t('Lixeira') : null;
  const atRoot = !folder && !mode && view === 'drive' && !searching;
  const parentLabel = path.length > 1 ? path[path.length - 2].name : LOCKER_NAME;

  return (
    <Page>
      {folder ? (
        <SubHeader title={folder.name} onBack={() => (mode ? setMode(null) : open(folder.parentId))} />
      ) : onBack ? (
        <SubHeader title={LOCKER_NAME} subtitle={t('Fotos e vídeos em pastas, também no teclado')} onBack={onBack} />
      ) : (
        <ScreenTitle icon="pasta" title={LOCKER_NAME} subtitle={t('Fotos e vídeos em pastas, também no teclado')} />
      )}
      {folder && path.length > 1 ? <Text style={styles.path}>{t('Em {folder}', { folder: parentLabel })}</Text> : null}

      {/* Busca no Locker todo e o menu ⋯ (o mesmo do Locker web) */}
      <View style={styles.toolbar}>
        <View style={styles.search}>
          <Icon name="busca" size={17} color={iconCoral(colors)} />
          <TextInput
            testID="locker-search"
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={t('Pesquisar no Locker')}
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            autoCorrect={false}
          />
          {query ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('Limpar')} hitSlop={8} onPress={() => setQuery('')}>
              <Icon name="fechar" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          testID="locker-menu-button"
          accessibilityRole="button"
          accessibilityLabel={t('Menu do Locker')}
          onPress={() => setMenuOpen(true)}
          style={({ pressed }) => [styles.menuBtn, pressed && styles.pressed]}>
          <Icon name="mais" size={22} color={iconCoral(colors)} />
        </Pressable>
      </View>
      <LockerMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        view={view}
        onView={v => {
          setView(v);
          setFolderId(null);
          setMode(null);
          setQuery('');
        }}
        sort={sort}
        onSort={setSort}
        layout={layout}
        onLayout={setLayout}
        readOnly={readOnly}
        hideTrash={dependent}
        onNewFolder={() => {
          setView('drive');
          startName('new-folder');
        }}
        onAddFile={() => {
          setView('drive');
          if (!blockedBy('files')) setMode('add');
        }}
        onOrganizeKeyboard={() => setOrganizing(true)}
        onOpenWeb={plan.limits.locker ? () => openLockerWeb().catch(() => {}) : undefined}
        onTeams={teamsOwner ? openCompany : undefined}
      />
      {viewTitle && !searching ? (
        <View style={styles.viewHead}>
          <Text style={styles.viewTitle}>{viewTitle}</Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setView('drive')}>
            <Text style={styles.viewBack}>{t('Voltar ao Meu Locker')}</Text>
          </Pressable>
        </View>
      ) : searching ? (
        <Text style={styles.viewHint}>
          {t('Resultados para "{query}"', { query: query.trim() })}
          {sort !== 'manual' ? ` · ${t(SORT_LABELS[sort])}` : ''}
        </Text>
      ) : null}

      {/* Funcionário: o Locker da empresa ou o espaço dele */}
      {dependent && memberId && !folder && view === 'drive' && !searching ? (
        <View style={styles.scopeRow} accessibilityRole="tablist">
          {(['company', 'mine'] as const).map(sc => (
            <Pressable
              key={sc}
              testID={`locker-scope-${sc}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: scope === sc }}
              onPress={() => {
                setScope(sc);
                setFolderId(null);
                setMode(null);
              }}
              style={[styles.scopeBtn, scope === sc && styles.scopeBtnOn]}>
              <Text style={[styles.scopeText, scope === sc && styles.scopeTextOn]}>{sc === 'company' ? t('Da empresa') : t('Meu espaço')}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {atRoot && mine ? (
        <Card>
          <CardTitle>{t('Meu espaço')}</CardTitle>
          <CardText>{t('O que você puser aqui fica só para você e para a empresa. Para excluir, a empresa precisa permitir.')}</CardText>
        </Card>
      ) : null}

      {/* Empresa: pedidos dos funcionários para excluir */}
      {atRoot && teamsLocker ? <DeleteRequestsCard requests={requests} members={members} onDecided={() => { reloadRequests(); reload(); }} /> : null}

      {/* Quanto já usou do plano (some ao abrir uma pasta) */}
      {atRoot && readOnly ? (
        <Card>
          <CardTitle>{t('Locker da empresa')}</CardTitle>
          <CardText>
            {plan.companyName
              ? t('Estes são os arquivos de {company}. Você pode ver, baixar e mandar pelo teclado; quem muda é a empresa.', { company: plan.companyName })
              : t('Estes são os arquivos da empresa. Você pode ver, baixar e mandar pelo teclado; quem muda é a empresa.')}
          </CardText>
        </Card>
      ) : null}
      {atRoot && !dependent ? <OverLimitBanner /> : null}
      {atRoot && !dependent ? <LockerUsageCard refreshKey={data} /> : null}

      {/* Empresa: o Locker de cada funcionário (bolinhas com a foto), separado do da empresa */}
      {atRoot && teamsLocker && members && members.length ? <TeamMembersStrip members={members} onOpen={setMember} /> : null}

      {/* Organizar o que aparece no teclado (o aviso do Locker no computador fica no fim da tela) */}
      {atRoot && !dependent ? (
        <Button
          testID="locker-organize-keyboard"
          label={t('Organizar o teclado')}
          variant="secondary"
          icon="teclado"
          onPress={() => setOrganizing(true)}
        />
      ) : null}

      {mode === 'new-folder' || mode === 'rename-folder' ? (
        <Card>
          <CardTitle>{mode === 'rename-folder' ? (folder && !folder.parentId ? t('Editar pasta') : t('Renomear pasta')) : folder ? t('Nova subpasta') : t('Nova pasta')}</CardTitle>
          <NameInput value={name} onChange={setName} onSubmit={saveName} placeholder={t('Ex: Fotos de clientes, Vídeos de obra')} />
          {/* Capa da página do link: só nas pastas de cima (as que a pessoa compartilha) */}
          {!mine && ((mode === 'new-folder' && !folder) || (mode === 'rename-folder' && folder && !folder.parentId)) ? (
            <FolderCoverPicker value={cover} folderName={name} onChange={setCover} />
          ) : null}
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button label={t('Cancelar')} variant="secondary" onPress={() => setMode(null)} />
            </View>
            <View style={styles.flex}>
              <Button testID="files-save-name" label={t('Salvar')} onPress={saveName} disabled={!name.trim()} />
            </View>
          </View>
        </Card>
      ) : mode === 'add' ? (
        <Card>
          <CardTitle>{t('Adicionar arquivo')}</CardTitle>
          <SourceButtons
            options={[
              { key: 'gallery', icon: 'galeria', label: t('Galeria'), onPress: () => add(pickPhotosOrVideos) },
              ...(canUseCamera
                ? [
                    { key: 'camera-photo', icon: 'foto' as const, label: t('Tirar foto'), onPress: () => add(() => captureWithCamera('image')) },
                    { key: 'camera-video', icon: 'video' as const, label: t('Gravar vídeo'), onPress: () => add(() => captureWithCamera('video')) },
                  ]
                : []),
              { key: 'document', icon: 'arquivos', label: t('Arquivos'), onPress: () => add(pickDocuments) },
            ]}
          />
          <Button label={t('Cancelar')} variant="secondary" onPress={() => setMode(null)} />
        </Card>
      ) : mode === 'move-folder' && folder ? (
        <MoveCard
          title={t('Mover pasta para')}
          targets={moveTargets(data, descendantIds(data, folder.id))}
          current={folder.parentId}
          onCancel={() => setMode(null)}
          onMove={to => {
            lockerSaveFolder({ ...folder, parentId: to });
            setMode(null);
            reload();
          }}
        />
      ) : readOnly || view !== 'drive' || searching ? null : (
        <View style={styles.actions}>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Button testID="files-add" label={t('Adicionar')} icon="adicionar" onPress={() => !blockedBy('files') && setMode('add')} disabled={!!uploader.uploading} />
            </View>
            <View style={styles.flex}>
              <Button
                testID="files-new-folder"
                label={folder ? t('Subpasta') : t('Nova pasta')}
                icon="novaPasta"
                variant="secondary"
                onPress={() => startName('new-folder')}
              />
            </View>
          </View>
          {folder && (
            <View style={styles.actionsRow}>
              {/* Pasta de cima (a que vira link): capa da página do link */}
              {!folder.parentId && !mine ? <SmallAction icon="galeria" label={t('Capa')} onPress={() => startName('rename-folder')} /> : null}
              <SmallAction icon="editar" label={t('Renomear')} onPress={() => startName('rename-folder')} />
              <SmallAction icon="mover" label={t('Mover')} onPress={() => setMode('move-folder')} />
              <SmallAction
                icon="favoritos"
                label={folder.starred ? t('Sem estrela') : t('Estrela')}
                onPress={() => {
                  lockerStar({ kind: 'folder', folder }, !folder.starred);
                  reload();
                }}
              />
              <SmallAction icon="lixeira" label={mine ? t('Pedir exclusão') : t('Excluir')} danger onPress={deleteFolder} />
            </View>
          )}
          {folder && (
            <Card>
              <KeyboardToggle
                testID="folder-in-keyboard"
                value={folder.inKeyboard !== false}
                label={t('Mostrar esta pasta no teclado')}
                hint={t('Desligado, a pasta e o que tem dentro saem do teclado, mas continuam no Locker.')}
                onChange={v => {
                  lockerSaveFolder({ ...folder, inKeyboard: v });
                  reload();
                }}
              />
              {teamsLocker && !folder.memberId ? (
                <TeamToggle
                  testID="folder-team-visible"
                  hidden={!!folder.teamHidden}
                  byFolder={hiddenByFolder(data, folder.parentId ?? null)}
                  hint={t('Desligado, só você vê esta pasta e o que tem dentro. Os funcionários deixam de ver no app e no teclado.')}
                  onChange={visible => {
                    lockerSaveFolder({ ...folder, teamHidden: !visible });
                    reload();
                  }}
                />
              ) : null}
            </Card>
          )}
          {/* Link da pasta: só a empresa compartilha */}
          {folder && !mine && <FolderSharing folder={folder} onChanged={reload} />}
        </View>
      )}

      <UploadStatus uploading={uploader.uploading} error={uploader.error} onCancel={uploader.cancel} />

      {folders.length > 0 && (
        <MenuGroup>
          {folders.map(f => (
            <MenuRow
              key={f.id}
              testID={`ffolder-${f.id}`}
              icon="pasta"
              title={f.name}
              subtitle={[folderSummary(data, f.id), f.inKeyboard === false ? t('fora do teclado') : '', teamsLocker && f.teamHidden ? t('só para você') : '']
                .filter(Boolean)
                .join(' · ')}
              onPress={() => open(f.id)}
            />
          ))}
        </MenuGroup>
      )}

      {view === 'trash' && !searching ? <LockerTrashView onChanged={reload} /> : null}

      {items.length > 0 &&
        (layout === 'list' ? (
          <MenuGroup>
            {items.map(f => (
              <MenuRow
                key={f.id}
                testID={`file-${f.id}`}
                icon={fileIcon(f.type) as IconName}
                title={f.title}
                subtitle={
                  [f.size ? formatBytes(f.size, getLanguage()) : '', f.inKeyboard === false ? t('fora do teclado') : '', teamsLocker && f.teamHidden ? t('só para você') : '']
                    .filter(Boolean)
                    .join(' · ') || undefined
                }
                onPress={() => setFileId(f.id)}
              />
            ))}
          </MenuGroup>
        ) : (
          <View style={styles.grid}>
            {items.map(f => (
              <Thumb key={f.id} file={f} onPress={() => setFileId(f.id)} />
            ))}
          </View>
        ))}

      {folders.length === 0 && items.length === 0 && mode === null && (searching || view === 'recent' || view === 'starred') ? (
        <EmptyState
          icon={searching ? 'busca' : view === 'starred' ? 'favoritos' : 'calendario'}
          title={searching ? t('Nada encontrado') : view === 'starred' ? t('Nada com estrela') : t('Nada recente')}
          text={
            searching
              ? t('Nenhuma pasta ou arquivo com esse nome.')
              : view === 'starred'
                ? t('Marque pastas e arquivos com estrela para achar rápido aqui.')
                : t('Os arquivos que você adicionar aparecem aqui.')
          }
        />
      ) : null}

      {folders.length === 0 && items.length === 0 && mode === null && view === 'drive' && !searching && (
        <EmptyState
          icon="galeria"
          art={<EmptyArt kind="folder" />}
          title={folder ? t('Pasta vazia') : t('Seu Locker')}
          text={
            folder
              ? t('Adicione fotos e vídeos ou crie uma subpasta.')
              : t('Guarde e organize em pastas as fotos e vídeos que você usa no dia a dia. Eles aparecem também no teclado, prontos para enviar.')
          }
        />
      )}

      {/* Discreto, no fim do Locker: ele também abre no computador, com o mesmo login */}
      {atRoot && plan.limits.locker ? (
        <View style={styles.webNote} testID="locker-web-note">
          <Icon name="globo" size={13} color={colors.textMuted} />
          <Text style={styles.webNoteText}>
            {t('Também no computador, em {host}, com o mesmo login.', { host: LOCKER_WEB_URL.replace(/^https?:\/\//, '') })}
          </Text>
        </View>
      ) : null}
    </Page>
  );
}

// ── Peças ───────────────────────────────────────────────────────────────

/** "Mostrar no teclado": o que estiver desligado continua no Locker, mas sai do teclado. */
function KeyboardToggle({ value, label, hint, onChange, testID }: { value: boolean; label: string; hint: string; onChange: (v: boolean) => void; testID?: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.toggleRow}>
      <View style={styles.flex}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleHint}>{hint}</Text>
      </View>
      <Switch
        testID={testID}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.surfaceAlt, true: colors.primary }}
        thumbColor={colors.scheme === 'dark' ? '#F5F6F8' : '#FFFFFF'}
      />
    </View>
  );
}

/** Uma pasta de cima (desta ou de outra acima) está só para o dono: o que tem dentro também. */
function hiddenByFolder(data: FilesData, folderId: string | null): boolean {
  const byId = new Map(data.folders.map(f => [f.id, f]));
  const seen = new Set<string>();
  let id = folderId;
  while (id && !seen.has(id)) {
    seen.add(id);
    const f = byId.get(id);
    if (!f) return false;
    if (f.teamHidden) return true;
    id = f.parentId ?? null;
  }
  return false;
}

/**
 * Conta empresa: "Visível para a equipe". Ligado (padrão), todos os funcionários veem
 * no app e no teclado, sozinho; desligado, só o dono (supabase/company-sync.sql).
 */
function TeamToggle({ hidden, byFolder, hint, onChange, testID }: { hidden: boolean; byFolder: boolean; hint: string; onChange: (visible: boolean) => void; testID?: string }) {
  const styles = useStyles();
  if (byFolder) {
    return (
      <View style={styles.toggleRow}>
        <View style={styles.flex}>
          <Text style={styles.toggleLabel}>{t('Visível para a equipe')}</Text>
          <Text style={styles.toggleHint}>{t('A pasta de cima está só para você, então isto também fica só para você.')}</Text>
        </View>
      </View>
    );
  }
  return <KeyboardToggle testID={testID} value={!hidden} label={t('Visível para a equipe')} hint={hint} onChange={onChange} />;
}

const VISIBILITY_OPTIONS: Array<{ value: FolderVisibility; label: string; hint: string }> = [
  { value: 'private', label: 'Privada', hint: 'Só você vê esta pasta. Os links de cada arquivo continuam abrindo para quem os recebeu.' },
  { value: 'link', label: 'Só com o link', hint: 'Quem tiver o link da pasta vê os arquivos dela, sem precisar entrar numa conta.' },
];

/** Quem pode ver a pasta pelo Locker (locker.keyconapp.com) e o link dela. */
function FolderSharing({ folder, onChanged }: { folder: FileFolder; onChanged: () => void }) {
  const styles = useStyles();
  const plan = usePlan();
  // "Pública" (de antes da retirada da vitrine) funciona como "Só com o link"
  const visibility: FolderVisibility = (folder.visibility ?? 'private') === 'private' ? 'private' : 'link';
  // Pasta por link ou pública: Plus em diante (sem o plano, o link da pasta não abre)
  if (!plan.limits.folderLinks) {
    return (
      <Card>
        <CardTitle>{t('Quem pode ver esta pasta')}</CardTitle>
        <CardText>
          {t('Só você vê esta pasta. Para compartilhar uma pasta por link, assine o plano Plus ou o Pro.')}
        </CardText>
      </Card>
    );
  }
  const option = VISIBILITY_OPTIONS.find(o => o.value === visibility) ?? VISIBILITY_OPTIONS[0];
  return (
    <Card>
      <CardTitle>{t('Quem pode ver esta pasta')}</CardTitle>
      <ChoiceRow
        onCard
        options={VISIBILITY_OPTIONS.map(o => ({ value: o.value, label: t(o.label) }))}
        value={visibility}
        onChange={v => {
          setFolderVisibility(folder, v);
          onChanged();
        }}
      />
      <CardText>
        {/* Conta empresa: "Privada" é sem link; quem da equipe vê depende do "Visível para a equipe" */}
        {visibility === 'private' && hasCompany(plan)
          ? folder.teamHidden
            ? t('Sem link: só você vê esta pasta.')
            : t('Sem link: só você e a sua equipe veem esta pasta. Os links de cada arquivo continuam abrindo para quem os recebeu.')
          : t(option.hint)}
      </CardText>
      {visibility !== 'private' && (
        <View style={styles.actions}>
          <CopyLinkButton testID="folder-copy-link" link={lockerFolderLink(folder)} label={t('Copiar link da pasta')} />
        </View>
      )}
    </Card>
  );
}

/**
 * Copia um link público do Locker. Sem o código ainda (a pasta ou o arquivo não
 * chegou à nuvem), avisa em vez de copiar um link que não abriria.
 */
function CopyLinkButton({ link, label, testID }: { link: string | null; label: string; testID?: string }) {
  return (
    <Button
      testID={testID}
      label={label}
      variant="secondary"
      icon="compartilhar"
      onPress={() => {
        if (!link) {
          Alert.alert(t('Link ainda não disponível'), t('O link aparece quando o Locker sincronizar com a nuvem. Verifique a internet e tente de novo.'));
          return;
        }
        Clipboard.setString(link);
        Alert.alert(t('Link copiado'), link);
      }}
    />
  );
}

function NameInput({ value, onChange, onSubmit, placeholder }: { value: string; onChange: (v: string) => void; onSubmit?: () => void; placeholder: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <TextInput
      testID="files-name-input"
      style={styles.input}
      autoFocus
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onSubmit}
      returnKeyType="done"
    />
  );
}

function SmallAction({ icon, label, onPress, danger }: { icon: 'editar' | 'mover' | 'lixeira' | 'galeria' | 'favoritos'; label: string; onPress: () => void; danger?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.small, styles.actionsItem, danger && styles.smallDanger, pressed && styles.pressed]} onPress={onPress}>
      <Icon name={icon} size={18} color={danger ? colors.danger : iconCoral(colors)} />
      <Text style={[styles.smallText, danger && styles.smallTextDanger]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function Thumb({ file, onPress }: { file: SavedFile; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable testID={`file-${file.id}`} accessibilityRole="button" accessibilityLabel={file.title} style={({ pressed }) => [styles.thumb, pressed && styles.pressed]} onPress={onPress}>
      {file.type === 'image' ? (
        <FitImage uri={file.url} style={styles.thumbImage} />
      ) : file.type === 'video' ? (
        <VideoCover file={file} style={styles.thumbImage} iconSize={28} />
      ) : (
        <View style={[styles.thumbImage, styles.video]}>
          <Icon name={fileIcon(file.type)} size={28} color={colors.textSecondary} />
          {file.duration ? <Text style={styles.duration}>{file.duration}</Text> : null}
        </View>
      )}
      <Text style={styles.thumbTitle} numberOfLines={1}>
        {file.title}
      </Text>
      {file.inKeyboard === false ? (
        <Text style={styles.offKeyboard} numberOfLines={1}>
          {t('fora do teclado')}
        </Text>
      ) : null}
    </Pressable>
  );
}

function MoveCard({
  title,
  targets,
  current,
  onCancel,
  onMove,
}: {
  title: string;
  targets: Array<{ id: string | null; label: string }>;
  current: string | null;
  onCancel: () => void;
  onMove: (to: string | null) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      {targets.map(target => {
        const here = target.id === current;
        return (
          <Pressable
            key={target.id ?? 'root'}
            testID={`move-to-${target.id ?? 'root'}`}
            accessibilityRole="button"
            disabled={here}
            style={({ pressed }) => [styles.moveRow, here && styles.moveRowHere, pressed && styles.pressed]}
            onPress={() => onMove(target.id)}>
            <Icon name="pasta" size={18} color={here ? colors.primaryText : colors.textSecondary} />
            <Text style={[styles.moveText, here && styles.moveTextHere]} numberOfLines={1}>
              {target.label}
            </Text>
            {here && <Text style={styles.moveHere}>{t('Aqui')}</Text>}
          </Pressable>
        );
      })}
      <Button label={t('Cancelar')} variant="secondary" onPress={onCancel} />
    </Card>
  );
}

// ── Arquivo aberto: renomear, mover, excluir ────────────────────────────

function FileDetail({
  file,
  data,
  readOnly,
  askToDelete,
  team,
  onBack,
  onChanged,
  onMoved,
}: {
  file: SavedFile;
  data: FilesData;
  /** Dependente: só ver, baixar e copiar o link */
  readOnly: boolean;
  /** Funcionário no espaço dele: excluir vira um pedido para a empresa. */
  askToDelete?: boolean;
  /** Conta empresa: mostra o "Visível para a equipe". */
  team?: boolean;
  onBack: () => void;
  onChanged: () => void;
  onMoved: (folderId: string | null) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [title, setTitle] = useState(file.title);
  const [moving, setMoving] = useState(false);
  const changed = title.trim() && title.trim() !== file.title;
  /** Trocar por uma nova versão (o mesmo arquivo: links e teclado continuam). */
  const replacer = useUploader();
  const replace = () =>
    replacer.run(
      pickPhotoOrVideo,
      (uploaded, media) => {
        lockerReplaceFile(file, media, uploaded);
        onChanged();
      },
      uploadToLocker,
    );

  const remove = () =>
    askToDelete
      ? Alert.alert(t('Pedir para excluir'), t('Só a empresa exclui arquivos. Mandar um pedido para ela excluir "{name}"?', { name: file.title }), [
          { text: t('Cancelar'), style: 'cancel' },
          {
            text: t('Pedir'),
            onPress: () =>
              requestDeletion({ kind: 'file', file })
                .then(() => Alert.alert(t('Pedido enviado'), t('A empresa vai aprovar ou recusar. Até lá, o item continua no seu espaço.')))
                .catch(e => Alert.alert(t('Atenção'), e instanceof Error ? e.message : String(e))),
          },
        ])
      : Alert.alert(t('Excluir arquivo'), t('Mover "{name}" para a lixeira? Dá para restaurar pela Lixeira do menu do Locker.', { name: file.title }), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Excluir'),
        style: 'destructive',
        onPress: () => {
          lockerTrashFile(file.id);
          onChanged();
          onBack();
        },
      },
    ]);

  return (
    <Page>
      <SubHeader title={file.title} onBack={onBack} />
      {file.type === 'image' ? (
        <FitImage uri={file.url} style={styles.preview} shape />
      ) : file.type === 'video' ? (
        // Toque na capa: o vídeo abre no player do celular
        <Pressable accessibilityRole="button" accessibilityLabel={t('Assistir')} onPress={() => Linking.openURL(file.url).catch(() => {})}>
          <VideoCover file={file} style={styles.preview} iconSize={40} playSize={56} />
        </Pressable>
      ) : (
        <View style={[styles.preview, styles.video]}>
          <Icon name={fileIcon(file.type)} size={40} color={colors.textSecondary} />
          {file.duration ? <Text style={styles.duration}>{file.duration}</Text> : null}
        </View>
      )}

      {moving ? (
        <MoveCard
          title={t('Mover para')}
          targets={moveTargets(data)}
          current={file.folderId}
          onCancel={() => setMoving(false)}
          onMove={to => {
            lockerSaveFile({ ...file, folderId: to });
            setMoving(false);
            onChanged();
            onMoved(to);
          }}
        />
      ) : (
        <Card>
          <Text style={styles.label}>{t('Nome')}</Text>
          <TextInput
            testID="file-title-input"
            style={styles.input}
            placeholderTextColor={colors.textMuted}
            value={title}
            onChangeText={setTitle}
            editable={!readOnly}
          />
          {changed && !readOnly ? (
            <Button
              testID="file-save-title"
              label={t('Salvar nome')}
              onPress={() => {
                lockerSaveFile({ ...file, title: title.trim() });
                onChanged();
                onBack();
              }}
            />
          ) : null}
          <CardText>{t('Em {folder}', { folder: moveTargets(data).find(m => m.id === file.folderId)?.label ?? LOCKER_NAME })}</CardText>
          {readOnly ? null : (
            <View style={styles.actionsRow}>
              <SmallAction icon="mover" label={t('Mover')} onPress={() => setMoving(true)} />
              <SmallAction icon="galeria" label={t('Trocar arquivo')} onPress={replace} />
              <SmallAction
                icon="favoritos"
                label={file.starred ? t('Sem estrela') : t('Estrela')}
                onPress={() => {
                  lockerStar({ kind: 'file', file }, !file.starred);
                  onChanged();
                }}
              />
              <SmallAction icon="lixeira" label={askToDelete ? t('Pedir exclusão') : t('Excluir')} danger onPress={remove} />
            </View>
          )}
          <UploadStatus uploading={replacer.uploading} error={replacer.error} />
          {readOnly ? null : (
          <KeyboardToggle
            testID="file-in-keyboard"
            value={file.inKeyboard !== false}
            label={t('Mostrar no teclado')}
            hint={t('Desligado, o arquivo sai do teclado, mas continua no Locker.')}
            onChange={v => {
              lockerSaveFile({ ...file, inKeyboard: v });
              onChanged();
            }}
          />
          )}
          {team ? (
            <TeamToggle
              testID="file-team-visible"
              hidden={!!file.teamHidden}
              byFolder={hiddenByFolder(data, file.folderId ?? null)}
              hint={t('Desligado, só você vê este arquivo. Os funcionários deixam de ver no app e no teclado.')}
              onChange={visible => {
                lockerSaveFile({ ...file, teamHidden: !visible });
                onChanged();
              }}
            />
          ) : null}
          {/* Link permanente do Locker: quem tiver abre o arquivo sem login */}
          <CopyLinkButton testID="file-copy-link" link={lockerFileLink(file)} label={t('Copiar link do arquivo')} />
        </Card>
      )}
    </Page>
  );
}

const useStyles = makeStyles(colors => ({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  path: { fontSize: 13, color: colors.textMuted, marginTop: -spacing.md },
  actions: { gap: spacing.sm },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  toggleLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  toggleHint: { fontSize: 12, lineHeight: 17, color: colors.textMuted, marginTop: 2 },
  offKeyboard: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
  row: { flexDirection: 'row', gap: spacing.sm },
  // Ações da pasta e do arquivo (até 5): 3 por linha, com o nome inteiro
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  actionsItem: { flexGrow: 1, flexBasis: '30%' },
  label: { ...typography.label, color: colors.textSecondary },
  input: {
    ...glassField(colors),
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    minHeight: touchTarget,
    fontSize: 15,
  },
  small: {
    flex: 1,
    // Quatro lado a lado (Capa, Renomear, Mover, Excluir): cada um encolhe sem sair da linha
    minWidth: 0,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 40,
    borderRadius: radius.md,
    ...glassField(colors),
  },
  smallDanger: { backgroundColor: colors.dangerBg, borderColor: colors.dangerBg, borderTopColor: colors.dangerBg },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  scopeRow: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: radius.md, ...glassField(colors) },
  scopeBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 38, borderRadius: radius.sm },
  scopeBtnOn: glassSelected(colors),
  scopeText: { fontSize: 14, fontWeight: '600', color: colors.textSecondary },
  scopeTextOn: { color: colors.primaryText },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    ...glassField(colors),
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 8 },
  menuBtn: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...glassField(colors),
  },
  viewHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  viewTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  viewBack: { fontSize: 13, fontWeight: '600', color: colors.primaryText },
  viewHint: { fontSize: 13, color: colors.textMuted },
  webNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: spacing.sm },
  webNoteText: { flexShrink: 1, fontSize: 12, lineHeight: 16, color: colors.textMuted, textAlign: 'center' },
  smallText: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: colors.text },
  smallTextDanger: { color: colors.danger },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  thumb: { width: '30%', flexGrow: 1, maxWidth: '32%', gap: 4 },
  thumbImage: { width: '100%', aspectRatio: 1, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  thumbTitle: { fontSize: 12, color: colors.textSecondary },
  video: { alignItems: 'center', justifyContent: 'center', gap: 4 },
  duration: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  preview: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg, backgroundColor: colors.surfaceAlt },
  moveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    ...glassField(colors),
  },
  moveRowHere: glassSelected(colors),
  moveText: { flex: 1, fontSize: 15, color: colors.text },
  moveTextHere: { color: colors.primaryText, fontWeight: '600' },
  moveHere: { fontSize: 12, color: colors.primaryText },
  choice: {
    minHeight: 36,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radius.pill,
    ...glassField(colors),
  },
  choiceSelected: glassSelected(colors),
  choiceText: { fontSize: 14, fontWeight: '500', color: colors.textSecondary },
  choiceTextSelected: { color: colors.primaryText, fontWeight: '600' },
}));
