// Camada de dados: IndexedDB com espelho em memória (S).
// Stores: cards (estado de repetição), log (histórico), erros (caderno), provas, custom (pacotes locais), meta (config).

const NOME = 'estudos';
const VERSAO = 1;
const STORES = { cards: 'id', log: '_k', erros: 'id', provas: 'id', custom: 'id', meta: 'k' };

export const S = {
  cards: new Map(),
  log: [],
  erros: new Map(),
  provas: new Map(),
  custom: new Map(),
  meta: new Map(),
  persistente: true,
};

let dbi = null;
let avisouErro = false;

function abrir() {
  return new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('IndexedDB indisponível'));
    const r = indexedDB.open(NOME, VERSAO);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const [n, k] of Object.entries(STORES)) {
        if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, n === 'log' ? { keyPath: k, autoIncrement: true } : { keyPath: k });
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('Banco bloqueado por outra aba'));
  });
}

function req(store, modo, fn) {
  if (!dbi) return Promise.resolve();
  return new Promise((res, rej) => {
    let t;
    try { t = dbi.transaction(store, modo); } catch (e) { return rej(e); }
    let out;
    const r = fn(t.objectStore(store));
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

function erroGravar(e) {
  console.error('Falha ao gravar', e);
  if (!avisouErro) {
    avisouErro = true;
    import('./util.js').then(u => u.toast('Não foi possível salvar o progresso neste navegador.'));
  }
}

export async function carregarTudo() {
  try { dbi = await abrir(); } catch (e) { console.warn(e); dbi = null; S.persistente = false; return; }
  for (const n of Object.keys(STORES)) {
    const todos = (await req(n, 'readonly', s => s.getAll())) || [];
    if (n === 'log') S.log = todos.sort((a, b) => a.ts - b.ts);
    else S[n] = new Map(todos.map(v => [v[STORES[n]], v]));
  }
  try { navigator.storage?.persist?.(); } catch { /* opcional */ }
}

// Avisos de mudança do progresso (usados pela sincronização). Meta não conta.
const ouvintesMudanca = new Set();
let silencio = 0;
export const aoMudar = fn => ouvintesMudanca.add(fn);
function mudou(store) { if (store !== 'meta' && !silencio) ouvintesMudanca.forEach(fn => fn(store)); }

export function salvar(store, obj) {
  mudou(store);
  S[store].set(obj[STORES[store]], obj);
  return req(store, 'readwrite', s => s.put(obj)).catch(erroGravar);
}

export function salvarVarios(store, lista) {
  if (lista.length) mudou(store);
  for (const o of lista) S[store].set(o[STORES[store]], o);
  return req(store, 'readwrite', s => { lista.forEach(o => s.put(o)); }).catch(erroGravar);
}

export function remover(store, chave) {
  mudou(store);
  S[store].delete(chave);
  return req(store, 'readwrite', s => s.delete(chave)).catch(erroGravar);
}

// Histórico: {kind:'q'|'c', id, m (matéria), t (tema), ok, r (nota do card), ts}
export async function registrar(e) {
  mudou('log');
  S.log.push(e);
  const k = await req('log', 'readwrite', s => s.add(e)).catch(erroGravar);
  if (k != null) e._k = k;
  return e;
}
export async function desregistrar(e) {
  const i = S.log.lastIndexOf(e);
  if (i >= 0) S.log.splice(i, 1);
  if (e._k != null) await req('log', 'readwrite', s => s.delete(e._k)).catch(erroGravar);
}

export function getMeta(k, padrao) {
  const v = S.meta.get(k);
  return v === undefined ? padrao : v.v;
}
export function setMeta(k, v) { return salvar('meta', { k, v }); }

export async function apagarProgresso() {
  for (const n of ['cards', 'log', 'erros', 'provas']) {
    if (n === 'log') S.log = []; else S[n].clear();
    await req(n, 'readwrite', s => s.clear()).catch(erroGravar);
  }
}

// ===== Backup =====
export function exportarBackup() {
  return {
    app: 'estudos',
    formato: 1,
    exportadoEm: new Date().toISOString(),
    cards: [...S.cards.values()],
    log: S.log.map(({ _k, ...r }) => r),
    erros: [...S.erros.values()],
    provas: [...S.provas.values()],
    custom: [...S.custom.values()].filter(r => !r.protegido), // o conteúdo protegido volta com a senha
    meta: [...S.meta.values()].filter(r => r.k !== 'chaveProtegida' && r.k !== 'protegidoVersao' && !r.k.startsWith('sync')),
  };
}

// Mescla um backup com os dados atuais (não apaga nada; vence o registro mais recente).
export async function importarBackup(b, { silencioso = false } = {}) {
  if (silencioso) silencio++;
  try { return await importarBackupInterno(b); } finally { if (silencioso) silencio--; }
}
async function importarBackupInterno(b) {
  if (!b || b.app !== 'estudos' || !Array.isArray(b.cards)) throw new Error('Este arquivo não é um backup do Estudos.');
  const cont = { cards: 0, log: 0, erros: 0, provas: 0, custom: 0 };

  const novosCards = b.cards.filter(c => c && c.id && (!S.cards.has(c.id) || (c.last || 0) > (S.cards.get(c.id).last || 0)));
  cont.cards = novosCards.length;
  await salvarVarios('cards', novosCards);

  for (const n of ['erros', 'provas', 'custom']) {
    const lista = (b[n] || []).filter(o => o && o.id && (!S[n].has(o.id) || (o.atualizado || 0) > (S[n].get(o.id).atualizado || 0)));
    cont[n] = lista.length;
    await salvarVarios(n, lista);
  }

  const chave = e => `${e.kind}|${e.id}|${e.ts}`;
  const existentes = new Set(S.log.map(chave));
  const novosLog = (b.log || []).filter(e => e && e.ts && !existentes.has(chave(e))).map(({ _k, ...r }) => r);
  cont.log = novosLog.length;
  if (novosLog.length) {
    await req('log', 'readwrite', s => { novosLog.forEach(e => { const r = s.add(e); r.onsuccess = () => { e._k = r.result; }; }); }).catch(erroGravar);
    S.log.push(...novosLog);
    S.log.sort((a, b) => a.ts - b.ts);
  }
  return cont;
}
