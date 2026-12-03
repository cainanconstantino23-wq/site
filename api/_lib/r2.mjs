// Cloudflare R2 (API compatível com S3): links assinados (SigV4) sem dependências.
// Vídeos de aprovação da Edição. Bucket privado: o navegador só recebe links temporários.
import { createHash, createHmac } from 'node:crypto';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';

const sha256 = (t) => createHash('sha256').update(t).digest('hex');
const hmac = (chave, t) => createHmac('sha256', chave).update(t).digest();
// codificação do S3 (RFC 3986: tudo menos letras, números e - _ . ~)
const cod = (t) => encodeURIComponent(t).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

/** Link assinado (query string), cabeçalho assinado só "host", corpo UNSIGNED-PAYLOAD. */
export function presign({ metodo, host, caminho, regiao, servico, acesso, segredo, agora = new Date(), segundos }) {
  const amzDate = agora.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const dia = amzDate.slice(0, 8);
  const escopo = `${dia}/${regiao}/${servico}/aws4_request`;
  const params = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${acesso}/${escopo}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(segundos),
    'X-Amz-SignedHeaders': 'host',
  };
  const query = Object.keys(params).sort().map((k) => `${cod(k)}=${cod(params[k])}`).join('&');
  const canonica = [metodo, caminho, query, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const paraAssinar = ['AWS4-HMAC-SHA256', amzDate, escopo, sha256(canonica)].join('\n');
  const kAssinatura = hmac(hmac(hmac(hmac('AWS4' + segredo, dia), regiao), servico), 'aws4_request');
  return `https://${host}${caminho}?${query}&X-Amz-Signature=${createHmac('sha256', kAssinatura).update(paraAssinar).digest('hex')}`;
}

// .trim(): valor colado na Vercel com espaço ou quebra de linha no fim quebraria a assinatura
const env = () => ({
  conta: process.env.R2_ACCOUNT_ID?.trim(), acesso: process.env.R2_ACCESS_KEY_ID?.trim(),
  segredo: process.env.R2_SECRET_ACCESS_KEY?.trim(), bucket: process.env.R2_BUCKET?.trim(),
});
export const r2Configurado = () => Object.values(env()).every(Boolean);

/** Link assinado para um objeto do bucket (GET para tocar, PUT para enviar, HEAD/DELETE pelo servidor). */
export function assinarUrl({ metodo, chave, segundos, agora }) {
  const { conta, acesso, segredo, bucket } = env();
  const caminho = '/' + [bucket, ...chave.split('/')].map(cod).join('/');
  return presign({ metodo, host: `${conta}.r2.cloudflarestorage.com`, caminho, regiao: 'auto', servico: 's3', acesso, segredo, agora, segundos });
}

/** Tamanho do objeto, ou null se não existe. */
export async function existe(chave) {
  const r = await fetch(assinarUrl({ metodo: 'HEAD', chave, segundos: 300 }), { method: 'HEAD' });
  return r.ok ? Number(r.headers.get('content-length')) || 0 : null;
}

/** Apaga o objeto. Já apagado (404) também conta como apagado. */
export async function apagar(chave) {
  const r = await fetch(assinarUrl({ metodo: 'DELETE', chave, segundos: 300 }), { method: 'DELETE' });
  return r.ok || r.status === 404;
}

/** Chave de um vídeo de aprovação: edicao/<tarefa>/<quando>-<aleatório>.<ext> (o nome original fica só no banco). */
export function chaveNova(tarefaId, nomeArquivo, agora = Date.now(), aleatorio = Math.random().toString(36).slice(2, 10)) {
  const m = /\.([A-Za-z0-9]{1,5})$/.exec(String(nomeArquivo || ''));
  return `edicao/${Number(tarefaId)}/${agora}-${aleatorio}.${m ? m[1].toLowerCase() : 'mp4'}`;
}

/** A chave pertence a esta tarefa (e não é forjada)? */
export function chaveDaTarefa(chave, tarefaId) {
  return typeof chave === 'string' && new RegExp(`^edicao/${Number(tarefaId)}/[0-9]+-[a-z0-9]+\\.[a-z0-9]{1,5}$`).test(chave);
}

/** Link de vídeo do BH que o servidor aceita copiar: https, bucket público do R2 (*.r2.dev) ou o domínio em BH_MIDIA_HOST. */
export function origemPermitida(url, hostExtra = process.env.BH_MIDIA_HOST) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase(), extra = String(hostExtra || '').trim().toLowerCase();
  return host.endsWith('.r2.dev') || (Boolean(extra) && host === extra);
}

const erroCodigo = (codigo, mensagem) => Object.assign(new Error(mensagem || codigo), { codigo });

/** Copia o vídeo de um link público (BH) para a chave do bucket, passando pelo servidor sem guardar em disco. */
export async function copiarDeUrl(origem, chave, maximo) {
  const r = await fetch(origem, { redirect: 'error' }).catch(() => null);
  if (!r?.ok) throw erroCodigo('origem_falhou', `origem respondeu ${r?.status ?? 'sem resposta'}`);
  const tamanho = Number(r.headers.get('content-length'));
  const tipo = (r.headers.get('content-type') || 'video/mp4').split(';')[0].trim();
  if (!tipo.startsWith('video/') && tipo !== 'application/octet-stream') { await r.body?.cancel(); throw erroCodigo('nao_e_video'); }
  if (!tamanho || tamanho > maximo) { await r.body?.cancel(); throw erroCodigo('tamanho_invalido'); }
  await new Promise((ok, falhou) => {
    const req = httpsRequest(assinarUrl({ metodo: 'PUT', chave, segundos: 3600 }), {
      method: 'PUT', headers: { 'Content-Type': tipo.startsWith('video/') ? tipo : 'video/mp4', 'Content-Length': tamanho },
    }, (res) => {
      let txt = '';
      res.on('data', (d) => { txt += d; });
      res.on('end', () => (res.statusCode >= 200 && res.statusCode < 300 ? ok() : falhou(new Error(`R2 ${res.statusCode}: ${txt.slice(0, 200)}`))));
    });
    req.on('error', falhou);
    Readable.fromWeb(r.body).on('error', (e) => { req.destroy(e); falhou(e); }).pipe(req);
  });
  return { tamanho };
}
