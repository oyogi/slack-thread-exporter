# Página AMO — Português do Brasil

## Nome

Slack Thread Exporter

## Resumo

Exporte mensagens do Slack e suas respostas para JSON local. Escolha a quantidade, acompanhe a coleta dentro do Slack e salve resultados completos ou parciais.

## Descrição

Transforme conversas do Slack em JSON estruturado para suas análises. Escolha de 1 a 1.000 mensagens principais. As respostas das threads ficam fora desse limite.

- Comece pelas últimas mensagens ou pela posição atual.
- Acompanhe o progresso, pare a coleta e baixe o parcial no próprio painel do Slack.
- Troque de canal sem reabrir o painel. Mudar de canal durante a coleta encerra o trabalho e preserva a exportação parcial.
- Recupere a última exportação salva após recarregar a aba.
- Escolha a quantidade pelo controle deslizante, pelos botões − e + ou pelo campo numérico. Ajuste o intervalo de carregamento (500 ms por padrão).
- Use a interface em português do Brasil ou inglês, conforme o idioma do Firefox.

O painel fica no canto superior direito da página e permite navegação por teclado. Acompanha o fundo claro ou escuro da conversa e usa a preferência do Firefox quando o tema da conversa não está disponível. A coleta só começa quando você solicita.

**Processamento local.** Não precisa criar app autorizado, obter token da API do Slack ou usar uma conta ou servidor da extensão. As exportações e o último checkpoint ficam no dispositivo. A extensão não envia mensagens ao desenvolvedor, ao GitHub ou a um LLM. Você decide como usar ou compartilhar os arquivos baixados.

**Acesso ao site.** A permissão fica restrita a app.slack.com para acompanhar os canais, restaurar o painel após recarregar e ler as mensagens escolhidas. Abra o painel uma vez pelo botão da extensão no Firefox.

**Limites.** Requer Firefox desktop 140+ e acesso ao Slack pelo navegador. Mantenha a aba de origem aberta no mesmo canal durante a coleta; você pode usar outras abas. Mudanças no Slack ou suspensão da aba podem interromper o trabalho. Respostas incompletas ou não verificadas são identificadas no arquivo. Não baixa arquivos anexados. Navegação privativa e Android não são suportados nesta versão.

Extensão independente, sem afiliação ou endosso do Slack ou da Salesforce.

## Links

- Página: https://github.com/oyogi/slack-thread-exporter
- Suporte: https://github.com/oyogi/slack-thread-exporter/issues
- Para o campo de privacidade da loja, use a seção em português de PRIVACY.md incluída no kit desta versão.
- Licença: MIT

## Legendas das capturas

1. Escolha a quantidade de mensagens, o ponto de partida e o intervalo. Conversa de demonstração fictícia.
2. Acompanhe a coleta e baixe a exportação parcial ou completa dentro do Slack. Conversa de demonstração fictícia.


## Notas da versão — 1.6.2

A coleta usa threads em qualquer canal compatível. O formato de perguntas ou pareceres pode ser definido por canal em Opções da coleta. O painel acompanha a aparência clara ou escura da conversa. O ícone de balão com seta identifica a extensão na barra do Firefox. A cópia do painel continua disponível ao abrir Nova coleta. O nome dos arquivos parciais termina em `-partial.json`. Use os botões − e + para ajustar a quantidade. Depois de baixar o JSON, escolha Mostrar na pasta para localizar o arquivo.
