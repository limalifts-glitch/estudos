# Estudos — plataforma de questões e flashcards (Medicina)

PWA estática (HTML/CSS/JS puro, sem build, sem dependências). O aluno é de Medicina na UFPE (M4 no 2º semestre de 2026).
O usuário manda materiais (PDF, slides, fotos, resumos); eu gero **pacotes JSON** que entram aqui.

## Fluxo ao receber material
0. O material pode chegar no chat ou na **pasta de entrada** `H:\Meu Drive\Estudos - Entrada`, que é o Google Drive da conta de estudos UFPE montado pelo Google Drive para computador (fora deste repositório e nunca publicada). O usuário estuda no tablet (Samsung Notes) e exporta as notas em PDF para essa pasta do Drive. Quando ele disser que há nota nova: ler os arquivos da pasta (o Read renderiza PDFs como imagem, o que serve para notas manuscritas), gerar os pacotes e, ao terminar, mover cada arquivo para `Estudos - Entrada\processadas`. Se `H:` não existir, o Google Drive do PC está fechado: abra-o com `C:\Program Files\Google\Drive File Stream\<versão>\GoogleDriveFS.exe` e confira a letra com `Get-PSDrive` (G: é a conta pessoal; não use). Não abra outros arquivos do Drive, que contém documentos pessoais.
1. Ler o material e gerar `conteudo/<materia-slug>/<tema-slug>.json` no esquema abaixo. Para material novo do mesmo tema, crie um pacote novo (ex.: `osteologia-2.json`, id `anatomia-osteologia-2`) em vez de mexer nos ids de um que já existe.
2. Adicionar o arquivo em `conteudo/manifest.json` (`pacotes[]`). **A ordem do manifest é a ordem em que grupos e temas aparecem** no app (use a ordem didática: NC I, II, III...).
3. Rodar `python -I ferramentas/validar.py`: precisa dar **0 erro(s)**. Depois, atualizar o chat de dúvidas: `python -X utf8 -I ferramentas/base_duvidas.py` e republicar só o `conhecimento.json` no Artifact (slug `ee942190-7772-4233-8012-ec6fa85e4497`, https://claude.ai/artifact/WTipWXxBZ3Aq1WVq9h361L): `list_files` para pegar a versão e depois `publish_files` com `base_version` e `files=[{as: "conhecimento.json", path: <este repo>/ferramentas/duvidas/conhecimento.json}]`. O `index.html` só é republicado quando mudar.
O passo a passo completo, com scripts de PDF e de manifesto, está na skill pessoal `estudos` (`~/.claude/skills/estudos`, fora do repo).
4. Revisar o conteúdo médico 3× (gabarito, explicações, coerência) antes de publicar.
5. Publicar: `git add -A; git commit -m "..."; git push` (repo `limalifts-glitch/estudos`, GitHub Pages em https://limalifts-glitch.github.io/estudos/, publicado do branch main). Git e gh estão instalados e logados; numa sessão nova, recarregue o PATH se `git` não for encontrado.
Correções de atividades continuam no chat. Se o usuário pedir, as questões erradas podem virar pacote.

## Regras de conteúdo
- Português do Brasil, conteúdo próprio (não copiar texto de livros). `referencia` pode citar o livro/capítulo.
- **Nunca mudar o `id`** de um item ou pacote já publicado: o progresso do aluno está ligado a ele (uid = `pacote:item`). Para corrigir um item, edite o texto e mantenha o id. Para remover, apague o item (o progresso dele fica órfão, sem problema).
- Múltipla escolha: 4–5 alternativas, exatamente 1 `"correta": true` e `comentario` nas erradas sempre que possível. Use `fixarOrdem: true` quando houver "todas/nenhuma das anteriores" ou "EXCETO" com alternativas ordenadas.
- Prefira explicações curtas com **negrito** nos pontos-chave e tabelas para comparações.
- Casos clínicos: 2–4 subquestões encadeadas.
- Flashcards: atômicos (1 fato por card). Use cloze para listas e definições curtas.
- Imagens: em `conteudo/img/<area>/...`, referenciadas como `"imagem": "img/neuro/arquivo.jpg"` (JPEG, < 300 KB). Recorte as figuras das questões do material com PyMuPDF (`page.get_pixmap(clip=...)`); questões cujas alternativas são imagens levam a figura no enunciado (com as letras a, b, c...), alternativas "a", "b"... e `fixarOrdem: true`.
- Questões do material original (provas/bancos): ids `bNN` com o número da questão, tag `banco de questões` e `referencia`. Conferir o gabarito: se o gabarito do material estiver errado ou ausente, corrigir e escrever "gabarito revisado" na referência.
- Questões "assinale as corretas" (várias certas) viram `caso_clinico` com `"rotulo": "Julgue as afirmações"` e subquestões `certo_errado`, uma por afirmação. (`rotulo` substitui o rótulo "Caso clínico" exibido.)
- PDFs com texto embaralhado (fonte deslocada: "6HPLRORJLD" = "Semiologia") podem ser decodificados somando 29 ao código de cada caractere.
- **Questões de prova entram junto do assunto**: as questões de anatomia das provas de ICTC vão para os pacotes de anatomia topográfica (tag `prova ICTC`), as de cirurgia para o pacote do tema. A banca reaproveita questões trocando **uma palavra** (maior/menor, magna/parva, triangular/quadrangular, sacroespinal/sacrotuberal, superficial/profundo, correta/incorreta): quando houver duas versões, **mantenha as duas** (tag `palavra trocada`) e explique a troca. Questão com duas respostas certas (ou nenhuma) vira `caso_clinico` "Julgue as afirmações" ou é adaptada, com "gabarito revisado".
- **Flashcards no formato da prova** (pedido do aluno, vale para todos os assuntos), misturando: **pergunta de prova** (frente = pergunta curta como a banca faz; verso = resposta + "**Não confunda:** …" com o distrator típico; tag `pergunta de prova`) e **V ou F com troca** (frente "V ou F — afirmação", às vezes com a palavra trocada; verso "**VERDADEIRO.**/**FALSO.** correção"; tag `V ou F`).
- **Roteiro** (`"roteiro"` no pacote, markdown): consulta rápida exibida no topo da página do tema (tabelas "como fazer → normal → alterado"). Use em temas práticos (exame neurológico, estações de anatomia) e para resumir o que cai.
- Matéria **ICTC** = prova de ICTC: grupos "Cirurgia: assuntos da prova", "Cirurgia: fora da lista da prova" e "Anatomia: …" (anatomia topográfica cai na mesma prova). Semiologia neurológica tem o grupo "Exame neurológico na prática" (foco no exame).
- Prova de **SAI** (Semiologia do Adulto e do Idoso, P2): matérias Semiologia clínica, Semiologia neurológica e **Semiologia ginecológica** (`conteudo/gineco/`). Questões das P2 antigas ficam em `conteudo/sai/p2-*.json`, com o mesmo matéria/grupo/tema do assunto (o app junta) e a tag `prova SAI`.
- Prova de **SCA** (Semiologia da Criança e do Adolescente, P2 = "2º exercício" teórico + prova prática): matéria **Semiologia pediátrica** (`conteudo/ped/`, ids `ped-*`), grupos "Consulta, crescimento e desenvolvimento", "Exame por aparelhos" e "Recém-nascido e adolescente"; questões das provas antigas com a tag `prova SCA`. A banca tem gabaritos divergentes entre turmas (Apgar do 5º minuto, sinéquia, focomelia): manter a nota na explicação.
- **Relatórios** (`conteudo/relatorios.json`: id, titulo, materias, nomes, texto em markdown) aparecem na aba Provas, nas provas que têm alguma dessas matérias ou cujo nome contém um dos `nomes`. Se faltar matéria no escopo, a prova mostra o botão "Incluir na prova". A aba Provas também mostra o % estudado por matéria e por tema.
- **Respostas prontas nas questões** (campo opcional `"duvidas": {"erradas", "zero", "banca"}`, markdown, na questão ou em cada subquestão): respondem as 3 perguntas do tira-dúvidas ("Por que as outras alternativas estão erradas?", "Explique do zero, em passos curtos", "Que palavra a banca trocaria aqui?") e aparecem para todos depois de responder. **Todas** as questões publicadas já têm o campo (desde 2026-12-14); pacotes novos devem trazê-lo em toda questão. Ferramentas na skill `estudos`: `duvidas_listar.py` (o que falta) e `duvidas_aplicar.py` (aplica um lote sem reformatar arquivos escritos à mão).
- **Colegas** (`js/colegas.js`): boas-vindas na 1ª abertura, escolha do módulo (o conteúdo do site de outros módulos fica escondido; pacotes sem `modulo` e locais aparecem sempre) e a página `#/gerar` com o prompt para o colega gerar pacotes no Claude dele (ids `local-*`). O chat do tira-dúvidas e o conteúdo protegido só aparecem no **modo do dono** (aparelho desbloqueado ou opção em Ferramentas). "Reportar erro" compartilha o uid do item. Pacote de colega enviado para publicar: revisar como material novo, tirar o prefixo `local-` do id e pôr o prefixo da matéria.
- **Perguntas prontas do tira-dúvidas** (`conteudo/duvidas.json`: rotulo, pergunta, resposta em markdown) aparecem fechadas na tela `#/duvidas` do app (ícone de balão no topo), junto do botão que abre o chat. As mesmas perguntas estão em `EXEMPLOS` em `ferramentas/duvidas/index.html`: ao mudar uma, mude a outra.
- Matéria **Semiologia clínica** (`conteudo/semio/`): grupos Sistema digestivo, Sistema endócrino, Rins e edema, Reumatologia. Questões oficiais de prova levam a tag `prova semiologia` (filtro "Origem"). Bancos com "respostas do chat" precisam de conferência.
- **Pranchas de atlas/livro (Netter, Moore) não vão para o repositório público**: viram pacotes LOCAIS (`local-netter-*`, imagem em data URI, cards de oclusão) entregues em `H:\Meu Drive\Estudos - Entrada\importar no app` para o aluno importar em Ferramentas em cada aparelho.
- **Conteúdo protegido**: `ferramentas/proteger.ps1` (rodado pelo aluno, que digita a senha; nunca peça a senha nem cifre por ele) junta os .json de `importar no app`, cifra (PBKDF2 + AES-CBC + HMAC) e grava `conteudo/protegido/netter.bin` e `indice.json`; `js/protegido.js` decifra no aparelho e salva em `custom` com `protegido: true` (fora do backup). Ao fazer cards novos do Netter, atualize os .json e peça que ele rode o script com a MESMA senha. Nunca publique as pranchas em claro.
- Moore (8ª ed.) e Gray (40ª ed.) ficam em `Estudos - Entrada\processadas`: servem para conferir a anatomia (texto sempre próprio, citar na `referencia`). Figuras deles vão para `importar no appiguras-compartimentos.json` (área protegida).
- Fotos de pacientes: só recortes sem rosto nem identificação.
- Nunca copiar dados pessoais de colegas que aparecem nos materiais (nomes em resumos, CPF/e-mail em prints de formulário, faixas de videochamada nas imagens).
- Ao acrescentar itens a um pacote antigo escrito à mão, insira no fim do array sem reformatar o arquivo (diff pequeno).

## Esquema do pacote
```json
{
  "id": "anatomia-osteologia",          // único; minúsculas, números e hífens
  "materia": "Anatomia",                 // nível 1 da biblioteca
  "grupo": "Nervos cranianos",           // opcional: nível 2 (conjunto de temas), ex.: Semiologia neurológica › Nervos cranianos › NC I
  "tema": "Osteologia (generalidades)",  // nível 3; temas iguais de pacotes diferentes se juntam
  "modulo": "M1",                        // opcional (filtro por módulo)
  "roteiro": "| Etapa | Como fazer |\n|---|---|\n...", // opcional: consulta rápida no topo da página do tema
  "fonte": "Resumo de osteologia (aula 3)",
  "criadoEm": "2026-11-27",
  "questoes": [
    { "id": "q01", "tipo": "multipla", "enunciado": "...", "dificuldade": "facil|medio|dificil", "tags": ["..."],
      "alternativas": [ { "texto": "...", "correta": true, "comentario": "..." }, { "texto": "...", "correta": false } ],
      "explicacao": "...", "referencia": "...", "imagem": "img/x.png", "fixarOrdem": false },
    { "id": "q02", "tipo": "certo_errado", "enunciado": "Afirmação...", "resposta": true, "explicacao": "..." },
    { "id": "q03", "tipo": "discursiva", "enunciado": "...", "gabarito": "..." },
    { "id": "q04", "tipo": "caso_clinico", "titulo": "...", "caso": "Texto do caso...", "imagem": "img/ecg.png",
      "subquestoes": [ { "tipo": "multipla|certo_errado|discursiva", "enunciado": "...", "...": "mesmos campos, sem id" } ] }
  ],
  "flashcards": [
    { "id": "c01", "tipo": "basico", "frente": "...", "verso": "...", "extra": "opcional", "tags": ["..."], "imagem": "img/y.png" },
    { "id": "c02", "tipo": "cloze", "texto": "O {{c1::fêmur}} é longo; a {{c2::patela}} é sesamoide.", "extra": "opcional" }
  ]
}
```
- Cloze: cada número `cN` vira um card separado; dica opcional `{{c1::resposta::dica}}`.
- Markdown aceito nos textos: `**negrito**`, `*itálico*`, `==destaque==`, listas `- `/`1. `, tabelas `| a | b |`, quebras de linha `\n`.

## Arquitetura
- `index.html`: shell; rotas por hash (`#/`, `#/biblioteca`, `#/tema?m=&t=`, `#/questoes`, `#/quiz`, `#/cards`, `#/erros`, `#/provas`, `#/painel`, `#/criar`, `#/ferramentas`).
- `js/db.js`: IndexedDB `estudos` (stores: cards, log, erros, provas, custom, meta) com espelho em memória `S`; backup/mesclagem.
- `js/content.js`: carrega `conteudo/manifest.json` + pacotes + pacotes locais (`S.custom`), valida e indexa (`C.Q`, `C.K`, `C.arvore`).
- `js/srs.js`: SM-2 (passos 1 e 10 min; notas 1–4). `js/calendar.js`: provas e `capPara()`, que limita o intervalo à metade dos dias até a prova. Na sessão (`js/cards.js`, `proximo()`), card em aprendizado só volta depois do tempo do botão e de 5 outros cards; se só restar a espera, aparece a pausa com "Adiantar".
- `js/quiz.js`: questões e caderno de erros (sai após 3 acertos em dias diferentes; o acerto no dia do erro não conta).
- `js/cards.js`, `js/stats.js`, `js/biblioteca.js`, `js/ferramentas.js`, `js/app.js`.
- Chat de dúvidas: `ferramentas/duvidas/index.html` é publicado como Artifact privado no claude.ai (usa a conta Claude do aluno, sem chave nem custo de API; histórico privado em `data/users/<id>`). `js/duvidas.js` monta os links (`#i-<pacote>--<item>`, `#t-<matéria>--<tema>`). `conhecimento.json` é gerado e não vai para o git. Conteúdo protegido/local não entra na base.
- **Sincronização** (`js/sync.js`): Gist secreto na conta GitHub do aluno (arquivo `estudos-sync.json`). O aluno cola em cada aparelho um token com escopo `gist` (Ferramentas > Sincronização); nunca peça nem manuseie o token. Sincroniza ao abrir, ao voltar ao app, 30 s após mudanças e a cada 5 min. Mescla com `importarBackup` (vence o mais recente). As chaves `sync*` do meta não vão no backup.
- `service-worker.js`: **ao alterar qualquer arquivo do app, aumentar `VERSAO`** e incluir arquivos novos em `SHELL`. O conteúdo (`/conteudo/`) é buscado na rede primeiro e, sem rede, vem do cache.
- Testar localmente: `python -m http.server 8765` na pasta (ou `abrir.bat`). Aberto via `file://`, o app não funciona.
