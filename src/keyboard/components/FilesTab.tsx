/**
 * Arquivos no teclado: pastas e subpastas com as fotos e vídeos do dia a dia.
 * Dá para criar, renomear, mover e excluir pastas e arquivos, adicionar da
 * galeria ou da câmera e enviar para a conversa. Tudo grava no mesmo
 * armazenamento do app (Repo): o que muda aqui aparece no app e vice-versa.
 *
 * Sem Alert (o teclado não pode abrir janelas): a confirmação de excluir
 * aparece na própria tela.
 *
 * Vários de uma vez: segurar uma miniatura entra na seleção; os toques seguintes marcam
 * e desmarcam, e "Enviar" manda todos juntos para o cliente (no Android, um
 * compartilhamento só com todos os arquivos; no iPhone, copia todos para colar).
 *
 * Mudar a ordem: segurar uma pasta ou um arquivo e arrastar. No arquivo, segurar parado
 * (1 segundo) escolhe vários; arrastar antes disso muda o lugar dele.
 */
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { t, tSell } from '../../i18n';
import { useKeyboardBack } from '../../navigation/back';
import {
  descendantIds,
  FILE_TYPE_LABEL,
  fileLink,
  filesIn,
  folderPath,
  folderPathLabel,
  folderSummary,
  moveTargets,
  newFileFolderId,
  savedFileFrom,
  subfolders,
  withPositions,
  LOCKER_NAME,
} from '../../files/files';
import { lockerTrashFile, lockerTrashFolder, lockerFolderLink, lockerReplaceFile, lockerSaveFile, lockerSaveFolder, uploadToLocker } from '../../files/locker';
import type { FileFolder } from '../../types';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import { LOCKER_APP_LINK, requestAppTab } from '../../navigation/appLink';
import type { KeyboardPickSource } from '../../native/KeyboardBridge';
import { Repo } from '../../storage/storage';
import type { FilesData, MediaKind, SavedFile } from '../../types';
import { UploadStatus, useUploader } from '../../app/components/MediaUpload';
import { daysUntil, fitToLimit, limitError, overLimitDeadline } from '../../plans/plan';
import { usePlan } from '../../plans/usePlan';
import { coralGlass, glassBorder, makeStyles, onCoralText, radius, spacing, touchTarget, useColors } from '../theme';
import { CoralSheen } from './Glass';
import { fileIcon, Icon } from './Icon';
import { HOLD_TO_LIFT_MS, liftProps, ReorderArea, ReorderItem, useDragScroll, useReorder } from './Reorder';
import type { LiftProps } from './Reorder';
import { ResizeHandle } from './ResizeHandle';
import type { IconName } from './Icon';
import { VideoCover } from './VideoCover';
import { ItemCard } from './ItemCard';
import { DEMO_MODE } from '../../config/demo';
import { ActionButton, AppOnlyNote, BarButton, ConfirmDelete, UseButton } from './KeyboardButtons';
import { Header } from './KeyboardCRM';
import { MAX_RESULTS, NoResults, ResultsSection, SearchLauncher, SearchPanel, matches } from './KeyboardSearch';
import { KeyboardFormField, KeyboardFormKeys, useKeyboardForm } from './KeyboardForm';
import type { FormFieldSpec } from './KeyboardForm';
import { FitImage } from './FitImage';

/**
 * Abre o app KEYCON na aba Locker. O pedido fica gravado antes (o app o consome ao
 * abrir, mesmo vindo do zero); o link keycon://locker abre o app.
 */
async function openLockerInApp(): Promise<void> {
  requestAppTab('files');
  if (Platform.OS === 'web') {
    await KeyboardBridge.openApp();
    return;
  }
  try {
    await KeyboardBridge.openUrl(LOCKER_APP_LINK);
  } catch {
    await KeyboardBridge.openApp();
  }
}

interface Props {
  files: FilesData;
  /** Foto direto na conversa (cai no link se o app não aceitar). */
  onSendImage: (url: string, title: string) => void;
  /** Vídeo, áudio e documentos (Android: compartilhamento; iPhone: copiar e colar). Nunca vira link. */
  onShare: (urls: string[], kind?: MediaKind, names?: string[]) => void;
  /** Fotos e vídeos como arquivo (documento), na qualidade original. */
  onShareFiles?: (urls: string[], names: string[]) => void;
  onInsert: (text: string) => void;
  /** Os formulários (nome da pasta...) abrem com o teclado em tela grande. */
  onExpandedChange: (expanded: boolean) => void;
  /** A barrinha de puxar passou da altura mínima: volta ao teclado de letras. */
  onCollapse?: () => void;
  /** Depois de gravar: relê os dados. */
  onChanged: () => void;
}

type Screen =
  | { name: 'browse' }
  | { name: 'search' }
  | { name: 'add' }
  | { name: 'file'; id: string }
  | { name: 'folder-options' }
  /** Enviar a pasta como link: aviso quando ainda é privada ou o plano não tem link de pasta */
  | { name: 'folder-link'; id: string }
  | { name: 'move'; kind: 'file' | 'folder'; id: string }
  | { name: 'name'; kind: 'new-folder' | 'rename-folder' | 'rename-file'; id?: string };

/** iPhone: do teclado não sai vídeo acima de 24 MB; o maior vai só na versão reduzida, por "Enviar vídeo". */
const IOS_VIDEO_BYTES = 24 * 1024 * 1024;
const tooBigAsFile = (file: SavedFile) => KeyboardBridge.isIosKeyboard && (!file.size || file.size > IOS_VIDEO_BYTES);

export function FilesTab({ files, onSendImage, onShare, onShareFiles, onInsert, onExpandedChange, onCollapse, onChanged }: Props) {
  /** Pasta aberta (null = início). */
  const [folderId, setFolderId] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: 'browse' });
  const uploader = useUploader();
  // Dependente da conta empresa: o Locker da empresa, só para mandar
  const plan = usePlan();
  const readOnly = plan.role === 'dependent';
  // Passou do limite do plano: o mesmo aviso do app (a escolha é feita no app)
  const deadline = plan.overLimit ? overLimitDeadline(plan) : null;
  const daysLeft = deadline ? daysUntil(deadline) : null;
  const styles = useStyles();

  // A pasta aberta foi excluída (no app ou aqui): volta para a mais próxima que existe
  const folder = folderId ? files.folders.find(f => f.id === folderId) : undefined;
  useEffect(() => {
    if (folderId && !folder) setFolderId(null);
  }, [folderId, folder]);

  // Formulários e busca: o teclado de letras precisa da tela grande
  const typing = screen.name === 'name' || screen.name === 'search';
  useEffect(() => {
    onExpandedChange(typing);
  }, [typing, onExpandedChange]);
  // Sair da aba com um formulário aberto: o teclado volta ao normal
  useEffect(() => () => onExpandedChange(false), [onExpandedChange]);

  const browse = () => setScreen({ name: 'browse' });

  const add = (source: KeyboardPickSource) => {
    const target = folderId;
    browse();
    uploader.run(
      async () => {
        // Plano grátis: até 3 arquivos (avisa antes de abrir a galeria)
        const tooMany = limitError('files');
        if (tooMany) throw new Error(tooMany);
        // Galeria e "Arquivos": vários de uma vez (a câmera é um por vez)
        if (source !== 'gallery' && source !== 'document') return KeyboardBridge.pickMedia(source);
        const batch = await KeyboardBridge.pickMediaMany(source);
        if (!batch) return null;
        // Os que passam do limite do plano ficam de fora, com o aviso
        const fit = fitToLimit('files', batch.files);
        return { files: fit.items, problem: fit.problem ?? batch.problem };
      },
      (uploaded, media) => {
        lockerSaveFile(savedFileFrom(media, uploaded, target));
        onChanged();
      },
      // Arquivos vão para o Locker (Cloudflare R2)
      uploadToLocker,
    );
  };

  /** "[Pasta] Fotos do apartamento: locker.keyconapp.com/d/..." (no idioma de venda). */
  const folderText = (f: FileFolder, link: string) => `[${tSell('Pasta')}] ${f.name}: ${link}`;

  /** Ícone de link ao lado da pasta: com o link liberado vai direto; senão, avisa antes. */
  const sendFolder = (f: FileFolder) => {
    const link = lockerFolderLink(f);
    if (plan.limits.folderLinks && (f.visibility ?? 'private') !== 'private' && link) {
      onInsert(folderText(f, link));
      return;
    }
    setScreen({ name: 'folder-link', id: f.id });
  };

  const send = (file: SavedFile) => {
    if (file.type === 'image') onSendImage(file.url, file.title);
    else onShare([file.url], file.type === 'audio' || file.type === 'video' ? file.type : 'file', [file.title]);
  };

  /** Vários arquivos juntos (seleção): um envio só. */
  const sendMany = (list: SavedFile[]) => {
    if (!list.length) return;
    if (list.length === 1) send(list[0]);
    else onShare(list.map(f => f.url), list.every(f => f.type === 'audio') ? 'audio' : undefined, list.map(f => f.title));
  };

  if (screen.name === 'name') {
    const file = screen.kind === 'rename-file' ? files.files.find(f => f.id === screen.id) : undefined;
    const initial = screen.kind === 'rename-folder' ? folder?.name ?? '' : file?.title ?? '';
    const title =
      screen.kind === 'new-folder'
        ? folder
          ? t('Nova subpasta')
          : t('Nova pasta')
        : screen.kind === 'rename-folder'
          ? t('Renomear pasta')
          : t('Renomear arquivo');
    return (
      <NameForm
        title={title}
        label={screen.kind === 'rename-file' ? 'Nome do arquivo' : 'Nome da pasta'}
        initial={initial}
        onCancel={() => (file ? setScreen({ name: 'file', id: file.id }) : browse())}
        onSave={name => {
          if (screen.kind === 'new-folder') {
            const id = newFileFolderId();
            lockerSaveFolder({ id, name, parentId: folderId, createdAt: new Date().toISOString() });
            // Fica na lista de pastas, onde a nova aparece (abrir direto confundia)
            browse();
          } else if (screen.kind === 'rename-folder' && folder) {
            lockerSaveFolder({ ...folder, name });
            browse();
          } else if (file) {
            lockerSaveFile({ ...file, title: name });
            setScreen({ name: 'file', id: file.id });
          }
          onChanged();
        }}
      />
    );
  }

  if (screen.name === 'search') {
    return (
      <SearchPanel testID="files-search" placeholder={t('Buscar pastas e arquivos')} onClose={browse}>
        {query => {
          const hitFolders = files.folders.filter(f => matches(query, f.name)).slice(0, MAX_RESULTS);
          const hitFiles = files.files.filter(f => matches(query, f.title)).slice(0, MAX_RESULTS);
          if (!hitFolders.length && !hitFiles.length) return <NoResults query={query} />;
          return (
            <>
              {hitFolders.length > 0 && <ResultsSection title={t('Pastas')} />}
              {hitFolders.map(f => (
                <ItemCard
                  key={f.id}
                  testID={`search-ffolder-${f.id}`}
                  title={f.name}
                  subtitle={folderPathLabel(files, f.parentId)}
                  meta={folderSummary(files, f.id)}
                  icon="pasta"
                  onPress={() => {
                    setFolderId(f.id);
                    browse();
                  }}
                />
              ))}
              {hitFiles.length > 0 && <ResultsSection title={t('Arquivos')} />}
              {hitFiles.map(f => (
                <ItemCard
                  key={f.id}
                  testID={`search-file-${f.id}`}
                  title={f.title}
                  subtitle={folderPathLabel(files, f.folderId)}
                  meta={f.type === 'video' ? f.duration || t('Vídeo') : f.type === 'image' ? undefined : t(FILE_TYPE_LABEL[f.type])}
                  imageUri={f.type === 'image' ? f.url : undefined}
                  icon={f.type === 'image' ? undefined : fileIcon(f.type)}
                  onPress={() => {
                    setFolderId(f.folderId);
                    setScreen({ name: 'file', id: f.id });
                  }}
                  trailing={
                    <UseButton
                      testID={`use-search-file-${f.id}`}
                      onPress={() => {
                        // Usou: fecha a busca e o teclado volta ao tamanho normal
                        browse();
                        send(f);
                      }}
                      onLongPress={() => {
                        browse();
                        onInsert(fileLink(f));
                      }}
                    />
                  }
                />
              ))}
            </>
          );
        }}
      </SearchPanel>
    );
  }

  if (screen.name === 'add') {
    return <AddSheet inFolder={folder?.name} onPick={add} onCancel={browse} />;
  }

  const moving =
    screen.name !== 'move'
      ? undefined
      : screen.kind === 'folder'
        ? files.folders.find(f => f.id === screen.id)
        : files.files.find(f => f.id === screen.id);
  if (screen.name === 'move' && moving) {
    const isFolder = screen.kind === 'folder';
    const current = 'parentId' in moving ? moving.parentId : moving.folderId;
    return (
      <MoveList
        title={isFolder ? t('Mover pasta') : t('Mover arquivo')}
        targets={moveTargets(files, isFolder ? descendantIds(files, screen.id) : undefined)}
        current={current ?? null}
        onCancel={() => (isFolder ? setScreen({ name: 'folder-options' }) : setScreen({ name: 'file', id: screen.id }))}
        onMove={to => {
          if ('parentId' in moving) lockerSaveFolder({ ...moving, parentId: to });
          else lockerSaveFile({ ...moving, folderId: to });
          onChanged();
          if (isFolder) browse();
          else {
            // Vai junto para a pasta nova, para ver o arquivo no lugar
            setFolderId(to);
            setScreen({ name: 'file', id: screen.id });
          }
        }}
      />
    );
  }

  if (screen.name === 'folder-options' && folder) {
    return (
      <FolderOptions
        name={folder.name}
        summary={folderSummary(files, folder.id)}
        onBack={browse}
        onRename={() => setScreen({ name: 'name', kind: 'rename-folder' })}
        onMove={() => setScreen({ name: 'move', kind: 'folder', id: folder.id })}
        onDelete={() => {
          // Para a lixeira (volta pelo Locker no app ou no computador)
          lockerTrashFolder(folder.id);
          setFolderId(folder.parentId);
          browse();
          onChanged();
        }}
      />
    );
  }

  /** Trocar por uma nova versão: volta para a lista, onde aparece o "Enviando…". */
  const replace = (file: SavedFile) => {
    browse();
    uploader.run(
      () => KeyboardBridge.pickMedia('gallery'),
      (uploaded, media) => {
        lockerReplaceFile(file, media, uploaded);
        onChanged();
      },
      uploadToLocker,
    );
  };

  if (screen.name === 'folder-link') {
    const target = files.folders.find(x => x.id === screen.id);
    if (target) {
      return (
        <FolderLinkNotice
          folder={target}
          allowed={plan.limits.folderLinks}
          canChange={!readOnly}
          onBack={browse}
          onMakePublic={() => {
            // "Só com o link": quem recebe o link vê e baixa os arquivos da pasta
            lockerSaveFolder({ ...target, visibility: 'link' });
            onChanged();
            const link = lockerFolderLink(target);
            if (link) {
              onInsert(folderText(target, link));
              browse();
            } else {
              uploader.fail(t('A pasta ainda está indo para a nuvem. Tente enviar de novo em instantes.'));
              browse();
            }
          }}
          onOpenApp={() => KeyboardBridge.openApp().catch(() => {})}
        />
      );
    }
  }

  if (screen.name === 'file') {
    const file = files.files.find(f => f.id === screen.id);
    if (file) {
      return (
        <FileDetail
          file={file}
          readOnly={readOnly}
          onBack={browse}
          onSend={() => send(file)}
          onSendLink={() => onInsert(fileLink(file))}
          onSendAsFile={
            onShareFiles && (file.type === 'image' || (file.type === 'video' && !tooBigAsFile(file)))
              ? () => onShareFiles([file.url], [file.title])
              : undefined
          }
          onRename={() => setScreen({ name: 'name', kind: 'rename-file', id: file.id })}
          onMove={() => setScreen({ name: 'move', kind: 'file', id: file.id })}
          onReplace={KeyboardBridge.canPickMedia ? () => replace(file) : undefined}
          onDelete={() => {
            lockerTrashFile(file.id);
            browse();
            onChanged();
          }}
        />
      );
    }
  }

  // Lista de arquivos: a barrinha no topo puxa o teclado para a altura que a pessoa quiser
  return (
    <View style={{ flex: 1 }}>
      {onCollapse && <ResizeHandle id="files" onCollapse={onCollapse} />}
      {plan.overLimit && !readOnly ? (
        <Text style={styles.planNotice} numberOfLines={2}>
          {daysLeft === null
            ? t('Você passou do limite do seu plano. Abra o app para escolher o que manter.')
            : daysLeft <= 1
              ? t('Falta 1 dia para você perder seus arquivos. Abra o app para escolher o que manter.')
              : t('Faltam {days} dias para você perder seus arquivos. Abra o app para escolher o que manter.', { days: daysLeft })}
        </Text>
      ) : null}
    <Browser
      files={files}
      readOnly={readOnly}
      lockerWeb={plan.limits.locker && KeyboardBridge.canOpenApp}
      folderId={folder ? folderId : null}
      uploader={uploader}
      onOpenFolder={setFolderId}
      onSendFolder={sendFolder}
      onUp={() => setFolderId(folder?.parentId ?? null)}
      onOpenFile={id => setScreen({ name: 'file', id })}
      onUseFile={send}
      onSendMany={sendMany}
      onUseFileLink={file => onInsert(fileLink(file))}
      onAdd={() => setScreen({ name: 'add' })}
      onNewFolder={() => {
        const tooMany = limitError('fileFolders');
        if (tooMany) uploader.fail(tooMany);
        else setScreen({ name: 'name', kind: 'new-folder' });
      }}
      onFolderOptions={() => setScreen({ name: 'folder-options' })}
      onSearch={() => setScreen({ name: 'search' })}
      onReorderFolders={list => {
        withPositions(list).forEach(f => lockerSaveFolder(f));
        onChanged();
      }}
      onReorderFiles={list => {
        withPositions(list).forEach(f => lockerSaveFile(f));
        onChanged();
      }}
    />
    </View>
  );
}

// ── Lista da pasta ──────────────────────────────────────────────────────

function Browser({
  files,
  folderId,
  uploader,
  readOnly,
  lockerWeb,
  onOpenFolder,
  onSendFolder,
  onUp,
  onOpenFile,
  onUseFile,
  onSendMany,
  onUseFileLink,
  onAdd,
  onNewFolder,
  onFolderOptions,
  onSearch,
  onReorderFolders,
  onReorderFiles,
}: {
  files: FilesData;
  folderId: string | null;
  uploader: ReturnType<typeof useUploader>;
  readOnly: boolean;
  /** O plano inclui o Locker no computador (o botão de nuvem) */
  lockerWeb: boolean;
  onOpenFolder: (id: string) => void;
  /** Envia a pasta inteira como link (ícone de link ao lado dela). */
  onSendFolder: (folder: FileFolder) => void;
  onUp: () => void;
  onOpenFile: (id: string) => void;
  onUseFile: (file: SavedFile) => void;
  /** Envia os arquivos selecionados de uma vez. */
  onSendMany: (files: SavedFile[]) => void;
  onUseFileLink: (file: SavedFile) => void;
  onAdd: () => void;
  onNewFolder: () => void;
  onFolderOptions: () => void;
  onSearch: () => void;
  /** Segurou e arrastou: as pastas (ou os arquivos) deste nível na ordem nova. */
  onReorderFolders: (folders: FileFolder[]) => void;
  onReorderFiles: (files: SavedFile[]) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const folders = subfolders(files, folderId);
  // Dentro de uma pasta, o "voltar" do celular sobe uma pasta
  useKeyboardBack(onUp, folderId !== null);
  const items = filesIn(files, folderId);
  // Arrastar muda a ordem (o Locker da empresa é só para mandar: não muda)
  const scroll = useDragScroll();
  const folderDrag = useReorder({ items: folders, onReorder: onReorderFolders, scroll, disabled: readOnly });
  const fileDrag = useReorder({ items, onReorder: onReorderFiles, scroll, grid: true, disabled: readOnly });
  const path = folderPath(files, folderId);
  const current = path[path.length - 1];

  // Seleção de vários arquivos (null = fora da seleção). Trocar de pasta desfaz.
  const [selected, setSelected] = useState<string[] | null>(null);
  useEffect(() => setSelected(null), [folderId]);
  const selecting = selected !== null;
  // Arquivo apagado ou movido no meio da seleção: sai da lista
  const chosen = selected ? items.filter(f => selected.includes(f.id)) : [];
  const toggle = (id: string) =>
    setSelected(list => {
      const now = list ?? [];
      const next = now.includes(id) ? now.filter(x => x !== id) : [...now, id];
      return next.length ? next : null;
    });
  // Segurar (1 s) marca o arquivo e abre a seleção; segurar de novo só marca (nunca desmarca)
  const hold = (id: string) => {
    KeyboardBridge.hapticLongPress();
    setSelected(list => (list ? (list.includes(id) ? list : [...list, id]) : [id]));
  };
  // Com a seleção aberta, o "voltar" do celular só desfaz a seleção
  useKeyboardBack(() => setSelected(null), selecting);

  return (
    <View style={styles.flex} testID="files-tab">
      <View style={styles.bar}>
        {current ? (
          <Pressable testID="files-up" accessibilityRole="button" accessibilityLabel={t('Voltar')} hitSlop={8} style={styles.barBack} onPress={onUp}>
            <Icon name="voltar" size={20} color={colors.textMuted} />
            <View style={styles.flex}>
              {path.length > 1 && (
                <Text style={styles.barPath} numberOfLines={1}>
                  {path
                    .slice(0, -1)
                    .map(f => f.name)
                    .join(' › ')}
                </Text>
              )}
              <Text style={styles.barTitle} numberOfLines={1}>
                {current.name}
              </Text>
            </View>
          </Pressable>
        ) : (
          <Text style={[styles.barTitle, styles.barTitleRoot]}>{LOCKER_NAME}</Text>
        )}
        {current && !readOnly && <BarButton testID="files-folder-options" icon="editar" label={t('Editar pasta')} onPress={onFolderOptions} />}
        {/* Locker (planos pagos): abre o app KEYCON direto na aba Locker */}
        {lockerWeb ? (
          <BarButton
            testID="files-open-app"
            icon="nuvem"
            label={t('Abrir o Locker no app')}
            onPress={() => openLockerInApp().catch(() => uploader.fail(t('Não foi possível abrir o app KEYCON.')))}
          />
        ) : null}
        {readOnly ? null : (
          <BarButton testID="files-new-folder" icon="novaPasta" label={current ? t('Nova subpasta') : t('Nova pasta')} onPress={onNewFolder} />
        )}
        {readOnly ? null : (
          <BarButton testID="files-add" icon="adicionar" label={t('Novo arquivo')} primary showLabel onPress={onAdd} disabled={!!uploader.uploading} />
        )}
      </View>
      {selecting ? (
        <View style={styles.selectBar} testID="files-select-bar">
          <Pressable
            testID="files-select-cancel"
            accessibilityRole="button"
            accessibilityLabel={t('Cancelar seleção')}
            hitSlop={8}
            onPress={() => setSelected(null)}
            style={({ pressed }) => [styles.selectClose, pressed && styles.pressed]}>
            <Icon name="fechar" size={16} color={colors.text} />
          </Pressable>
          <Text style={styles.selectCount} numberOfLines={1}>
            {chosen.length === 1 ? t('1 selecionado') : t('{n} selecionados', { n: chosen.length })}
          </Text>
          {chosen.length < items.length ? (
            <Pressable
              testID="files-select-all"
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => setSelected(items.map(f => f.id))}
              style={({ pressed }) => [styles.selectAll, pressed && styles.pressed]}>
              <Text style={styles.selectAllText}>{t('Todos')}</Text>
            </Pressable>
          ) : null}
          <UseButton
            testID="files-select-send"
            label={t('Enviar ({n})', { n: chosen.length })}
            onPress={() => {
              const list = chosen;
              setSelected(null);
              onSendMany(list);
            }}
          />
        </View>
      ) : (
        <SearchLauncher testID="files-search-open" placeholder={t('Buscar pastas e arquivos')} onPress={onSearch} />
      )}

      {(uploader.uploading || uploader.error) && (
        <View style={styles.status}>
          <UploadStatus uploading={uploader.uploading} error={uploader.error} onCancel={uploader.cancel} />
        </View>
      )}

      <View ref={scroll.boxRef} collapsable={false} style={styles.flex}>
      <ScrollView {...(scroll.props as object)} contentContainerStyle={styles.list} keyboardShouldPersistTaps="always">
        {folders.length > 0 && (
          <ReorderArea reorder={folderDrag}>
            {folderDrag.items.map(f => (
              <ReorderItem key={f.id} id={f.id}>
                <ItemCard
                  {...liftProps(folderDrag, f.id)}
                  testID={`ffolder-${f.id}`}
                  title={f.name}
                  meta={folderSummary(files, f.id)}
                  icon="pasta"
                  onPress={() => onOpenFolder(f.id)}
                  trailing={<FolderLinkButton folder={f} onPress={() => onSendFolder(f)} />}
                />
              </ReorderItem>
            ))}
          </ReorderArea>
        )}

        {items.length > 1 && !selecting ? (
          <Text style={styles.selectHint}>
            {readOnly ? t('Segure um arquivo para escolher vários e enviar juntos.') : t('Segure e arraste para mudar a ordem. Segure parado para escolher vários.')}
          </Text>
        ) : null}
        {items.length > 0 && (
          <ReorderArea reorder={fileDrag} style={styles.grid}>
            {fileDrag.items.map(file => (
              <ReorderItem key={file.id} id={file.id}>
                <Thumb
                  file={file}
                  selecting={selecting}
                  selected={!!selected?.includes(file.id)}
                  onPress={() => (selecting ? toggle(file.id) : onOpenFile(file.id))}
                  onSelect={() => hold(file.id)}
                  lift={
                    selecting || readOnly
                      ? undefined
                      : liftProps(fileDrag, file.id, { ms: HOLD_TO_SELECT_MS - HOLD_TO_LIFT_MS, run: () => hold(file.id) })
                  }
                  onUse={() => onUseFile(file)}
                  onUseLink={() => onUseFileLink(file)}
                />
              </ReorderItem>
            ))}
          </ReorderArea>
        )}

        {folders.length === 0 && items.length === 0 && (
          <Text style={styles.empty}>
            {current
              ? t('Pasta vazia. Toque em + para adicionar fotos e vídeos, ou crie uma subpasta.')
              : t('Organize aqui as fotos e vídeos que você usa no dia a dia. Crie uma pasta ou toque em + para adicionar.')}
          </Text>
        )}
      </ScrollView>
      </View>
    </View>
  );
}

/** Ícone de link ao lado da pasta: envia a pasta inteira como link na conversa. */
function FolderLinkButton({ folder, onPress }: { folder: FileFolder; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      testID={`send-ffolder-${folder.id}`}
      accessibilityRole="button"
      accessibilityLabel={t('Enviar a pasta {folder} como link', { folder: folder.name })}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.folderLink, pressed && styles.pressed]}>
      <Icon name="link" size={15} color={colors.primaryText} />
      <Text style={styles.folderLinkText}>{t('Enviar')}</Text>
    </Pressable>
  );
}

/**
 * A pasta ainda não tem o link liberado: explica e, para quem é dono, libera e envia
 * num toque ("só com o link"). Plano sem link de pasta (grátis e Basic): avisa que é do
 * Plus e do Pro.
 */
function FolderLinkNotice({
  folder,
  allowed,
  canChange,
  onBack,
  onMakePublic,
  onOpenApp,
}: {
  folder: FileFolder;
  allowed: boolean;
  canChange: boolean;
  onBack: () => void;
  onMakePublic: () => void;
  onOpenApp: () => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.flex}>
      <Header title={t('Enviar pasta')} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.noticeBody} keyboardShouldPersistTaps="always">
        <Text style={styles.noticeTitle}>{folder.name}</Text>
        {!allowed ? (
          <>
            <Text style={styles.noticeText}>
              {t('Enviar a pasta inteira como link é dos planos Plus e Pro. Abra o app KEYCON para ver os planos.')}
            </Text>
            <ActionButton testID="folder-link-plans" icon="info" label={t('Abrir o app')} onPress={onOpenApp} />
          </>
        ) : canChange ? (
          <>
            <Text style={styles.noticeText}>
              {t('Esta pasta é privada. Para enviar, libere o link da pasta: quem receber o link poderá ver e baixar os arquivos dela.')}
            </Text>
            <ActionButton testID="folder-link-public" icon="link" label={t('Liberar link e enviar')} onPress={onMakePublic} />
          </>
        ) : (
          <Text style={styles.noticeText}>
            {t('Esta pasta da empresa é privada. Peça para a empresa liberar o link dela no Locker para você enviar.')}
          </Text>
        )}
      </ScrollView>
    </View>
  );
}

/**
 * Miniatura: a foto em si; vídeo = ícone e duração. Embaixo, "Usar" envia direto.
 * Segurar entra na seleção (vários de uma vez); selecionada, ganha o contorno e o check.
 */
/** Quanto tempo segurar um arquivo para começar a escolher vários. */
const HOLD_TO_SELECT_MS = 1000;

function Thumb({
  file,
  selecting,
  selected,
  onPress,
  onSelect,
  lift,
  onUse,
  onUseLink,
}: {
  file: SavedFile;
  selecting: boolean;
  selected: boolean;
  onPress: () => void;
  onSelect: () => void;
  /** Segurar levanta para arrastar (parado, entra na seleção). */
  lift?: LiftProps;
  onUse: () => void;
  onUseLink: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.thumbCell}>
      <Pressable
        testID={`file-${file.id}`}
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityLabel={file.title}
        accessibilityState={selecting ? { checked: selected } : undefined}
        accessibilityHint={selecting ? undefined : t('Segure para escolher vários ou arraste para mudar a ordem')}
        onPress={onPress}
        // Sempre presente: se sumisse no meio do toque (ao entrar na seleção), o soltar do
        // dedo virava um toque e desmarcava o arquivo que acabou de ser marcado
        onLongPress={lift?.onLongPress ?? onSelect}
        onPressOut={lift?.onPressOut}
        delayLongPress={lift?.delayLongPress ?? HOLD_TO_SELECT_MS}
        style={({ pressed }) => [styles.thumb, pressed && styles.pressed]}>
        {file.type === 'image' ? (
          <FitImage uri={file.url} style={styles.thumbImage} />
        ) : file.type === 'video' ? (
          <VideoCover file={file} style={styles.thumbImage} iconSize={24} playSize={24} />
        ) : (
          <View style={styles.thumbVideo}>
            <Icon name={fileIcon(file.type)} size={24} color={colors.textSecondary} />
            {file.duration ? <Text style={styles.thumbDuration}>{file.duration}</Text> : null}
          </View>
        )}
        <Text style={styles.thumbTitle} numberOfLines={1}>
          {file.title}
        </Text>
        {selecting ? (
          <View pointerEvents="none" style={[styles.thumbSelectRing, selected && styles.thumbSelectRingOn]}>
            <View style={[styles.thumbCheck, selected && styles.thumbCheckOn]}>
              {selected ? <Icon name="check" size={13} color="#FFFFFF" strokeWidth={2.6} /> : null}
            </View>
          </View>
        ) : null}
      </Pressable>
      {selecting ? null : <UseButton testID={`use-file-${file.id}`} compact onPress={onUse} onLongPress={onUseLink} />}
    </View>
  );
}

// ── Adicionar ───────────────────────────────────────────────────────────

function AddSheet({ inFolder, onPick, onCancel }: { inFolder?: string; onPick: (s: KeyboardPickSource) => void; onCancel: () => void }) {
  const styles = useStyles();
  // Câmera: escolhe na hora entre foto e vídeo (o Android não tem uma câmera "para os dois")
  const [camera, setCamera] = useState(false);
  const options: Array<{ key: string; icon: IconName; label: string; onPress: () => void }> = camera
    ? [
        { key: 'camera-photo', icon: 'foto', label: t('Tirar foto'), onPress: () => onPick('camera-photo') },
        { key: 'camera-video', icon: 'video', label: t('Gravar vídeo'), onPress: () => onPick('camera-video') },
        { key: 'camera-back', icon: 'voltar', label: t('Voltar'), onPress: () => setCamera(false) },
      ]
    : [
        { key: 'gallery', icon: 'galeria', label: t('Galeria'), onPress: () => onPick('gallery') },
        { key: 'camera', icon: 'foto', label: t('Câmera'), onPress: () => setCamera(true) },
        // Qualquer tipo de arquivo: do celular, do Google Drive e de outros apps de arquivos
        { key: 'document', icon: 'arquivos', label: t('Arquivos'), onPress: () => onPick('document') },
      ];
  return (
    <View style={styles.flex}>
      <Header title={inFolder ? t('Adicionar em {folder}', { folder: inFolder }) : t('Adicionar arquivo')} onBack={onCancel} />
      <View style={styles.sheet}>
        {!KeyboardBridge.canPickMedia ? (
          <AppOnlyNote
            testID="files-app-only"
            text={t('No iPhone, a Apple não deixa o teclado abrir a galeria nem a câmera. Adicione fotos e vídeos pelo app KEYCON: eles aparecem aqui na hora.')}
            actionLabel={KeyboardBridge.canOpenApp ? t('Adicionar no app') : undefined}
            onAction={() => {
              openLockerInApp().catch(() => {});
            }}
          />
        ) : (
        <>
        <View style={styles.sources}>
          {options.map(o => (
            <Pressable
              key={o.key}
              testID={`files-source-${o.key}`}
              accessibilityRole="button"
              style={({ pressed }) => [styles.source, pressed && styles.pressed]}
              onPress={o.onPress}>
              <Icon name={o.icon} size={26} />
              <Text style={styles.sourceText} numberOfLines={2}>
                {o.label}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.hint}>
          {DEMO_MODE
            ? t('A galeria abre por cima da conversa. Nesta demonstração, o arquivo fica guardado só neste navegador (não vai para a nuvem).')
            : t('A galeria abre por cima da conversa. O arquivo vai para a nuvem e aparece também no app.')}
        </Text>
        </>
        )}
      </View>
    </View>
  );
}

// ── Arquivo aberto ──────────────────────────────────────────────────────

function FileDetail({
  file,
  readOnly,
  onBack,
  onSend,
  onSendLink,
  onSendAsFile,
  onRename,
  onMove,
  onReplace,
  onDelete,
}: {
  file: SavedFile;
  readOnly: boolean;
  onBack: () => void;
  onSend: () => void;
  onSendLink: () => void;
  /** Foto ou vídeo como arquivo (documento), sem perder qualidade. */
  onSendAsFile?: () => void;
  onRename: () => void;
  onMove: () => void;
  /** Trocar por uma nova versão (só onde o teclado escolhe arquivos: Android). */
  onReplace?: () => void;
  onDelete: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [confirming, setConfirming] = useState(false);
  return (
    <View style={styles.flex}>
      <Header title={file.title} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.detail} keyboardShouldPersistTaps="always">
        <View style={styles.previewRow}>
          {file.type === 'image' ? (
            <FitImage uri={file.url} style={styles.preview} />
          ) : file.type === 'video' ? (
            <VideoCover file={file} style={styles.preview} iconSize={32} playSize={40} />
          ) : (
            <View style={[styles.preview, styles.thumbVideo]}>
              <Icon name={fileIcon(file.type)} size={32} color={colors.textSecondary} />
              {file.duration ? <Text style={styles.thumbDuration}>{file.duration}</Text> : null}
            </View>
          )}
          <View style={styles.previewActions}>
            <Pressable
              testID="file-send"
              accessibilityRole="button"
              accessibilityHint={t('Segure para enviar só o link')}
              style={({ pressed }) => [styles.sendBtn, pressed && styles.pressed]}
              onPress={onSend}
              onLongPress={onSendLink}>
              <CoralSheen radius={radius.sm} />
              <Icon name="compartilhar" size={18} color={colors.onPrimary} />
              <Text style={styles.sendText}>{file.type === 'image' ? t('Enviar foto') : file.type === 'video' ? t('Enviar vídeo') : t('Enviar arquivo')}</Text>
            </Pressable>
            {onSendAsFile ? (
              <Pressable
                testID="file-send-as-file"
                accessibilityRole="button"
                style={({ pressed }) => [styles.sendFileBtn, pressed && styles.pressed]}
                onPress={onSendAsFile}>
                <Icon name="arquivos" size={16} color={colors.text} />
                <Text style={styles.sendFileText}>{t('Enviar como arquivo')}</Text>
              </Pressable>
            ) : null}
            <Text style={styles.hint}>{t('Segure para enviar só o link.')}</Text>
          </View>
        </View>

        {readOnly ? null : confirming ? (
          <ConfirmDelete
            testID="file-delete-confirm"
            message={t('Mover este arquivo para a lixeira? Dá para restaurar pela Lixeira do Locker.')}
            onCancel={() => setConfirming(false)}
            onConfirm={onDelete}
          />
        ) : (
          <View style={styles.row}>
            <ActionButton testID="file-rename" icon="editar" label={t('Renomear')} onPress={onRename} />
            <ActionButton testID="file-move" icon="mover" label={t('Mover')} onPress={onMove} />
            {onReplace ? <ActionButton testID="file-replace" icon="galeria" label={t('Trocar')} onPress={onReplace} /> : null}
            <ActionButton testID="file-delete" icon="lixeira" label={t('Excluir')} onPress={() => setConfirming(true)} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

// ── Pasta: renomear, mover, excluir ─────────────────────────────────────

function FolderOptions({
  name,
  summary,
  onBack,
  onRename,
  onMove,
  onDelete,
}: {
  name: string;
  summary: string;
  onBack: () => void;
  onRename: () => void;
  onMove: () => void;
  onDelete: () => void;
}) {
  const styles = useStyles();
  const [confirming, setConfirming] = useState(false);
  return (
    <View style={styles.flex}>
      <Header title={name} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.detail} keyboardShouldPersistTaps="always">
        <Text style={styles.hint}>{summary}</Text>
        {confirming ? (
          <ConfirmDelete
            testID="folder-delete-confirm"
            message={t('Mover a pasta para a lixeira, com tudo o que tem dentro? Dá para restaurar pela Lixeira do Locker.')}
            onCancel={() => setConfirming(false)}
            onConfirm={onDelete}
          />
        ) : (
          <View style={styles.row}>
            <ActionButton testID="folder-rename" icon="editar" label={t('Renomear')} onPress={onRename} />
            <ActionButton testID="folder-move" icon="mover" label={t('Mover')} onPress={onMove} />
            <ActionButton testID="folder-delete" icon="lixeira" label={t('Excluir')} onPress={() => setConfirming(true)} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function MoveList({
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
    <View style={styles.flex}>
      <Header title={title} onBack={onCancel} />
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="always">
        {targets.map(target => {
          const here = target.id === current;
          return (
            <Pressable
              key={target.id ?? 'root'}
              testID={`move-to-${target.id ?? 'root'}`}
              accessibilityRole="button"
              accessibilityState={{ selected: here }}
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
      </ScrollView>
    </View>
  );
}

// ── Nome (pasta nova, renomear) ─────────────────────────────────────────

function NameForm({
  title,
  label,
  initial,
  onCancel,
  onSave,
}: {
  title: string;
  label: string;
  initial: string;
  onCancel: () => void;
  onSave: (name: string) => void;
}) {
  const styles = useStyles();
  const [fields] = useState<FormFieldSpec[]>(() => [{ key: 'name', label, placeholder: 'Toque e digite' }]);
  const form = useKeyboardForm(fields, { name: initial });
  const name = (form.values.name ?? '').trim();
  return (
    <View style={styles.flex}>
      <Header title={title} onBack={onCancel} actionLabel={t('Salvar')} onAction={() => name && onSave(name)} disabled={!name} />
      <View style={styles.form}>
        <KeyboardFormField spec={fields[0]} value={form.values.name ?? ''} active onPress={() => form.setActive('name')} {...form.caretProps('name')} />
      </View>
      <View style={styles.flex} />
      <KeyboardFormKeys sink={form.sink} activeKey={form.active} />
    </View>
  );
}

const THUMB = 76;

const useStyles = makeStyles(colors => ({
  folderLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    minHeight: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
  },
  folderLinkText: { fontSize: 12, fontWeight: '600', color: colors.primaryText },
  noticeBody: { padding: spacing.md, gap: spacing.md },
  noticeTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  noticeText: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  planNotice: {
    color: colors.text,
    backgroundColor: colors.primarySoft,
    fontSize: 12,
    lineHeight: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    marginHorizontal: spacing.sm,
    marginBottom: 4,
    borderRadius: radius.sm,
  },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: touchTarget,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.bg,
  },
  barBack: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  barPath: { fontSize: 11, color: colors.textMuted },
  barTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  barTitleRoot: { flex: 1, paddingLeft: spacing.xs },
  status: { paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  list: { padding: spacing.sm },
  empty: { color: colors.textMuted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: spacing.lg, paddingHorizontal: spacing.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  thumbCell: { width: THUMB, gap: 4 },
  thumb: { width: THUMB, gap: 3 },
  /** Seleção: contorno sobre a miniatura e o círculo do check no canto. */
  thumbSelectRing: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: THUMB,
    height: THUMB,
    borderRadius: radius.sm,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: 'rgba(0, 0, 0, 0.12)',
  },
  thumbSelectRingOn: { borderColor: colors.primary, backgroundColor: 'rgba(233, 104, 78, 0.18)' },
  thumbCheck: {
    position: 'absolute',
    right: 5,
    top: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbCheckOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  selectBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    marginHorizontal: spacing.sm,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  selectClose: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  selectCount: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
  selectAll: { paddingHorizontal: spacing.sm, paddingVertical: 6 },
  selectAllText: { fontSize: 13, fontWeight: '600', color: colors.primaryText },
  selectHint: { fontSize: 12, color: colors.textMuted, marginBottom: spacing.xs },
  thumbImage: { width: THUMB, height: THUMB, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  thumbVideo: {
    width: THUMB,
    height: THUMB,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  thumbDuration: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
  thumbTitle: { fontSize: 11, color: colors.textSecondary },
  sheet: { padding: spacing.md, gap: spacing.md },
  sources: { flexDirection: 'row', gap: spacing.sm },
  source: {
    flex: 1,
    minHeight: 76,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...glassBorder(colors),
  },
  sourceText: { fontSize: 13, fontWeight: '600', color: colors.text, textAlign: 'center' },
  hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  detail: { padding: spacing.sm, gap: spacing.sm },
  previewRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  preview: { width: 112, height: 112, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  previewActions: { flex: 1, gap: spacing.xs },
  sendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: touchTarget,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
    ...coralGlass(colors, { pill: false }),
  },
  sendText: { ...onCoralText, color: colors.onPrimary, fontSize: 15, fontWeight: '600' },
  sendFileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: touchTarget - 6,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  sendFileText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', gap: spacing.sm },
  moveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    ...glassBorder(colors),
  },
  moveRowHere: { backgroundColor: colors.primarySoft },
  moveText: { flex: 1, fontSize: 14, color: colors.text },
  moveTextHere: { color: colors.primaryText, fontWeight: '600' },
  moveHere: { fontSize: 12, color: colors.primaryText },
  form: { padding: spacing.sm },
}));
