// Calendário de provas: cadastro, contagem regressiva, prontidão e priorização das revisões.

import { S, salvar } from './db.js';
import { materias, gruposDe, chaveTema, noEscopo, todosCards, todasQuestoes } from './content.js';
import { esc, diasAte, fmtData, rotuloDias, uid, pct, toast, ir } from './util.js';

export function provasAtivas() { return [...S.provas.values()].filter(p => !p.excluida); }
export function provasFuturas() {
  return provasAtivas().filter(p => diasAte(p.data) >= 0).sort((a, b) => a.data.localeCompare(b.data));
}
export function provasDoItem(item) { return provasFuturas().filter(p => noEscopo(item, p)); }

// Limite de intervalo (dias) para que o card reapareça antes da prova.
export function capPara(item) {
  const ps = provasDoItem(item);
  if (!ps.length) return null;
  const d = diasAte(ps[0].data);
  return Math.max(1, Math.floor(d / 2));
}
// Menor = mais urgente.
export function prioridade(item) {
  const ps = provasDoItem(item);
  return ps.length ? diasAte(ps[0].data) : 9999;
}

export function descreverEscopo(p) {
  const ms = p.materias || [], ts = p.temas || [];
  const partes = [];
  const materiasComTema = new Set(ts.map(t => t.split('|')[0]));
  for (const m of materiasComTema) partes.push(`${m}: ${ts.filter(t => t.startsWith(m + '|')).map(t => t.split('|')[1]).join(', ')}`);
  for (const m of ms) if (!materiasComTema.has(m)) partes.push(`${m} (tudo)`);
  return partes.length ? partes.join(' • ') : 'Todo o conteúdo';
}

export function prontidao(p) {
  const ks = todosCards().filter(k => noEscopo(k, p));
  const qs = todasQuestoes().filter(q => noEscopo(q, p));
  const estudados = ks.filter(k => { const s = S.cards.get(k.uid); return s && s.state !== 'new'; }).length;
  const ids = new Set(qs.map(q => q.uid));
  const resp = S.log.filter(e => e.kind === 'q' && ids.has(e.id));
  const distintas = new Set(resp.map(e => e.id)).size;
  const acertos = resp.filter(e => e.ok).length;
  return { cards: ks.length, estudados, questoes: qs.length, respondidas: distintas, acerto: resp.length ? pct(acertos, resp.length) : null, nResp: resp.length };
}

function contagemHtml(d) {
  if (d < 0) return `<div class="contagem passou"><b>✓</b><small>passou</small></div>`;
  if (d === 0) return `<div class="contagem urg"><b>Hoje</b><small>boa prova!</small></div>`;
  return `<div class="contagem ${d <= 7 ? 'urg' : ''}"><b>${d}</b><small>${d === 1 ? 'dia' : 'dias'}</small></div>`;
}

let editando = null; // null | 'nova' | id

export function renderProvas(root) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  if (params.get('nova') === '1' && editando == null) editando = 'nova';
  const lista = provasAtivas().sort((a, b) => {
    const da = diasAte(a.data), db = diasAte(b.data);
    if ((da < 0) !== (db < 0)) return da < 0 ? 1 : -1;
    return da < 0 ? b.data.localeCompare(a.data) : a.data.localeCompare(b.data);
  });

  root.innerHTML = `
    <div class="cabecalho entre">
      <div><h1>Provas</h1><p>As revisões priorizam o conteúdo das provas mais próximas.</p></div>
      ${editando ? '' : '<button class="btn prim" data-a="nova">+ Nova prova</button>'}
    </div>
    ${editando ? formHtml(editando === 'nova' ? null : S.provas.get(editando)) : ''}
    ${lista.length ? lista.map(cartaoProva).join('') : (editando ? '' : `
      <div class="cartao vazio"><div class="grande">📅</div><p>Nenhuma prova cadastrada.</p>
      <p class="peq">Cadastre a data e as matérias: o app passa a encurtar os intervalos dos flashcards desse conteúdo para você chegar revisado.</p></div>`)}
  `;

  root.onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a, id = b.dataset.id;
    if (a === 'nova') { editando = 'nova'; renderProvas(root); }
    else if (a === 'editar') { editando = id; renderProvas(root); window.scrollTo(0, 0); }
    else if (a === 'cancelar') { editando = null; history.replaceState(null, '', '#/provas'); renderProvas(root); }
    else if (a === 'excluir') {
      const p = S.provas.get(id);
      if (p && confirm(`Excluir a prova "${p.nome}"?`)) { salvar('provas', { ...p, excluida: true, atualizado: Date.now() }); editando = null; renderProvas(root); toast('Prova excluída'); }
    } else if (a === 'cards') {
      import('./cards.js').then(m => m.iniciarCards({ escopo: S.provas.get(id), modo: 'tudo', titulo: S.provas.get(id).nome }));
    } else if (a === 'questoes') { ir('/questoes', { prova: id }); }
    else if (a === 'chip-m') {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', on);
      const bloco = root.querySelector(`[data-temas-de="${CSS.escape(b.dataset.v)}"]`);
      if (bloco) bloco.hidden = !on;
    } else if (a === 'chip-t') { b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); }
  };

  const form = root.querySelector('form');
  if (form) form.onsubmit = e => {
    e.preventDefault();
    const nome = form.nome.value.trim();
    const data = form.data.value;
    const ms = [...root.querySelectorAll('[data-a="chip-m"][aria-pressed="true"]')].map(x => x.dataset.v);
    const ts = [...root.querySelectorAll('[data-a="chip-t"][aria-pressed="true"]')].map(x => x.dataset.v).filter(t => ms.includes(t.split('|')[0]));
    if (!nome) return toast('Dê um nome para a prova');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return toast('Escolha a data da prova');
    if (!ms.length && materias().length) return toast('Escolha ao menos uma matéria');
    const id = editando === 'nova' ? uid() : editando;
    const antigo = S.provas.get(id) || {};
    salvar('provas', { ...antigo, id, nome, data, materias: ms, temas: ts, criado: antigo.criado || Date.now(), atualizado: Date.now(), excluida: false });
    editando = null;
    history.replaceState(null, '', '#/provas');
    toast(diasAte(data) < 0 ? 'Prova salva (a data já passou)' : 'Prova salva');
    renderProvas(root);
  };
}

function formHtml(p) {
  const ms = materias();
  const sel = new Set(p?.materias || []), selT = new Set(p?.temas || []);
  return `
  <form class="cartao" autocomplete="off">
    <h2>${p ? 'Editar prova' : 'Nova prova'}</h2>
    <label class="campo"><span>Nome</span><input type="text" name="nome" maxlength="80" placeholder="Ex.: Prova M1 — Anatomia" value="${esc(p?.nome || '')}" required></label>
    <label class="campo"><span>Data</span><input type="date" name="data" value="${esc(p?.data || '')}" required></label>
    <div class="campo-grupo">
      <div class="tit">Matérias</div>
      ${ms.length ? `<div class="chips">${ms.map(m => `<button type="button" class="chip" data-a="chip-m" data-v="${esc(m)}" aria-pressed="${sel.has(m)}">${esc(m)}</button>`).join('')}</div>` : '<p class="mudo peq">Ainda não há conteúdo carregado.</p>'}
    </div>
    ${ms.map(m => `
      <div class="campo-grupo" data-temas-de="${esc(m)}" ${sel.has(m) ? '' : 'hidden'}>
        <div class="tit">Temas de ${esc(m)} <span class="mudo peq">(nenhum marcado = matéria inteira)</span></div>
        ${gruposDe(m).map(([g, nos]) => `${g ? `<div class="grupo-rot"><span>${esc(g)}</span></div>` : ''}
        <div class="chips">${nos.map(n => { const k = chaveTema(m, n.tema); return `<button type="button" class="chip" data-a="chip-t" data-v="${esc(k)}" aria-pressed="${selT.has(k)}">${esc(n.tema)}</button>`; }).join('')}</div>`).join('')}
      </div>`).join('')}
    <div class="botoes">
      <button class="btn prim" type="submit">Salvar</button>
      <button class="btn" type="button" data-a="cancelar">Cancelar</button>
      ${p ? `<button class="btn perigo" type="button" data-a="excluir" data-id="${esc(p.id)}">Excluir</button>` : ''}
    </div>
  </form>`;
}

function cartaoProva(p) {
  const d = diasAte(p.data);
  const pr = prontidao(p);
  const pc = pct(pr.estudados, pr.cards);
  return `
  <div class="cartao ${d < 0 ? 'passada' : ''}">
    <div class="linha" style="align-items:flex-start;flex-wrap:nowrap">
      ${contagemHtml(d)}
      <div style="flex:1;min-width:0">
        <h2 style="margin-bottom:2px">${esc(p.nome)}</h2>
        <div class="mudo peq">${fmtData(p.data, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })} · ${rotuloDias(d)}</div>
        <div class="peq" style="margin-top:4px">${esc(descreverEscopo(p))}</div>
      </div>
    </div>
    ${pr.cards || pr.questoes ? `
    <hr>
    <div class="peq">
      ${pr.cards ? `<div class="entre"><span>Flashcards vistos</span><span>${pr.estudados}/${pr.cards} (${pc}%)</span></div><div class="barra" style="margin:4px 0 10px"><i style="width:${pc}%"></i></div>` : ''}
      ${pr.questoes ? `<div class="entre"><span>Questões feitas</span><span>${pr.respondidas}/${pr.questoes}${pr.acerto != null ? ` · ${pr.acerto}% de acerto` : ''}</span></div><div class="barra" style="margin-top:4px"><i style="width:${pct(pr.respondidas, pr.questoes)}%"></i></div>` : ''}
    </div>` : '<p class="mudo peq">Não há conteúdo carregado para esse escopo ainda.</p>'}
    <div class="botoes">
      ${d >= 0 && pr.cards ? `<button class="btn prim peq" data-a="cards" data-id="${esc(p.id)}">Revisar flashcards</button>` : ''}
      ${d >= 0 && pr.questoes ? `<button class="btn peq" data-a="questoes" data-id="${esc(p.id)}">Fazer questões</button>` : ''}
      <button class="btn peq" data-a="editar" data-id="${esc(p.id)}">Editar</button>
    </div>
  </div>`;
}

export function resetEdicaoProva() { editando = null; }
