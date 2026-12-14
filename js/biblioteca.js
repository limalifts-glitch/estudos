// Biblioteca: matérias → temas, busca e página do tema (estudar / ver conteúdo).

import { S, salvar } from './db.js';
import { C, modulos, moduloEscolhido, chaveTema, reconstruir, gruposDe, NOME_TIPO } from './content.js';
import { contarDevidos, iniciarCards, frenteVerso } from './cards.js';
import { iniciarQuestoes, revisaoItem } from './quiz.js';
import { linkDuvidaTema } from './duvidas.js';
import { AVISO } from './colegas.js';
import { esc, md, normalizar, resumo, pct, plural, rota, parametros, toast, fmtData } from './util.js';

function acertoDe(qs) {
  const ids = new Set(qs.map(q => q.uid));
  let n = 0, ok = 0;
  for (const e of S.log) if (e.kind === 'q' && ids.has(e.id)) { n++; if (e.ok) ok++; }
  return n ? pct(ok, n) : null;
}

let filtroModulo = '';
const filtroAtivo = () => moduloEscolhido() ? '' : filtroModulo;

function itemTema(n) {
  const m = n.materia;
  const { devidos, novos } = contarDevidos({ materias: [m], temas: [chaveTema(m, n.tema)] });
  const ac = acertoDe(n.q);
  return `<li><a class="item-link" href="${rota('/tema', { m, t: n.tema })}">
    <span><span class="tit">${esc(n.tema)}</span>
    <br><span class="sub">${n.q.length} questões · ${n.k.length} cards${ac != null ? ` · ${ac}% de acerto` : ''}${n.packs.some(p => p.origem === 'local') ? ' · <span class="tag">local</span>' : ''}</span></span>
    <span class="linha">${devidos ? `<span class="tag warn" title="cards para revisar hoje">${devidos} hoje</span>` : ''}${novos ? `<span class="tag" title="cards nunca vistos">${novos} novos</span>` : ''}<span class="seta">›</span></span></a></li>`;
}

export function renderBiblioteca(root) {
  const mods = modulos();
  const busca = parametros().get('busca') || '';

  const desenhar = termo => {
    const nt = normalizar(termo);
    let corpo = '';
    if (nt.length >= 2) {
      const palavras = nt.split(' ').filter(Boolean);
      const bate = it => palavras.every(p => it.busca.includes(p)) && (!filtroAtivo() || it.modulo === filtroAtivo());
      const qs = [...C.Q.values()].filter(bate).slice(0, 40);
      const ks = [...C.K.values()].filter(bate).filter((k, i, a) => a.findIndex(x => x.nota === k.nota && x.packId === k.packId) === i).slice(0, 40);
      corpo = `<div class="cartao busca-res"><h2>${plural(qs.length + ks.length, 'resultado', 'resultados')}${qs.length + ks.length >= 80 ? '+' : ''}</h2>
        ${!qs.length && !ks.length ? '<p class="mudo">Nada encontrado.</p>' : ''}
        <ul class="lista">
        ${qs.map(q => `<li><details><summary style="font-weight:500;padding:10px 0"><span class="tag">questão</span> ${esc(resumo(q.enunciado, 120))}<div class="alvo">${esc(q.materia)} › ${esc(q.tema)}</div></summary>${revisaoItem(q)}</details></li>`).join('')}
        ${ks.map(k => { const fv = frenteVerso(k); return `<li><details><summary style="font-weight:500;padding:10px 0"><span class="tag prim">card</span> ${esc(resumo(k.frente || k.texto, 120))}<div class="alvo">${esc(k.materia)} › ${esc(k.tema)}</div></summary>
          <div class="cartao" style="box-shadow:none">${k.tipo === 'cloze' ? fv.verso : `${fv.frente}<hr>${fv.verso}`}${k.extra ? `<div class="mudo peq">${md(k.extra)}</div>` : ''}</div></details></li>`; }).join('')}
        </ul></div>`;
    } else if (!C.arvore.size) {
      corpo = `<div class="cartao vazio"><div class="grande">📚</div><p>Nenhum conteúdo ainda.</p>
        <p class="peq">Mande seus arquivos para o Claude gerar pacotes, ou importe um em <a href="#/ferramentas">Ferramentas</a>.</p></div>`;
    } else {
      for (const [m, temas] of C.arvore) {
        const lista = [...temas.values()].filter(n => !filtroAtivo() || n.modulos.has(filtroAtivo()) || n.packs.some(p => p.modulo === filtroAtivo()));
        if (!lista.length) continue;
        const nq = lista.reduce((a, n) => a + n.q.length, 0), nk = lista.reduce((a, n) => a + n.k.length, 0);
        corpo += `<div class="cartao">
          <div class="entre"><h2 style="margin:0">${esc(m)}</h2><span class="mudo peq">${nq} questões · ${nk} cards</span></div>
          ${gruposDe(m).map(([g, nos]) => {
            const doGrupo = nos.filter(n => lista.includes(n));
            if (!doGrupo.length) return '';
            const itens = `<ul class="lista">${doGrupo.map(itemTema).join('')}</ul>`;
            if (!g) return `<div style="margin-top:6px">${itens}</div>`;
            const gq = doGrupo.reduce((a, n) => a + n.q.length, 0), gk = doGrupo.reduce((a, n) => a + n.k.length, 0);
            return `<details class="grupo" open><summary><span>${esc(g)}</span><span class="mudo peq">${plural(doGrupo.length, 'tema', 'temas')} · ${gq} q · ${gk} c</span></summary>${itens}</details>`;
          }).join('')}</div>`;
      }
    }
    root.querySelector('#bib-corpo').innerHTML = corpo;
  };

  root.innerHTML = `
    <div class="cabecalho"><h1>Biblioteca</h1><p>${C.Q.size} questões e ${C.K.size} flashcards em ${C.arvore.size} ${C.arvore.size === 1 ? 'matéria' : 'matérias'}.</p></div>
    <label class="campo"><span class="sr">Buscar</span><input type="search" id="bib-busca" placeholder="Buscar em questões e cards (ex.: epífise, sinovial)…" value="${esc(busca)}"></label>
    ${mods.length > 1 && !moduloEscolhido() ? `<div class="chips" style="margin-bottom:14px">${['', ...mods].map(x => `<button class="chip" data-mod="${esc(x)}" aria-pressed="${filtroModulo === x}">${x ? esc(x) : 'Todos os módulos'}</button>`).join('')}</div>` : ''}
    <div id="bib-corpo"></div>
    <p class="peq mudo" style="text-align:center;margin-top:18px">${esc(AVISO)}</p>`;
  const inp = root.querySelector('#bib-busca');
  let t;
  inp.oninput = () => { clearTimeout(t); t = setTimeout(() => { history.replaceState(null, '', rota('/biblioteca', { busca: inp.value })); desenhar(inp.value); }, 160); };
  root.onclick = e => {
    const b = e.target.closest('[data-mod]');
    if (!b) return;
    filtroModulo = b.dataset.mod;
    root.querySelectorAll('[data-mod]').forEach(x => x.setAttribute('aria-pressed', x.dataset.mod === filtroModulo));
    desenhar(inp.value);
  };
  desenhar(busca);
}

export function renderTema(root) {
  const p = parametros();
  const m = p.get('m'), t = p.get('t');
  const n = C.arvore.get(m)?.get(t);
  if (!n) { root.innerHTML = `<div class="cartao vazio"><p>Tema não encontrado.</p><a class="btn" href="#/biblioteca">Voltar</a></div>`; return; }
  const escopo = { materias: [m], temas: [chaveTema(m, t)] };
  const { devidos, novos, novosHoje } = contarDevidos(escopo);
  const ac = acertoDe(n.q);
  const tipos = {};
  n.q.forEach(q => { const k = q.caso ? 'caso_clinico' : q.tipo; tipos[k] = (tipos[k] || 0) + 1; });

  root.innerHTML = `
    <div class="cabecalho"><a href="#/biblioteca" class="peq">‹ Biblioteca</a><h1 style="margin-top:4px">${esc(t)}</h1><p>${esc(m)}${n.grupo ? ` › ${esc(n.grupo)}` : ''}</p></div>
    ${n.roteiros.length ? `<details class="cartao roteiro" open><summary><h2>Roteiro</h2><span class="mudo peq">consulta rápida</span></summary>
      ${n.roteiros.map(r => `<div class="roteiro-txt">${md(r.texto)}</div>${n.roteiros.length > 1 ? `<p class="peq mudo">Fonte: ${esc(r.fonte)}</p>` : ''}`).join('')}</details>` : ''}
    <div class="grade">
      <div class="cartao kpi"><div class="num">${n.q.length}</div><div class="rot">questões${ac != null ? ` · ${ac}% acerto` : ''}</div></div>
      <div class="cartao kpi"><div class="num">${devidos}</div><div class="rot">cards para hoje</div></div>
      <div class="cartao kpi"><div class="num">${novos}</div><div class="rot">cards novos</div></div>
    </div>
    <div class="cartao">
      <h2>Estudar</h2>
      <div class="botoes">
        ${n.k.length ? `<button class="btn prim" data-a="cards" ${devidos || novosHoje ? '' : 'disabled'}>Revisar flashcards${devidos || novosHoje ? ` (${devidos + novosHoje})` : ''}</button>
        <button class="btn" data-a="cards-tudo">Rever todos os cards (${n.k.length})</button>` : ''}
        ${n.q.length ? `<a class="btn ${n.k.length ? '' : 'prim'}" href="${rota('/questoes', { m, t })}">Configurar questões</a>
        <button class="btn" data-a="q-rapido">Questões rápidas (10)</button>` : ''}
        ${linkDuvidaTema(m, t, n.packs.every(pk => pk.origem === 'local'))}
      </div>
      ${n.q.length ? `<p class="peq mudo" style="margin-top:10px">${Object.entries(tipos).map(([k, v]) => `${v} ${NOME_TIPO[k].toLowerCase()}`).join(' · ')}</p>` : ''}
    </div>
    <div class="cartao">
      <h2>Fontes</h2>
      <ul class="lista">${n.packs.map(pk => `<li class="entre" style="padding:8px 0">
        <span><b>${esc(pk.fonte || pk.id)}</b><br><span class="mudo peq">${pk.q.length} questões · ${pk.k.length} cards${pk.criadoEm ? ` · ${esc(fmtData(pk.criadoEm))}` : ''}${pk.modulo ? ` · ${esc(pk.modulo)}` : ''}</span></span>
        <span class="linha">${pk.origem === 'local' ? `<span class="tag">local</span><button class="btn peq perigo" data-a="excluir" data-id="${esc(pk.id)}">Excluir</button>` : '<span class="tag ok">site</span>'}</span></li>`).join('')}</ul>
    </div>
    <details class="cartao"><summary>Ver todo o conteúdo (modo leitura)</summary>
      ${n.k.length ? `<h3 style="margin-top:12px">Flashcards</h3><div class="tbl"><table><tbody>${n.k.filter((k, i, a) => a.findIndex(x => x.nota === k.nota && x.packId === k.packId) === i).map(k => { const fv = frenteVerso(k); return `<tr><td>${k.tipo === 'cloze' ? fv.verso : fv.frente}</td><td>${k.tipo === 'cloze' ? (k.extra ? md(k.extra) : '') : fv.verso}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
      ${n.q.length ? `<h3 style="margin-top:16px">Questões</h3>${n.q.map((q, i) => `<details style="border-top:1px solid var(--border);padding:6px 0"><summary style="font-weight:500">${i + 1}. ${esc(resumo((q.caso ? '[Caso] ' : '') + q.enunciado, 120))}</summary>${revisaoItem(q)}</details>`).join('')}` : ''}
    </details>`;

  root.onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'cards') iniciarCards({ escopo, titulo: t });
    if (a === 'cards-tudo') iniciarCards({ escopo, modo: 'tudo', titulo: t });
    if (a === 'q-rapido') iniciarQuestoes(n.q, { titulo: t, limite: 10, origem: location.hash.slice(1) });
    if (a === 'excluir') {
      const reg = S.custom.get(b.dataset.id);
      if (reg && confirm('Excluir este pacote local? O progresso dos cards fica guardado caso você importe de novo.')) {
        salvar('custom', { id: reg.id, excluido: true, atualizado: Date.now() });
        reconstruir();
        toast('Pacote excluído');
        location.hash = '#/biblioteca';
      }
    }
  };
}
