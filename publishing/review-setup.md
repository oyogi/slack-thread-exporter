# Preparar o acesso de teste para a Mozilla

As políticas da Mozilla exigem informações de teste e credenciais quando há login necessário. O fixture offline complementa o teste manual, mas não substitui o acesso real. Consulte [Submission Guidelines](https://extensionworkshop.com/documentation/publish/add-on-policies/#submission-guidelines).

1. Crie um workspace separado no Slack, destinado exclusivamente à revisão. Use uma conta de demonstração sem acesso aos seus workspaces, mensagens ou arquivos pessoais.
2. Crie dois canais, `#export-demo` e `#export-feedback`. Em cada um, publique pelo menos cinco mensagens principais fictícias, com duas respostas em thread em algumas delas. Exemplo de mensagem: "Demo: export parent 1"; respostas: "Demo reply A" e "Demo reply B". Não publique dados reais.
3. Confirme que a conta de teste consegue ler os dois canais. Em outro perfil, sem sessão ativa, verifique se o revisor consegue entrar sem acesso à sua caixa de e-mail. Se o Slack exigir verificação adicional, combine o acesso pelo Developer Hub. Preserve as proteções da conta pessoal.
4. Instale o ZIP temporariamente no Firefox, abra `#export-demo`, escolha 2 mensagens e 500 ms e exporte. Confira os pais, respostas, canal e `status` no JSON. Troque para `#export-feedback` sem recarregar; repita. Teste uma parada com parcial, a recuperação após recarregar e a limpeza do resultado.
5. Cole `reviewer-notes.md` em **Notes for Reviewers** e acrescente nesse campo privado o endereço do workspace, canais, conta de teste, método de login e instruções necessárias. Nunca coloque credenciais nos arquivos do projeto ou em issues públicas.

**Antes de enviar**, confira no validador do AMO o mesmo ZIP usado no teste. O acesso aos dois canais foi confirmado durante a revisão da 1.6.2. O mantenedor também confirmou que o login com a senha exclusiva da conta de demonstração funcionou em uma nova sessão. Forneça as instruções de acesso somente no campo privado da Mozilla e mantenha as credenciais fora do kit.
