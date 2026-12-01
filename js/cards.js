// Flashcards: fila de revisão espaçada, sessão com virar/notas, desfazer.

import { S, salvar, remover, registrar, desregistrar, getMeta } from './db.js';
import { C, noEscopo, todosCards } from './content.js';
import { agendar, previsoes, estadoNovo } from './srs.js';
import { capPara, prioridade } from './calendar.js';
import { linkDuvida } from './duvidas.js';
import { esc, md, MIN, fimDoDia, inicioDoDia, fmtIntervalo, ir, toast, pct, plural } from './util.js';

const APRENDER_ADIANTADO = 20 * MIN; // cards em aprendizado que vencem em até 20 min entram na sessão
let sessao = null;

export function novosHoje() {
  const ini = inicioDoDia();
  let n = 0;
  for (const s of S.cards.values()) if (s.first >= ini) n++;
  return n;
}
export function limiteNovos() { return Math.max(0, Number(getMeta('novosPorDia', 20)) || 0); }

// Resumo para a tela inicial e biblioteca.
export function contarDevidos(escopo) {
  const fim = fimDoDia(), limiteAprender = Date.now() + APRENDER_ADIANTADO;
  let devidos = 0, novos = 0;
  for (const k of C.K.values()) {
    if (escopo && !noEscopo(k, escopo)) continue;
    const s = S.cards.get(k.uid);
    if (!s || s.state === 'new') novos++;
    else if (s.due <= (s.state === 'review' ? fim : limiteAprender)) devidos++;
  }
  const restam = Math.max(0, limiteNovos() - novosHoje());
  return { devidos, novos, novosHoje: Math.min(novos, restam) };
}

function montarFila(escopo, modo) {
  const agora = Date.now(), fim = fimDoDia();
  const ks = todosCards().filter(k => noEscopo(k, escopo));
  if (modo === 'tudo') {
    // Revisão completa (ex.: véspera de prova): não vistos e vencidos primeiro, depois o resto.
    const peso = k => { const s = S.cards.get(k.uid); if (!s || s.state === 'new') return 0; return s.due <= fim ? 1 : 2; };
    return ks.map(k => ({ k, p: peso(k), d: S.cards.get(k.uid)?.due || 0 })).sort((a, b) => a.p - b.p || a.d - b.d).map(x => x.k.uid);
  }
  const aprendendo = [], revisao = [], novos = [];
  for (const k of ks) {
    const s = S.cards.get(k.uid);
    if (!s || s.state === 'new') novos.push(k);
    else if ((s.state === 'learning' || s.state === 'relearning') && s.due <= agora + APRENDER_ADIANTADO) aprendendo.push({ k, s });
    else if (s.state === 'review' && s.due <= fim) revisao.push({ k, s });
  }
  // Revisões: conteúdo de prova próxima primeiro, depois as mais atrasadas.
  revisao.sort((a, b) => prioridade(a.k) - prioridade(b.k) || a.s.due - b.s.due);
  aprendendo.sort((a, b) => a.s.due - b.s.due);
  const restam = Math.max(0, limiteNovos() - novosHoje());
  novos.sort((a, b) => prioridade(a) - prioridade(b));
  return [...aprendendo.map(x => x.k.uid), ...revisao.map(x => x.k.uid), ...novos.slice(0, restam).map(k => k.uid)];
}

export function iniciarCards({ escopo = null, modo = 'devidos', titulo = 'Flashcards', origem } = {}) {
  const fila = montarFila(escopo, modo);
  if (!fila.length) {
    const { novos } = contarDevidos(escopo);
    toast(novos && modo !== 'tudo' ? 'Limite de cards novos de hoje atingido. Ajuste em Ferramentas.' : 'Nenhum flashcard para revisar agora 🎉');
    return;
  }
  sessao = { titulo, escopo, modo, fila, feitos: 0, acertos: 0, virado: false, desfazer: null, origem: origem || location.hash.slice(1) || '/', inicio: Date.now(), total: fila.length };
  ir('/cards');
}

// ===== Render do card =====
const RE_CLOZE = /\{\{c(\d+)::([\s\S]+?)(?:::([\s\S]+?))?\}\}/g;
function renderCloze(texto, n, revelar) {
  const marcas = [];
  const comMarcas = texto.replace(RE_CLOZE, (_, num, resp, dica) => {
    const i = marcas.length;
    marcas.push({ alvo: Number(num) === n, resp, dica });
    return `\u0001${i}\u0001`;
  });
  return md(comMarcas).replace(/\u0001(\d+)\u0001/g, (_, i) => {
    const m = marcas[Number(i)];
    if (!m.alvo) return esc(m.resp);
    return revelar ? `<span class="cloze-ans">${esc(m.resp)}</span>` : `<span class="cloze">[${esc(m.dica || '…')}]</span>`;
  });
}

export function frenteVerso(k) {
  if (k.tipo === 'cloze') {
    return { frente: renderCloze(k.texto, k.cloze, false), verso: renderCloze(k.texto, k.cloze, true) };
  }
  return { frente: md(k.frente), verso: md(k.verso) };
}

export function renderCards(root) {
  if (!sessao) { ir('/'); return; }
  if (!sessao.fila.length) return renderFim(root);
  const uid = sessao.fila[0];
  const k = C.K.get(uid);
  if (!k) { sessao.fila.shift(); return renderCards(root); }
  const s = S.cards.get(uid) || estadoNovo(uid);
  const cap = capPara(k);
  const v = sessao.virado;
  const fv = frenteVerso(k);
  const prev = v ? previsoes(s, Date.now(), cap) : null;
  const rotulo = s.state === 'new' ? '<span class="tag prim">novo</span>' : s.state === 'review' ? '' : '<span class="tag warn">aprendendo</span>';

  root.innerHTML = `
    <div class="sessao-topo">
      <button class="icone-btn" data-a="sair" title="Encerrar" aria-label="Encerrar sessão">✕</button>
      <div class="barra" aria-hidden="true"><i style="width:${pct(sessao.feitos, sessao.feitos + sessao.fila.length)}%"></i></div>
      <span class="cont">${plural(sessao.fila.length, 'restante', 'restantes')}</span>
    </div>
    <div class="cartao flash" data-a="virar" role="button" tabindex="0" aria-label="${v ? 'Resposta' : 'Toque para ver a resposta'}">
      <div class="meta-q" style="justify-content:center"><span class="tag prim">${esc(k.tema)}</span>${rotulo}${cap ? '<span class="tag warn" title="Intervalo limitado pela prova">prova</span>' : ''}</div>
      ${k.tipo === 'cloze' ? `<div class="frente">${v ? fv.verso : fv.frente}</div>` : `<div class="frente">${fv.frente}</div>${v ? `<div class="verso">${fv.verso}</div>` : ''}`}
      ${k.imagem && (v || k.tipo === 'basico') ? `<div class="figura"><img src="${esc(k.imagem)}" alt="" loading="lazy"></div>` : ''}
      ${v && k.extra ? `<div class="extra">${md(k.extra)}</div>` : ''}
    </div>
    <div class="fixo-baixo">
      ${v ? `<div class="notas">
        ${['Errei', 'Difícil', 'Bom', 'Fácil'].map((t, i) => `<button class="nota n${i + 1}" data-a="nota" data-v="${i + 1}">${t}<small>${fmtIntervalo(prev[i])}</small></button>`).join('')}
      </div>` : `<button class="btn prim bloco" data-a="virar">Mostrar resposta</button>`}
    </div>
    <div class="linha" style="justify-content:space-between;margin-top:10px">
      <span class="dica-teclas" style="margin:0">Espaço vira · 1–4 avaliam · Z desfaz · Esc sai</span>
      <span class="linha">${sessao.desfazer ? '<button class="btn peq" data-a="desfazer">↶ Desfazer</button>' : ''}${v ? linkDuvida(k) : ''}</span>
    </div>`;

  root.onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    acaoCard(b.dataset.a, b.dataset.v, root);
  };
}

function acaoCard(a, v, root) {
  if (!sessao) return;
  if (a === 'sair') {
    const o = sessao.origem; sessao = null;
    location.hash = '#' + (o.startsWith('/cards') ? '/' : o);
    return;
  }
  if (a === 'desfazer' && sessao.desfazer) {
    const d = sessao.desfazer;
    if (d.antes) salvar('cards', d.antes); else remover('cards', d.uid);
    d.log.then(desregistrar);
    sessao.fila = d.fila; sessao.feitos--; if (d.ok) sessao.acertos--;
    sessao.virado = true; sessao.desfazer = null;
    renderCards(root); return;
  }
  if (!sessao.fila.length) return;
  if (a === 'virar') { if (!sessao.virado) { sessao.virado = true; renderCards(root); } return; }
  if (a === 'nota' && sessao.virado) {
    const nota = Number(v);
    const uid = sessao.fila[0];
    const k = C.K.get(uid);
    const antes = S.cards.get(uid) || null;
    const agora = Date.now();
    const novo = agendar(antes || estadoNovo(uid), nota, agora, capPara(k));
    const filaAntes = sessao.fila.slice();
    salvar('cards', novo);
    const log = registrar({ kind: 'c', id: uid, m: k.materia, t: k.tema, ok: nota > 1, r: nota, ts: agora });
    sessao.fila.shift();
    // Ainda em aprendizado e volta logo: reaparece mais tarde nesta sessão.
    if (novo.state !== 'review' && novo.due <= agora + APRENDER_ADIANTADO) {
      const pos = Math.min(sessao.fila.length, nota === 1 ? 3 : 6);
      sessao.fila.splice(pos, 0, uid);
    }
    sessao.feitos++; if (nota > 1) sessao.acertos++;
    sessao.desfazer = { uid, antes, log, fila: filaAntes, ok: nota > 1 };
    sessao.virado = false;
    renderCards(root);
  }
}

export function teclaCards(e, root) {
  if (!sessao || e.target.matches('input, textarea, select, a[target]')) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const k = e.key.toLowerCase();
  if (k === 'escape') { acaoCard('sair', null, root); return true; }
  if (k === 'z') { acaoCard('desfazer', null, root); return true; }
  if (!sessao.fila.length) return false;
  if (k === ' ' || k === 'enter') { if (!sessao.virado) acaoCard('virar', null, root); else if (k === 'enter') acaoCard('nota', '3', root); return true; }
  if (sessao.virado && /^[1-4]$/.test(k)) { acaoCard('nota', k, root); return true; }
  return false;
}

function renderFim(root) {
  const min = Math.max(1, Math.round((Date.now() - sessao.inicio) / 60000));
  const { devidos, novosHoje: nh } = contarDevidos(sessao.escopo);
  root.innerHTML = `
    <div class="cartao placar">
      <div class="num">🎉</div>
      <h1>Sessão concluída</h1>
      <p>${plural(sessao.feitos, 'revisão', 'revisões')} em ${min} min · ${pct(sessao.acertos, sessao.feitos)}% lembrados</p>
      ${devidos || nh ? `<p class="peq mudo">Ainda há ${devidos} para hoje e ${nh} novos disponíveis.</p>` : '<p class="peq mudo">Tudo em dia por hoje.</p>'}
      <div class="botoes" style="justify-content:center">
        ${sessao.desfazer ? '<button class="btn" data-a="desfazer">↶ Desfazer última</button>' : ''}
        ${devidos || nh ? '<button class="btn prim" data-a="mais">Continuar</button>' : ''}
        <a class="btn" href="#/">Início</a>
      </div>
    </div>`;
  root.onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    if (b.dataset.a === 'mais') iniciarCards({ escopo: sessao.escopo, modo: 'devidos', titulo: sessao.titulo, origem: sessao.origem });
    else acaoCard(b.dataset.a, null, root);
  };
}
