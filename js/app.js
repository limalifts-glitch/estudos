// App: inicialização, roteador, tela inicial, atalhos de teclado, dicas de gráfico e service worker.

import { S, carregarTudo, getMeta } from './db.js';
import { C, carregarConteudo, moduloEscolhido } from './content.js';
import { renderConfig, renderQuiz, renderErros, errosParaHoje, errosPendentes, teclaQuiz } from './quiz.js';
import { renderCards, iniciarCards, contarDevidos, teclaCards } from './cards.js';
import { renderProvas, provasFuturas, resetEdicaoProva } from './calendar.js';
import { renderPainel, sequencia, feitosHoje } from './stats.js';
import { renderBiblioteca, renderTema } from './biblioteca.js';
import { atualizarProtegido } from './protegido.js';
import { iniciarSync, aoSincronizar } from './sync.js';
import { renderDuvidas, ehDono, reportar } from './duvidas.js';
import { renderBoasVindas, renderGerar, precisaBoasVindas } from './colegas.js';
import { renderCriar, renderFerramentas, aplicarTema } from './ferramentas.js';
import { esc, diasAte, rotuloDias, fmtData, plural, rota, toast } from './util.js';

const tela = document.getElementById('tela');

function renderInicio(root) {
  const { devidos, novosHoje } = contarDevidos(null);
  const erros = errosParaHoje().length, errosTot = errosPendentes().length;
  const provas = provasFuturas();
  const prox = provas[0];
  const seq = sequencia();
  const hoje = feitosHoje();
  const h = new Date().getHours();
  const saud = h < 5 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const vazio = !C.Q.size && !C.K.size;
  const totalHoje = devidos + novosHoje;

  let banner = '';
  if (C.erroCarga === 'file') banner = `<div class="aviso bad"><b>Abra pelo atalho "abrir.bat" ou pelo endereço do site.</b><br>Aberto direto do arquivo, o navegador bloqueia o carregamento do conteúdo e o modo offline.</div>`;
  else if (C.erroCarga) banner = `<div class="aviso warn">Sem conexão e sem cópia salva do conteúdo (${esc(C.erroCarga)}). Conecte-se uma vez para baixar.</div>`;
  if (C.avisos.some(a => a.tipo === 'bad')) banner += `<div class="aviso warn">Alguns pacotes têm problemas. Veja em <a href="#/ferramentas">Ferramentas</a>.</div>`;

  root.innerHTML = `
    <div class="cabecalho"><h1>${saud}!</h1><p>${fmtData(Date.now(), { weekday: 'long', day: '2-digit', month: 'long' })}${seq ? ` · 🔥 ${plural(seq, 'dia seguido', 'dias seguidos')}` : ''}${hoje.q + hoje.c ? ` · hoje: ${hoje.c} cards, ${hoje.q} questões` : ''}</p></div>
    ${banner}
    ${vazio && !C.erroCarga ? `<div class="cartao vazio"><div class="grande">📚</div><p>${moduloEscolhido() ? `Ainda não há conteúdo do ${esc(moduloEscolhido())} aqui.` : 'Nenhum conteúdo carregado ainda.'}</p><p class="peq">Crie o seu a partir das aulas em <a href="#/gerar">Criar pacote com o Claude</a>${moduloEscolhido() ? `, ou troque o módulo em <a href="#/ferramentas">Ferramentas</a>` : ''}.</p></div>` : ''}
    ${prox ? (() => { const d = diasAte(prox.data); return `
      <a class="cartao item-link" href="#/provas" style="padding:14px 16px">
        <span class="linha" style="flex-wrap:nowrap"><span class="contagem ${d <= 7 ? 'urg' : ''}"><b>${d === 0 ? 'Hoje' : d}</b><small>${d === 0 ? '' : d === 1 ? 'dia' : 'dias'}</small></span>
        <span><span class="tit">${esc(prox.nome)}</span><br><span class="sub">${fmtData(prox.data, { weekday: 'short', day: '2-digit', month: 'short' })} · ${rotuloDias(d)}${provas.length > 1 ? ` · +${provas.length - 1} ${provas.length === 2 ? 'prova' : 'provas'}` : ''}</span></span></span>
        <span class="seta">›</span></a>`; })() : ''}
    ${!vazio ? `
    <div class="cartao">
      <div class="entre"><h2 style="margin:0">Flashcards de hoje</h2><span class="mudo peq">${devidos} revisões · ${novosHoje} novos</span></div>
      ${totalHoje ? `<button class="btn prim bloco" style="margin-top:12px" data-a="cards">Revisar ${plural(totalHoje, 'card', 'cards')}</button>`
        : `<p class="mudo" style="margin:10px 0 0">${C.K.size ? 'Tudo em dia! ✓ Volte amanhã.' : 'Nenhum flashcard carregado.'}</p>`}
    </div>
    <div class="cartao">
      <div class="entre"><h2 style="margin:0">Caderno de erros</h2><span class="mudo peq">${errosTot} no caderno</span></div>
      ${erros ? `<button class="btn bloco" style="margin-top:12px" data-a="erros">Refazer ${plural(erros, 'questão errada', 'questões erradas')}</button>`
        : `<p class="mudo" style="margin:10px 0 0">${errosTot ? 'Nada para hoje: as questões erradas voltam a partir de amanhã.' : 'Vazio. Erre sem medo: é aqui que se aprende.'}</p>`}
    </div>
    <div class="grade">
      <a class="cartao item-link" href="#/questoes"><span><span class="tit">Fazer questões</span><br><span class="sub">${C.Q.size} disponíveis</span></span><span class="seta">›</span></a>
      <a class="cartao item-link" href="#/biblioteca"><span><span class="tit">Biblioteca</span><br><span class="sub">${C.arvore.size} ${C.arvore.size === 1 ? 'matéria' : 'matérias'}</span></span><span class="seta">›</span></a>
      ${!provas.length ? `<a class="cartao item-link" href="${rota('/provas', { nova: 1 })}"><span><span class="tit">Cadastrar prova</span><br><span class="sub">prioriza as revisões</span></span><span class="seta">›</span></a>` : ''}
    </div>
    ${(() => {
      const ult = getMeta('ultimoBackup');
      const dias = ult ? Math.floor((Date.now() - ult) / 864e5) : null;
      return S.log.length > 30 && (dias == null || dias >= 7) ? `<div class="aviso">💾 ${dias == null ? 'Você ainda não fez backup do progresso.' : `Último backup há ${dias} dias.`} <a href="#/ferramentas">Fazer backup</a></div>` : '';
    })()}
    ` : ''}`;

  root.onclick = e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    if (b.dataset.a === 'cards') iniciarCards({ titulo: 'Revisão do dia', origem: '/' });
    if (b.dataset.a === 'erros') location.hash = '#/erros';
  };
}

const ROTAS = {
  '/': [renderInicio, 'inicio'],
  '/biblioteca': [renderBiblioteca, 'biblioteca'],
  '/tema': [renderTema, 'biblioteca'],
  '/questoes': [renderConfig, 'biblioteca'],
  '/quiz': [renderQuiz, null],
  '/cards': [renderCards, null],
  '/erros': [renderErros, 'erros'],
  '/provas': [renderProvas, 'provas'],
  '/painel': [renderPainel, 'painel'],
  '/criar': [renderCriar, null],
  '/ferramentas': [renderFerramentas, null],
  '/duvidas': [renderDuvidas, null],
  '/bem-vindo': [renderBoasVindas, null],
  '/gerar': [renderGerar, null],
};
const TITULOS = { '/': 'Início', '/biblioteca': 'Biblioteca', '/tema': 'Tema', '/questoes': 'Questões', '/quiz': 'Questões', '/cards': 'Flashcards', '/erros': 'Caderno de erros', '/provas': 'Provas', '/painel': 'Painel', '/criar': 'Criar', '/ferramentas': 'Ferramentas', '/duvidas': 'Tira-dúvidas', '/bem-vindo': 'Bem-vindo', '/gerar': 'Criar pacote com o Claude' };

let rotaAtual = null;
function navegar() {
  let caminho = (location.hash.slice(1) || '/').split('?')[0] || '/';
  if (!['/bem-vindo', '/gerar'].includes(caminho) && precisaBoasVindas()) caminho = '/bem-vindo';
  document.body.classList.toggle('dono', ehDono());
  const [fn, aba] = ROTAS[caminho] || ROTAS['/'];
  if (caminho !== rotaAtual) { if (caminho === '/provas') resetEdicaoProva(); window.scrollTo(0, 0); }
  rotaAtual = caminho;
  tela.onclick = null; tela.onchange = null; tela.oninput = null; tela.onsubmit = null;
  document.querySelectorAll('.abas a').forEach(a => a.classList.toggle('ativa', a.dataset.aba === aba));
  document.title = `${TITULOS[caminho] || 'Estudos'} • Estudos`;
  try { fn(tela); } catch (err) {
    console.error(err);
    tela.innerHTML = `<div class="aviso bad"><b>Algo deu errado nesta tela.</b><br>${esc(err.message)}</div><a class="btn" href="#/">Voltar ao início</a>`;
  }
}

// Atalhos de teclado nas sessões.
document.addEventListener('keydown', e => {
  if (rotaAtual === '/quiz' && teclaQuiz(e, tela)) e.preventDefault();
  else if (rotaAtual === '/cards' && teclaCards(e, tela)) e.preventDefault();
  else if (rotaAtual === '/cards' && e.key === ' ' && !e.target.matches('input, textarea')) e.preventDefault();
});

// "Reportar erro" (questões e cards): compartilha o id do item.
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-reportar]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const item = C.Q.get(b.dataset.reportar) || C.K.get(b.dataset.reportar);
  if (item) reportar(item);
}, true);

// Toque/clique numa figura amplia (e reduz de novo).
document.addEventListener('click', e => {
  const img = e.target.closest?.('.figura img');
  if (img) { e.stopPropagation(); img.classList.toggle('ampliada'); }
}, true);

// Dicas (tooltips) dos gráficos: hover no PC, toque no celular.
const dica = document.createElement('div');
dica.className = 'dica-graf';
document.body.appendChild(dica);
function mostrarDica(alvo, x, y) {
  dica.textContent = alvo.dataset.tip;
  dica.style.display = 'block';
  const w = dica.offsetWidth;
  dica.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2)) + 'px';
  dica.style.top = Math.max(8, y - 40) + 'px';
}
document.addEventListener('pointermove', e => {
  const alvo = e.target.closest?.('[data-tip]');
  if (alvo) mostrarDica(alvo, e.clientX, e.clientY); else dica.style.display = 'none';
});
document.addEventListener('pointerdown', e => {
  const alvo = e.target.closest?.('[data-tip]');
  if (alvo && e.pointerType !== 'mouse') mostrarDica(alvo, e.clientX, e.clientY);
});
window.addEventListener('scroll', () => { dica.style.display = 'none'; }, { passive: true });

async function iniciar() {
  await carregarTudo();
  aplicarTema();
  await carregarConteudo();
  window.addEventListener('hashchange', navegar);
  navegar();
  aoSincronizar((veio, total) => {
    if (total && !['/quiz', '/cards', '/criar'].includes(rotaAtual)) navegar();
    if (veio.provas) toast('Provas sincronizadas do outro aparelho');
  });
  iniciarSync().catch(err => console.warn('sync', err));
  atualizarProtegido().then(r => {
    if (r === 'senha') toast('A senha do conteúdo protegido mudou: digite a nova em Ferramentas.', 6000);
    if (r === 'atualizado') { toast('Conteúdo protegido atualizado.'); if (!['/quiz', '/cards', '/criar', '/ferramentas'].includes(rotaAtual)) navegar(); }
  });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // Versão nova do app: recarrega sozinho (sem isso, a novidade só aparecia na 2ª abertura).
    const tinhaSW = !!navigator.serviceWorker.controller;
    let recarregou = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!tinhaSW || recarregou) return;
      recarregou = true;
      if (['/quiz', '/cards', '/criar'].includes(rotaAtual)) toast('App atualizado: feche e abra de novo para ver as novidades.', 6000);
      else location.reload();
    });
    navigator.serviceWorker.register('service-worker.js').then(reg => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(err => console.warn('SW', err));
  }
}

iniciar().catch(err => {
  console.error(err);
  tela.innerHTML = `<div class="aviso bad"><b>Não foi possível iniciar o app.</b><br>${esc(err.message)}</div>`;
});
