// Conteúdo: carrega pacotes (site + locais), valida e monta índices.

import { S, getMeta } from './db.js';
import { normalizar } from './util.js';

export const TIPOS_Q = ['multipla', 'certo_errado', 'caso_clinico', 'discursiva'];
export const TIPOS_C = ['basico', 'cloze'];
export const DIFS = ['facil', 'medio', 'dificil'];
export const NOME_TIPO = { multipla: 'Múltipla escolha', certo_errado: 'Certo ou errado', caso_clinico: 'Caso clínico', discursiva: 'Discursiva' };
export const NOME_DIF = { facil: 'Fácil', medio: 'Médio', dificil: 'Difícil' };
const RE_CLOZE = /\{\{c(\d+)::([\s\S]+?)\}\}/g;

export const C = {
  packs: new Map(),   // id → pacote normalizado
  Q: new Map(),       // uid → questão (casos clínicos já "achatados" em subquestões)
  K: new Map(),       // uid → flashcard (cloze expandido: 1 card por lacuna)
  arvore: new Map(),  // matéria → Map(tema → {materia, tema, modulos:Set, packs:[], q:[], k:[]})
  avisos: [],         // mensagens de carregamento / validação
  erroCarga: null,    // 'file' | mensagem
  brutos: [],         // pacotes do site já baixados (para reconstruir sem rede)
  relatorios: [],     // conteudo/relatorios.json: análises de provas (aba Provas)
};

const str = v => typeof v === 'string' && v.trim() !== '';

function validarQ(q, loc, E, sub) {
  if (!q || typeof q !== 'object') { E.push(`${loc}: não é um objeto.`); return; }
  if (sub && !['multipla', 'certo_errado', 'discursiva'].includes(q.tipo)) { E.push(`${loc}: "tipo" da subquestão deve ser multipla, certo_errado ou discursiva.`); return; }
  if (!str(q.enunciado)) E.push(`${loc}: falta "enunciado".`);
  if (q.tipo === 'multipla') {
    if (!Array.isArray(q.alternativas) || q.alternativas.length < 2 || q.alternativas.length > 6) E.push(`${loc}: "alternativas" deve ter de 2 a 6 itens.`);
    else {
      if (!q.alternativas.every(a => a && str(a.texto))) E.push(`${loc}: toda alternativa precisa de "texto".`);
      const n = q.alternativas.filter(a => a && a.correta === true).length;
      if (n !== 1) E.push(`${loc}: deve haver exatamente 1 alternativa com "correta": true (há ${n}).`);
    }
  } else if (q.tipo === 'certo_errado') {
    if (typeof q.resposta !== 'boolean') E.push(`${loc}: "resposta" deve ser true (certo) ou false (errado).`);
  } else if (q.tipo === 'discursiva') {
    if (!str(q.gabarito)) E.push(`${loc}: falta "gabarito".`);
  }
}

export function validarPacote(p) {
  const E = [], W = [];
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { erros: ['O conteúdo não é um pacote (objeto JSON com "id", "materia", "tema"...).'], avisos: [] };
  if (typeof p.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(p.id)) E.push('Campo "id" do pacote ausente ou inválido (use minúsculas, números e hífens, ex.: "anatomia-osteologia").');
  for (const f of ['materia', 'tema']) if (!str(p[f])) E.push(`Campo "${f}" ausente.`);
  if (p.grupo != null && !str(p.grupo)) W.push('Campo "grupo" deve ser um texto (ex.: "Nervos cranianos").');
  if (p.roteiro != null && !str(p.roteiro)) W.push('Campo "roteiro" deve ser um texto (markdown).');
  const qs = p.questoes ?? [], cs = p.flashcards ?? [];
  if (!Array.isArray(qs)) E.push('"questoes" deve ser uma lista.');
  if (!Array.isArray(cs)) E.push('"flashcards" deve ser uma lista.');
  if (Array.isArray(qs) && Array.isArray(cs) && !qs.length && !cs.length) E.push('O pacote não tem questões nem flashcards.');
  const ids = new Set();
  if (Array.isArray(qs)) qs.forEach((q, i) => {
    const loc = `Questão ${i + 1}${q && q.id ? ` ("${q.id}")` : ''}`;
    if (!q || typeof q !== 'object') { E.push(`${loc}: não é um objeto.`); return; }
    if (!str(q.id)) E.push(`${loc}: falta "id".`);
    else if (ids.has('q:' + q.id)) E.push(`${loc}: id repetido no pacote.`);
    else ids.add('q:' + q.id);
    if (!TIPOS_Q.includes(q.tipo)) { E.push(`${loc}: "tipo" deve ser um de: ${TIPOS_Q.join(', ')}.`); return; }
    if (q.tipo === 'caso_clinico') {
      if (!str(q.caso)) E.push(`${loc}: falta o texto do "caso".`);
      if (!Array.isArray(q.subquestoes) || !q.subquestoes.length) E.push(`${loc}: "subquestoes" deve ter ao menos 1 item.`);
      else q.subquestoes.forEach((s, j) => validarQ(s, `${loc}, subquestão ${j + 1}`, E, true));
    } else validarQ(q, loc, E, false);
    if (q.dificuldade != null && !DIFS.includes(q.dificuldade)) W.push(`${loc}: dificuldade "${q.dificuldade}" desconhecida (use facil, medio ou dificil).`);
    if (q.tags != null && !(Array.isArray(q.tags) && q.tags.every(str))) W.push(`${loc}: "tags" deve ser uma lista de textos.`);
    for (const x of q.tipo === 'caso_clinico' && Array.isArray(q.subquestoes) ? q.subquestoes : [q]) {
      if (x?.duvidas != null && (typeof x.duvidas !== 'object' || Array.isArray(x.duvidas) || !Object.values(x.duvidas).every(str))) W.push(`${loc}: "duvidas" deve ser um objeto com textos (erradas, zero, banca).`);
    }
  });
  if (Array.isArray(cs)) cs.forEach((c, i) => {
    const loc = `Flashcard ${i + 1}${c && c.id ? ` ("${c.id}")` : ''}`;
    if (!c || typeof c !== 'object') { E.push(`${loc}: não é um objeto.`); return; }
    if (!str(c.id)) E.push(`${loc}: falta "id".`);
    else if (ids.has('c:' + c.id)) E.push(`${loc}: id repetido no pacote.`);
    else ids.add('c:' + c.id);
    const tipo = c.tipo || 'basico';
    if (!TIPOS_C.includes(tipo)) { E.push(`${loc}: "tipo" deve ser basico ou cloze.`); return; }
    if (tipo === 'basico') {
      if (!str(c.frente)) E.push(`${loc}: falta "frente".`);
      if (!str(c.verso)) E.push(`${loc}: falta "verso".`);
    } else {
      if (!str(c.texto)) E.push(`${loc}: falta "texto" com lacunas {{c1::...}}.`);
      else if (!new RegExp(RE_CLOZE.source).test(c.texto)) E.push(`${loc}: o texto não tem lacunas no formato {{c1::resposta}}.`);
    }
    if (c.tags != null && !(Array.isArray(c.tags) && c.tags.every(str))) W.push(`${loc}: "tags" deve ser uma lista de textos.`);
  });
  return { erros: E, avisos: W };
}

function caminhoImg(src, origem) {
  if (!str(src)) return null;
  if (/^(data:|https?:|blob:)/.test(src) || origem === 'local') return src;
  return 'conteudo/' + src.replace(/^\.?\//, '').replace(/^conteudo\//, '');
}

function no(materia, tema, grupo) {
  if (!C.arvore.has(materia)) C.arvore.set(materia, new Map());
  const m = C.arvore.get(materia);
  if (!m.has(tema)) m.set(tema, { materia, tema, grupo: grupo || null, modulos: new Set(), packs: [], q: [], k: [], roteiros: [] });
  const n = m.get(tema);
  if (!n.grupo && grupo) n.grupo = grupo;
  return n;
}

function adicionar(p, origem, arquivo) {
  const nomeRef = arquivo || p?.id || 'sem id';
  const { erros, avisos } = validarPacote(p);
  avisos.forEach(a => C.avisos.push({ tipo: 'warn', msg: `${nomeRef}: ${a}` }));
  if (erros.length) {
    C.avisos.push({ tipo: 'bad', msg: `Pacote "${nomeRef}" não carregado: ${erros.slice(0, 3).join(' ')}${erros.length > 3 ? ` (+${erros.length - 3} erros)` : ''}` });
    return false;
  }
  if (C.packs.has(p.id)) {
    C.avisos.push({ tipo: 'warn', msg: `Pacote "${nomeRef}" ignorado: já existe outro pacote com o id "${p.id}".` });
    return false;
  }
  const materia = p.materia.trim(), tema = p.tema.trim();
  const grupo = str(p.grupo) ? p.grupo.trim() : null;
  const base = { packId: p.id, materia, grupo, tema, modulo: p.modulo || null, origem };
  const pack = { id: p.id, materia, grupo, tema, modulo: p.modulo || null, fonte: p.fonte || '', criadoEm: p.criadoEm || '', origem, arquivo: arquivo || null, q: [], k: [], bruto: p };
  const n = no(materia, tema, grupo);
  if (p.modulo) n.modulos.add(p.modulo);
  if (str(p.roteiro)) n.roteiros.push({ texto: p.roteiro, fonte: p.fonte || p.id });

  (p.questoes || []).forEach(q => {
    const comuns = { ...base, tags: q.tags || [], dificuldade: q.dificuldade || null, referencia: q.referencia || '' };
    if (q.tipo === 'caso_clinico') {
      const grupo = `${p.id}:${q.id}`;
      q.subquestoes.forEach((s, j) => {
        const item = {
          ...comuns, ...pickQ(s), uid: `${grupo}#${j + 1}`, grupo,
          tags: [...new Set([...(q.tags || []), ...(s.tags || [])])],
          dificuldade: s.dificuldade || q.dificuldade || null,
          referencia: s.referencia || q.referencia || '',
          imagem: caminhoImg(s.imagem, origem),
          caso: { titulo: q.titulo || '', rotulo: q.rotulo || 'Caso clínico', texto: q.caso, imagem: caminhoImg(q.imagem, origem), n: j + 1, total: q.subquestoes.length },
        };
        pack.q.push(item);
      });
    } else {
      const uidq = `${p.id}:${q.id}`;
      pack.q.push({ ...comuns, ...pickQ(q), uid: uidq, grupo: uidq, imagem: caminhoImg(q.imagem, origem), caso: null });
    }
  });

  (p.flashcards || []).forEach(c => {
    const tipo = c.tipo || 'basico';
    const comuns = { ...base, tipo, tags: c.tags || [], extra: c.extra || '', imagem: caminhoImg(c.imagem, origem), nota: c.id };
    if (tipo === 'cloze') {
      const nums = [...new Set([...c.texto.matchAll(RE_CLOZE)].map(m => Number(m[1])))].sort((a, b) => a - b);
      nums.forEach(nc => pack.k.push({ ...comuns, uid: `${p.id}:${c.id}~c${nc}`, texto: c.texto, cloze: nc }));
    } else {
      pack.k.push({ ...comuns, uid: `${p.id}:${c.id}`, frente: c.frente, verso: c.verso });
    }
  });

  pack.q.forEach(q => { q.busca = normalizar([q.enunciado, q.caso?.texto, q.tags.join(' '), q.materia, q.tema].join(' ')); C.Q.set(q.uid, q); n.q.push(q); });
  pack.k.forEach(k => { k.busca = normalizar([k.frente, k.verso, k.texto, k.extra, k.tags.join(' '), k.materia, k.tema].join(' ')); C.K.set(k.uid, k); n.k.push(k); });
  C.packs.set(p.id, pack);
  n.packs.push(pack);
  return true;
}

function pickQ(q) {
  return {
    tipo: q.tipo,
    enunciado: q.enunciado,
    alternativas: q.tipo === 'multipla' ? q.alternativas.map(a => ({ texto: a.texto, correta: a.correta === true, comentario: a.comentario || '' })) : null,
    resposta: q.tipo === 'certo_errado' ? q.resposta : null,
    gabarito: q.gabarito || '',
    explicacao: q.explicacao || '',
    fixarOrdem: q.fixarOrdem === true,
    duvidas: q.duvidas && typeof q.duvidas === 'object' ? q.duvidas : null,
  };
}

function limpar() {
  C.packs.clear(); C.Q.clear(); C.K.clear(); C.arvore.clear(); C.avisos = [];
}

// Reconstrói índices a partir do que já foi baixado + pacotes locais (sem rede).
export function reconstruir() {
  limpar();
  // Módulo escolhido pelo aluno: o conteúdo do site de outros módulos fica escondido (pacotes locais aparecem sempre).
  const mod = moduloEscolhido();
  for (const { p, arquivo } of C.brutos) if (!mod || !p?.modulo || p.modulo === mod) adicionar(p, 'site', arquivo);
  for (const reg of S.custom.values()) {
    if (reg.excluido || !reg.pacote) continue;
    adicionar(reg.pacote, 'local', null);
  }
  // Matérias em ordem alfabética; grupos e temas na ordem do manifest (a ordem didática).
  C.arvore = new Map([...C.arvore.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')));
}

// Temas de uma matéria agrupados: [[grupo | null, [nó, ...]], ...] na ordem de aparição.
export function gruposDe(m) {
  const out = new Map();
  for (const n of (C.arvore.get(m) || new Map()).values()) {
    if (!out.has(n.grupo)) out.set(n.grupo, []);
    out.get(n.grupo).push(n);
  }
  return [...out.entries()];
}

async function carregarRelatorios() {
  try {
    const r = await fetch('conteudo/relatorios.json', { cache: 'no-cache' });
    if (!r.ok) return [];
    const lista = await r.json();
    return Array.isArray(lista) ? lista.filter(x => x && str(x.id) && str(x.titulo) && str(x.texto)) : [];
  } catch { return []; }
}

export async function carregarConteudo() {
  C.erroCarga = null;
  C.brutos = [];
  const extra = [];
  const rels = carregarRelatorios();
  try {
    const r = await fetch('conteudo/manifest.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const man = await r.json();
    const arqs = (man.pacotes || []).map(x => (typeof x === 'string' ? x : x.arquivo)).filter(Boolean);
    const res = await Promise.all(arqs.map(async a => {
      try {
        const rr = await fetch('conteudo/' + a, { cache: 'no-cache' });
        if (!rr.ok) throw new Error('HTTP ' + rr.status);
        return { a, p: await rr.json() };
      } catch (e) {
        extra.push({ tipo: 'bad', msg: `Não foi possível carregar "${a}" (${e.message}).` });
        return null;
      }
    }));
    C.brutos = res.filter(Boolean).map(({ a, p }) => ({ p, arquivo: a }));
  } catch (e) {
    C.erroCarga = location.protocol === 'file:' ? 'file' : e.message;
  }
  C.relatorios = await rels;
  reconstruir();
  C.avisos.unshift(...extra);
}

// ===== Consultas =====
export function todasQuestoes() { return [...C.Q.values()]; }
export function todosCards() { return [...C.K.values()]; }
export function materias() { return [...C.arvore.keys()]; }
export function temasDe(m) { return C.arvore.has(m) ? [...C.arvore.get(m).keys()] : []; }
export function chaveTema(m, t) { return `${m}|${t}`; }
// '' = todos os módulos. Um módulo sem conteúdo no site (ex.: 'M7') mostra só os pacotes locais.
export function moduloEscolhido() { return getMeta('modulo', '') || ''; }

// Módulos que têm conteúdo publicado no site (mesmo os escondidos pelo filtro).
export function modulosDoSite() {
  const s = new Set();
  for (const { p } of C.brutos) if (p?.modulo) s.add(p.modulo);
  return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
}

export function modulos() {
  const s = new Set();
  for (const p of C.packs.values()) if (p.modulo) s.add(p.modulo);
  return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
}

// Filtro de escopo: {materias:[], temas:['M|T']} — listas vazias = tudo.
export function noEscopo(item, esc) {
  if (!esc) return true;
  const ms = esc.materias || [], ts = esc.temas || [];
  if (ts.length) {
    const temasDasMaterias = new Set(ts.map(x => x.split('|')[0]));
    if (temasDasMaterias.has(item.materia)) return ts.includes(chaveTema(item.materia, item.tema));
    return ms.includes(item.materia);
  }
  return !ms.length || ms.includes(item.materia);
}
