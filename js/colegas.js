// Para os colegas: boas-vindas (1ª abertura), escolha do módulo e a página "Criar pacote com o Claude".

import { S, getMeta, setMeta } from './db.js';
import { C, reconstruir, modulosDoSite, moduloEscolhido } from './content.js';
import { esc, toast } from './util.js';

export const MODULOS = Array.from({ length: 12 }, (_, i) => `M${i + 1}`);

export const AVISO = 'Conteúdo feito por estudantes, a partir das aulas e provas antigas, com ajuda de IA. Pode ter erros: confira na bibliografia e use "Reportar erro" quando achar um.';

// Mostra a boas-vindas só para quem ainda não usou o app (quem já estudava aqui pula direto).
export function precisaBoasVindas() {
  if (getMeta('boasVindas')) return false;
  if (S.log.length || S.custom.size) { setMeta('boasVindas', Date.now()); return false; }
  return true;
}

export function seletorModulo(id = 'sel-modulo') {
  const tem = new Set(modulosDoSite()), atual = moduloEscolhido();
  return `<select id="${id}">
    <option value="" ${!atual ? 'selected' : ''}>Todos os módulos</option>
    ${MODULOS.map(m => `<option value="${m}" ${atual === m ? 'selected' : ''}>${m}${tem.has(m) ? ' · tem conteúdo' : ''}</option>`).join('')}
  </select>`;
}

export async function mudarModulo(m) {
  await setMeta('modulo', m || '');
  reconstruir();
}

export function renderBoasVindas(root) {
  root.innerHTML = `
    <div class="cabecalho"><h1>Bem-vindo ao Estudos 👋</h1><p>Questões no estilo da prova, flashcards com revisão espaçada, caderno de erros e calendário de provas. Grátis, sem cadastro e funciona offline.</p></div>
    <div class="cartao">
      <h2>1. Qual é o seu módulo?</h2>
      <p class="peq mudo">O app mostra só o conteúdo do seu módulo. Dá para mudar depois em Ferramentas.</p>
      <label class="campo"><span class="sr">Módulo</span>${seletorModulo('bv-modulo')}</label>
      <p class="peq" id="bv-info"></p>
    </div>
    <div class="cartao">
      <h2>2. Instale no celular</h2>
      <ul class="peq">
        <li><b>Android (Chrome):</b> menu ⋮ › <b>Adicionar à tela inicial</b> (ou "Instalar app").</li>
        <li><b>iPhone (Safari):</b> botão compartilhar › <b>Adicionar à Tela de Início</b>.</li>
      </ul>
      <p class="peq mudo">Depois de aberto uma vez com internet, funciona offline.</p>
    </div>
    <div class="cartao">
      <h2>3. Como estudar</h2>
      <ul class="peq">
        <li><b>Biblioteca:</b> matérias e temas, cada um com roteiro de consulta rápida, questões e flashcards.</li>
        <li><b>Flashcards de hoje:</b> a revisão espaçada decide o que volta e quando.</li>
        <li><b>Caderno de erros:</b> toda questão errada volta até você acertar 3 vezes em dias diferentes.</li>
        <li><b>Provas:</b> cadastre a data e as revisões se ajustam a ela.</li>
        <li><b>Seu progresso fica só no seu aparelho.</b> Faça backup em Ferramentas de vez em quando.</li>
      </ul>
    </div>
    <div class="cartao">
      <h2>4. Seu módulo ainda não tem conteúdo?</h2>
      <p class="peq">Você mesmo pode criar, com as suas aulas, usando o Claude (o plano gratuito serve). Veja o passo a passo em <a href="#/gerar">Criar pacote com o Claude</a>.</p>
    </div>
    <div class="aviso warn peq">${esc(AVISO)}</div>
    <button class="btn prim bloco" data-a="comecar">Começar</button>`;

  const info = () => {
    const m = root.querySelector('#bv-modulo').value;
    const tem = !m || modulosDoSite().includes(m);
    root.querySelector('#bv-info').innerHTML = tem ? '' : `Ainda não há conteúdo publicado do ${esc(m)}. Comece criando o seu em <a href="#/gerar">Criar pacote com o Claude</a>.`;
  };
  root.querySelector('#bv-modulo').onchange = async e => { await mudarModulo(e.target.value); info(); };
  info();
  root.onclick = async e => {
    if (!e.target.closest('[data-a="comecar"]')) return;
    await mudarModulo(root.querySelector('#bv-modulo').value);
    await setMeta('boasVindas', Date.now());
    location.hash = '#/';
    if ((location.hash.slice(1) || '/') === '/') window.dispatchEvent(new HashChangeEvent('hashchange'));
  };
}

// ===== Criar pacote com o Claude =====
export function promptPacote({ modulo, materia }) {
  return `Você vai transformar o material de aula que vou anexar em um PACOTE DE ESTUDO no formato JSON do app "Estudos" (questões e flashcards para a faculdade de Medicina).

DADOS DO PACOTE
- Módulo: ${modulo || 'M?'}
- Matéria: ${materia || '(nome da matéria/disciplina, ex.: Farmacologia)'}
- Tema: escolha um nome curto para o assunto da aula (ex.: "Insuficiência cardíaca").

REGRAS DE CONTEÚDO
- Português do Brasil, texto próprio (não copie parágrafos do material). Confira cada gabarito.
- 10 a 20 questões no estilo de prova: múltipla escolha com 4 ou 5 alternativas, exatamente 1 correta e "comentario" em cada alternativa errada; inclua algumas certo_errado e, se couber, 1 caso clínico com 2 a 4 subquestões.
- Toda questão tem "explicacao" curta, com **negrito** nos pontos-chave.
- Toda questão tem "duvidas" com 3 respostas curtas (markdown):
  - "erradas": por que cada alternativa errada está errada (ou, em certo/errado, o que torna a afirmação certa/errada);
  - "zero": o assunto explicado do zero, em 3 a 5 passos curtos;
  - "banca": que palavra a banca trocaria para tornar a afirmação falsa (maior/menor, sempre/nunca, superficial/profundo…) e como não cair nela.
- 20 a 30 flashcards atômicos (1 fato por card), misturando:
  - "pergunta de prova": frente = pergunta curta como a banca faz; verso = resposta + "**Não confunda:** …" com o distrator típico; tag "pergunta de prova";
  - "V ou F com troca": frente "V ou F — afirmação" (às vezes com uma palavra trocada); verso "**VERDADEIRO.**" ou "**FALSO.**" + a correção; tag "V ou F".
- "roteiro": um resumo de consulta rápida em markdown (tabelas "o que é → como cai na prova"), de 15 a 40 linhas.
- Não inclua nomes de professores nem de colegas.

FORMATO (responda SÓ com o JSON, dentro de um bloco de código, sem comentários):
{
  "id": "local-<materia>-<tema>",            // minúsculas, números e hífens; deve começar com "local-"
  "materia": "...", "tema": "...", "modulo": "${modulo || 'M?'}",
  "fonte": "Aula de ... (2026)", "criadoEm": "AAAA-MM-DD",
  "roteiro": "...",
  "questoes": [
    { "id": "q01", "tipo": "multipla", "enunciado": "...", "dificuldade": "facil|medio|dificil",
      "alternativas": [ { "texto": "...", "correta": true }, { "texto": "...", "correta": false, "comentario": "..." } ],
      "explicacao": "...", "duvidas": { "erradas": "...", "zero": "...", "banca": "..." } },
    { "id": "q02", "tipo": "certo_errado", "enunciado": "Afirmação...", "resposta": true, "explicacao": "...", "duvidas": { "erradas": "...", "zero": "...", "banca": "..." } },
    { "id": "q03", "tipo": "caso_clinico", "titulo": "...", "caso": "Texto do caso...",
      "subquestoes": [ { "tipo": "multipla", "enunciado": "...", "alternativas": [...], "explicacao": "...", "duvidas": {...} } ] }
  ],
  "flashcards": [
    { "id": "c01", "tipo": "basico", "frente": "...", "verso": "...", "tags": ["pergunta de prova"] },
    { "id": "c02", "tipo": "basico", "frente": "V ou F — ...", "verso": "**FALSO.** ...", "tags": ["V ou F"] }
  ]
}
Markdown aceito nos textos: **negrito**, *itálico*, ==destaque==, listas "- ", tabelas "| a | b |" e quebras de linha \\n.
Se o material for grande, divida em mais de um pacote (um por tema) e me entregue um de cada vez.`;
}

export function renderGerar(root) {
  if (!getMeta('boasVindas')) setMeta('boasVindas', Date.now()); // veio da boas-vindas: não volta para ela
  const mod = moduloEscolhido();
  root.innerHTML = `
    <div class="cabecalho"><a href="#/ferramentas" class="peq">‹ Ferramentas</a><h1 style="margin-top:4px">Criar pacote com o Claude</h1>
      <p>Transforme as suas aulas em questões e flashcards no formato do app. Leva uns 5 minutos por aula.</p></div>
    <div class="cartao">
      <h2>Passo a passo</h2>
      <ol class="peq">
        <li>Preencha módulo e matéria abaixo e toque em <b>Copiar prompt</b>.</li>
        <li>Abra o <a href="https://claude.ai/new" target="_blank" rel="noopener">Claude</a> (precisa de uma conta; o plano gratuito serve), cole o prompt e <b>anexe o PDF ou os slides da aula</b>.</li>
        <li>Quando ele responder com o JSON, toque no botão de copiar do bloco de código.</li>
        <li>Volte aqui, vá em <a href="#/ferramentas">Ferramentas › Importar pacote › Colar JSON</a> e importe.</li>
        <li><b>Confira</b> algumas questões. Se algo vier errado, peça ao Claude para corrigir e importe de novo (o pacote com o mesmo id é substituído).</li>
      </ol>
    </div>
    <div class="cartao">
      <h2>Prompt</h2>
      <div class="grade" style="grid-template-columns:1fr 1fr;margin-bottom:0">
        <label class="campo"><span>Módulo</span><input type="text" id="g-mod" value="${esc(mod)}" placeholder="ex.: M5"></label>
        <label class="campo"><span>Matéria</span><input type="text" id="g-mat" placeholder="ex.: Farmacologia"></label>
      </div>
      <textarea id="g-prompt" rows="10" readonly></textarea>
      <div class="botoes"><button class="btn prim" data-a="copiar">Copiar prompt</button></div>
    </div>
    <div class="cartao">
      <h2>E depois?</h2>
      <p class="peq">O pacote importado fica <b>só no seu aparelho</b> (vai junto no backup). Ficou bom? Em <a href="#/ferramentas">Ferramentas › Pacotes locais</a>, toque em <b>Baixar</b> e mande o arquivo para quem cuida do app: depois de revisado, ele entra na biblioteca de todo mundo.</p>
      <p class="peq mudo">Mande só material de aula. Nada de dados de pacientes, nomes de colegas ou páginas escaneadas de livros.</p>
    </div>`;
  const ta = root.querySelector('#g-prompt');
  const atualizar = () => { ta.value = promptPacote({ modulo: root.querySelector('#g-mod').value.trim().toUpperCase(), materia: root.querySelector('#g-mat').value.trim() }); };
  root.oninput = atualizar;
  atualizar();
  root.onclick = async e => {
    if (!e.target.closest('[data-a="copiar"]')) return;
    try { await navigator.clipboard.writeText(ta.value); toast('Prompt copiado! Cole no Claude e anexe a aula.'); }
    catch { ta.select(); toast('Selecionei o texto: copie com Ctrl+C (ou segure e copie no celular).', 4000); }
  };
}
