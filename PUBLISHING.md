# Publicar no Firefox Add-ons (AMO)

O pacote 1.5.3 está preparado para a validação de submissão. Antes de concluir, forneça um acesso de teste aos revisores e valide o fluxo no Firefox real. **Este repositório não comprova publicação, assinatura ou aprovação da Mozilla.** O upload precisa ser feito pela conta Mozilla do mantenedor. O GitHub continua separado da extensão.

## Pacotes

Execute `npm run build` depois de revisar e adicionar os arquivos ao Git. Para gerar as capturas da página, siga [publishing/assets/README.md](publishing/assets/README.md). O kit final deve incluir as duas capturas:

| Arquivo em `dist/` | Uso |
| --- | --- |
| `slack-thread-exporter-firefox-v1.5.3.zip` | Upload em **Submit a New Add-on**; contém o manifesto na raiz, arquivos de execução e licença. |
| `slack-thread-exporter-source-v1.5.3.zip` | Fonte legível, testes, documentação e instruções de reprodução. |
| `slack-thread-exporter-amo-v1.5.3.zip` | Kit de submissão: os dois ZIPs acima, textos da página, privacidade, notas e imagens. Não envie o kit inteiro como extensão. |

O JavaScript é entregue como fonte legível, sem compilação, minificação ou dependências de execução. O empacotamento só comprime os arquivos revisados. O ZIP usa metadados estáveis; os mesmos arquivos produzem os mesmos bytes com a mesma versão do Python/zlib.

## Identidade e atualização

- ID: `slack-thread-exporter@oyogi`.
- Nome: **Slack Thread Exporter**.
- Versão: **1.5.3**; Firefox **desktop 140+**.
- Licença: **MIT**; idiomas: inglês e português do Brasil.
- Página e suporte: [repositório](https://github.com/oyogi/slack-thread-exporter) e [issues](https://github.com/oyogi/slack-thread-exporter/issues).

O ID mudou na versão **1.5.0** em relação às instalações temporárias antigas (`slack-thread-exporter@yogi.local`); a **1.5.3 mantém o mesmo ID da 1.5.0**. Ao migrar do ID antigo, o Firefox considera o novo ID uma extensão diferente, com armazenamento separado: baixe qualquer exportação antiga que queira manter, remova a instalação com o ID antigo e recarregue o Slack antes de instalar a nova. Depois de registrar o ID na Mozilla, mantenha-o nas próximas versões. A disponibilidade do ID e do endereço da página só é confirmada pelo AMO.

## Enviar

1. Confira [VALIDATION.md](VALIDATION.md), execute `npm run lint` e teste o ZIP temporariamente no Firefox real. Prepare o workspace de demonstração seguindo [publishing/review-setup.md](publishing/review-setup.md). A automação usa somente dados fictícios; não certifica o DOM atual de um workspace real.
2. Entre no [Developer Hub da Mozilla](https://addons.mozilla.org/developers/), leia os termos e escolha **Submit a New Add-on → On this site**.
3. Envie **`slack-thread-exporter-firefox-v1.5.3.zip`**. Selecione Firefox de desktop. Android não é declarado nesta versão.
4. Revise o resultado do validador do AMO. O resultado local de `web-ext lint` não substitui a validação e revisão da Mozilla.
5. Preencha a página usando [inglês](publishing/listing.en.md) e [português](publishing/listing.pt-BR.md). Os resumos ficam abaixo de 250 caracteres. Categoria sugerida: **Other / Outros**, se disponível na lista atual.
6. Use a licença MIT, a [política de privacidade](PRIVACY.md) e as [notas para revisores](publishing/reviewer-notes.md). As políticas AMO exigem informações e credenciais de teste quando o funcionamento depende de login. Acrescente os dados de acesso do workspace de demonstração somente no campo privado **Notes for Reviewers**, nunca no GitHub ou nos ZIPs. Não use sua conta pessoal.
7. Envie o ícone PNG de `publishing/assets/` e as capturas fictícias indicadas nos textos da página. Revise a prévia da página antes de concluir a submissão.
8. Acompanhe o Developer Hub. Só anuncie instalação permanente e publique um link AMO depois de confirmar a página, o ID, a versão e o arquivo assinado fornecido pela Mozilla.

Para atualizações futuras, use a página do complemento já existente e aumente `version`. Não crie um novo complemento e não defina `update_url` para distribuição pela própria AMO.

## Permissões e dados

| Declaração | Motivo |
| --- | --- |
| `https://app.slack.com/*` | Mostrar/restaurar o painel e ler o canal escolhido, inclusive após recarregar o Slack. |
| `scripting` | Carregar o painel no documento do Slack após a primeira ativação. |
| `storage` | Preferências e recuperação da última coleta no dispositivo. |
| `downloads` | Salvar o JSON solicitado pelo usuário. |
| `data_collection_permissions.required: ["none"]` | Não há transmissão de dados a servidores da extensão ou a terceiros. |
| `incognito: "not_allowed"` | Impedir persistência de mensagens obtidas em navegação privativa. |

Não são solicitados cookies, histórico de navegação, acesso a todos os sites ou tokens. A permissão de site persistente substitui a autorização temporária `activeTab`: no Firefox, a autorização temporária termina quando a navegação carrega outro documento.

### Aviso conhecido do validador

Com `strict_min_version: "140.0"` e sem declarar Android, o `web-ext lint` ainda pode emitir `KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION`: o consentimento de dados chegou ao Android no Firefox 142. O linter também avalia a compatibilidade hipotética com Android, porque ela pode ser ativada separadamente no Developer Hub. [A equipe da Mozilla explica esse comportamento](https://github.com/mozilla/web-ext/issues/3561). Nesta submissão, selecione apenas Firefox de desktop. Não declare suporte ao Android só para ocultar o aviso; registre-o nas notas de revisão.

## Referências oficiais

- [Submeter uma extensão](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/).
- [Políticas de complementos](https://extensionworkshop.com/documentation/publish/add-on-policies/).
- [Consentimento e declaração de dados](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/).
- [ID, versões e compatibilidade](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings).
- [Ícones, descrições e capturas](https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/).
- [Duração da permissão activeTab](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/activeTab_permission).
