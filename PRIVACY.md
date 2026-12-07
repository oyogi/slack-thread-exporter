# Privacy / Privacidade

Applies to Slack Thread Exporter 1.5.3. Updated 2026-12-07.

## English

Slack Thread Exporter processes messages locally in Firefox. Its developer receives no messages, exports, identifiers, usage analytics, or crash reports from the extension. It has no server, telemetry, advertising, remote code, or LLM integration.

After you open the panel once, it can restore itself on `https://app.slack.com/` and follow channel changes. Collection starts only when you choose **Collect**. The extension reads loaded messages, replies, visible author information, timestamps, channel information, links, and attachment text to assemble your export. It does not read login cookies or API tokens and does not download attachment files. Slack itself continues to load its interface normally under its own privacy policy.

The latest export and collection progress are kept in Firefox's extension-local storage, together with your panel and collection preferences. This is local storage, not Firefox Sync. A new collection replaces the previous export. **Clear saved export** removes the saved export without deleting files you have already downloaded. Removing the extension removes its extension storage. Private browsing is unsupported and disabled.

Downloads are JSON files saved to a location you choose using Firefox's Save As dialog. Nothing is uploaded to GitHub, Slack, an LLM, or another external service by this extension. If you later share an exported file, that sharing is your separate action. Exports can contain the original message text and author details.

Questions and issues: [GitHub support](https://github.com/oyogi/slack-thread-exporter/issues). Please do not include private messages, exports, access tokens, or real Slack HTML in public reports.

## Português

Slack Thread Exporter processa mensagens localmente no Firefox. O desenvolvedor não recebe mensagens, exportações, identificadores, estatísticas de uso ou relatórios de erro da extensão. Ela não tem servidor, telemetria, anúncios, código remoto ou integração com LLMs.

Após a primeira abertura, o painel pode reaparecer em `https://app.slack.com/` e acompanhar mudanças de canal. A coleta só começa quando você escolhe **Coletar**. A extensão lê mensagens carregadas, respostas, informações visíveis dos autores, datas, informações do canal, links e textos de anexos para montar a exportação. Não lê cookies de login ou tokens de API e não baixa arquivos anexados. O Slack continua carregando sua interface normalmente, conforme a própria política de privacidade.

A última exportação e seu progresso ficam no armazenamento local da extensão no Firefox, junto das preferências do painel e da coleta. Não é utilizado o Firefox Sync. Uma nova coleta substitui a exportação anterior. **Limpar exportação salva** remove os dados salvos, mas não apaga arquivos já baixados. Remover a extensão remove seu armazenamento. A navegação privativa não é suportada e fica desativada.

Os downloads são arquivos JSON salvos no local escolhido na janela Salvar como do Firefox. A extensão não envia nada ao GitHub, ao Slack, a um LLM ou a outro serviço externo. Se você compartilhar o arquivo depois, esse compartilhamento será uma ação separada sua. As exportações podem conter o texto original das mensagens e informações dos autores.

Dúvidas e problemas: [suporte no GitHub](https://github.com/oyogi/slack-thread-exporter/issues). Não inclua mensagens privadas, exportações, tokens de acesso ou HTML real do Slack em relatos públicos.
