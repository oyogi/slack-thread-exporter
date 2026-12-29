<div align="center">

# Slack Thread Exporter

**Exporte conversas do Slack para JSON com a mensagem original e as respostas de cada thread.**

<a href="https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml"><img src="https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml/badge.svg?branch=main" alt="Verificações" align="middle"></a>
`Firefox 140+`
[`v1.6.3`](extension/manifest.json)
[`MIT`](LICENSE)

[Instalação](#instalação-temporária) · [Primeira coleta](#primeira-coleta) · [Exemplos em JSON](#o-que-vem-no-json) · [Privacidade](PRIVACY.md#português) · [English](README.en.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/progress-pt_BR-dark.png">
  <img src="docs/progress-pt_BR.png" width="336" alt="Painel no canal fictício projeto-demo com duas de quatro conversas e quatro respostas disponíveis para baixar.">
</picture>

</div>

Escolha quantas mensagens principais quer salvar. Se pedir **10** e elas tiverem
**32 respostas**, o arquivo poderá conter as 42 mensagens, agrupadas em dez
conversas. O painel acompanha a coleta na própria aba do Slack.

## Instalação temporária

1. Baixe o [código-fonte em ZIP](https://github.com/oyogi/slack-thread-exporter/archive/refs/heads/main.zip) e extraia a pasta.
2. No **Firefox para computador 140 ou posterior**, abra `about:debugging#/runtime/this-firefox`.
3. Clique em **Carregar extensão temporária…** e selecione `extension/manifest.json` na pasta extraída. Se já tiver o pacote `slack-thread-exporter-firefox-v1.6.3.zip`, selecione o próprio ZIP.
4. Abra um canal em `app.slack.com` e escolha **Slack Thread Exporter** no menu de extensões. O painel segue o idioma do Firefox, em português do Brasil ou inglês.

A instalação temporária termina ao reiniciar o Firefox. A instalação permanente
depende da assinatura da Mozilla. Mantenha a verificação de assinaturas ativada.

## Primeira coleta

Para salvar as últimas dez conversas, mantenha **10** em **Mensagens principais**,
selecione **Mais recentes** e clique em **Coletar**. Ao terminar, clique em
**Baixar JSON** e escolha a pasta em **Salvar como**. Use **Mostrar na pasta**
para localizar o arquivo.

<details>
<summary>Ver os controles para uma coleta de quatro conversas</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/settings-pt_BR-dark.png">
  <img src="docs/settings-pt_BR.png" width="336" alt="Painel com quatro mensagens principais, início nas mais recentes, estrutura Conversas e intervalo de 500 ms.">
</picture>

</details>

- **Quantidade.** Digite de 1 a 1.000, arraste o controle ou ajuste uma mensagem por vez com **−** e **+**. As respostas e os avisos de entrada no canal ficam fora desse limite.
- **Ponto de partida.** Use **Posição atual** para percorrer o histórico a partir do trecho visível. Em **Opções da coleta**, ajuste o intervalo de leitura, que começa em **500 ms**.
- **Progresso.** O total mostra as mensagens disponíveis para baixar. A barra avança quando cada conversa termina de ser processada. Você pode usar outras abas. Mantenha a aba de origem aberta no mesmo canal.
- **Resultado parcial.** **Baixar JSON parcial** salva o progresso enquanto a coleta continua. **Parar e manter os dados** encerra a leitura. Trocar de canal, recarregar ou fechar a aba interrompe a coleta e preserva o último progresso salvo. Arquivos incompletos terminam em `-partial.json`.

## O que vem no JSON

| Estrutura | O que procurar em cada thread |
| --- | --- |
| Conversas | `parent` contém a mensagem principal e `replies` guarda as respostas. |
| [Perguntas](examples/example-questions.json) | A primeira resposta em ordem cronológica vira `question`. As seguintes ficam em `answers`. |
| [Revisões](examples/example-reviews.json) | `task` identifica a tarefa e `review_feedback` reúne os comentários, sem inferir aprovação. |

Os exemplos usam dados fictícios. As três estruturas preservam as mensagens originais.
Confira `expected_replies`, `completeness` e `warnings` antes de analisar uma thread.
Se faltar a primeira resposta, outra mensagem pode ocupar o campo `question`.
Veja a [referência do JSON](DEVELOPMENT.md#json-contract).

Cada canal começa em **Conversas**. Escolha **Perguntas** ou **Revisões** em
**Opções da coleta** para lembrar o formato naquele canal. Selecione **Conversas**
para remover a preferência. Ao atualizar da 1.5.3, escolha novamente o formato
dos canais que usavam o mapeamento antigo.

## Privacidade e recuperação

A extensão só acessa `app.slack.com` e lê o que a interface consegue carregar.
Não usa tokens da API, não baixa anexos nem envia mensagens ao desenvolvedor ou a
outros serviços. A navegação privativa fica desativada para a extensão.

O Firefox guarda a última coleta e as preferências no dispositivo. Ao recarregar
o Slack, o painel volta sem iniciar outra coleta. **Nova coleta** mantém a cópia
anterior até a primeira mensagem da nova coleta ser salva. **Apagar cópia salva**
preserva os arquivos baixados. Baixe o que quiser manter antes de remover a extensão.

[Privacidade](PRIVACY.md#português) · [Desenvolvimento](DEVELOPMENT.md) · [Testes](VALIDATION.md) · [Publicação na Mozilla](PUBLISHING.md)

[Como contribuir](CONTRIBUTING.md) · [Relatar um problema](https://github.com/oyogi/slack-thread-exporter/issues/new?template=bug.yml) · [Segurança](SECURITY.md)
