// Criar conteúdo no app, importar pacotes, backup, configurações.

import { S, salvar, getMeta, setMeta, exportarBackup, importarBackup, apagarProgresso } from './db.js';
import { conectar, desconectar, sincronizar, estadoSync } from './sync.js';
import { C, validarPacote, reconstruir, carregarConteudo, materias, temasDe } from './content.js';
import { desbloquear, bloquear, desbloqueado } from './protegido.js';
import { seletorModulo, mudarModulo, AVISO } from './colegas.js';
import { ehDono } from './duvidas.js';
import { esc, toast, baixar, lerArquivo, slug, uid, chaveDia, plural } from './util.js';

export const VERSAO_APP = '1.1.0';

export function aplicarTema() {
  const t = getMeta('tema', 'auto');
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  const cor = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', cor || '#0f766e');
}

// ===== Criar =====
let tipoCriar = 'basico';

export function renderCriar(root) {
  const ms = materias();
  const ultM = getMeta('ultMateria', ms[0] || ''), ultT = getMeta('ultTema', '');
  const tipos = [['basico', 'Flashcard'], ['cloze', 'Lacuna (cloze)'], ['multipla', 'Múltipla escolha'], ['certo_errado', 'Certo ou errado']];
  const desenhar = () => {
    root.innerHTML = `
    <div class="cabecalho"><h1>Criar</h1><p>Adicione um card ou questão rapidinho. Fica salvo neste aparelho (vai junto no backup).</p></div>
    <form class="cartao" autocomplete="off">
      <div class="campo-grupo"><div class="chips">${tipos.map(([k, v]) => `<button type="button" class="chip" data-tipo="${k}" aria-pressed="${tipoCriar === k}">${v}</button>`).join('')}</div></div>
      <div class="grade" style="grid-template-columns:1fr 1fr;margin-bottom:0">
        <label class="campo"><span>Matéria</span><input type="text" name="materia" list="dl-m" value="${esc(ultM)}" required></label>
        <label class="campo"><span>Tema</span><input type="text" name="tema" list="dl-t" value="${esc(ultT)}" required></label>
      </div>
      <datalist id="dl-m">${ms.map(m => `<option value="${esc(m)}">`).join('')}</datalist>
      <datalist id="dl-t">${ms.flatMap(m => temasDe(m)).map(t => `<option value="${esc(t)}">`).join('')}</datalist>
      ${tipoCriar === 'basico' ? `
        <label class="campo"><span>Frente (pergunta)</span><textarea name="frente" rows="3" required></textarea></label>
        <label class="campo"><span>Verso (resposta)</span><textarea name="verso" rows="3" required></textarea></label>` : ''}
      ${tipoCriar === 'cloze' ? `
        <label class="campo"><span>Texto com lacunas</span><textarea name="texto" rows="4" required placeholder="O {{c1::úmero}} é o osso do braço; a {{c2::ulna}} fica medialmente no antebraço."></textarea></label>
        <p class="peq mudo" style="margin-top:-6px">Use {{c1::resposta}}. Cada número vira um card. Dica opcional: {{c1::resposta::dica}}.</p>` : ''}
      ${tipoCriar === 'multipla' ? `
        <label class="campo"><span>Enunciado</span><textarea name="enunciado" rows="3" required></textarea></label>
        ${'ABCDE'.split('').map((l, i) => `<label class="campo"><span><input type="radio" name="correta" value="${i}" ${i === 0 ? 'checked' : ''} style="width:auto;min-height:0;margin-right:6px">Alternativa ${l} ${i < 2 ? '' : '<span class="mudo">(opcional)</span>'}</span><input type="text" name="alt${i}" ${i < 2 ? 'required' : ''}></label>`).join('')}
        <p class="peq mudo" style="margin-top:-6px">Marque a bolinha da alternativa correta.</p>` : ''}
      ${tipoCriar === 'certo_errado' ? `
        <label class="campo"><span>Afirmação</span><textarea name="enunciado" rows="3" required></textarea></label>
        <div class="chips" style="margin-bottom:12px"><label class="alternar"><input type="radio" name="resposta" value="true" checked> Certo</label><label class="alternar"><input type="radio" name="resposta" value="false"> Errado</label></div>` : ''}
      ${tipoCriar === 'multipla' || tipoCriar === 'certo_errado' ? `<label class="campo"><span>Explicação <span class="mudo">(opcional)</span></span><textarea name="explicacao" rows="3"></textarea></label>` : `<label class="campo"><span>Extra <span class="mudo">(opcional, aparece no verso)</span></span><textarea name="extra" rows="2"></textarea></label>`}
      <div class="botoes"><button class="btn prim" type="submit">Salvar</button></div>
      <p class="peq mudo">Dica: **negrito**, ==destaque== e listas com "- " funcionam.</p>
    </form>`;
    const f = root.querySelector('form');
    f.onsubmit = e => { e.preventDefault(); salvarCriado(f); };
  };
  root.onclick = e => {
    const b = e.target.closest('[data-tipo]');
    if (!b) return;
    tipoCriar = b.dataset.tipo;
    desenhar();
  };
  desenhar();
}

function salvarCriado(f) {
  const materia = f.materia.value.trim(), tema = f.tema.value.trim();
  if (!materia || !tema) return toast('Preencha matéria e tema');
  const id = `local-${slug(materia)}-${slug(tema)}`;
  if (C.packs.has(id) && C.packs.get(id).origem !== 'local') return toast('Já existe um pacote do site com esse nome. Mude o tema.');
  const reg = S.custom.get(id);
  const pacote = reg && !reg.excluido && reg.pacote
    ? structuredClone(reg.pacote)
    : { id, materia, tema, fonte: 'Criado no app', criadoEm: chaveDia(), questoes: [], flashcards: [] };
  pacote.questoes ||= []; pacote.flashcards ||= [];
  const itemId = uid();
  const v = n => (f[n]?.value || '').trim();
  if (tipoCriar === 'basico') pacote.flashcards.push({ id: itemId, tipo: 'basico', frente: v('frente'), verso: v('verso'), extra: v('extra') || undefined });
  else if (tipoCriar === 'cloze') pacote.flashcards.push({ id: itemId, tipo: 'cloze', texto: v('texto'), extra: v('extra') || undefined });
  else if (tipoCriar === 'multipla') {
    const correta = Number(f.querySelector('input[name="correta"]:checked')?.value ?? 0);
    const alternativas = [0, 1, 2, 3, 4].map(i => ({ texto: v('alt' + i), correta: i === correta })).filter(a => a.texto);
    if (!alternativas.some(a => a.correta)) return toast('A alternativa marcada como correta está vazia');
    pacote.questoes.push({ id: itemId, tipo: 'multipla', enunciado: v('enunciado'), alternativas, explicacao: v('explicacao') || undefined });
  } else {
    pacote.questoes.push({ id: itemId, tipo: 'certo_errado', enunciado: v('enunciado'), resposta: f.querySelector('input[name="resposta"]:checked').value === 'true', explicacao: v('explicacao') || undefined });
  }
  const { erros } = validarPacote(pacote);
  if (erros.length) return toast(erros[erros.length - 1], 4000);
  salvar('custom', { id, pacote, atualizado: Date.now() });
  setMeta('ultMateria', materia); setMeta('ultTema', tema);
  reconstruir();
  toast('Salvo! ✓');
  ['frente', 'verso', 'texto', 'enunciado', 'explicacao', 'extra', 'alt0', 'alt1', 'alt2', 'alt3', 'alt4'].forEach(n => { if (f[n]) f[n].value = ''; });
  (f.frente || f.texto || f.enunciado)?.focus();
}

// ===== Ferramentas =====
async function importarTextoPacotes(texto) {
  let dado;
  try { dado = JSON.parse(texto); } catch (e) { return { ok: [], erros: [`JSON inválido: ${e.message}`] }; }
  if (dado && dado.app === 'estudos') return { ok: [], erros: ['Este arquivo é um backup. Use "Importar backup" logo abaixo.'] };
  const lista = Array.isArray(dado) ? dado : [dado];
  const ok = [], erros = [];
  for (const p of lista) {
    const v = validarPacote(p);
    if (v.erros.length) { erros.push(`${p?.id || 'pacote'}: ${v.erros.join(' ')}`); continue; }
    const existente = C.packs.get(p.id);
    if (existente && existente.origem !== 'local') { erros.push(`${p.id}: já existe no site (nada a importar).`); continue; }
    if (existente && !confirm(`Substituir o pacote local "${p.id}"?`)) continue;
    await salvar('custom', { id: p.id, pacote: p, atualizado: Date.now(), importadoEm: Date.now() });
    ok.push(p);
  }
  reconstruir();
  return { ok, erros };
}

function relatorio(el, { ok, erros }) {
  el.innerHTML = `
    ${ok.length ? `<div class="aviso ok">Importado: ${ok.map(p => `<b>${esc(p.tema)}</b> (${(p.questoes || []).length} questões, ${(p.flashcards || []).length} cards)`).join(', ')}.</div>` : ''}
    ${erros.length ? `<div class="aviso bad"><b>Problemas:</b><ul>${erros.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}`;
}

function cartaoSync() {
  const st = estadoSync();
  if (st.ativo) return `
    <div class="cartao">
      <h2>Sincronização</h2>
      <p class="peq">✅ Ligada neste aparelho. Progresso, provas, caderno de erros e sequência de dias vão e voltam sozinhos (ao abrir o app, ao voltar para ele e 30 s depois de estudar).</p>
      <p class="peq mudo">${st.ultimo ? 'Última sincronização: ' + new Date(st.ultimo).toLocaleString('pt-BR') : 'Ainda não sincronizou.'}</p>
      ${st.erro ? `<div class="aviso bad peq">Último erro: ${esc(st.erro)}</div>` : ''}
      <div class="botoes"><button class="btn prim" data-a="sync-agora">Sincronizar agora</button><button class="btn" data-a="sync-sair">Desligar neste aparelho</button></div>
    </div>`;
  return `
    <div class="cartao">
      <h2>Sincronização</h2>
      <p class="peq">Para o progresso aparecer igual no PC, no tablet e no celular. Usa um <b>Gist secreto</b> na sua conta do GitHub (grátis).</p>
      <ol class="peq">
        <li>Abra <a href="https://github.com/settings/tokens/new?scopes=gist&description=Estudos%20sync" target="_blank" rel="noopener">github.com/settings/tokens/new</a> (já vem com o escopo <b>gist</b> marcado).</li>
        <li>Em <b>Expiration</b>, escolha <b>No expiration</b> e toque em <b>Generate token</b>.</li>
        <li>Copie o token (começa com <code>ghp_</code>) e cole abaixo. Faça o mesmo em cada aparelho, com o mesmo token.</li>
      </ol>
      <form id="f-sync"><label class="campo"><span>Token do GitHub</span><input type="password" id="t-sync" autocomplete="off" required placeholder="ghp_…"></label>
      <button class="btn prim" type="submit">Conectar</button></form>
      <div id="r-sync" style="margin-top:10px"></div>
      <p class="peq mudo">O token fica só neste aparelho e não vai no backup. Ele só dá acesso aos seus Gists.</p>
    </div>`;
}

export function renderFerramentas(root) {
  const locais = [...S.custom.values()].filter(r => !r.excluido && r.pacote && !r.protegido);
  const prot = [...S.custom.values()].filter(r => r.protegido && r.pacote);
  const avisos = C.avisos;
  root.innerHTML = `
    <div class="cabecalho"><h1>Ferramentas</h1><p>Importar conteúdo, backup e configurações.</p></div>
    ${!S.persistente ? '<div class="aviso bad">Este navegador não permite salvar dados (modo anônimo?). O progresso será perdido ao fechar.</div>' : ''}

    <div class="cartao">
      <h2>Meu módulo</h2>
      <p class="peq mudo">O app mostra o conteúdo do site só deste módulo. Seus pacotes locais aparecem sempre.</p>
      <label class="campo"><span class="sr">Módulo</span>${seletorModulo('c-modulo')}</label>
    </div>

    <div class="cartao">
      <h2>Importar pacote</h2>
      <p class="peq mudo">Arquivos .json gerados pelo Claude, ou cole o JSON abaixo. Pacotes importados ficam só neste aparelho; os publicados no site aparecem em todos.</p>
      <p class="peq">Ainda não tem pacote? Veja <a href="#/gerar">Criar pacote com o Claude</a>: transforma as suas aulas em questões e flashcards.</p>
      <label class="btn"><input type="file" id="f-pacote" accept=".json,application/json" multiple hidden>Escolher arquivo(s)</label>
      <details style="margin-top:10px"><summary class="peq">Colar JSON</summary>
        <textarea id="t-pacote" rows="6" placeholder='{"id": "...", "materia": "...", "tema": "...", "questoes": [...], "flashcards": [...]}'></textarea>
        <div class="botoes"><button class="btn" data-a="colar">Importar texto</button></div>
      </details>
      <div id="r-pacote" style="margin-top:10px"></div>
      ${locais.length ? `<hr><h3>Pacotes locais</h3><ul class="lista">${locais.map(r => `<li class="entre" style="padding:8px 0">
        <span><b>${esc(r.pacote.tema)}</b> <span class="mudo peq">· ${esc(r.pacote.materia)} · ${(r.pacote.questoes || []).length} q · ${(r.pacote.flashcards || []).length} c</span></span>
        <span class="linha"><button class="btn peq" data-a="exp-pacote" data-id="${esc(r.id)}" title="Baixar para mandar ao Claude e publicar no site">Baixar</button>
        <button class="btn peq perigo" data-a="del-pacote" data-id="${esc(r.id)}">Excluir</button></span></li>`).join('')}</ul>
        <p class="peq mudo">Baixe um pacote local e mande para o Claude publicar no site: assim ele aparece no celular e no PC.</p>` : ''}
    </div>

    ${ehDono() ? '' : '<!--'}<div class="cartao">
      <h2>Conteúdo protegido</h2>
      ${desbloqueado() && prot.length ? `<p class="peq">🔓 Desbloqueado neste aparelho: ${prot.map(r => `<b>${esc(r.pacote.tema)}</b> (${(r.pacote.flashcards || []).length} cards)`).join(', ')}.</p>
        <button class="btn peq" data-a="bloquear">Bloquear neste aparelho</button>`
      : `<p class="peq mudo">Material pessoal (figuras do Netter). Digite a senha uma vez neste aparelho; depois funciona offline e se atualiza sozinho.</p>
        <form id="f-senha"><label class="campo"><span>Senha</span><input type="password" id="t-senha" autocomplete="off" required></label>
        <button class="btn prim" type="submit">Desbloquear</button></form><div id="r-senha" style="margin-top:10px"></div>`}
    </div>${ehDono() ? '' : '-->'}

    ${cartaoSync()}

    <div class="cartao">
      <h2>Backup do progresso</h2>
      <p class="peq mudo">O progresso (revisões, erros, provas, pacotes locais) fica salvo em cada aparelho. Para levar do PC ao celular ou vice-versa: exporte em um e importe no outro. A importação <b>mescla</b> (não apaga nada; vale o registro mais recente).</p>
      <div class="botoes">
        <button class="btn prim" data-a="exp-backup">Exportar backup</button>
        <label class="btn"><input type="file" id="f-backup" accept=".json,application/json" hidden>Importar backup</label>
      </div>
      <p class="peq mudo" id="ult-backup">${getMeta('ultimoBackup') ? 'Último backup exportado: ' + new Date(getMeta('ultimoBackup')).toLocaleString('pt-BR') : 'Nenhum backup exportado ainda.'}</p>
    </div>

    <div class="cartao">
      <h2>Configurações</h2>
      <label class="campo"><span>Cards novos por dia</span><input type="number" id="c-novos" min="0" max="500" value="${esc(getMeta('novosPorDia', 20))}"></label>
      <label class="alternar"><input type="checkbox" id="c-emb" ${getMeta('embaralharAlt', true) ? 'checked' : ''}> Embaralhar alternativas por padrão</label>
      <label class="alternar"><input type="checkbox" id="c-dono" ${ehDono() ? 'checked' : ''} ${desbloqueado() ? 'disabled' : ''}> Modo do dono do site <span class="mudo peq">(chat do tira-dúvidas e conteúdo protegido; só funcionam na conta de quem cuida do app)</span></label>
      <div class="campo-grupo" style="margin-top:10px"><div class="tit">Aparência</div>
        <div class="chips">${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']].map(([k, v]) => `<button class="chip" data-tema="${k}" aria-pressed="${getMeta('tema', 'auto') === k}">${v}</button>`).join('')}</div></div>
    </div>

    <div class="cartao">
      <h2>Conteúdo</h2>
      <p class="peq">${C.packs.size} pacotes · ${C.Q.size} questões · ${C.K.size} flashcards.</p>
      ${avisos.length ? `<div class="aviso warn"><b>Avisos de carregamento</b><ul>${avisos.map(a => `<li>${esc(a.msg)}</li>`).join('')}</ul></div>` : '<p class="peq mudo">Todos os pacotes foram validados sem problemas.</p>'}
      <div class="botoes"><button class="btn" data-a="recarregar">Recarregar conteúdo do site</button><button class="btn" data-a="atualizar">Atualizar o app</button></div>
    </div>

    <div class="cartao">
      <h2>Zona de perigo</h2>
      <p class="peq mudo">Apaga revisões, histórico, caderno de erros e provas deste aparelho. Os pacotes continuam. Faça um backup antes.</p>
      <button class="btn perigo" data-a="apagar">Apagar todo o progresso</button>
    </div>
    <p class="peq mudo" style="text-align:center">${esc(AVISO)}</p>
    <p class="peq mudo" style="text-align:center">Estudos v${VERSAO_APP} · funciona offline · seus dados ficam no seu aparelho</p>`;

  const rp = root.querySelector('#r-pacote');
  root.querySelector('#f-pacote').onchange = async e => {
    const res = { ok: [], erros: [] };
    for (const file of e.target.files) {
      const r = await importarTextoPacotes(await lerArquivo(file));
      res.ok.push(...r.ok); res.erros.push(...r.erros.map(x => `${file.name}: ${x}`));
    }
    e.target.value = '';
    renderFerramentas(root);
    relatorio(root.querySelector('#r-pacote'), res);
  };
  const fs = root.querySelector('#f-senha');
  if (fs) fs.onsubmit = async e => {
    e.preventDefault();
    const b = fs.querySelector('button'), campo = fs.querySelector('input');
    b.disabled = true; b.textContent = 'Baixando e abrindo…'; root.querySelector('#r-senha').replaceChildren();
    try {
      const l = await desbloquear(campo.value);
      campo.value = '';
      toast(`Desbloqueado: ${plural(l.length, 'pacote', 'pacotes')}`);
      if (location.hash.startsWith('#/ferramentas')) renderFerramentas(root);
    } catch (err) {
      b.disabled = false; b.textContent = 'Desbloquear';
      root.querySelector('#r-senha')?.replaceChildren(Object.assign(document.createElement('div'), { className: 'aviso bad', textContent: err.message }));
    }
  };
  root.querySelector('#f-backup').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const c = await importarBackup(JSON.parse(await lerArquivo(file)));
      reconstruir();
      toast(`Backup mesclado: ${c.cards} cards, ${c.log} registros, ${c.erros} erros, ${c.provas} provas, ${c.custom} pacotes`, 5000);
      renderFerramentas(root);
    } catch (err) { toast('Erro: ' + err.message, 5000); }
  };
  root.querySelector('#c-novos').onchange = e => { const n = Math.max(0, Math.min(500, Math.round(Number(e.target.value) || 0))); e.target.value = n; setMeta('novosPorDia', n); toast('Salvo'); };
  root.querySelector('#c-emb').onchange = e => { setMeta('embaralharAlt', e.target.checked); toast('Salvo'); };
  root.querySelector('#c-dono').onchange = async e => { await setMeta('dono', e.target.checked); document.body.classList.toggle('dono', ehDono()); renderFerramentas(root); };
  root.querySelector('#c-modulo').onchange = async e => { await mudarModulo(e.target.value); toast(e.target.value ? `Mostrando o ${e.target.value}` : 'Mostrando todos os módulos'); renderFerramentas(root); };

  const fsync = root.querySelector('#f-sync');
  if (fsync) fsync.onsubmit = async e => {
    e.preventDefault();
    const bt = fsync.querySelector('button'); bt.disabled = true;
    const rs = root.querySelector('#r-sync');
    rs.innerHTML = '<p class="peq mudo">Conectando…</p>';
    try {
      const veio = await conectar(root.querySelector('#t-sync').value);
      toast(veio && (veio.log || veio.cards || veio.provas) ? 'Conectado: progresso do outro aparelho trazido' : 'Conectado: este aparelho agora sincroniza', 4000);
      renderFerramentas(root);
    } catch (err) { rs.innerHTML = `<div class="aviso bad">${esc(err.message)}</div>`; bt.disabled = false; }
  };

  root.onclick = async e => {
    const tb = e.target.closest('[data-tema]');
    if (tb) { await setMeta('tema', tb.dataset.tema); aplicarTema(); renderFerramentas(root); return; }
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'colar') {
      const ta = root.querySelector('#t-pacote');
      if (!ta.value.trim()) return toast('Cole o JSON primeiro');
      const r = await importarTextoPacotes(ta.value);
      if (r.ok.length) { renderFerramentas(root); relatorio(root.querySelector('#r-pacote'), r); }
      else relatorio(rp, r);
    } else if (a === 'exp-pacote') {
      const r = S.custom.get(b.dataset.id);
      if (r) baixar(`${r.id}.json`, JSON.stringify(r.pacote, null, 2));
    } else if (a === 'del-pacote') {
      const r = S.custom.get(b.dataset.id);
      if (r && confirm(`Excluir o pacote local "${r.pacote.tema}"?`)) { await salvar('custom', { id: r.id, excluido: true, atualizado: Date.now() }); reconstruir(); renderFerramentas(root); toast('Excluído'); }
    } else if (a === 'bloquear') {
      if (confirm('Tirar o conteúdo protegido deste aparelho? Seu progresso fica guardado.')) { await bloquear(); renderFerramentas(root); }
    } else if (a === 'sync-agora') {
      b.disabled = true;
      try { await sincronizar(true); toast('Sincronizado'); } catch (err) { toast(err.message, 5000); }
      renderFerramentas(root);
    } else if (a === 'sync-sair') {
      if (confirm('Parar de sincronizar neste aparelho? O progresso daqui continua salvo.')) { await desconectar(); renderFerramentas(root); }
    } else if (a === 'exp-backup') {
      baixar(`estudos-backup-${chaveDia()}.json`, JSON.stringify(exportarBackup()));
      await setMeta('ultimoBackup', Date.now());
      root.querySelector('#ult-backup').textContent = 'Último backup exportado: ' + new Date().toLocaleString('pt-BR');
    } else if (a === 'recarregar') {
      b.disabled = true;
      await carregarConteudo();
      toast(C.erroCarga ? 'Sem conexão: usando o conteúdo salvo' : `Conteúdo atualizado: ${plural(C.packs.size, 'pacote', 'pacotes')}`);
      renderFerramentas(root);
    } else if (a === 'atualizar') {
      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        await reg?.update();
        if (reg?.waiting) reg.waiting.postMessage('pular');
      } catch { /* offline */ }
      setTimeout(() => location.reload(), 600);
    } else if (a === 'apagar') {
      if (confirm('Apagar TODO o progresso deste aparelho? Isso não pode ser desfeito.') && confirm('Tem certeza? Recomendo exportar um backup antes.')) {
        await apagarProgresso();
        toast('Progresso apagado');
        renderFerramentas(root);
      }
    }
  };
}
