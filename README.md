# Slack Thread Exporter — 1.5.3

[English](README.en.md)

Extensão para Firefox que exporta mensagens do Slack com suas respostas em threads para **JSON**, pronto para análise por um LLM ou por scripts. Interface compacta em português ou inglês, conforme o idioma do Firefox.

Requer **Firefox desktop 140+**.

## Instalar

1. Baixe o [ZIP do código-fonte](https://github.com/oyogi/slack-thread-exporter/archive/refs/heads/main.zip) e descompacte.
2. Abra `about:debugging#/runtime/this-firefox`.
3. Clique em **Carregar extensão temporária…** e selecione `extension/manifest.json` na pasta extraída. Um ZIP pronto da extensão pode ser selecionado diretamente.
4. Abra um canal no Slack e clique em **Slack Thread Exporter** no menu de extensões do Firefox.

A instalação é temporária e termina ao reiniciar o Firefox. Uma instalação permanente exige assinatura da Mozilla; não altere a verificação de assinaturas.

## Usar

- Escolha de **1 a 1.000 mensagens principais**; o padrão é **10**. As respostas não contam nesse limite.
- Use **Últimas mensagens** (padrão) ou **Posição atual**, para começar no trecho visível e coletar mensagens anteriores.
- Acompanhe tudo no painel do Slack, sem abrir outra página. O intervalo padrão é **500 ms**, ajustável pelo controle deslizante.
- Baixe o parcial durante a coleta ou pare quando quiser. **Baixar exportação** abre **Salvar como**, onde você escolhe a pasta.

O painel detecta navegação interna entre canais sem recarregar a página e aguarda o novo canal terminar de carregar antes de coletar. O painel acompanha a troca de canal e volta após recarregar o Slack. A primeira abertura é pelo botão da extensão; nenhuma coleta começa automaticamente. Durante uma coleta, mudar de canal encerra o trabalho e preserva o parcial. Você pode usar outras abas mantendo a aba de origem aberta no mesmo canal.

## Dados e limites

A coleta e os downloads ficam no dispositivo. Apenas o último checkpoint é mantido no armazenamento local da extensão; uma nova coleta o substitui. É possível recuperá-lo após fechar ou recarregar a aba do Slack, mas não dependa disso após remover ou reinstalar a extensão.

A permissão de site fica restrita a `app.slack.com`. A extensão não envia exportações ao GitHub ou a um LLM, nem precisa de tokens do Slack. Lê o conteúdo carregável pela interface, não baixa anexos e identifica resultados incompletos. Veja a [política de privacidade](PRIVACY.md).

## Desenvolvimento

Consulte [DEVELOPMENT.md](DEVELOPMENT.md), os [testes realizados](VALIDATION.md) e o [guia de publicação na Mozilla](PUBLISHING.md). A versão ainda precisa ser enviada e assinada pela Mozilla. Os [exemplos](examples/) são fictícios.

## Licença

[MIT](LICENSE) — copyright 2026 Yogi.
