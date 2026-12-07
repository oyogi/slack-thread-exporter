# Slack Thread Exporter — 1.4.0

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
- Inicie a coleta e acompanhe o progresso na aba que abrir. Mantenha a aba original do Slack no mesmo canal e o Firefox aberto; você pode usar outras abas.
- Pare quando quiser e baixe o resultado parcial. **Baixar exportação** abre **Salvar como**, onde você escolhe a pasta.

O painel fica junto às bordas superior e direita da página. A estrutura de perguntas ou revisões é detectada nos canais configurados. Os textos originais são preservados, sem tradução automática.

## Dados e limites

A coleta e os downloads ficam no dispositivo. Apenas o último checkpoint é mantido no armazenamento local da extensão; uma nova coleta o substitui. É possível recuperá-lo após fechar ou recarregar a aba do Slack, mas não dependa disso após remover ou reinstalar a extensão.

A extensão não envia exportações ao GitHub ou a um LLM, nem precisa de tokens da API do Slack. Ela lê somente o conteúdo que a interface consegue carregar: não baixa anexos e marca resultados incompletos. Mudanças no Slack ou suspensão da aba podem interromper a coleta.

## Desenvolvimento

Consulte [DEVELOPMENT.md](DEVELOPMENT.md) para arquitetura, formato JSON e comandos de testes; [VALIDATION.md](VALIDATION.md) registra a cobertura e suas limitações. Os [exemplos](examples/) usam somente dados fictícios.

## Licença

[MIT](LICENSE) — copyright 2026 Yogi.
