// Painel de desempenho: sequência, atividade, previsão de revisões, acerto por matéria/tema, pontos fracos.

import { S } from './db.js';
import { C } from './content.js';
import { esc, chaveDia, inicioDoDia, somarDias, DIA, pct, plural, fmtData, rota } from './util.js';

export function diasAtivos() {
  const s = new Set();
  for (const e of S.log) s.add(chaveDia(e.ts));
  return s;
}
export function sequencia() {
  const dias = diasAtivos();
  let t = inicioDoDia();
  if (!dias.has(chaveDia(t))) t = somarDias(t, -1); // hoje ainda não estudou: a sequência continua viva
  let n = 0;
  while (dias.has(chaveDia(t))) { n++; t = somarDias(t, -1); }
  return n;
}
export function feitosHoje() {
  const ini = inicioDoDia();
  let q = 0, c = 0;
  for (let i = S.log.length - 1; i >= 0 && S.log[i].ts >= ini; i--) S.log[i].kind === 'q' ? q++ : c++;
  return { q, c };
}

function nivel(n) { return n === 0 ? 0 : n < 10 ? 1 : n < 25 ? 2 : n < 50 ? 3 : 4; }

function heatmap() {
  const semanas = 12;
  const cont = new Map();
  for (const e of S.log) { const k = chaveDia(e.ts); cont.set(k, (cont.get(k) || 0) + 1); }
  const hoje = inicioDoDia();
  const dow = (new Date(hoje).getDay() + 6) % 7; // 0 = segunda
  const inicio = somarDias(hoje, -(semanas - 1) * 7 - dow);
  const cel = 14, gap = 3, esq = 26, topo = 16;
  const W = esq + semanas * (cel + gap), H = topo + 7 * (cel + gap);
  let svg = '', mesAnt = -1;
  for (let w = 0; w < semanas; w++) {
    for (let d = 0; d < 7; d++) {
      const t = somarDias(inicio, w * 7 + d);
      if (t > hoje) continue;
      const k = chaveDia(t), n = cont.get(k) || 0;
      const x = esq + w * (cel + gap), y = topo + d * (cel + gap);
      svg += `<rect class="cel" x="${x}" y="${y}" width="${cel}" height="${cel}" rx="3" fill="var(--seq-${nivel(n)})" data-tip="${esc(fmtData(t, { weekday: 'short', day: '2-digit', month: 'short' }))}: ${plural(n, 'atividade', 'atividades')}"></rect>`;
      if (d === 0) {
        const m = new Date(t).getMonth();
        if (m !== mesAnt) { svg += `<text x="${x}" y="11">${new Date(t).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</text>`; mesAnt = m; }
      }
    }
  }
  ['S', '', 'Q', '', 'S', '', 'D'].forEach((l, d) => { if (l) svg += `<text x="4" y="${topo + d * (cel + gap) + 11}">${l}</text>`; });
  return `<div class="grafico"><svg viewBox="0 0 ${W} ${H}" width="${W * 1.4}" role="img" aria-label="Atividade diária das últimas 12 semanas">${svg}</svg></div>
    <div class="legenda-seq">menos ${[0, 1, 2, 3, 4].map(i => `<i style="background:var(--seq-${i})"></i>`).join('')} mais</div>`;
}

function previsao() {
  const dias = 14;
  const hoje = inicioDoDia();
  const cont = new Array(dias).fill(0);
  for (const s of S.cards.values()) {
    if (s.state === 'new' || !C.K.has(s.id)) continue;
    const i = Math.max(0, Math.floor((inicioDoDia(s.due) - hoje) / DIA + 0.5));
    if (i < dias) cont[i]++;
  }
  const max = Math.max(1, ...cont);
  const bw = 22, gap = 6, esq = 4, H = 120, base = 100;
  const W = esq + dias * (bw + gap);
  let svg = `<line class="grade-l" x1="0" x2="${W}" y1="${base}" y2="${base}"></line>`;
  cont.forEach((n, i) => {
    const x = esq + i * (bw + gap);
    const h = n ? Math.max(4, (n / max) * (base - 18)) : 0;
    const dia = somarDias(hoje, i);
    const rot = i === 0 ? 'hoje' : new Date(dia).getDate();
    const tip = `${i === 0 ? 'Hoje (inclui atrasados)' : fmtData(dia, { weekday: 'short', day: '2-digit', month: 'short' })}: ${plural(n, 'card', 'cards')}`;
    if (h) svg += `<path class="bar" d="M${x},${base} v${-(h - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${h - 4} z" data-tip="${esc(tip)}"></path>`;
    svg += `<rect x="${x}" y="0" width="${bw}" height="${base}" fill="transparent" data-tip="${esc(tip)}"></rect>`;
    if (n === max && n > 0) svg += `<text x="${x + bw / 2}" y="${base - h - 4}" text-anchor="middle" style="fill:var(--text-2);font-weight:600">${n}</text>`;
    svg += `<text x="${x + bw / 2}" y="${base + 14}" text-anchor="middle">${rot}</text>`;
  });
  const total = cont.reduce((a, b) => a + b, 0);
  return { html: `<div class="grafico"><svg viewBox="0 0 ${W} ${H}" width="${W * 1.4}" role="img" aria-label="Previsão de revisões nos próximos 14 dias">${svg}</svg></div>`, total, cont };
}

function acertoPorTema() {
  const desde = Date.now() - 90 * DIA;
  const mat = new Map();
  for (const e of S.log) {
    if (e.kind !== 'q' || e.ts < desde) continue;
    if (!mat.has(e.m)) mat.set(e.m, { n: 0, ok: 0, temas: new Map() });
    const m = mat.get(e.m);
    m.n++; if (e.ok) m.ok++;
    if (!m.temas.has(e.t)) m.temas.set(e.t, { n: 0, ok: 0 });
    const t = m.temas.get(e.t); t.n++; if (e.ok) t.ok++;
  }
  return mat;
}

function maturidade() {
  const r = { novos: 0, aprendendo: 0, jovens: 0, maduros: 0 };
  for (const k of C.K.values()) {
    const s = S.cards.get(k.uid);
    if (!s || s.state === 'new') r.novos++;
    else if (s.state !== 'review') r.aprendendo++;
    else if (s.ivl < 21) r.jovens++;
    else r.maduros++;
  }
  return r;
}

export function renderPainel(root) {
  const desde30 = Date.now() - 30 * DIA, desde7 = Date.now() - 7 * DIA;
  let q30 = 0, ok30 = 0, c7 = 0, q7 = 0;
  for (const e of S.log) {
    if (e.kind === 'q' && e.ts >= desde30) { q30++; if (e.ok) ok30++; if (e.ts >= desde7) q7++; }
    if (e.kind === 'c' && e.ts >= desde7) c7++;
  }
  const seq = sequencia();
  const hoje = feitosHoje();
  const prev = previsao();
  const mat = acertoPorTema();
  const mt = maturidade();
  const totalK = mt.novos + mt.aprendendo + mt.jovens + mt.maduros;
  const fracos = [];
  for (const [m, d] of mat) for (const [t, x] of d.temas) if (x.n >= 5) fracos.push({ m, t, ...x, p: pct(x.ok, x.n) });
  fracos.sort((a, b) => a.p - b.p || b.n - a.n);
  const semDados = !S.log.length;

  root.innerHTML = `
    <div class="cabecalho"><h1>Painel</h1><p>Seu desempenho e o que vem pela frente.</p></div>
    ${semDados ? '<div class="aviso">Comece a fazer questões e flashcards: os gráficos se preenchem sozinhos.</div>' : ''}
    <div class="grade">
      <div class="cartao kpi"><div class="num">${seq}${seq ? ' 🔥' : ''}</div><div class="rot">${seq === 1 ? 'dia seguido' : 'dias seguidos'}</div></div>
      <div class="cartao kpi"><div class="num">${hoje.q + hoje.c}</div><div class="rot">atividades hoje</div></div>
      <div class="cartao kpi"><div class="num">${q30 ? pct(ok30, q30) + '%' : '—'}</div><div class="rot">acerto em questões (30 dias · ${q30})</div></div>
      <div class="cartao kpi"><div class="num">${c7}</div><div class="rot">cards revisados (7 dias) · ${q7} questões</div></div>
    </div>

    <div class="cartao"><h2>Atividade</h2><p class="peq mudo">Questões respondidas + cards revisados por dia, últimas 12 semanas.</p>${heatmap()}</div>

    <div class="cartao"><h2>Revisões previstas</h2><p class="peq mudo">${plural(prev.total, 'card vence', 'cards vencem')} nos próximos 14 dias.</p>${prev.html}
      <details><summary class="peq">Ver como tabela</summary><div class="tbl"><table><thead><tr><th>Dia</th><th>Cards</th></tr></thead><tbody>
      ${prev.cont.map((n, i) => `<tr><td>${i === 0 ? 'Hoje' : fmtData(somarDias(inicioDoDia(), i), { weekday: 'short', day: '2-digit', month: 'short' })}</td><td>${n}</td></tr>`).join('')}
      </tbody></table></div></details></div>

    <div class="cartao"><h2>Acerto por matéria</h2><p class="peq mudo">Últimos 90 dias. Toque na matéria para ver os temas.</p>
      ${mat.size ? [...mat.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')).map(([m, d]) => `
        <details><summary style="font-weight:400;list-style:none">
          <div class="hbar"><span class="nm" title="${esc(m)}"><b>${esc(m)}</b></span><div class="barra"><i style="width:${pct(d.ok, d.n)}%"></i></div><span class="vl">${pct(d.ok, d.n)}% · ${d.n}</span></div>
        </summary>
        ${[...d.temas.entries()].sort((a, b) => pct(a[1].ok, a[1].n) - pct(b[1].ok, b[1].n)).map(([t, x]) => `
          <div class="hbar sub"><span class="nm" title="${esc(t)}">${esc(t)}</span><div class="barra"><i style="width:${pct(x.ok, x.n)}%"></i></div><span class="vl">${pct(x.ok, x.n)}% · ${x.n}</span></div>`).join('')}
        </details>`).join('') : '<p class="mudo peq">Sem questões respondidas ainda.</p>'}
    </div>

    <div class="cartao"><h2>Pontos fracos</h2><p class="peq mudo">Temas com menor acerto (mínimo de 5 respostas).</p>
      ${fracos.length ? `<ul class="lista">${fracos.slice(0, 5).map(f => `<li><a class="item-link" href="${rota('/questoes', { m: f.m, t: f.t })}">
        <span><span class="tit">${esc(f.t)}</span><br><span class="sub">${esc(f.m)} · ${f.p}% de ${f.n}</span></span><span class="btn peq">Treinar</span></a></li>`).join('')}</ul>` : '<p class="mudo peq">Ainda não há dados suficientes.</p>'}
    </div>

    <div class="cartao"><h2>Seus flashcards</h2>
      ${totalK ? `<div class="grade" style="margin:8px 0 0">
        <div class="kpi"><div class="num">${mt.novos}</div><div class="rot">nunca vistos</div></div>
        <div class="kpi"><div class="num">${mt.aprendendo}</div><div class="rot">aprendendo</div></div>
        <div class="kpi"><div class="num">${mt.jovens}</div><div class="rot">jovens (&lt; 21 dias)</div></div>
        <div class="kpi"><div class="num">${mt.maduros}</div><div class="rot">maduros (≥ 21 dias)</div></div>
      </div>` : '<p class="mudo peq">Nenhum flashcard carregado.</p>'}
    </div>`;
}
