// Questões: configuração da sessão, resolução, resultado e caderno de erros.

import { S, salvar, registrar, getMeta } from './db.js';
import { C, materias, gruposDe, chaveTema, noEscopo, todasQuestoes, NOME_TIPO, NOME_DIF } from './content.js';
import { linkDuvida, respostasProntas } from './duvidas.js';
import { esc, md, embaralhar, chaveDia, toast, ir, pct, plural, resumo, parametros } from './util.js';

const LETRAS = 'ABCDEF';
let sessao = null;

// ===== Registro de respostas + caderno de erros =====
// Uma questão errada entra no caderno. Sai após 3 acertos em dias diferentes
// (o acerto no mesmo dia do erro não conta: precisa de espaçamento).
export function registrarResposta(item, ok) {
  void registrar({ kind: 'q', id: item.uid, m: item.materia, t: item.tema, ok, ts: Date.now() });
  const hoje = chaveDia();
  const e = S.erros.get(item.uid);
  if (!ok) {
    salvar('erros', {
      id: item.uid, m: item.materia, t: item.tema,
      criado: e?.criado || Date.now(), vezes: (e?.vezes || 0) + 1,
      streak: 0, ultimoOk: null, diaErro: hoje, resolvido: false, atualizado: Date.now(),
    });
    return { caderno: 'entrou' };
  }
  if (e && !e.resolvido && e.diaErro !== hoje && e.ultimoOk !== hoje) {
    const streak = (e.streak || 0) + 1;
    const novo = { ...e, streak, ultimoOk: hoje, atualizado: Date.now() };
    if (streak >= 3) { novo.resolvido = true; novo.resolvidoEm = Date.now(); }
    salvar('erros', novo);
    return { caderno: novo.resolvido ? 'saiu' : 'avancou', streak };
  }
  if (e && !e.resolvido) return { caderno: e.ultimoOk === hoje ? 'ja-contou' : 'mesmo-dia', streak: e.streak || 0 };
  return {};
}

export function errosPendentes() { return [...S.erros.values()].filter(e => !e.resolvido && C.Q.has(e.id)); }
export function errosParaHoje() {
  const hoje = chaveDia();
  return errosPendentes().filter(e => e.diaErro !== hoje && e.ultimoOk !== hoje);
}

// ===== Montagem da sessão =====
function agrupar(itens, aleatorio) {
  const grupos = new Map();
  for (const q of itens) { if (!grupos.has(q.grupo)) grupos.set(q.grupo, []); grupos.get(q.grupo).push(q); }
  let gs = [...grupos.values()].map(g => g.sort((a, b) => (a.caso?.n || 0) - (b.caso?.n || 0)));
  if (aleatorio) gs = embaralhar(gs);
  return gs;
}

export function iniciarQuestoes(itens, { titulo = 'Questões', limite = 0, aleatorio = true, embaralharAlt = getMeta('embaralharAlt', true), origem = '/questoes' } = {}) {
  if (!itens.length) { toast('Nenhuma questão encontrada com esses filtros'); return; }
  let lista = [];
  for (const g of agrupar(itens, aleatorio)) {
    if (limite && lista.length >= limite) break;
    lista.push(...g);
  }
  sessao = {
    titulo, origem,
    itens: lista.map(q => ({
      q,
      ordem: q.tipo === 'multipla' ? (embaralharAlt && !q.fixarOrdem ? embaralhar(q.alternativas.map((_, i) => i)) : q.alternativas.map((_, i) => i)) : null,
    })),
    i: 0,
    respostas: [],
    escolha: null,
    respondida: false,
    inicio: Date.now(),
  };
  ir('/quiz');
}

// ===== Tela de configuração =====
// Filtros de origem (tags dos pacotes) oferecidos na tela de configurar questões.
const TAGS_ORIGEM = [
  ['banco de questões', 'Questões de provas'],
  ['prova SAI', 'Provas de SAI (P2)'],
  ['prova semiologia', 'Provas de semiologia (oficiais)'],
  ['prova ICTC', 'Anatomia da prova de ICTC'],
  ['palavra trocada', 'Pegadinhas de palavra trocada'],
  ['imagem', 'Com imagem'],
  ['exame prático', 'Exame prático'],
];
const temTag = (q, t) => t === 'imagem' ? !!(q.imagem || q.caso?.imagem) : q.tags.includes(t);

export function renderConfig(root) {
  const params = parametros();
  const ms = materias();
  if (!ms.length) {
    root.innerHTML = `<div class="cabecalho"><h1>Questões</h1></div><div class="cartao vazio"><div class="grande">📚</div><p>Nenhum conteúdo carregado ainda.</p></div>`;
    return;
  }
  const selM = new Set(), selT = new Set();
  const prova = params.get('prova') && S.provas.get(params.get('prova'));
  if (prova) { (prova.materias || []).forEach(m => selM.add(m)); (prova.temas || []).forEach(t => selT.add(t)); }
  if (params.get('m')) selM.add(params.get('m'));
  if (params.get('m') && params.get('t')) selT.add(chaveTema(params.get('m'), params.get('t')));
  const f = { tipos: new Set(), difs: new Set(), tags: new Set(), filtro: params.get('filtro') || 'todas', qtd: 10, aleatorio: true, embaralharAlt: getMeta('embaralharAlt', true) };

  const filtrar = () => {
    const esc_ = { materias: [...selM], temas: [...selT] };
    const respondidas = new Set(S.log.filter(e => e.kind === 'q').map(e => e.id));
    const erradas = new Set(S.log.filter(e => e.kind === 'q' && !e.ok).map(e => e.id));
    return todasQuestoes().filter(q =>
      noEscopo(q, esc_) &&
      (!f.tipos.size || f.tipos.has(q.caso ? 'caso_clinico' : q.tipo)) &&
      (!f.difs.size || f.difs.has(q.dificuldade)) &&
      (!f.tags.size || [...f.tags].every(t => temTag(q, t))) &&
      (f.filtro === 'todas' || (f.filtro === 'novas' && !respondidas.has(q.uid)) || (f.filtro === 'erradas' && erradas.has(q.uid))));
  };

  const desenhar = () => {
    const disp = filtrar();
    const noEsc = todasQuestoes().filter(q => noEscopo(q, { materias: [...selM], temas: [...selT] }));
    const tagsUteis = TAGS_ORIGEM.filter(([t]) => f.tags.has(t) || noEsc.some(q => temTag(q, t)));
    root.innerHTML = `
    <div class="cabecalho"><h1>Questões</h1><p>${prova ? `Escopo da prova <b>${esc(prova.nome)}</b>.` : 'Monte sua sessão. Sem filtros = tudo.'}</p></div>
    <div class="cartao">
      <div class="campo-grupo"><div class="tit">Matérias</div>
        <div class="chips">${ms.map(m => `<button class="chip" data-a="m" data-v="${esc(m)}" aria-pressed="${selM.has(m)}">${esc(m)}</button>`).join('')}</div></div>
      ${[...selM].map(m => `<div class="campo-grupo"><div class="tit">Temas de ${esc(m)} <span class="mudo peq">(nenhum = todos)</span></div>
        ${gruposDe(m).map(([g, nos]) => {
          const chaves = nos.map(n => chaveTema(m, n.tema));
          const todos = chaves.every(k => selT.has(k));
          return `${g ? `<div class="grupo-rot"><span>${esc(g)}</span><button class="chip chip-peq" data-a="g" data-v="${esc(chaves.join('\u0002'))}" aria-pressed="${todos}">${todos ? 'Desmarcar grupo' : 'Marcar grupo'}</button></div>` : ''}
          <div class="chips">${chaves.map((k, i) => `<button class="chip" data-a="t" data-v="${esc(k)}" aria-pressed="${selT.has(k)}">${esc(nos[i].tema)}</button>`).join('')}</div>`;
        }).join('')}</div>`).join('')}
      ${tagsUteis.length ? `<div class="campo-grupo"><div class="tit">Origem <span class="mudo peq">(nenhuma = todas)</span></div>
        <div class="chips">${tagsUteis.map(([t, rot]) => `<button class="chip" data-a="tag" data-v="${esc(t)}" aria-pressed="${f.tags.has(t)}">${rot}</button>`).join('')}</div></div>` : ''}
      <details ${f.tipos.size || f.difs.size ? 'open' : ''}><summary>Tipo e dificuldade</summary>
        <div class="campo-grupo"><div class="chips">${Object.entries(NOME_TIPO).map(([k, v]) => `<button class="chip" data-a="tipo" data-v="${k}" aria-pressed="${f.tipos.has(k)}">${v}</button>`).join('')}</div></div>
        <div class="campo-grupo"><div class="chips">${Object.entries(NOME_DIF).map(([k, v]) => `<button class="chip" data-a="dif" data-v="${k}" aria-pressed="${f.difs.has(k)}">${v}</button>`).join('')}</div></div>
      </details>
      <div class="campo-grupo" style="margin-top:10px"><div class="tit">Quais questões</div>
        <div class="chips">${[['todas', 'Todas'], ['novas', 'Nunca respondidas'], ['erradas', 'Que já errei']].map(([k, v]) => `<button class="chip" data-a="filtro" data-v="${k}" aria-pressed="${f.filtro === k}">${v}</button>`).join('')}</div></div>
      <div class="campo-grupo"><div class="tit">Quantidade</div>
        <div class="chips">${[10, 20, 40, 0].map(n => `<button class="chip" data-a="qtd" data-v="${n}" aria-pressed="${f.qtd === n}">${n || 'Todas'}</button>`).join('')}</div></div>
      <label class="alternar"><input type="checkbox" data-a="aleatorio" ${f.aleatorio ? 'checked' : ''}> Ordem aleatória</label>
      <label class="alternar"><input type="checkbox" data-a="embAlt" ${f.embaralharAlt ? 'checked' : ''}> Embaralhar alternativas</label>
    </div>
    <div class="fixo-baixo"><button class="btn prim bloco" data-a="iniciar" ${disp.length ? '' : 'disabled'}>
      ${disp.length ? `Começar · ${plural(f.qtd && f.qtd < disp.length ? f.qtd : disp.length, 'questão', 'questões')}${f.qtd && f.qtd < disp.length ? ` de ${disp.length}` : ''}` : 'Nenhuma questão com esses filtros'}
    </button></div>`;
  };

  root.onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b || b.tagName === 'INPUT') return;
    const a = b.dataset.a, v = b.dataset.v;
    const alterna = set => { set.has(v) ? set.delete(v) : set.add(v); };
    if (a === 'm') { alterna(selM); if (!selM.has(v)) [...selT].forEach(t => t.startsWith(v + '|') && selT.delete(t)); }
    else if (a === 't') alterna(selT);
    else if (a === 'g') {
      const chaves = v.split('\u0002');
      const todos = chaves.every(k => selT.has(k));
      chaves.forEach(k => (todos ? selT.delete(k) : selT.add(k)));
    }
    else if (a === 'tipo') alterna(f.tipos);
    else if (a === 'dif') alterna(f.difs);
    else if (a === 'tag') alterna(f.tags);
    else if (a === 'filtro') f.filtro = v;
    else if (a === 'qtd') f.qtd = Number(v);
    else if (a === 'iniciar') {
      const nomes = [...selT].map(t => t.split('|')[1]);
      const titulo = prova ? prova.nome : nomes.length ? nomes.join(', ') : selM.size ? [...selM].join(', ') : 'Todas as matérias';
      iniciarQuestoes(filtrar(), { titulo, limite: f.qtd, aleatorio: f.aleatorio, embaralharAlt: f.embaralharAlt, origem: location.hash.slice(1) });
      return;
    } else return;
    desenhar();
  };
  root.onchange = e => {
    const a = e.target.dataset.a;
    if (a === 'aleatorio') f.aleatorio = e.target.checked;
    if (a === 'embAlt') f.embaralharAlt = e.target.checked;
  };
  desenhar();
}

// ===== Sessão =====
function metaHtml(q) {
  return `<div class="meta-q">
    <span class="tag prim">${esc(q.tema)}</span>
    <span class="tag">${q.caso ? esc(q.caso.rotulo) : NOME_TIPO[q.tipo]}</span>
    ${q.dificuldade ? `<span class="tag">${NOME_DIF[q.dificuldade] || esc(q.dificuldade)}</span>` : ''}
    ${S.erros.get(q.uid) && !S.erros.get(q.uid).resolvido ? '<span class="tag bad">no caderno de erros</span>' : ''}
  </div>`;
}

function figura(src) { return src ? `<div class="figura"><img src="${esc(src)}" alt="Imagem da questão" loading="lazy"><span class="dica-zoom">toque na imagem para ampliar</span></div>` : ''; }

export function renderQuiz(root) {
  if (!sessao) { ir('/questoes'); return; }
  if (sessao.i >= sessao.itens.length) return renderResultado(root);
  const { q, ordem } = sessao.itens[sessao.i];
  const r = sessao.respondida;
  const total = sessao.itens.length;
  const acertos = sessao.respostas.filter(x => x.ok).length;

  let corpo = '';
  if (q.tipo === 'multipla') {
    corpo = `<div class="alts" role="group" aria-label="Alternativas">${ordem.map((oi, pos) => {
      const alt = q.alternativas[oi];
      let cls = '';
      if (r) { if (alt.correta) cls = 'certa'; else if (sessao.escolha === oi) cls = 'errada'; }
      return `<button class="alt ${cls}" data-a="alt" data-v="${oi}" aria-pressed="${!r && sessao.escolha === oi}" ${r ? 'disabled' : ''}>
        <span class="letra">${LETRAS[pos]}</span><span class="txt">${md(alt.texto)}</span>
        ${r && alt.comentario ? `<span class="coment">${md(alt.comentario)}</span>` : ''}
      </button>`;
    }).join('')}</div>`;
  } else if (q.tipo === 'certo_errado') {
    corpo = `<div class="alts ce" role="group" aria-label="Certo ou errado">${[[true, 'Certo'], [false, 'Errado']].map(([v, t]) => {
      let cls = '';
      if (r) { if (q.resposta === v) cls = 'certa'; else if (sessao.escolha === v) cls = 'errada'; }
      return `<button class="alt ${cls}" data-a="ce" data-v="${v}" aria-pressed="${!r && sessao.escolha === v}" ${r ? 'disabled' : ''}>${t}</button>`;
    }).join('')}</div>`;
  } else {
    corpo = `<label class="campo" style="margin-top:12px"><span>Sua resposta <span class="mudo">(opcional, para comparar)</span></span>
      <textarea id="discursiva" rows="4" ${sessao.mostrouGabarito ? 'readonly' : ''}>${esc(sessao.textoDiscursiva || '')}</textarea></label>
      ${sessao.mostrouGabarito ? `<div class="gabarito"><div class="rot" style="font-weight:700">Gabarito</div>${md(q.gabarito)}</div>` : ''}`;
  }

  let rodape = '';
  if (r) {
    const ultima = sessao.respostas[sessao.respostas.length - 1];
    const msgCaderno = { entrou: 'Foi para o caderno de erros.', saiu: 'Saiu do caderno de erros! 🎉', avancou: `Caderno de erros: ${ultima.info.streak}/3 acertos.`, 'mesmo-dia': 'No caderno de erros: o acerto conta a partir de amanhã.', 'ja-contou': `Caderno de erros: ${ultima.info.streak}/3 (o acerto de hoje já foi contado).` }[ultima.info.caderno] || '';
    rodape = `
      <div class="feedback ${ultima.ok ? 'ok' : 'bad'}"><span class="res">${ultima.ok ? '✓ Correto' : ultima.parcial ? '◐ Parcial' : '✗ Incorreto'}</span>
        ${msgCaderno ? `<span class="peq"> · ${msgCaderno}</span>` : ''}</div>
      ${q.explicacao ? `<div class="explicacao"><div class="rot">Explicação</div>${md(q.explicacao)}</div>` : ''}
      ${q.referencia ? `<div class="ref">📖 ${esc(q.referencia)}</div>` : ''}
      ${respostasProntas(q)}
      <div class="duvida">${linkDuvida(q)}</div>
      <div class="botoes fixo-baixo"><button class="btn prim bloco" data-a="proxima">${sessao.i + 1 < total ? 'Próxima' : 'Ver resultado'}</button></div>`;
  } else if (q.tipo === 'discursiva') {
    rodape = sessao.mostrouGabarito
      ? `<p class="peq mudo">Compare com o gabarito e avalie com honestidade:</p>
         <div class="notas" style="grid-template-columns:repeat(3,1fr)">
           <button class="nota n3" data-a="auto" data-v="ok">Acertei</button>
           <button class="nota n2" data-a="auto" data-v="parcial">Parcial</button>
           <button class="nota n1" data-a="auto" data-v="errei">Errei</button></div>`
      : `<div class="botoes fixo-baixo"><button class="btn prim bloco" data-a="gabarito">Ver gabarito</button></div>`;
  } else {
    rodape = `<div class="botoes fixo-baixo"><button class="btn prim bloco" data-a="confirmar" ${sessao.escolha == null ? 'disabled' : ''}>Responder</button></div>`;
  }

  root.innerHTML = `
    <div class="sessao-topo">
      <button class="icone-btn" data-a="sair" title="Encerrar sessão" aria-label="Encerrar sessão">✕</button>
      <div class="barra" aria-hidden="true"><i style="width:${pct(sessao.i + (r ? 1 : 0), total)}%"></i></div>
      <span class="cont">${sessao.i + 1}/${total} · ✓${acertos}</span>
    </div>
    <div class="cartao">
      ${metaHtml(q)}
      ${q.caso ? `<div class="caso"><div class="rot">${esc(q.caso.rotulo)}${q.caso.titulo ? ' — ' + esc(q.caso.titulo) : ''} · ${q.caso.n}/${q.caso.total}</div>${md(q.caso.texto)}${figura(q.caso.imagem)}</div>` : ''}
      <div class="enunciado">${md(q.enunciado)}</div>
      ${figura(q.imagem)}
      ${corpo}
      ${rodape}
      <div class="dica-teclas">Atalhos: ${q.tipo === 'multipla' ? 'A–E ou 1–5 escolhem' : q.tipo === 'certo_errado' ? 'C = certo, E = errado' : ''} · Enter confirma/avança · Esc sai</div>
    </div>`;

  const ta = root.querySelector('#discursiva');
  if (ta) ta.oninput = () => { sessao.textoDiscursiva = ta.value; };

  root.onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    acao(b.dataset.a, b.dataset.v, root);
  };
}

function acao(a, v, root) {
  if (!sessao) return;
  const { q } = sessao.itens[sessao.i] || {};
  if (a === 'sair') {
    if (!sessao.respostas.length || confirm('Encerrar a sessão? As respostas dadas ficam salvas.')) {
      if (sessao.respostas.length) { sessao.itens = sessao.itens.slice(0, sessao.respostas.length); sessao.i = sessao.itens.length; renderQuiz(root); }
      else { const o = sessao.origem; sessao = null; ir(o.split('?')[0], Object.fromEntries(new URLSearchParams(o.split('?')[1] || ''))); }
    }
    return;
  }
  if (!q) return;
  if (a === 'alt' && !sessao.respondida) { sessao.escolha = Number(v); }
  else if (a === 'ce' && !sessao.respondida) { sessao.escolha = v === 'true'; }
  else if (a === 'confirmar' && sessao.escolha != null && !sessao.respondida) {
    const ok = q.tipo === 'multipla' ? q.alternativas[sessao.escolha].correta === true : sessao.escolha === q.resposta;
    responder(ok, false);
  } else if (a === 'gabarito') { sessao.mostrouGabarito = true; }
  else if (a === 'auto' && sessao.mostrouGabarito && !sessao.respondida) { responder(v === 'ok', v === 'parcial'); }
  else if (a === 'proxima' && sessao.respondida) {
    sessao.i++; sessao.escolha = null; sessao.respondida = false; sessao.mostrouGabarito = false; sessao.textoDiscursiva = '';
    renderQuiz(root); window.scrollTo(0, 0); return;
  } else return;
  renderQuiz(root);
}

function responder(ok, parcial) {
  const { q } = sessao.itens[sessao.i];
  const info = registrarResposta(q, ok);
  sessao.respostas.push({ uid: q.uid, ok, parcial, escolha: sessao.escolha, info });
  sessao.respondida = true;
}

// Teclado (registrado uma vez pelo app)
export function teclaQuiz(e, root) {
  if (!sessao || e.target.matches('input, textarea, select, a[target]')) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const k = e.key.toLowerCase();
  if (sessao.i >= sessao.itens.length) return false;
  const { q, ordem } = sessao.itens[sessao.i];
  if (k === 'escape') { acao('sair', null, root); return true; }
  if (k === 'enter') {
    if (sessao.respondida) acao('proxima', null, root);
    else if (q.tipo === 'discursiva') { if (!sessao.mostrouGabarito) acao('gabarito', null, root); }
    else acao('confirmar', null, root);
    return true;
  }
  if (sessao.respondida) return false;
  if (q.tipo === 'multipla') {
    let pos = LETRAS.toLowerCase().indexOf(k);
    if (pos < 0 && /^[1-6]$/.test(k)) pos = Number(k) - 1;
    if (pos >= 0 && pos < ordem.length) { acao('alt', ordem[pos], root); return true; }
  } else if (q.tipo === 'certo_errado') {
    if (k === 'c' || k === '1') { acao('ce', 'true', root); return true; }
    if (k === 'e' || k === '2') { acao('ce', 'false', root); return true; }
  } else if (sessao.mostrouGabarito) {
    if (k === '1') { acao('auto', 'ok', root); return true; }
    if (k === '2') { acao('auto', 'parcial', root); return true; }
    if (k === '3') { acao('auto', 'errei', root); return true; }
  }
  return false;
}

function renderResultado(root) {
  const resp = sessao.respostas;
  const ok = resp.filter(r => r.ok).length;
  const p = pct(ok, resp.length);
  const min = Math.max(1, Math.round((Date.now() - sessao.inicio) / 60000));
  const erradas = resp.filter(r => !r.ok).map(r => C.Q.get(r.uid)).filter(Boolean);
  root.innerHTML = `
    <div class="cabecalho"><h1>Resultado</h1><p>${esc(sessao.titulo)}</p></div>
    <div class="cartao placar">
      <div class="num" style="color:${p >= 70 ? 'var(--ok)' : p >= 50 ? 'var(--warn)' : 'var(--bad)'}">${p}%</div>
      <div>${ok} de ${plural(resp.length, 'questão', 'questões')} · ${min} min</div>
      ${erradas.length ? `<p class="peq mudo">${plural(erradas.length, 'questão foi', 'questões foram')} para o caderno de erros.</p>` : resp.length ? '<p class="peq">Gabaritou! 🎉</p>' : ''}
      <div class="botoes" style="justify-content:center">
        ${erradas.length ? '<button class="btn prim" data-a="refazer">Refazer as erradas</button>' : ''}
        <button class="btn" data-a="nova">Nova sessão</button>
        <a class="btn" href="#/">Início</a>
      </div>
    </div>
    ${resp.length ? `<div class="cartao"><h2>Revisão</h2><ul class="lista res-lista">${resp.map((r, i) => {
      const q = C.Q.get(r.uid);
      if (!q) return '';
      return `<li><span class="ic ${r.ok ? 'ok' : 'bad'}">${r.ok ? '✓' : r.parcial ? '◐' : '✗'}</span>
        <details style="flex:1;min-width:0"><summary style="font-weight:500">${i + 1}. ${esc(resumo((q.caso ? '[Caso] ' : '') + q.enunciado, 140))}</summary>
        ${revisaoItem(q, r)}</details></li>`;
    }).join('')}</ul></div>` : ''}`;
  root.onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    if (b.dataset.a === 'refazer') iniciarQuestoes(erradas, { titulo: 'Refazendo erradas', aleatorio: false, origem: sessao.origem });
    if (b.dataset.a === 'nova') { const o = sessao.origem; sessao = null; location.hash = '#' + (o.startsWith('/quiz') ? '/questoes' : o); }
  };
}

// Mostra questão já resolvida com gabarito (resultado, biblioteca, caderno).
export function revisaoItem(q, r) {
  let corpo = '';
  if (q.caso) corpo += `<div class="caso"><div class="rot">${esc(q.caso.rotulo)} · ${q.caso.n}/${q.caso.total}</div>${md(q.caso.texto)}${figura(q.caso.imagem)}</div>`;
  corpo += `<div class="enunciado">${md(q.enunciado)}</div>${figura(q.imagem)}`;
  if (q.tipo === 'multipla') {
    corpo += `<div class="alts">${q.alternativas.map((a, i) => `<div class="alt ${a.correta ? 'certa' : r && r.escolha === i ? 'errada' : ''}"><span class="letra">${LETRAS[i]}</span><span class="txt">${md(a.texto)}</span>${a.comentario ? `<span class="coment">${md(a.comentario)}</span>` : ''}</div>`).join('')}</div>`;
  } else if (q.tipo === 'certo_errado') {
    corpo += `<p><b>Gabarito:</b> ${q.resposta ? 'Certo' : 'Errado'}</p>`;
  } else {
    corpo += `<div class="gabarito"><b>Gabarito</b>${md(q.gabarito)}</div>`;
  }
  if (q.explicacao) corpo += `<div class="explicacao"><div class="rot">Explicação</div>${md(q.explicacao)}</div>`;
  if (q.referencia) corpo += `<div class="ref">📖 ${esc(q.referencia)}</div>`;
  corpo += respostasProntas(q);
  corpo += `<div class="duvida">${linkDuvida(q)}</div>`;
  return corpo;
}

// ===== Caderno de erros =====
export function renderErros(root) {
  const pend = errosPendentes();
  const hoje = errosParaHoje();
  const hojeSet = new Set(hoje.map(e => e.id));
  const resolvidos = [...S.erros.values()].filter(e => e.resolvido).length;
  const porMateria = new Map();
  for (const e of pend) {
    const q = C.Q.get(e.id);
    if (!porMateria.has(q.materia)) porMateria.set(q.materia, []);
    porMateria.get(q.materia).push({ e, q });
  }
  const orfaos = [...S.erros.values()].filter(e => !e.resolvido && !C.Q.has(e.id)).length;

  root.innerHTML = `
    <div class="cabecalho"><h1>Caderno de erros</h1>
      <p>Toda questão errada vem para cá e só sai depois de <b>3 acertos em dias diferentes</b>.</p></div>
    <div class="grade">
      <div class="cartao kpi"><div class="num">${hoje.length}</div><div class="rot">para refazer hoje</div></div>
      <div class="cartao kpi"><div class="num">${pend.length}</div><div class="rot">no caderno</div></div>
      <div class="cartao kpi"><div class="num">${resolvidos}</div><div class="rot">já superadas</div></div>
    </div>
    ${pend.length ? `
      <div class="botoes" style="margin:0 0 14px">
        <button class="btn prim" data-a="hoje" ${hoje.length ? '' : 'disabled'}>Refazer as de hoje (${hoje.length})</button>
        <button class="btn" data-a="todas">Refazer todas (${pend.length})</button>
      </div>
      ${[...porMateria.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')).map(([m, itens]) => `
        <div class="cartao">
          <div class="entre"><h2 style="margin:0">${esc(m)}</h2><button class="btn peq" data-a="materia" data-v="${esc(m)}">Refazer ${itens.length}</button></div>
          <ul class="lista" style="margin-top:8px">${itens.sort((a, b) => b.e.vezes - a.e.vezes).map(({ e, q }) => `
            <li><details><summary class="peq" style="font-weight:500;padding:10px 0">
              <span title="acertos seguidos">${'●'.repeat(e.streak || 0)}${'○'.repeat(3 - (e.streak || 0))}</span>
              ${esc(resumo((q.caso ? '[Caso] ' : '') + q.enunciado, 120))}
              <span class="tag">${esc(q.tema)}</span> ${e.vezes > 1 ? `<span class="tag bad">errou ${e.vezes}×</span>` : ''} ${hojeSet.has(e.id) ? '' : '<span class="tag">amanhã</span>'}
            </summary>${revisaoItem(q)}</details></li>`).join('')}</ul>
        </div>`).join('')}
    ` : `<div class="cartao vazio"><div class="grande">✨</div><p>Caderno vazio.</p><p class="peq">Quando você errar uma questão, ela aparece aqui.</p></div>`}
    ${orfaos ? `<p class="peq mudo">${plural(orfaos, 'erro se refere', 'erros se referem')} a questões que não estão mais carregadas.</p>` : ''}`;

  root.onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    const pega = lista => lista.map(x => C.Q.get(x.id)).filter(Boolean);
    if (a === 'hoje') iniciarQuestoes(pega(hoje), { titulo: 'Caderno de erros — hoje', origem: '/erros' });
    if (a === 'todas') iniciarQuestoes(pega(pend), { titulo: 'Caderno de erros', origem: '/erros' });
    if (a === 'materia') iniciarQuestoes(pega(pend.filter(x => x.m === b.dataset.v || C.Q.get(x.id)?.materia === b.dataset.v)), { titulo: `Caderno de erros — ${b.dataset.v}`, origem: '/erros' });
  };
}
