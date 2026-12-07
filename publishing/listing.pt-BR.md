# Página AMO — Português do Brasil

## Nome

Slack Thread Exporter

## Resumo

Exporte mensagens do Slack e suas respostas para JSON local. Escolha a quantidade, acompanhe a coleta dentro do Slack e salve resultados completos ou parciais.

## Descrição

Transforme conversas do Slack em JSON estruturado para suas análises. Escolha de 1 a 1.000 mensagens principais; as respostas das threads são incluídas sem contar nesse limite.

- Comece pelas últimas mensagens ou pela posição atual.
- Acompanhe o progresso, pare a coleta e baixe o parcial no próprio painel do Slack.
- Troque de canal sem reabrir o painel. Mudar de canal durante a coleta encerra o trabalho e preserva a exportação parcial.
- Recupere a última exportação salva após recarregar a aba.
- Ajuste o intervalo pelo controle deslizante; o padrão é 500 ms.
- Use a interface em português do Brasil ou inglês, conforme o idioma do Firefox.

O painel fica junto às bordas superior e direita da página. Acompanha o tema claro ou escuro do Firefox e permite navegação por teclado. A coleta só começa quando você solicita.

**Processamento local.** Não precisa criar app autorizado, obter token da API do Slack ou usar uma conta ou servidor da extensão. As exportações e o último checkpoint ficam no dispositivo. A extensão não envia mensagens ao desenvolvedor, ao GitHub ou a um LLM. Você decide como usar ou compartilhar os arquivos baixados.

**Acesso ao site.** A permissão fica restrita a app.slack.com para acompanhar os canais, restaurar o painel após recarregar e ler as mensagens escolhidas. Abra o painel uma vez pelo botão da extensão no Firefox.

**Limites.** Requer Firefox desktop 140+ e acesso ao Slack pelo navegador. Mantenha a aba de origem aberta no mesmo canal durante a coleta; você pode usar outras abas. Mudanças no Slack ou suspensão da aba podem interromper o trabalho. Respostas incompletas ou não verificadas são identificadas no arquivo. Não baixa arquivos anexados. Navegação privativa e Android não são suportados nesta versão.

Extensão independente, sem afiliação ou endosso do Slack ou da Salesforce.

## Links

- Página: https://github.com/oyogi/slack-thread-exporter
- Suporte: https://github.com/oyogi/slack-thread-exporter/issues
- Privacidade: https://github.com/oyogi/slack-thread-exporter/blob/main/PRIVACY.md
- Licença: MIT

## Legendas das capturas

1. Escolha a quantidade de mensagens, o ponto de partida e o intervalo. Conversa de demonstração fictícia.
2. Acompanhe a coleta e baixe a exportação parcial ou completa dentro do Slack. Conversa de demonstração fictícia.


## Notas da versão — 1.5.1

Mais confiabilidade na coleta: espera por mensagens pendentes antes de escolher o ponto de partida, preserva edições que encurtam textos e respostas já capturadas, e evita recolher conteúdo expandido. Corrigidos cancelamento durante o início, preferências entre abas, restauração tardia do painel e retorno dos downloads. O ID continua igual ao da versão 1.5.0.
