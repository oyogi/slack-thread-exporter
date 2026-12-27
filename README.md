# Slack Thread Exporter — 1.6.2

[English](README.en.md)

Extensão para Firefox que exporta mensagens do Slack com suas respostas em threads para **JSON**, para análise local. Interface compacta em português ou inglês, conforme o idioma do Firefox.

Requer **Firefox desktop 140+**.

## Instalar

1. Use o pacote `slack-thread-exporter-firefox-v1.6.2.zip` ou descompacte o código-fonte desta versão.
2. Abra `about:debugging#/runtime/this-firefox` e clique em **Carregar extensão temporária…**.
3. Selecione o ZIP do Firefox diretamente ou o arquivo `extension/manifest.json` da pasta extraída. O campo `version` do manifesto deve ser `1.6.2`.
4. Abra um canal no Slack e clique em **Slack Thread Exporter** no menu de extensões do Firefox.

A instalação é temporária e termina ao reiniciar o Firefox. Uma instalação permanente exige assinatura da Mozilla. Mantenha ativa a verificação de assinaturas.

## Usar

- Escolha de **1 a 1.000 mensagens principais**. O padrão é **10**. Digite o número, arraste o controle ou ajuste uma mensagem por vez com **−** e **+**. As respostas ficam fora desse limite.
- Use **Mais recentes** (padrão) ou **Posição atual**, para começar no trecho visível e coletar mensagens anteriores.
- Acompanhe tudo no painel do Slack, sem abrir outra página. O intervalo padrão é **500 ms**, ajustável pelo controle deslizante.
- **Baixar JSON parcial** salva uma cópia do que já foi coletado e deixa a coleta continuar. **Parar e manter os dados** encerra a coleta e conserva o resultado disponível.
- Quando a coleta termina, clique em **Baixar JSON**. O Firefox abre **Salvar como** para você escolher a pasta. Após a confirmação do download, **Mostrar na pasta** localiza o arquivo. Se você cancelar, a exportação continua disponível. Os arquivos incompletos têm o sufixo `-partial.json`.
- **Nova coleta** abre os ajustes. A cópia anterior só é substituída quando a nova coleta salva a primeira mensagem. **Apagar cópia salva** preserva os arquivos que você já baixou.

O total inclui as mensagens já disponíveis para baixar. A barra avança depois de processar cada conversa e suas respostas. Na barra do Firefox, ✓ indica um resultado completo. Um ! com o aviso de exportação parcial indica que há mensagens disponíveis, mas a coleta foi interrompida ou ficou incompleta.

O painel detecta navegação interna entre canais sem recarregar a página e aguarda o novo canal terminar de carregar antes de coletar. O painel acompanha a troca de canal e volta após recarregar o Slack. A primeira abertura é pelo botão da extensão. A coleta só começa por sua iniciativa. Durante uma coleta, mudar de canal encerra o trabalho e preserva o parcial. Você pode usar outras abas mantendo a aba de origem aberta no mesmo canal.

O painel **Exportar conversas** acompanha o fundo claro ou escuro do canal aberto. Se a página não indicar um tema, a extensão usa a preferência do Firefox. Cada canal começa com **Conversas**. Em **Opções da coleta**, você pode escolher **Perguntas** ou **Revisões** para aquele canal. O Firefox lembra a escolha ao voltar. Selecionar **Conversas** remove a personalização. Ao atualizar da 1.5.3, selecione uma vez o formato dos canais que usavam o mapeamento antigo.

## Dados e limites

A coleta e os downloads ficam no dispositivo. A extensão mantém a cópia mais recente no armazenamento local do Firefox. É possível recuperá-la após fechar ou recarregar a aba do Slack, mas não dependa disso após remover ou reinstalar a extensão.

A permissão de site fica restrita a `app.slack.com`. A extensão não envia exportações ao GitHub ou a um LLM, nem precisa de tokens do Slack. Lê o conteúdo carregável pela interface, não baixa anexos e identifica resultados incompletos. Veja a [política de privacidade](PRIVACY.md).

## Desenvolvimento

Consulte [DEVELOPMENT.md](DEVELOPMENT.md), os [testes realizados](VALIDATION.md) e o [guia de publicação na Mozilla](PUBLISHING.md). A versão ainda precisa ser enviada e assinada pela Mozilla. Os [exemplos](examples/) são fictícios.

## Licença

[MIT](LICENSE) — copyright 2026 Yogi.
