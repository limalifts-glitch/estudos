// Utilidades gerais: escape, markdown leve, datas, embaralhar, toast, download.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Formatação de linha (texto já escapado).
function inline(s) {
  return s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/==([^=]+)==/g, '<mark>$1</mark>');
}

const RE_TAB = /^\s*\|/;
const RE_UL = /^\s*[-•]\s+/;
const RE_OL = /^\s*\d+[.)]\s+/;
const RE_H = /^#{1,4}\s+/;

// Markdown leve: parágrafos, quebras de linha, **negrito**, *itálico*, ==marca==, `código`,
// listas (- item / 1. item), títulos (# ...) e tabelas (| a | b |).
export function md(src) {
  if (src == null || src === '') return '';
  const linhas = esc(src).split(/\r?\n/);
  const out = [];
  let i = 0;
  while (i < linhas.length) {
    const l = linhas[i];
    if (!l.trim()) { i++; continue; }
    if (RE_TAB.test(l)) {
      const rows = [];
      while (i < linhas.length && RE_TAB.test(linhas[i])) rows.push(linhas[i++]);
      const cells = r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
      let head = null, body = rows;
      if (rows.length > 1 && /^[\s|:-]+$/.test(rows[1]) && rows[1].includes('-')) { head = cells(rows[0]); body = rows.slice(2); }
      out.push('<div class="tbl"><table>' +
        (head ? '<thead><tr>' + head.map(c => `<th>${inline(c)}</th>`).join('') + '</tr></thead>' : '') +
        '<tbody>' + body.map(r => '<tr>' + cells(r).map(c => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>');
      continue;
    }
    if (RE_UL.test(l)) {
      const it = [];
      while (i < linhas.length && RE_UL.test(linhas[i])) it.push(linhas[i++].replace(RE_UL, ''));
      out.push('<ul>' + it.map(x => `<li>${inline(x)}</li>`).join('') + '</ul>');
      continue;
    }
    if (RE_OL.test(l)) {
      const it = [];
      while (i < linhas.length && RE_OL.test(linhas[i])) it.push(linhas[i++].replace(RE_OL, ''));
      out.push('<ol>' + it.map(x => `<li>${inline(x)}</li>`).join('') + '</ol>');
      continue;
    }
    if (RE_H.test(l)) { out.push(`<p class="h">${inline(l.replace(RE_H, ''))}</p>`); i++; continue; }
    const par = [];
    while (i < linhas.length && linhas[i].trim() && !RE_TAB.test(linhas[i]) && !RE_UL.test(linhas[i]) && !RE_OL.test(linhas[i]) && !RE_H.test(linhas[i])) {
      par.push(inline(linhas[i++]));
    }
    out.push('<p>' + par.join('<br>') + '</p>');
  }
  return out.join('');
}

// Remove marcação para buscas e resumos.
export function textoPuro(s) {
  return String(s ?? '').replace(/\{\{c\d+::(.*?)(?:::.*?)?\}\}/g, '$1').replace(/[*=`#|]/g, ' ').replace(/\s+/g, ' ').trim();
}
export function resumo(s, n = 110) {
  const t = textoPuro(s);
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}
export function normalizar(s) {
  return textoPuro(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// ===== Datas =====
export const MIN = 60e3, HORA = 36e5, DIA = 864e5;
const pad = n => String(n).padStart(2, '0');
export function inicioDoDia(t = Date.now()) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function fimDoDia(t = Date.now()) { return inicioDoDia(t) + DIA - 1; }
export function chaveDia(t = Date.now()) { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function dataDeChave(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); }
// Soma dias de calendário (seguro com horário de verão).
export function somarDias(t, n) { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); }
export function diasAte(chave) { return Math.round((dataDeChave(chave) - inicioDoDia()) / DIA); }
export function fmtData(chaveOuTs, opts = { day: '2-digit', month: 'short', year: 'numeric' }) {
  const t = typeof chaveOuTs === 'string' ? dataDeChave(chaveOuTs) : chaveOuTs;
  return new Date(t).toLocaleDateString('pt-BR', opts);
}
export function fmtIntervalo(ms) {
  if (ms < HORA) return Math.max(1, Math.round(ms / MIN)) + ' min';
  if (ms < DIA) return Math.round(ms / HORA) + ' h';
  const d = Math.round(ms / DIA);
  if (d < 31) return d + ' d';
  if (d < 365) return (d / 30).toFixed(d < 300 ? 1 : 0).replace('.', ',').replace(',0', '') + ' m';
  return (d / 365).toFixed(1).replace('.', ',').replace(',0', '') + ' a';
}
export function rotuloDias(n) {
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'ontem';
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`;
}

// ===== Diversos =====
export function embaralhar(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function slug(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
}
export function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
export function pct(a, b) { return b ? Math.round((a / b) * 100) : 0; }
export function plural(n, um, varios) { return `${n} ${n === 1 ? um : varios}`; }

let toastTimer;
export function toast(msg, ms = 2600) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('vis');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('vis'), ms);
}

export function baixar(nome, texto, tipo = 'application/json') {
  const blob = new Blob([texto], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function lerArquivo(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsText(file);
  });
}

// Lê parâmetros da rota: "#/questoes?m=Anatomia&t=Ossos"
export function parametros() {
  const h = location.hash || '#/';
  const i = h.indexOf('?');
  return new URLSearchParams(i >= 0 ? h.slice(i + 1) : '');
}
export function rota(caminho, params) {
  const q = params ? new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString() : '';
  return '#' + caminho + (q ? '?' + q : '');
}
export function ir(caminho, params) {
  const alvo = rota(caminho, params);
  if (location.hash === alvo) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = alvo;
}
