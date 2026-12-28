/**
 * Fotos, vídeos, áudios e PDFs que o Muse manda. Chegam numa área de passagem do R2
 * (muse/<conta>/<envio>) e só viram foto de produto, áudio ou arquivo do Locker quando
 * a ferramenta certa pede. O que sobra é apagado depois de 1 hora.
 */
import { aleatorioHex, Aviso, certo } from './base.ts';
import type { Ambiente, Dado } from './base.ts';
import { nomeSolto } from './conta.ts';
import type { Conta } from './conta.ts';

const MB = 1024 * 1024;
export const MAXIMO = 200 * MB;
/** Cada parte mandada por ferramenta (provado com o Muse). O R2 junta de 5 em 5: o mínimo dele é 5 MB. */
export const PARTE = MB;
const GRUPO = 5;
const VALE_S = 60 * 60;

/** Os mesmos formatos que o KEYCON aceita (src/files/sendable.ts). */
export const FORMATOS: Record<string, [string, string]> = {
  jpg: ['image', 'image/jpeg'], jpeg: ['image', 'image/jpeg'], png: ['image', 'image/png'], webp: ['image', 'image/webp'], heic: ['image', 'image/heic'],
  mp4: ['video', 'video/mp4'], mov: ['video', 'video/quicktime'], m4v: ['video', 'video/x-m4v'],
  m4a: ['audio', 'audio/mp4'], mp3: ['audio', 'audio/mpeg'], aac: ['audio', 'audio/aac'], wav: ['audio', 'audio/wav'],
  pdf: ['pdf', 'application/pdf'],
};

/** O começo do arquivo tem de combinar com o tipo (uma página de erro salva como .mp4 não passa). */
function combina(tipo: string, b: Uint8Array): boolean {
  const s = String.fromCharCode(...b.slice(0, 16));
  const caixa = s.slice(4, 8) === 'ftyp';
  if (tipo === 'image') return s.startsWith('\xff\xd8') || s.startsWith('\x89PNG') || (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') || caixa;
  if (tipo === 'video') return caixa || ['moov', 'mdat', 'wide', 'free'].includes(s.slice(4, 8));
  if (tipo === 'audio') return caixa || s.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) || (s.startsWith('RIFF') && s.slice(8, 12) === 'WAVE');
  return s.startsWith('%PDF');
}
const onde = (e: Dado) => `muse/${e.user_id}/${e.id}`;
const ok = (r: Response, o: string) => {
  if (!r.ok) throw new Error(`${o}: ${r.status}`);
  return r;
};
const deBase64 = (s: string) => {
  try {
    return Uint8Array.from(atob(s), c => c.charCodeAt(0));
  } catch {
    throw new Aviso('A parte não chegou em base64 válido. Mande de novo.');
  }
};

export function abrirArquivos(a: Ambiente, conta: Conta) {
  const tabela = () => a.banco.from('muse_envios');
  const achar = async (id: string) => certo<Dado | null>(await tabela().select('*').eq('id', id).eq('user_id', conta.uid).maybeSingle());
  const mudar = async (id: string, linha: Dado) => certo(await tabela().update(linha).eq('id', id));

  async function preparar(nome: string, tamanho: number) {
    const ext = /\.([a-z0-9]{1,8})$/i.exec(nome)?.[1]?.toLowerCase() ?? '';
    if (['ogg', 'opus', 'oga', 'amr', 'webm', 'mkv'].includes(ext)) throw new Aviso(`O KEYCON não aceita .${ext}. Converta antes: áudio para .m4a (ffmpeg -i entrada -c:a aac saida.m4a), vídeo para .mp4.`);
    if (!FORMATOS[ext]) throw new Aviso('Formato não aceito. Use jpg, png, webp, heic, mp4, mov, m4a, mp3, wav ou pdf.');
    if (tamanho > MAXIMO) throw new Aviso('Pelo Muse o arquivo vai até 200 MB. Um maior a pessoa envia pelo app.');
    const [tipo, mime] = FORMATOS[ext];
    conta.cabeArquivo(tamanho, tipo, false);
    await limparVencidos(a);
    const id = aleatorioHex(24);
    certo(await tabela().insert({ id, user_id: conta.uid, nome: nome.split(/[\\/]/).pop()!.slice(0, 200), ext, tipo, mime, tamanho, ate: new Date(Date.now() + VALE_S * 1000).toISOString() }));
    return { id, mime, url: await a.r2.presign('PUT', `muse/${conta.uid}/${id}`, VALE_S) };
  }

  async function receberParte(id: string, numero: number, base64: string) {
    const e = await achar(id);
    if (!e || (!e.recebido && Date.parse(e.ate) < Date.now())) throw new Aviso('Envio vencido ou inexistente. Use preparar_envio de novo.');
    if (e.recebido || numero <= e.partes) return { recebido: e.recebido, partes: e.partes };
    if (numero !== e.partes + 1) throw new Aviso(`Falta a parte ${e.partes + 1}. Mande em ordem.`);
    const dados = deBase64(base64), total = Math.ceil(e.tamanho / PARTE), ultima = numero === total;
    const esperado = ultima ? e.tamanho - PARTE * (total - 1) : PARTE;
    if (dados.length !== esperado) throw new Aviso(`A parte ${numero} tem ${dados.length} bytes e deveria ter ${esperado}.`);
    if (numero === 1 && !combina(e.tipo, dados)) throw new Aviso('O conteúdo não combina com a extensão do arquivo.');
    const chave = onde(e);
    const linha: Dado = { partes: numero };
    if (!ultima && numero % GRUPO) {
      ok(await a.r2.fetch(`${chave}.${numero}`, { method: 'PUT', body: dados }), 'parte');
    } else {
      // Fecha um grupo: junta as partes guardadas com esta e manda para o R2 de uma vez
      const primeira = Math.floor((numero - 1) / GRUPO) * GRUPO + 1;
      const guardadas = Array.from({ length: numero - primeira }, (_, i) => `${chave}.${primeira + i}`);
      const pedacos = await Promise.all(guardadas.map(async k => new Uint8Array(await ok(await a.r2.fetch(k, { method: 'GET' }), 'parte').arrayBuffer())));
      const corpo = new Uint8Array(await new Blob([...pedacos, dados]).arrayBuffer());
      let envio = e.envio_r2;
      if (!envio) {
        const r = ok(await a.r2.fetchQuery(chave, { uploads: '' }, { method: 'POST', headers: { 'Content-Type': e.mime } }), 'envio');
        envio = /<UploadId>([^<]+)<\/UploadId>/.exec(await r.text())?.[1];
        if (!envio) throw new Error('envio sem número');
        await mudar(id, { envio_r2: envio });
      }
      const n = Math.ceil(numero / GRUPO);
      const r = ok(await a.r2.fetchQuery(chave, { partNumber: String(n), uploadId: envio }, { method: 'PUT', body: corpo }), 'grupo');
      linha.marcas = [...e.marcas.slice(0, n - 1), r.headers.get('ETag')];
      if (ultima) {
        const xml = `<CompleteMultipartUpload>${linha.marcas.map((m: string, i: number) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>${m.replace(/"/g, '&quot;')}</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
        const fim = ok(await a.r2.fetchQuery(chave, { uploadId: envio }, { method: 'POST', headers: { 'Content-Type': 'application/xml' }, body: xml }), 'juntar');
        if (/<Error>/.test(await fim.text())) throw new Error('juntar: recusado');
        linha.recebido = true;
      }
      await mudar(id, linha);
      await Promise.all(guardadas.map(k => a.r2.fetch(k, { method: 'DELETE' }).catch(() => {})));
      return { recebido: ultima, partes: numero };
    }
    await mudar(id, linha);
    return { recebido: false, partes: numero };
  }

  /** O arquivo já chegou inteiro? (também confere o que veio direto pelo endereço) */
  async function pronto(id: string, tipos?: string[]): Promise<Dado> {
    const e = await achar(id);
    if (!e) throw new Aviso('Esse arquivo_id não existe ou já venceu. Use preparar_envio de novo.');
    if (!e.recebido) {
      const r = e.partes ? null : await a.r2.fetch(onde(e), { method: 'GET', headers: { Range: 'bytes=0-15' } });
      const tamanho = Number(r?.headers.get('Content-Range')?.split('/')[1] ?? 0);
      if (!r?.ok || tamanho !== Number(e.tamanho)) throw new Aviso('O arquivo ainda não chegou inteiro. Mande o que falta e tente de novo.');
      if (!combina(e.tipo, new Uint8Array(await r.arrayBuffer()))) throw new Aviso('O conteúdo não combina com a extensão do arquivo.');
      await mudar(id, { recebido: true });
    }
    if (tipos && !tipos.includes(e.tipo)) throw new Aviso(`Aqui precisa ser ${tipos.join(' ou ')}, e chegou ${e.tipo}.`);
    return e;
  }

  async function copiarPara(e: Dado, chave: string) {
    const r = await a.r2.copy(onde(e), chave);
    if (!r.ok || /<Error>/.test(await r.text())) throw new Error(`copiar: ${r.status}`);
  }
  const apagar = (chave: string) => a.r2.fetch(chave, { method: 'DELETE' }).catch(() => {});

  /** O mesmo arquivo não entra duas vezes se o Muse repetir o pedido. */
  async function umaVez<T>(e: Dado, uso: string, fazer: () => Promise<T>): Promise<{ feito: T; ja_existia: boolean }> {
    if (e.usos[uso]) return { feito: e.usos[uso], ja_existia: true };
    const minha = certo<Dado[]>(await tabela().update({ ocupado_ate: new Date(Date.now() + 120_000).toISOString() }).eq('id', e.id).lt('ocupado_ate', new Date().toISOString()).select('usos'));
    if (!minha.length) throw new Aviso('Esse arquivo já está sendo salvo. Espere um pouco e confira com buscar.');
    const livre = { ocupado_ate: new Date(0).toISOString() };
    if (minha[0].usos[uso]) {
      await mudar(e.id, livre);
      return { feito: minha[0].usos[uso], ja_existia: true };
    }
    try {
      const feito = await fazer();
      await mudar(e.id, { ...livre, usos: { ...minha[0].usos, [uso]: feito } });
      return { feito, ja_existia: false };
    } catch (x) {
      await mudar(e.id, livre);
      throw x;
    }
  }

  return {
    preparar, receberParte, pronto, umaVez,
    /** Foto de produto ou áudio de atalho: mesmo lugar e registro da função media. `usar` grava o item. */
    async comoMidia<T>(e: Dado, usar: (m: { url: string; storagePath: string }) => Promise<T>): Promise<T> {
      conta.cabeArquivo(Number(e.tamanho), e.tipo, false);
      const arquivo = `${nomeSolto()}.${e.ext === 'jpeg' ? 'jpg' : e.ext}`, chave = `media/${conta.uid}/${arquivo}`;
      await copiarPara(e, chave);
      try {
        await conta.registrarMidia(chave, Number(e.tamanho));
        return await usar({ url: `${a.supabaseUrl}/functions/v1/media/${conta.uid}/${arquivo}`, storagePath: `r2m:${chave}` });
      } catch (x) {
        // Só quando se sabe que o item não foi gravado: com dúvida, a foto fica
        if (x instanceof Aviso) {
          await apagar(chave);
          await a.banco.from('media_files').delete().eq('object_key', chave);
        }
        throw x;
      }
    },
    async noLocker(e: Dado, pasta: { id: string; name: string; nova?: boolean } | null, nome: string) {
      conta.cabeArquivo(Number(e.tamanho), e.tipo, true);
      const chave = `${conta.prefixoDoLocker}${nomeSolto()}.${e.ext === 'jpeg' ? 'jpg' : e.ext}`;
      await copiarPara(e, chave);
      let criou = false;
      try {
        if (pasta?.nova) {
          await conta.incluirNoLocker('locker_folders', { id: pasta.id, parent_id: null, name: pasta.name });
          criou = true;
        }
        const f = { id: novoArquivo(), folder_id: pasta?.id ?? null, name: nome, kind: e.tipo, mime: e.mime, size_bytes: Number(e.tamanho), storage: 'r2', object_key: chave, url: '' };
        await conta.incluirNoLocker('locker_files', f);
        return { id: f.id, nome, tipo: e.tipo, bytes: f.size_bytes, pasta: pasta?.name ?? null, pasta_nova: criou };
      } catch (x) {
        if (x instanceof Aviso) {
          await apagar(chave);
          if (criou) await conta.tirarPastaVazia(pasta!.id);
        }
        throw x;
      }
    },
  };
}
const novoArquivo = () => `file-${Date.now()}-${aleatorioHex(3)}`;

/** Tira o que passou de 1 hora, de qualquer conta (poucos por vez, para não atrasar ninguém). */
export async function limparVencidos(a: Ambiente) {
  const velhos = certo<Dado[]>(await a.banco.from('muse_envios').select('*').lt('ate', new Date(Date.now() - 10 * 60_000).toISOString()).order('ate').limit(5));
  for (const e of velhos) {
    const chave = onde(e);
    const soltas = e.recebido ? [] : Array.from({ length: e.partes % GRUPO }, (_, i) => `${chave}.${e.partes - i}`);
    const saiu = await Promise.all([chave, ...soltas].map(k => a.r2.fetch(k, { method: 'DELETE' }).then(r => r.ok || r.status === 404, () => false)));
    if (e.envio_r2 && !e.recebido) await a.r2.fetchQuery(chave, { uploadId: e.envio_r2 }, { method: 'DELETE' }).catch(() => {});
    if (saiu.every(Boolean)) certo(await a.banco.from('muse_envios').delete().eq('id', e.id));
  }
}
