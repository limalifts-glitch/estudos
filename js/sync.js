// Sincronização entre aparelhos por um Gist secreto do GitHub do aluno.
// O token (escopo "gist") é digitado pelo aluno em cada aparelho e fica só neste aparelho (não vai no backup).
// Cada sincronização baixa o arquivo do Gist, mescla com o progresso local (importarBackup: vence o mais recente)
// e envia o resultado de volta.

import { S, getMeta, setMeta, remover, exportarBackup, importarBackup, aoMudar } from './db.js';

const API = 'https://api.github.com';
const ARQ = 'estudos-sync.json';
const ESPERA = 30e3; // depois de uma mudança, sincroniza após 30 s sem novas mudanças

let rodando = null, timer = 0, pendente = false, conferiuOutros = false;
const ouvintes = new Set();
export const aoSincronizar = fn => ouvintes.add(fn);

export const syncAtivo = () => !!getMeta('syncToken');
export const estadoSync = () => ({ ativo: syncAtivo(), ultimo: getMeta('syncUltimo') || null, erro: getMeta('syncErro') || null, gist: getMeta('syncGist') || null });

async function gh(caminho, token, opcoes = {}) {
  const r = await fetch(API + caminho, {
    ...opcoes,
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(opcoes.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (r.status === 401) throw new Error('Token inválido ou expirado. Crie outro e conecte de novo.');
  if (r.status === 403 || r.status === 404) {
    const msg = (await r.json().catch(() => ({}))).message || '';
    throw new Error(r.status === 404 ? 'Gist não encontrado.' : `O GitHub recusou: ${msg || 'sem permissão'}. O token precisa do escopo "gist".`);
  }
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status}.`);
  return r.json();
}

// Todos os Gists do Estudos nesta conta, o mais antigo primeiro (se dois aparelhos criaram um cada, todos usam o mais antigo).
async function listarGists(token) {
  const achados = [];
  for (let pag = 1; pag <= 5; pag++) {
    const lista = await gh(`/gists?per_page=100&page=${pag}`, token);
    achados.push(...lista.filter(x => x.files && x.files[ARQ]));
    if (lista.length < 100) break;
  }
  return achados.sort((a, b) => Date.parse(a.created_at || 0) - Date.parse(b.created_at || 0)).map(g => g.id);
}

async function acharOuCriarGist(token) {
  const ids = await listarGists(token);
  if (ids.length) return ids[0];
  const novo = await gh('/gists', token, { method: 'POST', body: JSON.stringify({ description: 'Estudos: progresso sincronizado (não apagar)', public: false, files: { [ARQ]: { content: JSON.stringify(exportarBackup()) } } }) });
  return novo.id;
}

async function lerRemoto(token, id) {
  const g = await gh(`/gists/${id}`, token);
  const f = g.files && g.files[ARQ];
  if (!f) return null;
  let txt = f.content;
  if (f.truncated && f.raw_url) txt = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
  try { return JSON.parse(txt); } catch { return null; }
}

// Conecta este aparelho: valida o token, acha (ou cria) o Gist e faz a primeira sincronização.
export async function conectar(token) {
  token = String(token || '').trim();
  if (!/^(ghp_|github_pat_|gho_)[A-Za-z0-9_]{20,}$/.test(token)) throw new Error('Isso não parece um token do GitHub (começa com ghp_ ou github_pat_).');
  const id = await acharOuCriarGist(token);
  await setMeta('syncToken', token);
  await setMeta('syncGist', id);
  return sincronizar(true);
}

export async function desconectar() {
  clearTimeout(timer);
  for (const k of ['syncToken', 'syncGist', 'syncUltimo', 'syncErro']) await remover('meta', k);
}

// Baixa, mescla e envia. Devolve o que veio do outro aparelho (contagens) ou null.
export function sincronizar(forcar = false) {
  if (!syncAtivo() || !navigator.onLine) return Promise.resolve(null);
  if (rodando) { pendente = true; return rodando; }
  clearTimeout(timer);
  rodando = (async () => {
    const token = getMeta('syncToken');
    let id = getMeta('syncGist');
    try {
      if (!id) { id = await acharOuCriarGist(token); await setMeta('syncGist', id); }
      let remoto;
      try { remoto = await lerRemoto(token, id); }
      catch (e) {
        if (!/não encontrado/.test(e.message)) throw e;
        id = await acharOuCriarGist(token); await setMeta('syncGist', id); remoto = await lerRemoto(token, id);
      }
      let veio = { cards: 0, log: 0, erros: 0, provas: 0, custom: 0 };
      const somar = v => { for (const k in veio) veio[k] += v[k] || 0; };
      if (remoto && remoto.app === 'estudos') somar(await importarBackup(remoto, { silencioso: true }));
      // Uma vez por abertura do app: junta Gists duplicados (criados por aparelhos diferentes) no mais antigo.
      if (forcar || !conferiuOutros) {
        const ids = await listarGists(token);
        for (const outro of ids.filter(x => x !== id)) {
          const r = await lerRemoto(token, outro).catch(() => null);
          if (r && r.app === 'estudos') somar(await importarBackup(r, { silencioso: true }));
        }
        if (ids.length && ids[0] !== id) { id = ids[0]; await setMeta('syncGist', id); remoto = null; }
        conferiuOutros = true;
      }
      const mudouAqui = forcar || pendente || veio.cards + veio.log + veio.erros + veio.provas + veio.custom > 0 || !remoto || temLocalNovo(remoto);
      pendente = false;
      if (mudouAqui) await gh(`/gists/${id}`, token, { method: 'PATCH', body: JSON.stringify({ files: { [ARQ]: { content: JSON.stringify(exportarBackup()) } } }) });
      await setMeta('syncUltimo', Date.now());
      if (getMeta('syncErro')) await remover('meta', 'syncErro');
      const total = veio.cards + veio.log + veio.erros + veio.provas + veio.custom;
      ouvintes.forEach(fn => { try { fn(veio, total); } catch (err) { console.error(err); } });
      return veio;
    } catch (e) {
      await setMeta('syncErro', e.message);
      throw e;
    } finally {
      rodando = null;
      if (pendente) agendar();
    }
  })();
  return rodando;
}

// Há algo aqui que o remoto ainda não tem? (comparação barata por tamanho e datas)
function temLocalNovo(r) {
  if ((r.log || []).length < S.log.length) return true;
  const ultimoRemoto = Date.parse(r.exportadoEm || 0) || 0;
  for (const n of ['cards', 'erros', 'provas', 'custom']) for (const o of S[n].values()) if ((o.last || o.atualizado || 0) > ultimoRemoto) return true;
  return false;
}

function agendar() {
  if (!syncAtivo()) return;
  pendente = true;
  clearTimeout(timer);
  timer = setTimeout(() => sincronizar().catch(() => {}), ESPERA);
}

// Liga os gatilhos: mudanças no progresso, volta ao app, conexão de volta e ao sair.
export function iniciarSync() {
  aoMudar(agendar);
  const agora = () => sincronizar().catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') agora();
    else if (pendente) agora(); // saindo do app: tenta enviar o que ficou
  });
  window.addEventListener('online', agora);
  setInterval(() => { if (document.visibilityState === 'visible') agora(); }, 5 * 60e3);
  return agora();
}
