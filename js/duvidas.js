// Links para o chat de dúvidas (página privada no claude.ai; fonte em ferramentas/duvidas).
// O item vai no # do endereço: i-<pacote>--<item> ou t-<matéria>--<tema>.

import { esc, slug } from './util.js';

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
