<div align="center">

# Slack Thread Exporter 1.6.2

**Exporte uma conversa do Slack em JSON com a mensagem original e as respostas de cada thread.**

<a href="https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml"><img src="https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" align="middle"></a>
`Firefox 140+`
[`MIT`](LICENSE)

[Instalação](#instalação-temporária) · [Primeira coleta](#primeira-coleta) · [Exemplos em JSON](#o-que-vem-no-json) · [English](README.en.md)

<img src="docs/progress-pt_BR.png" width="336" alt="Painel do Slack no canal fictício projeto-demo com duas de quatro conversas e quatro respostas disponíveis para baixar">

</div>

## Instalação temporária

1. Use o pacote `slack-thread-exporter-firefox-v1.6.2.zip` ou descompacte o código-fonte desta versão.
2. Abra `about:debugging#/runtime/this-firefox` e clique em **Carregar extensão temporária…**.
3. Selecione o ZIP do Firefox diretamente ou o arquivo `extension/manifest.json` da pasta extraída. O campo `version` do manifesto deve ser `1.6.2`.
4. Abra um canal no Slack e clique em **Slack Thread Exporter** no menu de extensões do Firefox.

A instalação é temporária e termina ao reiniciar o Firefox. Uma instalação permanente exige assinatura da Mozilla. Mantenha ativa a verificação de assinaturas.

## Primeira coleta

No canal aberto, mantenha **10** em **Mensagens principais**, selecione **Mais recentes** e clique em **Coletar**. As respostas ficam fora desse limite. A coleta só começa quando você a solicita.

<details>
<summary>Ver os controles do painel com um exemplo de quatro conversas</summary>

<img src="docs/settings-pt_BR.png" width="336" alt="Quantidade, ponto de partida, estrutura e intervalo de leitura ajustável no painel em português">

</details>

- Escolha de **1 a 1.000 mensagens principais**. Digite o número, arraste o controle ou ajuste uma mensagem por vez com **−** e **+**.
- Use **Mais recentes** (padrão) ou **Posição atual**, para começar no trecho visível e coletar mensagens anteriores.
- Acompanhe tudo no painel do Slack, sem abrir outra página. O intervalo padrão é **500 ms**, ajustável pelo controle deslizante.
- **Baixar JSON parcial** salva uma cópia do que já foi coletado e deixa a coleta continuar. **Parar e manter os dados** encerra a coleta e conserva o resultado disponível.
- Quando a coleta termina, clique em **Baixar JSON**. O Firefox abre **Salvar como** para você escolher a pasta. Após a confirmação do download, **Mostrar na pasta** localiza o arquivo. Se você cancelar, a exportação continua disponível. Os arquivos incompletos têm o sufixo `-partial.json`.
- **Nova coleta** abre os ajustes. A cópia anterior só é substituída quando a nova coleta salva a primeira mensagem. **Apagar cópia salva** preserva os arquivos que você já baixou.

O total inclui as mensagens já disponíveis para baixar. A barra avança depois de processar cada conversa e suas respostas. Na barra do Firefox, ✓ indica um resultado completo. Um ! com o aviso de exportação parcial indica que há mensagens disponíveis, mas a coleta foi interrompida ou ficou incompleta.

O painel volta após recarregar o Slack e acompanha as trocas de canal. Aguarde o novo canal carregar antes de iniciar outra coleta. Você pode usar outras abas. Mantenha a aba de origem no mesmo canal até o fim da coleta. Trocar de canal, fechar ou recarregar a aba interrompe a coleta e preserva o resultado parcial.

O painel **Exportar conversas** acompanha o fundo claro ou escuro do canal aberto. Se a página não indicar um tema, a extensão usa a preferência do Firefox. Cada canal começa com **Conversas**. Em **Opções da coleta**, você pode escolher **Perguntas** ou **Revisões** para aquele canal. O Firefox lembra a escolha ao voltar. Selecionar **Conversas** remove a personalização. Ao atualizar da 1.5.3, selecione uma vez o formato dos canais que usavam o mapeamento antigo.

## O que vem no JSON

| Estrutura | O que procurar em cada thread |
| --- | --- |
| Conversas | `parent` contém a mensagem principal e `replies` guarda as respostas. |
| [Perguntas](examples/example-questions.json) | A primeira resposta em ordem cronológica vira `question`. As seguintes ficam em `answers`. |
| [Revisões](examples/example-reviews.json) | `task` identifica a tarefa e `review_feedback` reúne os comentários, sem inferir aprovação. |

Os exemplos usam dados fictícios. Os três formatos preservam as mensagens originais. Antes de analisar uma thread, confira `expected_replies`, `completeness` e `warnings`. Uma resposta ausente pode mudar qual texto aparece como pergunta. Veja a [referência do JSON](DEVELOPMENT.md#json-contract).

## Privacidade e recuperação

O Firefox armazena localmente o último resultado e as preferências do painel. Ao reabrir o painel, você pode baixar a última cópia salva. Baixe os arquivos que deseja manter antes de remover ou reinstalar a extensão.

O acesso ao site é restrito a `app.slack.com`. A extensão lê as mensagens que a interface consegue carregar. Não usa tokens da API, não baixa anexos nem envia exportações a terceiros ou modelos de linguagem. A navegação privativa fica desativada para a extensão.

[Privacidade](PRIVACY.md) · [Desenvolvimento](DEVELOPMENT.md) · [Testes](VALIDATION.md) · [Publicação na Mozilla](PUBLISHING.md)

[Como contribuir](CONTRIBUTING.md) · [Relatar um problema](https://github.com/oyogi/slack-thread-exporter/issues/new?template=bug.yml) · [Segurança](SECURITY.md)
