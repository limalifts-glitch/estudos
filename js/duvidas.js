// Links para o chat de dúvidas (página privada no claude.ai; fonte em ferramentas/duvidas).
// O item vai no # do endereço: i-<pacote>--<item> ou t-<matéria>--<tema>.

import { esc, slug, md, toast } from './util.js';
import { getMeta } from './db.js';
import { desbloqueado } from './protegido.js';

const CHAT = 'https://claude.ai/artifact/WTipWXxBZ3Aq1WVq9h361L';

// O chat só funciona na conta do dono do site: para os colegas, os botões dele somem.
// Dono = aparelho com o conteúdo protegido desbloqueado ou com "Modo do dono" ligado em Ferramentas.
export const ehDono = () => desbloqueado() || getMeta('dono', false) === true;

const link = (url, rotulo, classe) => `<a class="${classe}" href="${esc(url)}" target="_blank" rel="noopener">${rotulo}</a>`;

// Botão "Reportar erro": manda o id do item pelo compartilhamento do aparelho (WhatsApp etc.).
export const botaoReportar = (item, classe = 'btn peq') => `<button type="button" class="${classe}" data-reportar="${esc(item.uid)}">Reportar erro</button>`;

export async function reportar(item) {
  const onde = [item.materia, item.grupo && !item.grupo.includes(':') ? item.grupo : null, item.tema].filter(Boolean).join(' › ');
  const texto = `Erro no app Estudos\nItem: ${item.uid}\n${onde}\n"${String(item.enunciado || item.frente || item.texto || '').replace(/\*\*|==/g, '').replace(/\s+/g, ' ').slice(0, 140)}"\n\nO que está errado: `;
  if (navigator.share) {
    try { await navigator.share({ text: texto }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(texto); toast('Texto do erro copiado: cole no grupo ou mande para quem cuida do app.', 5000); }
  catch { prompt('Copie o texto abaixo e mande para quem cuida do app:', texto); }
}

// Questão ou card. Pacotes locais não estão na base do chat: abre sem item.
export function linkDuvida(item, rotulo = 'Tirar dúvida', classe = 'btn peq') {
  const rep = item.origem === 'local' ? '' : botaoReportar(item, classe);
  if (!ehDono()) return rep;
  if (item.origem === 'local') return link(CHAT, rotulo, classe);
  const id = item.nota || item.grupo.slice(item.packId.length + 1);
  return `${link(`${CHAT}#i-${item.packId}--${id}`, rotulo, classe)} ${rep}`;
}

export function linkDuvidaTema(materia, tema, local = false) {
  if (!ehDono()) return '';
  return link(local ? CHAT : `${CHAT}#t-${slug(materia)}--${slug(tema)}`, 'Tirar dúvida', 'btn');
}

// As 3 perguntas do tira-dúvidas, já respondidas dentro da questão (campo "duvidas" do pacote).
export const PERGUNTAS = [
  ['erradas', 'Por que as outras alternativas estão erradas?'],
  ['zero', 'Explique do zero, em passos curtos'],
  ['banca', 'Que palavra a banca trocaria aqui?'],
];
export function respostasProntas(q) {
  const d = q.duvidas;
  if (!d) return '';
  const itens = PERGUNTAS.filter(([k]) => typeof d[k] === 'string' && d[k].trim());
  if (!itens.length) return '';
  return `<div class="prontas-q"><div class="rot">Tira-dúvidas</div>${itens.map(([k, t]) => `
    <details class="pronta"><summary><span>${k === 'erradas' && q.tipo === 'certo_errado' ? (q.resposta ? 'Por que está certo?' : 'Por que está errado?') : t}</span></summary><div class="roteiro-txt">${md(d[k])}</div></details>`).join('')}</div>`;
}

// Tela "Tira-dúvidas" do app: botão para o chat + perguntas frequentes já respondidas (fechadas; abrem ao tocar).
let prontas = null;
export function renderDuvidas(root) {
  const desenhar = () => {
    root.innerHTML = `
      <div class="cabecalho"><h1>Tira-dúvidas</h1><p>${ehDono() ? 'Respostas prontas abaixo. Para uma dúvida nova, pergunte ao Claude.' : 'Respostas prontas abaixo. Nas questões, depois de responder, abra o "Tira-dúvidas" de cada uma.'}</p></div>
      ${ehDono() ? `<a class="btn prim bloco" href="${CHAT}" target="_blank" rel="noopener">Perguntar ao Claude</a>` : ''}
      <h2 style="margin:22px 0 10px">Perguntas frequentes</h2>
      ${prontas === null ? '<p class="mudo">Carregando…</p>'
        : !prontas.length ? '<p class="mudo">Sem perguntas prontas offline. Conecte-se uma vez para baixar.</p>'
        : prontas.map(p => `
        <details class="cartao pronta">
          <summary><span><small>${esc(p.rotulo)}</small>${esc(p.pergunta)}</span></summary>
          <div class="roteiro-txt">${md(p.resposta)}</div>
        </details>`).join('')}`;
  };
  desenhar();
  if (prontas === null) fetch('conteudo/duvidas.json').then(r => r.ok ? r.json() : []).catch(() => []).then(d => {
    prontas = Array.isArray(d) ? d : [];
    if (root.isConnected && location.hash.startsWith('#/duvidas')) desenhar();
  });
}
