# Guia do Estudos

Sua plataforma de questões e flashcards: grátis, sem anúncios, funciona offline no PC e no celular.

**Seu site:** https://limalifts-glitch.github.io/estudos/

## Como abrir
- **No PC (agora):** dê dois cliques em `abrir.bat`. Ele abre o app no navegador em `http://localhost:8765`. Deixe a janela preta aberta enquanto estuda.
- **No PC e no celular (depois de publicar):** acesse o endereço do site (ex.: `https://SEU-USUARIO.github.io/estudos/`).
  - **Android (Chrome):** menu ⋮ → *Instalar app* / *Adicionar à tela inicial*.
  - **iPhone (Safari):** botão Compartilhar → *Adicionar à Tela de Início*.
  - Depois do primeiro acesso, funciona **sem internet**.

## O dia a dia
1. **Início:** mostra quantos flashcards vencem hoje, as questões erradas para refazer e a próxima prova.
2. **Flashcards:** veja a pergunta, tente lembrar, toque para virar e avalie:
   - **Errei**: volta em minutos · **Difícil**: intervalo curto · **Bom**: intervalo normal · **Fácil**: intervalo longo
   - O intervalo previsto aparece embaixo de cada botão. No PC: espaço vira, 1–4 avaliam, Z desfaz.
3. **Questões:** escolha matéria, tema, tipo, dificuldade e quantidade. Depois de responder aparecem o gabarito comentado e a explicação.
4. **Caderno de erros:** toda questão errada entra aqui. Ela sai depois de **3 acertos em dias diferentes** (acertar no mesmo dia do erro não conta).
5. **Provas:** cadastre a data e as matérias/temas. Os flashcards desse conteúdo passam a ter intervalos menores para você chegar revisado, e o botão "Revisar flashcards" da prova repassa tudo.
6. **Painel:** sequência de dias, atividade, revisões previstas, acerto por matéria e pontos fracos (com botão "Treinar").
7. **Biblioteca:** todos os temas, busca e "Ver todo o conteúdo" (modo leitura, bom para revisar antes da prova).
8. **＋ Criar:** crie cards e questões na hora, no próprio app.

## Como chega conteúdo novo
**Do tablet ou do celular:** no Samsung Notes (ou em qualquer app), abra a nota → **Compartilhar** → **Arquivo PDF** → **Drive** → escolha a sua **conta da UFPE** → pasta **Estudos - Entrada**. No Claude Code, diga "tem nota nova". Notas manuscritas também funcionam. Depois de processadas, elas vão para `Estudos - Entrada/processadas`. Essa pasta não é publicada no site.
O Google Drive para computador precisa estar aberto no PC: é ele que cria o drive `H:` da conta UFPE.

**Do PC ou chat:** mande o arquivo para o Claude (resumo, slide, PDF, foto) e diga o que quer: questões, flashcards ou os dois. Ele gera o pacote, valida e publica.
- Se o site estiver publicado, o conteúdo novo aparece no PC e no celular ao abrir o app com internet.
- Se ainda não estiver, o pacote aparece no PC pelo `abrir.bat`. Outra opção é importar o `.json` em **Ferramentas → Importar pacote** (aí ele fica só naquele aparelho).

## Backup e celular + PC
O progresso (revisões, erros, provas) fica guardado **no navegador de cada aparelho**.
- **Ferramentas → Exportar backup** gera um arquivo `.json`. Guarde no Drive/OneDrive.
- No outro aparelho: **Importar backup**. A importação **mescla** os dados (não apaga nada; vale o registro mais recente).
- O app lembra você quando estiver há mais de 7 dias sem backup.
- ⚠️ Limpar os dados do navegador apaga o progresso daquele aparelho. Faça backup antes.

## Publicar no GitHub Pages (grátis, uma vez só)
Opção A, mais simples e sem instalar nada:
1. Crie uma conta em github.com.
2. Clique em **New repository**, dê o nome `estudos` e marque **Public**. Contas grátis só publicam Pages de repositórios públicos; o conteúdo fica visível para quem tiver o link, mas o seu progresso nunca sai do aparelho.
3. Na página do repositório, clique em **uploading an existing file** e arraste **todo o conteúdo** da pasta `Estudos` (não a pasta em si). Depois clique em **Commit changes**.
4. Vá em **Settings → Pages → Branch: main / (root) → Save**. Em 1–2 minutos o site fica em `https://SEU-USUARIO.github.io/estudos/`.
5. Para atualizar depois, envie de novo os arquivos que mudaram (pelo mesmo botão de upload).

Opção B, para o Claude publicar sozinho a cada atualização: instale o Git e o GitHub CLI, faça login uma vez e avise o Claude.
```
winget install --id Git.Git -e
winget install --id GitHub.cli -e
gh auth login
```

## Problemas comuns
- **Tela "Abra pelo atalho abrir.bat":** você abriu o `index.html` direto. Use o `abrir.bat` ou o site.
- **Conteúdo novo não aparece:** abra com internet e vá em Ferramentas → *Recarregar conteúdo do site*. Se o app em si mudou, use *Atualizar o app*.
- **Pacote com erro:** Ferramentas → *Conteúdo* lista o problema exato.
