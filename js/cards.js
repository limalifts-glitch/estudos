// Flashcards: fila de revisão espaçada, sessão com virar/notas, desfazer.

import { S, salvar, remover, registrar, desregistrar, getMeta } from './db.js';
import { C, noEscopo, todosCards } from './content.js';
import { agendar, previsoes, estadoNovo } from './srs.js';
import { capPara, prioridade } from './calendar.js';
import { linkDuvida } from './duvidas.js';
import { esc, md, MIN, fimDoDia, inicioDoDia, fmtIntervalo, ir, toast, pct, plural } from './util.js';

const APRENDER_ADIANTADO = 20 * MIN; // cards em aprendizado que vencem em até 20 min entram na sessão (na espera)
const DISTANCIA = 5; // mínimo de outros cards antes de repetir um, enquanto houver cards por fazer
let sessao = null;
let relogio = 0;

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
    const fila = ks.map(k => ({ k, p: peso(k), d: S.cards.get(k.uid)?.due || 0 })).sort((a, b) => a.p - b.p || a.d - b.d).map(x => x.k.uid);
    return separarEspera(fila, agora);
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
  return separarEspera([...aprendendo.map(x => x.k.uid), ...revisao.map(x => x.k.uid), ...novos.slice(0, restam).map(k => k.uid)], agora);
}

// Cards em aprendizado cujo tempo ainda não passou ficam na espera, fora da fila.
function separarEspera(uids, agora) {
  const fila = [], espera = [];
  for (const uid of uids) {
    const s = S.cards.get(uid);
    if (s && (s.state === 'learning' || s.state === 'relearning') && s.due > agora) espera.push({ uid, due: s.due, n: -DISTANCIA, visto: s.last });
    else fila.push(uid);
  }
  return { fila, espera };
}

// Escolhe o próximo card: 1) quem já cumpriu o tempo; 2) cards ainda não feitos; 3) a espera, só se o aluno quiser adiantar.
function proximo(agora = Date.now()) {
  const { fila, espera } = sessao;
  const livre = fila.length === 0;
  const tirar = e => { espera.splice(espera.indexOf(e), 1); return e.uid; };
  const prontos = espera.filter(e => e.due <= agora && (livre || sessao.feitos - e.n >= DISTANCIA)).sort((a, b) => a.due - b.due);
  if (prontos.length) return tirar(prontos[0]);
  if (!livre) {
    // Cloze da mesma nota (c1, c2...) não sai em sequência: um entrega a resposta do outro.
    const i = fila.findIndex(u => !sessao.recentes.includes(chaveNota(u)));
    return fila.splice(Math.max(0, i), 1)[0];
  }
  if (sessao.adiantar) {
    const e = espera.filter(x => x.uid !== sessao.ultimo).sort((a, b) => a.visto - b.visto)[0];
    if (e) return tirar(e);
    sessao.adiantar = false;
  }
  return null;
}
const chaveNota = uid => uid.replace(/~c\d+$/, '');
const restantes = () => sessao.fila.length + sessao.espera.length + (sessao.atual ? 1 : 0);

export function iniciarCards({ escopo = null, modo = 'devidos', titulo = 'Flashcards', origem } = {}) {
  const { fila, espera } = montarFila(escopo, modo);
  if (!fila.length && !espera.length) {
    const { novos } = contarDevidos(escopo);
    toast(novos && modo !== 'tudo' ? 'Limite de cards novos de hoje atingido. Ajuste em Ferramentas.' : 'Nenhum flashcard para revisar agora 🎉');
    return;
  }
  sessao = { titulo, escopo, modo, fila, espera, atual: null, ultimo: null, recentes: [], adiantar: false, feitos: 0, acertos: 0, virado: false, desfazer: null, origem: origem || location.hash.slice(1) || '/', inicio: Date.now() };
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
  clearTimeout(relogio);
  if (!sessao.atual) { sessao.atual = proximo(); sessao.virado = false; }
  if (!sessao.atual) return sessao.espera.length ? renderPausa(root) : renderFim(root);
  const uid = sessao.atual;
  const k = C.K.get(uid);
  if (!k) { sessao.atual = null; return renderCards(root); }
  const s = S.cards.get(uid) || estadoNovo(uid);
  const cap = capPara(k);
  const v = sessao.virado;
  const fv = frenteVerso(k);
  const prev = v ? previsoes(s, Date.now(), cap) : null;
  const rotulo = s.state === 'new' ? '<span class="tag prim">novo</span>' : s.state === 'review' ? '' : '<span class="tag warn">aprendendo</span>';

  root.innerHTML = `
    <div class="sessao-topo">
      <button class="icone-btn" data-a="sair" title="Encerrar" aria-label="Encerrar sessão">✕</button>
      <div class="barra" aria-hidden="true"><i style="width:${pct(sessao.feitos, sessao.feitos + restantes())}%"></i></div>
      <span class="cont">${plural(restantes(), 'restante', 'restantes')}</span>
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
    const o = sessao.origem; sessao = null; clearTimeout(relogio);
    location.hash = '#' + (o.startsWith('/cards') ? '/' : o);
    return;
  }
  if (a === 'desfazer' && sessao.desfazer) {
    const d = sessao.desfazer;
    if (d.antes) salvar('cards', d.antes); else remover('cards', d.uid);
    d.log.then(desregistrar);
    Object.assign(sessao, d.estado);
    sessao.virado = true; sessao.desfazer = null;
    renderCards(root); return;
  }
  if (a === 'adiantar') { sessao.adiantar = true; renderCards(root); return; }
  if (!sessao.atual) return;
  if (a === 'virar') { if (!sessao.virado) { sessao.virado = true; renderCards(root); } return; }
  if (a === 'nota' && sessao.virado) {
    const nota = Number(v);
    const uid = sessao.atual;
    const k = C.K.get(uid);
    const antes = S.cards.get(uid) || null;
    const agora = Date.now();
    const novo = agendar(antes || estadoNovo(uid), nota, agora, capPara(k));
    const estado = { atual: uid, ultimo: sessao.ultimo, fila: sessao.fila.slice(), espera: sessao.espera.slice(), recentes: sessao.recentes.slice(), adiantar: sessao.adiantar, feitos: sessao.feitos, acertos: sessao.acertos };
    salvar('cards', novo);
    const log = registrar({ kind: 'c', id: uid, m: k.materia, t: k.tema, ok: nota > 1, r: nota, ts: agora });
    sessao.atual = null; sessao.ultimo = uid;
    sessao.recentes = [...sessao.recentes, chaveNota(uid)].slice(-DISTANCIA);
    sessao.feitos++; if (nota > 1) sessao.acertos++;
    // Ainda em aprendizado: volta nesta sessão, depois do tempo mostrado no botão.
    if (novo.state !== 'review' && novo.due <= agora + APRENDER_ADIANTADO) sessao.espera.push({ uid, due: novo.due, n: sessao.feitos, visto: agora });
    sessao.desfazer = { uid, antes, log, estado };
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
  if (!sessao.atual) { if (k === 'enter' && sessao.espera.length && !e.target.matches('button, a')) { acaoCard('adiantar', null, root); return true; } return false; }
  if (k === ' ' || k === 'enter') { if (!sessao.virado) acaoCard('virar', null, root); else if (k === 'enter') acaoCard('nota', '3', root); return true; }
  if (sessao.virado && /^[1-4]$/.test(k)) { acaoCard('nota', k, root); return true; }
  return false;
}

// Só restam cards cujo tempo ainda não passou: espera (e continua sozinho) ou adianta, se o aluno quiser.
function renderPausa(root) {
  const agora = Date.now();
  const prox = Math.min(...sessao.espera.map(e => e.due));
  const desta = sessao;
  root.innerHTML = `
    <div class="cartao placar">
      <h1>Por agora, é só</h1>
      <p>${sessao.espera.length === 1 ? 'Falta 1 card, que volta' : `Faltam ${sessao.espera.length} cards. O primeiro volta`} em <b>${fmtIntervalo(Math.max(MIN, Math.ceil((prox - agora) / MIN) * MIN))}</b>.</p>
      <p class="peq mudo">Se você deixar esta tela aberta, a revisão continua sozinha.</p>
      <div class="botoes" style="justify-content:center">
        ${sessao.espera.some(e => e.uid !== sessao.ultimo) ? '<button class="btn prim" data-a="adiantar">Adiantar</button>' : ''}
        ${sessao.desfazer ? '<button class="btn" data-a="desfazer">↶ Desfazer última</button>' : ''}
        <button class="btn" data-a="sair">Encerrar</button>
      </div>
    </div>`;
  root.onclick = e => { const b = e.target.closest('[data-a]'); if (b) acaoCard(b.dataset.a, null, root); };
  clearTimeout(relogio);
  relogio = setTimeout(() => { if (sessao === desta && !sessao.atual && location.hash.startsWith('#/cards')) renderCards(root); }, Math.min(15000, Math.max(300, prox - agora + 50)));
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
