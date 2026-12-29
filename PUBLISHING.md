# Publicar no Firefox Add-ons (AMO)

A versão 1.6.3 mantém o ID, as permissões e o código verificado em dois canais de demonstração no Slack. Apenas o número no manifesto mudou em relação ao pacote revisado da 1.6.2. O envio inicial já usava esse número. O [Developer Hub verifica se a versão já existe](https://github.com/mozilla/addons-server/blob/main/src/olympia/devhub/forms.py#L1153-L1193), inclusive entre versões excluídas. Use a ficha existente para enviar a atualização.

## Pacotes

Execute `npm run build` depois de revisar e adicionar os arquivos ao Git. Para gerar as capturas da página, siga [publishing/assets/README.md](publishing/assets/README.md). O kit final deve incluir as duas capturas:

| Arquivo em `dist/` | Uso |
| --- | --- |
| `slack-thread-exporter-firefox-v1.6.3.zip` | Pacote para o envio à Mozilla. Contém o manifesto na raiz, os arquivos de execução e a licença. |
| `slack-thread-exporter-source-v1.6.3.zip` | Fonte legível, testes, documentação e instruções de reprodução. |
| `slack-thread-exporter-amo-v1.6.3.zip` | Kit de revisão com os dois ZIPs, textos para a loja, política de privacidade, notas e ícones. Confira as duas capturas do Firefox antes de enviar. Use somente o pacote do Firefox no formulário da Mozilla. |

O JavaScript é entregue como fonte legível, sem compilação, minificação ou dependências de execução. O empacotamento só comprime os arquivos revisados. O ZIP usa metadados estáveis; os mesmos arquivos produzem os mesmos bytes com a mesma versão do Python/zlib.

## Identidade e atualização

- ID: `slack-thread-exporter@oyogi`.
- Nome: **Slack Thread Exporter**.
- Versão: **1.6.3**; Firefox **desktop 140+**.
- Licença: **MIT**; idiomas: inglês e português do Brasil.
- O manifesto aponta para o [repositório do projeto](https://github.com/oyogi/slack-thread-exporter). Confirme que o endereço de suporte escolhido para a loja pode ser aberto por quem instalar a extensão. Se o código for privado, use um contato público de suporte definido pelo mantenedor.

O ID mudou na versão **1.5.0** em relação às instalações temporárias antigas (`slack-thread-exporter@yogi.local`); a **1.6.3 mantém o mesmo ID da 1.5.0**. Ao migrar do ID antigo, o Firefox considera o novo ID uma extensão diferente, com armazenamento separado: baixe qualquer exportação antiga que queira manter, remova a instalação com o ID antigo e recarregue o Slack antes de instalar a nova. Depois de registrar o ID na Mozilla, mantenha-o nas próximas versões. A disponibilidade do ID e do endereço da página só é confirmada pelo AMO.

## Enviar

1. Confira [VALIDATION.md](VALIDATION.md), execute `npm run lint` e teste o ZIP temporariamente no Firefox real. Siga o [roteiro de acesso para revisão](publishing/review-setup.md).
2. Abra [My Add-ons](https://addons.mozilla.org/en-US/developers/addons) na conta do mantenedor. Localize **Slack Thread Exporter** pelo ID `slack-thread-exporter@oyogi` e use a opção de enviar uma nova versão na mesma ficha. Se houver um rascunho anterior, confira a versão anexada antes de prosseguir.
3. Envie **`slack-thread-exporter-firefox-v1.6.3.zip`**. Selecione apenas o Firefox de desktop. Confira a versão 1.6.3 e o SHA-256 em [VALIDATION.md](VALIDATION.md). A 1.6.2 revisada e a 1.6.3 têm o mesmo tamanho.
4. Revise o resultado do validador do AMO. O resultado local de `web-ext lint` não substitui a validação e revisão da Mozilla.
5. Preencha a página usando [inglês](publishing/listing.en.md) e [português](publishing/listing.pt-BR.md). Os resumos ficam abaixo de 250 caracteres. A categoria sugerida é **Social & Communication**.
6. Use a licença MIT, a [política de privacidade](PRIVACY.md) e as [notas para revisores](publishing/reviewer-notes.md). Confira se a política corresponde à 1.6.3 antes de usar um endereço público. As políticas AMO exigem informações e credenciais de teste quando o funcionamento depende de login. Acrescente os dados de acesso do workspace de demonstração somente no campo privado **Notes for Reviewers**, nunca no GitHub ou nos ZIPs. Não use sua conta pessoal.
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

Não são solicitados cookies, histórico de navegação, acesso a todos os sites ou tokens. A extensão usa uma permissão de site persistente porque a autorização temporária `activeTab` termina ao carregar outro documento.

### Aviso conhecido do validador

Com `strict_min_version: "140.0"` e sem declarar Android, o `web-ext lint` ainda pode emitir `KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION`: o consentimento de dados chegou ao Android no Firefox 142. O linter também avalia a compatibilidade hipotética com Android, porque ela pode ser ativada separadamente no Developer Hub. [A equipe da Mozilla explica esse comportamento](https://github.com/mozilla/web-ext/issues/3561). Nesta submissão, selecione apenas Firefox de desktop. Não declare suporte ao Android só para ocultar o aviso; registre-o nas notas de revisão.

## Referências oficiais

- [Submeter uma extensão](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/).
- [Políticas de complementos](https://extensionworkshop.com/documentation/publish/add-on-policies/).
- [Consentimento e declaração de dados](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/).
- [ID, versões e compatibilidade](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings).
- [Ícones, descrições e capturas](https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/).
- [Duração da permissão activeTab](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/activeTab_permission).
