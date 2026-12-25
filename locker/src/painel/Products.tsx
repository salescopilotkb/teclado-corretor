/**
 * Produtos no computador: categorias ao lado, fotos em grade e o cadastro numa janela só.
 * Soltar fotos do computador já abre o cadastro (várias: uma depois da outra). As regras de
 * salvar, os limites do plano e o envio da foto são os mesmos do app (src/catalog).
 */
import React, { useMemo, useRef, useState } from 'react';
import { deleteFolder, deleteProduct, draftFromProduct, emptyDraft, saveFolder, saveProductDraft } from '../../../src/catalog/catalog';
import type { ProductDraft } from '../../../src/catalog/catalog';
import { useUploader } from '../../../src/app/components/MediaUpload';
import { t } from '../../../src/i18n';
import { currentMarketInfo, formatMoney, moneyFromDigits } from '../../../src/i18n/markets';
import { limitError, openPlans } from '../../../src/plans/plan';
import { getSegment } from '../../../src/segments/segments';
import { deleteUploadedMedia } from '../../../src/services/mediaUpload';
import { Repo } from '../../../src/storage/storage';
import type { Product, ProductFolder } from '../../../src/types';
import { formatPrice } from '../../../src/utils/formatters';
import { Icon } from '../icons';
import { ask } from './Dialogs';
import { pickImageFile, toMedia } from './MediaPicker';

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const images = (dt: DataTransfer) => Array.from(dt.files).filter(f => f.type.startsWith('image/'));
const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes('Files');

/** Área que recebe fotos: acende enquanto a pessoa segura o arquivo por cima. */
function usePhotoDrop(onPhotos: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  return {
    over,
    handlers: {
      onDragEnter: (e: React.DragEvent) => {
        if (!hasFiles(e)) return;
        depth.current++;
        setOver(true);
      },
      onDragOver: (e: React.DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy' as const;
      },
      onDragLeave: () => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setOver(false);
      },
      onDrop: (e: React.DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        depth.current = 0;
        setOver(false);
        const files = images(e.dataTransfer);
        if (files.length) onPhotos(files);
        else ask(t('Atenção'), t('Solte uma foto (JPG, PNG ou WEBP).'));
      },
    },
  };
}

const askPlans = (message: string) =>
  ask(t('Limite do plano'), message, [
    { text: t('Agora não'), style: 'cancel' },
    { text: t('Ver planos'), onPress: openPlans },
  ]);

type Editing = { draft: ProductDraft; photos: File[]; total: number };

export function Products({ startNew }: { startNew?: boolean }) {
  const segment = getSegment(Repo.getSegment());
  const { item, items, catalog } = segment.terms;
  const [folders, setFolders] = useState<ProductFolder[]>(() => Repo.getCatalog());
  const own = folders.filter(f => !f.fromCompany);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Editing | null>(() =>
    startNew && !limitError('products') ? { draft: emptyDraft(own[0]?.id ?? ''), photos: [], total: 0 } : null,
  );
  const [naming, setNaming] = useState<{ id: string | null; name: string; description: string } | null>(null);
  const reload = () => setFolders(Repo.getCatalog());

  const folder = folders.find(f => f.id === folderId);
  const shown = useMemo(() => {
    const words = fold(query.trim());
    return folders
      .filter(f => words || !folder || f.id === folder.id)
      .flatMap(f => f.products.map(product => ({ product, folder: f })))
      .filter(x => !words || fold(`${x.product.title} ${x.product.shortDescription} ${x.folder.name}`).includes(words));
  }, [folders, folder, query]);
  const total = folders.reduce((n, f) => n + f.products.length, 0);

  const create = (photos: File[] = []) => {
    const blocked = limitError('products');
    if (blocked) return askPlans(blocked);
    const into = folder && !folder.fromCompany ? folder.id : own[0]?.id ?? '';
    setEditing({ draft: emptyDraft(into), photos, total: photos.length });
  };
  const createFolder = () => {
    const blocked = limitError('productFolders');
    if (blocked) return askPlans(blocked);
    setNaming({ id: null, name: '', description: '' });
  };
  const removeFolder = (f: ProductFolder) =>
    ask(
      t('Excluir pasta'),
      f.products.length
        ? t('A pasta "{name}" e tudo o que está nela serão excluídos ({n} {items}). Deseja continuar?', { name: f.name, n: f.products.length, items: f.products.length === 1 ? item : items })
        : t('Deseja excluir "{title}"?', { title: f.name }),
      [
        { text: t('Cancelar'), style: 'cancel' },
        {
          text: t('Excluir'),
          style: 'destructive',
          onPress: () => {
            deleteFolder(f);
            setFolderId(null);
            reload();
          },
        },
      ],
    );

  const drop = usePhotoDrop(create);

  return (
    <div className={`produtos ${drop.over && !editing ? 'dropping' : ''}`} {...(editing ? {} : drop.handlers)}>
      <header className="produtos-top">
        <h1>{catalog}</h1>
        <label className="search">
          <Icon name="search" />
          <input type="search" value={query} placeholder={t('Buscar')} aria-label={t('Buscar')} onChange={e => setQuery(e.target.value)} />
        </label>
        <button className="btn primary big" onClick={() => create()}>
          <Icon name="plus" size={20} />
          {t('Novo {item}', { item })}
        </button>
      </header>

      <div className="produtos-body">
        <nav className="produtos-folders" aria-label={t('Pastas')}>
          <button className={!folder ? 'on' : ''} aria-current={!folder || undefined} onClick={() => setFolderId(null)}>
            <span>{t('Todos')}</span>
            <small>{total}</small>
          </button>
          {folders.map(f => (
            <button key={f.id} className={folder?.id === f.id ? 'on' : ''} aria-current={folder?.id === f.id || undefined} onClick={() => setFolderId(f.id)}>
              <span title={f.name}>{f.name}</span>
              {f.fromCompany ? <Icon name="team" size={16} /> : null}
              <small>{f.products.length}</small>
            </button>
          ))}
          <button className="new" onClick={createFolder}>
            <Icon name="plus" size={18} />
            <span>{t('Nova pasta')}</span>
          </button>
        </nav>

        <main className="produtos-list">
          {folder && !query.trim() ? (
            <div className="produtos-folder">
              <div>
                <h2>{folder.name}</h2>
                {folder.fromCompany ? (
                  <p className="muted">{t('Da empresa: só a empresa muda ou exclui.')}</p>
                ) : folder.description ? (
                  <p className="muted">{folder.description}</p>
                ) : null}
              </div>
              {folder.fromCompany ? null : (
                <div>
                  <button className="btn ghost" onClick={() => setNaming({ id: folder.id, name: folder.name, description: folder.description ?? '' })}>
                    {t('Editar pasta')}
                  </button>
                  <button className="btn ghost" onClick={() => removeFolder(folder)}>
                    {t('Excluir pasta')}
                  </button>
                </div>
              )}
            </div>
          ) : null}
          {shown.length ? (
            <div className="produtos-grid">
              {shown.map(({ product: p, folder: f }) => (
                <button
                  key={`${f.id}-${p.id}`}
                  className="produto"
                  onClick={() => (f.fromCompany ? ask(p.title, [formatPrice(p, segment), p.shortDescription, t('Da empresa: só a empresa muda ou exclui.')].filter(Boolean).join('\n\n')) : setEditing({ draft: draftFromProduct(p, f.id), photos: [], total: 0 }))}>
                  <span className="produto-foto">
                    {p.photos[0]?.url ? <img src={p.photos[0].url} alt="" loading="lazy" draggable={false} /> : <Icon name="image" size={30} />}
                  </span>
                  <b>{p.title}</b>
                  <span className="produto-linha">
                    <span>{formatPrice(p, segment)}</span>
                    <small className="muted">{f.name}</small>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="produtos-vazio">
              <Icon name={query.trim() ? 'search' : 'image'} size={36} />
              <h2>{query.trim() ? t('Nada encontrado') : t('Nenhum {item} por aqui', { item })}</h2>
              {query.trim() ? null : <p className="muted">{t('Arraste fotos do computador para cá e preencha nome e preço.')}</p>}
              {query.trim() ? null : (
                <button className="btn primary" onClick={() => create()}>
                  {t('Novo {item}', { item })}
                </button>
              )}
            </div>
          )}
        </main>
      </div>

      {drop.over && !editing ? (
        <div className="drop-hint" role="status">
          <Icon name="image" size={18} />
          {t('Solte para cadastrar com esta foto')}
        </div>
      ) : null}

      {editing ? (
        <ProductForm
          key={`${editing.draft.id ?? 'novo'}-${editing.photos.length}`}
          start={editing.draft}
          photos={editing.photos}
          total={editing.total}
          folders={own}
          onReload={reload}
          onClose={() => setEditing(null)}
          onNext={into => {
            const rest = editing.photos.slice(1);
            // Várias fotos soltas: o próximo cadastro abre com a próxima foto
            const blocked = rest.length ? limitError('products') : null;
            if (blocked) askPlans(blocked);
            setEditing(rest.length && !blocked ? { draft: emptyDraft(into), photos: rest, total: editing.total } : null);
          }}
        />
      ) : null}
      {naming ? (
        <FolderForm
          start={naming}
          onClose={() => setNaming(null)}
          onSaved={id => {
            setNaming(null);
            setFolderId(id);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}

function ProductForm({
  start,
  photos,
  total,
  folders,
  onClose,
  onNext,
  onReload,
}: {
  start: ProductDraft;
  /** Fotos soltas: a primeira é deste cadastro; as outras, dos próximos. */
  photos: File[];
  total: number;
  folders: ProductFolder[];
  onClose: () => void;
  onNext: (folderId: string) => void;
  onReload: () => void;
}) {
  const segment = getSegment(Repo.getSegment());
  const { item } = segment.terms;
  const market = currentMarketInfo();
  const [draft, setDraft] = useState(start);
  const [newCategory, setNewCategory] = useState(!folders.length);
  const [error, setError] = useState('');
  const uploader = useUploader();
  const set = (changes: Partial<ProductDraft>) => setDraft(d => ({ ...d, ...changes }));
  const changed = JSON.stringify(draft) !== JSON.stringify(start) || !!uploader.uploading;
  /** Foto enviada agora e ainda não salva: sai da nuvem se for trocada ou se a pessoa desistir. */
  const unsaved = useRef<string | undefined>(undefined);

  const sendPhoto = (pick: () => ReturnType<typeof pickImageFile>) =>
    uploader.run(pick, up => {
      if (unsaved.current) deleteUploadedMedia(unsaved.current);
      unsaved.current = up.storagePath;
      set({ imageUrl: up.url, imageStoragePath: up.storagePath });
    });
  // Veio com a foto solta na grade: já começa a enviar
  const started = useRef(false);
  React.useEffect(() => {
    if (started.current || !photos[0]) return;
    started.current = true;
    sendPhoto(async () => toMedia(photos[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const drop = usePhotoDrop(files => sendPhoto(async () => toMedia(files[0])));

  const leave = () => {
    uploader.cancel();
    if (unsaved.current) deleteUploadedMedia(unsaved.current);
    onClose();
  };
  const close = () => {
    if (!changed) return leave();
    ask(t('Sair sem salvar?'), t('O que você preencheu neste cadastro será perdido.'), [
      { text: t('Continuar editando'), style: 'cancel' },
      { text: t('Sair sem salvar'), style: 'destructive', onPress: leave },
    ]);
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploader.uploading) return;
    const result = saveProductDraft(draft, segment, newCategory);
    if (!result.ok) return setError(result.error);
    unsaved.current = undefined;
    onReload();
    onNext(result.folderId);
    ask(t('Sucesso'), result.created ? t('Produto criado e sincronizado com o teclado!') : t('Produto atualizado com sucesso!'));
  };
  const remove = () => {
    const from = folders.find(f => f.products.some(p => p.id === draft.id));
    const product = from?.products.find(p => p.id === draft.id) as Product | undefined;
    if (!from || !product) return;
    ask(t('Excluir {item}', { item }), t('Deseja excluir "{title}"?', { title: product.title }), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Excluir'),
        style: 'destructive',
        onPress: () => {
          deleteProduct(from.id, product);
          onReload();
          leave();
        },
      },
    ]);
  };

  const money = draft.price ? formatMoney(moneyFromDigits(draft.price, market), market) : '';
  const which = total > 1 ? total - photos.length + 1 : 0;

  return (
    <div
      className="dialog-layer"
      onMouseDown={e => e.target === e.currentTarget && close()}
      onKeyDown={e => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        close();
      }}>
      <form className="dialog produto-form" role="dialog" aria-modal="true" aria-labelledby="produto-titulo" onSubmit={save}>
        <header>
          <h2 id="produto-titulo">
            {draft.id ? t('Editar {item}', { item }) : t('Novo {item}', { item })}
            {which ? <small className="muted"> {t('foto {n} de {total}', { n: which, total })}</small> : null}
          </h2>
          <button type="button" className="icon-btn" aria-label={t('Fechar')} onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        <div className="produto-form-body">
          <div className={`produto-solta ${drop.over ? 'over' : ''} ${draft.imageUrl ? 'has' : ''}`} {...drop.handlers}>
            {draft.imageUrl ? (
              <img src={draft.imageUrl} alt={t('Imagem do produto')} draggable={false} />
            ) : (
              <div className="produto-convite">
                <Icon name="image" size={34} />
                <b>{t('Arraste a foto para cá')}</b>
                <span className="muted">{t('do computador ou da pasta do Google Drive')}</span>
              </div>
            )}
            {uploader.uploading ? (
              <div className="produto-enviando" role="status">
                <span>{t('Enviando {name}', { name: uploader.uploading.name })}</span>
                <progress max={1} value={uploader.uploading.progress} />
              </div>
            ) : (
              <div className="produto-foto-btns">
                <button type="button" className="btn" onClick={() => sendPhoto(pickImageFile)}>
                  {draft.imageUrl ? t('Trocar foto') : t('Escolher do computador')}
                </button>
                {draft.imageUrl ? (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      if (unsaved.current) deleteUploadedMedia(unsaved.current);
                      unsaved.current = undefined;
                      set({ imageUrl: '', imageStoragePath: undefined });
                    }}>
                    {t('Remover')}
                  </button>
                ) : null}
              </div>
            )}
            {uploader.error ? (
              <p className="error" role="alert">
                {uploader.error}
              </p>
            ) : null}
          </div>

          <div className="produto-campos">
            <label>
              {t('Nome do {item}', { item })}
              <input autoFocus value={draft.title} placeholder={segment.examples.itemTitle} onChange={e => set({ title: e.target.value })} />
            </label>
            <div className="produto-dupla">
              <label>
                {segment.price.label} ({market.symbol}){segment.price.optional ? t(' — opcional') : ''}
                <input
                  inputMode="numeric"
                  value={money}
                  placeholder={formatMoney(0, market)}
                  onChange={e => {
                    // A pessoa digita só os números e o valor se monta (18990 → 189,90), como no app
                    let next = e.target.value.replace(/\D/g, '').replace(/^0+/, '');
                    if (e.target.value.length < money.length && next === draft.price) next = draft.price.slice(0, -1);
                    set({ price: next.slice(0, 13) });
                  }}
                />
              </label>
              <label>
                {t('Categoria')}
                {newCategory ? (
                  <input value={draft.newCategoryName} placeholder={segment.examples.folderName} onChange={e => set({ newCategoryName: e.target.value })} />
                ) : (
                  <select value={draft.folderId} onChange={e => (e.target.value === '+' ? setNewCategory(true) : set({ folderId: e.target.value }))}>
                    {folders.map(f => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                    <option value="+">{t('Nova categoria')}…</option>
                  </select>
                )}
              </label>
            </div>
            <label>
              {t('Descrição')}
              <textarea rows={5} value={draft.desc} placeholder={segment.examples.itemDescription} onChange={e => set({ desc: e.target.value })} />
            </label>
            <label>
              {t('Link (opcional)')}
              <input type="text" inputMode="url" autoCapitalize="none" spellCheck={false} value={draft.link} placeholder="https://" onChange={e => set({ link: e.target.value })} />
            </label>
            {draft.link.trim() ? (
              <label>
                {t('Texto acima do link (opcional)')}
                <input maxLength={80} value={draft.linkLabel ?? ''} placeholder={t('Ex.: Veja todas as fotos')} onChange={e => set({ linkLabel: e.target.value })} />
              </label>
            ) : null}
          </div>
        </div>
        <footer>
          {draft.id ? (
            <button type="button" className="btn ghost produto-excluir" onClick={remove}>
              {t('Excluir')}
            </button>
          ) : null}
          <p className="error" role="alert">
            {error}
          </p>
          <button type="button" className="btn ghost" onClick={close}>
            {t('Cancelar')}
          </button>
          <button className="btn primary" disabled={!!uploader.uploading}>
            {draft.id ? t('Salvar alterações') : photos.length > 1 ? t('Salvar e ir para a próxima') : t('Salvar produto')}
          </button>
        </footer>
      </form>
    </div>
  );
}

function FolderForm({ start, onClose, onSaved }: { start: { id: string | null; name: string; description: string }; onClose: () => void; onSaved: (id: string) => void }) {
  const segment = getSegment(Repo.getSegment());
  const [name, setName] = useState(start.name);
  const [description, setDescription] = useState(start.description);
  const [error, setError] = useState('');
  return (
    <div
      className="dialog-layer"
      onMouseDown={e => e.target === e.currentTarget && onClose()}
      onKeyDown={e => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}>
      <form
        className="dialog produto-campos"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pasta-titulo"
        onSubmit={e => {
          e.preventDefault();
          const result = saveFolder(start.id, name, description);
          if (result.ok) onSaved(result.id);
          else setError(result.error);
        }}>
        <h2 id="pasta-titulo">{start.id ? t('Editar pasta') : t('Nova pasta')}</h2>
        <label>
          {t('Nome')}
          <input autoFocus value={name} placeholder={segment.examples.folderName} onChange={e => setName(e.target.value)} />
        </label>
        <label>
          {t('Descrição (opcional)')}
          <textarea rows={2} value={description} placeholder={segment.examples.folderDescription} onChange={e => setDescription(e.target.value)} />
        </label>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t('Cancelar')}
          </button>
          <button className="btn primary">{t('Salvar')}</button>
        </div>
      </form>
    </div>
  );
}
