# Preparar o acesso de teste para a Mozilla

As políticas da Mozilla exigem informações de teste e credenciais quando há login necessário. O fixture offline complementa o teste manual, mas não substitui o acesso real. Consulte [Submission Guidelines](https://extensionworkshop.com/documentation/publish/add-on-policies/#submission-guidelines).

1. Crie um workspace separado no Slack, destinado exclusivamente à revisão. Use uma conta de demonstração sem acesso aos seus workspaces, mensagens ou arquivos pessoais.
2. Crie dois canais, `#export-demo` e `#export-feedback`. Em cada um, publique pelo menos cinco mensagens principais fictícias, com duas respostas em thread em algumas delas. Exemplo de mensagem: "Demo: export parent 1"; respostas: "Demo reply A" e "Demo reply B". Não publique dados reais.
3. Confirme que a conta de teste pode entrar nos dois canais e ler todas as mensagens. Prepare um método de acesso utilizável pelo revisor sem depender de códigos enviados ao seu e-mail pessoal. Se o Slack exigir verificação adicional, combine o acesso de revisão pelo Developer Hub; não desative a segurança da sua conta pessoal.
4. Instale o ZIP temporariamente no Firefox, abra `#export-demo`, escolha 2 mensagens e 500 ms e exporte. Confira os pais, respostas, canal e `status` no JSON. Troque para `#export-feedback` sem recarregar; repita. Teste uma parada com parcial, a recuperação após recarregar e a limpeza do resultado.
5. Cole `reviewer-notes.md` em **Notes for Reviewers** e acrescente nesse campo privado o endereço do workspace, canais, conta de teste, método de login e instruções necessárias. Nunca coloque credenciais nos arquivos do projeto ou em issues públicas.

**Pendente:** o mantenedor precisa criar e verificar esse acesso. O kit não contém uma conta de teste nem credenciais. Após isso, execute o lint local e confira o validador do AMO antes de concluir a submissão pública.
