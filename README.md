<div align="center">

# Slack Thread Exporter

**Exporte uma conversa do Slack em JSON com a mensagem original e as respostas de cada thread.**

![Firefox 140+](https://img.shields.io/badge/Firefox-140%2B-ff7139?logo=firefoxbrowser&logoColor=white)
[![CI](https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/oyogi/slack-thread-exporter/actions/workflows/ci.yml)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-1a5fb4)](LICENSE)

[Instalação](#instalação-temporária) · [Primeira coleta](#primeira-coleta) · [Exemplos em JSON](#o-que-vem-no-json) · [English](README.en.md)

<img src="docs/progress-pt_BR.png" width="336" alt="Painel do Slack no canal fictício projeto-demo com uma de quatro conversas coletadas e duas respostas">

</div>


## Instalação temporária

1. No **Firefox para computador 140 ou posterior**, baixe e extraia o [ZIP do código-fonte](https://github.com/oyogi/slack-thread-exporter/archive/refs/heads/main.zip).
2. Abra `about:debugging#/runtime/this-firefox`, clique em **Carregar extensão temporária…** e selecione `extension/manifest.json` na pasta extraída. Se já tiver o ZIP da extensão empacotada, selecione esse arquivo diretamente.
3. Abra um canal em `app.slack.com` e escolha **Slack Thread Exporter** no menu de extensões. O painel segue o idioma do Firefox, em português ou inglês.

Ao reiniciar o Firefox, a instalação temporária termina. A versão 1.5.3 ainda precisa de envio e assinatura pela Mozilla para instalação permanente. Mantenha a verificação de assinaturas ativada.

## Primeira coleta

Para exportar as últimas dez conversas de um canal, mantenha **10** em **Mensagens**, marque **Mais recentes** e clique em **Coletar**. Cada mensagem principal conta uma vez, mesmo que tenha dezenas de respostas.

<details>
<summary>Ver os controles do painel com um exemplo de quatro conversas</summary>

<img src="docs/settings-pt_BR.png" width="336" alt="Quantidade, ponto de partida, estrutura e intervalo de leitura ajustável no painel em português">

</details>

- Escolha de **1 a 1.000** mensagens principais. Para voltar no histórico a partir do trecho visível, use **Posição atual**. O intervalo de leitura começa em **500 ms**.
- Pode usar outras abas. Mantenha a aba de origem aberta no mesmo canal. Trocar de canal, fechar ou recarregar a aba interrompe a coleta. O painel acompanha a navegação e aguarda o novo canal carregar antes de liberar outra coleta.
- Durante a leitura, use **Baixar exportação parcial** para salvar o progresso. Ao terminar, clique em **Baixar exportação** e escolha a pasta em **Salvar como**.

## O que vem no JSON

| Estrutura | O que procurar em cada thread |
| --- | --- |
| Conversas | `parent` contém a mensagem principal e `replies` guarda as respostas. |
| [Perguntas](examples/example-questions.json) | A primeira resposta em ordem cronológica vira `question`. As seguintes ficam em `answers`. |
| [Revisões](examples/example-reviews.json) | `task` identifica a tarefa e `review_feedback` reúne os comentários, sem inferir aprovação. |

Os exemplos usam dados fictícios. Os três formatos preservam as mensagens originais. Antes de analisar uma thread, confira `expected_replies`, `completeness` e `warnings`. Uma resposta ausente pode mudar qual texto aparece como pergunta. Veja a [referência do JSON](DEVELOPMENT.md#json-contract).

## Privacidade e recuperação

A extensão só acessa `app.slack.com` e lê o que a interface consegue carregar. Não usa tokens da API, não baixa anexos nem envia a exportação a outros serviços ou modelos de linguagem. A navegação privativa fica desativada para a extensão.

O Firefox guarda apenas a última coleta no armazenamento local da extensão. Ao reabrir o painel, você pode recuperar o último progresso salvo. A coleta só começa quando você clica em **Coletar** e substitui os dados salvos. Baixe o JSON antes de iniciar outra coleta, reiniciar o navegador ou remover a extensão.

[Privacidade](PRIVACY.md) · [Desenvolvimento](DEVELOPMENT.md) · [Testes](VALIDATION.md) · [Publicação na Mozilla](PUBLISHING.md)

[Como contribuir](CONTRIBUTING.md) · [Relatar um problema](https://github.com/oyogi/slack-thread-exporter/issues/new?template=bug.yml) · [Segurança](SECURITY.md)
