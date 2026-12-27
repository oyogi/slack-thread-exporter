# Privacy / Privacidade

Applies to Slack Thread Exporter 1.6.2.

## English

Slack Thread Exporter processes messages locally in Firefox. Its developer receives no messages, exports, identifiers, usage analytics, or crash reports from the extension. It has no server, telemetry, advertising, remote code, or LLM integration.

After you open the panel once, it can restore itself on `https://app.slack.com/` and follow channel changes. Collection starts only when you choose **Collect**. The extension reads loaded messages, replies, visible author information, timestamps, channel information, links, and attachment text to assemble your export. It does not read login cookies or API tokens and does not download attachment files. Slack itself continues to load its interface normally under its own privacy policy.

The latest export and collection progress are kept in Firefox's extension-local storage, together with your panel and collection preferences. Choosing a question or review layout stores that workspace/channel pair and the layout locally. Choosing Threads removes that override. Opening **New collection** preserves the current result. The first successful save containing a message replaces the prior result. A run that saves no messages keeps it. **Clear saved copy** removes the saved export without deleting files you have already downloaded. Removing the extension removes its extension storage. Private browsing is unsupported and disabled.

Downloads are JSON files saved to a location you choose using Firefox's Save As dialog. For **Show in folder**, the extension retains a download ID and a random receipt per tab in Firefox session memory. It clears the shortcut on tab close or when you clear the saved copy in that tab. It does not store folder paths. Nothing is uploaded to GitHub, Slack, an LLM, or another external service by this extension. If you later share an exported file, that sharing is your separate action. Exports can contain the original message text and author details.

Questions and issues: [GitHub support](https://github.com/oyogi/slack-thread-exporter/issues). Please do not include private messages, exports, access tokens, or real Slack HTML in public reports.

## Português

Slack Thread Exporter processa mensagens localmente no Firefox. O desenvolvedor não recebe mensagens, exportações, identificadores, estatísticas de uso ou relatórios de erro da extensão. Ela não tem servidor, telemetria, anúncios, código remoto ou integração com LLMs.

Após a primeira abertura, o painel pode reaparecer em `https://app.slack.com/` e acompanhar mudanças de canal. A coleta só começa quando você escolhe **Coletar**. A extensão lê mensagens carregadas, respostas, informações visíveis dos autores, datas, informações do canal, links e textos de anexos para montar a exportação. Não lê cookies de login ou tokens de API e não baixa arquivos anexados. O Slack continua carregando sua interface normalmente, conforme a própria política de privacidade.

A última exportação e seu progresso ficam no armazenamento local da extensão no Firefox, junto das preferências do painel e da coleta. Ao escolher o formato de perguntas ou pareceres, o Firefox salva o identificador do workspace e do canal com essa preferência. Voltar a Conversas remove essa personalização. A primeira mensagem salva na nova coleta substitui a cópia anterior. Se nenhuma mensagem for salva, a cópia fica disponível. **Apagar cópia salva** remove os dados salvos, mas não apaga arquivos já baixados. Remover a extensão remove seu armazenamento. A navegação privativa não é suportada e fica desativada.

Os downloads são arquivos JSON salvos no local escolhido na janela Salvar como do Firefox. Para **Mostrar na pasta**, a extensão mantém na memória da sessão do Firefox um identificador de download e um código aleatório por aba. O atalho é removido ao fechar a aba ou apagar a cópia nessa aba. A extensão não armazena o caminho da pasta. A extensão não envia nada ao GitHub, ao Slack, a um LLM ou a outro serviço externo. Se você compartilhar o arquivo depois, esse compartilhamento será uma ação separada sua. As exportações podem conter o texto original das mensagens e informações dos autores.

Dúvidas e problemas: [suporte no GitHub](https://github.com/oyogi/slack-thread-exporter/issues). Não inclua mensagens privadas, exportações, tokens de acesso ou HTML real do Slack em relatos públicos.
