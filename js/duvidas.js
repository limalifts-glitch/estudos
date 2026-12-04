// Links para o chat de dúvidas (página privada no claude.ai; fonte em ferramentas/duvidas).
// O item vai no # do endereço: i-<pacote>--<item> ou t-<matéria>--<tema>.

import { esc, slug, md } from './util.js';

const CHAT = 'https://claude.ai/artifact/WTipWXxBZ3Aq1WVq9h361L';

const link = (url, rotulo, classe) => `<a class="${classe}" href="${esc(url)}" target="_blank" rel="noopener">${rotulo}</a>`;

// Questão ou card. Pacotes locais não estão na base do chat: abre sem item.
export function linkDuvida(item, rotulo = 'Tirar dúvida', classe = 'btn peq') {
  if (item.origem === 'local') return link(CHAT, rotulo, classe);
  const id = item.nota || item.grupo.slice(item.packId.length + 1);
  return link(`${CHAT}#i-${item.packId}--${id}`, rotulo, classe);
}

export function linkDuvidaTema(materia, tema, local = false) {
  return link(local ? CHAT : `${CHAT}#t-${slug(materia)}--${slug(tema)}`, 'Tirar dúvida', 'btn');
}

// Tela "Tira-dúvidas" do app: botão para o chat + perguntas frequentes já respondidas (fechadas; abrem ao tocar).
let prontas = null;
export function renderDuvidas(root) {
  const desenhar = () => {
    root.innerHTML = `
      <div class="cabecalho"><h1>Tira-dúvidas</h1><p>Respostas prontas abaixo. Para uma dúvida nova, pergunte ao Claude.</p></div>
      <a class="btn prim bloco" href="${CHAT}" target="_blank" rel="noopener">Perguntar ao Claude</a>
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
