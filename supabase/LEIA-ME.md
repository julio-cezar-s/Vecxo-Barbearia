# Supabase · Vecxo Barbearia (Fase 2)

Banco de dados e regras de segurança do site. Nenhum arquivo daqui vai para o navegador do visitante.

## Passo a passo

1. **Criar o projeto** em supabase.com (plano Free). Escolha a região **South America (São Paulo)** e guarde a senha do banco.
2. **Rodar os SQL**: em *SQL Editor* > *New query*, cole e execute, **nesta ordem**:
   1. `01-tabelas.sql`
   2. `02-seguranca.sql`
   3. `03-dados-iniciais.sql`
   4. `04-tempo-real.sql` (faz o painel receber agendamentos na hora)
   5. `06-protecao-agendamento.sql` (**obrigatório**: garante a configuração do negócio e liga a proteção contra spam; o `05-remover-exemplos.sql` só é preciso se você já rodou uma versão antiga do `03`)
   6. `07-vagas.sql` (aba **Vagas** do painel e seção "Trabalhe conosco" do site; sem ele o resto continua funcionando)
   7. `09-notificacoes.sql` (avisos no celular de agendamento novo e cancelado; precisa também da função `notificar-agendamento`, abaixo)
   8. `10-financeiro.sql` (aba **Financeiro** do painel: ganhos, gastos, investimentos e consumo; sem ele o resto continua funcionando)
   9. `16-rate-limit-gerenciar-profissional.sql` (limita operações de criação, troca de senha e remoção de acesso a profissionais; aplicar antes de publicar a versão atualizada da função).
3. **Desligar cadastro aberto**: em *Authentication* > *Sign In / Providers*, desative **Allow new users to sign up**.
4. **Criar os dois administradores**: em *Authentication* > *Users* > *Add user* > *Create new user*, informe e-mail e senha e marque *Auto Confirm User*. Faça isso para o Julio e para o Caynã.
5. **Registrar os administradores**: no SQL Editor, troque os e-mails e execute:

```sql
insert into public.administradores (user_id)
select id from auth.users
where email in ('EMAIL-DO-JULIO@exemplo.com', 'EMAIL-DO-CAYNA@exemplo.com');
```

6. **Pegar a URL e a chave pública**: em *Project Settings* > *API* (ou *API Keys*), copie a **Project URL** e a chave **anon / publishable**. Cole nos campos `url` e `chave` de `scripts/dados/supabase-config.js`. Essas duas são públicas e podem ir no código. **Nunca** use a `service_role` (ou *secret*) no site nem no GitHub.

## Como a segurança funciona

| Quem | O que pode |
|---|---|
| Visitante | Ler contatos, horários, serviços e barbeiros ativos. Criar agendamento **somente** pela função `criar_agendamento`. Ver horários ocupados (sem nome nem telefone). |
| Administrador | Editar tudo, ver e gerenciar os agendamentos, enviar fotos. |
| Qualquer outro usuário logado | Nada. Mesmo que alguém consiga criar conta, só quem está na tabela `administradores` escreve. |

A função `criar_agendamento` valida no servidor: serviço, horário de funcionamento, data futura (até 60 dias), nome e telefone. Ela escolhe o primeiro barbeiro livre quando o cliente marca "sem preferência". O banco também impede dois agendamentos sobrepostos para o mesmo barbeiro. Ela **nunca devolve erro técnico**: responde sempre `{ ok, codigo, mensagem }`, e qualquer falha inesperada vira uma mensagem genérica (o detalhe fica só no log do Supabase).

### Proteção contra spam e reservas falsas (`06`)

Tudo roda no servidor, então não dá para burlar mexendo no site:

| Proteção | Padrão |
|---|---|
| Ficha assinada de uso único, entregue por `iniciar_agendamento()` ao abrir a página; só vale depois de 3 s e por 2 h (o site espera sozinho, o cliente não percebe) | 3 s / 2 h |
| Campo-isca: se preenchido, o servidor finge sucesso, não grava nada e pesa 5 tentativas contra o visitante | — |
| Tentativas por visitante (IP) por hora | 40 |
| Agendamentos criados por visitante (IP) por hora | 10 |
| Tentativas por telefone por hora | 8 |
| Horários em aberto (pendente/confirmado) por telefone | 2 |
| Agendamentos criados por telefone em 24 h (mesmo cancelando) | 3 |
| Limite geral de pedidos por hora (trava de emergência: passando disso o site manda o cliente para o WhatsApp) | 40 |
| Nome e telefone plausíveis (sem link, e-mail, DDD inexistente, número repetido ou sequência) | — |
| Lista de bloqueio de telefones | vazia |

O IP do visitante nunca é guardado: só um hash com segredo do servidor. Os limites ficam na tabela `antispam_config` (ajuste no *SQL Editor*, por exemplo `update public.antispam_config set max_criados_geral_hora = 60;`). Para barrar um telefone: `insert into public.telefones_bloqueados (telefone, motivo) values ('69999999999', 'spam');` (sem o 55). Os registros de tentativas se apagam sozinhos depois de 3 dias.

Se o cliente passar de algum limite, ele vê uma mensagem pedindo para chamar a barbearia no WhatsApp; o botão de WhatsApp continua funcionando.

### Limite da função administrativa `gerenciar-profissional` (`16`)

O servidor limita cada administrador a **10 operações em 10 minutos e 30 por hora**. O controle é atômico no PostgreSQL, compartilhado entre instâncias da Edge Function e independente do IP. Excesso retorna HTTP 429; se o banco não conseguir validar o limite, a operação é bloqueada temporariamente (HTTP 503). Pedidos autenticados, inclusive inválidos, contam para o limite. O controle não exige MFA e não altera o acesso dos profissionais.

### Notificações no celular (`09`)

Quando entra um agendamento novo ou um é cancelado, um gatilho do banco chama a função de borda `notificar-agendamento` (`supabase/funcoes/notificar-agendamento/index.ts`), que envia uma notificação push aos aparelhos cadastrados. Cada administrador liga o aviso em **Resumo > Notificações > Ativar neste aparelho** no painel.

- Publique a função com a verificação de login (JWT) **desligada**: ela mesma confere a senha do gatilho ou o login do administrador.
- Não há segredos para configurar à mão: a senha do gatilho e as chaves de envio ficam na tabela `notificacao_config`, que só o servidor lê e que é criada sozinha.
- Quem cancela não é avisado do próprio cancelamento; os outros aparelhos são.
- No celular, o aplicativo precisa suportar notificações web (Chrome ou app instalado pelo Chrome). Um APK que seja só uma janela de navegador (WebView) pode não suportar.

### Financeiro (`10`)

Cria duas tabelas, `financeiro_lancamentos` (ganhos, gastos e investimentos) e `financeiro_consumo` (energia, água, lâminas etc.). Só administradores leem e gravam (regra `eh_admin()`); o visitante do site não tem acesso nenhum.

- Lucro = ganhos − gastos. Caixa = lucro − investimentos. O painel compara cada mês com o anterior.
- O consumo (quantidade usada, custo opcional) é só informativo e **não entra no saldo**. O que foi pago (conta de luz, compra de lâminas) deve ser lançado como gasto.
- Os atendimentos concluídos da agenda aparecem apenas como conferência; só entra nas contas o que for lançado como ganho.
- Os dois administradores (Julio e Alves) enxergam os mesmos dados.

## Atenção

- No plano Free, o projeto **pausa depois de cerca de uma semana sem atividade**. Enquanto estiver pausado, o agendamento não funciona. O site usa a última cópia guardada no navegador e o `configuracao.js` como reserva para continuar mostrando as informações (baixe uma cópia atualizada na aba *Cópia de reserva* do painel). Se o movimento do site for baixo, vale lembrar de acessar o painel de vez em quando ou considerar um plano pago.
- Spam: a proteção do `06` segura robôs simples e abuso repetido. Um atacante determinado, com muitos IPs e telefones, ainda consegue ocupar horários até bater o limite geral por hora. Para esse caso, o próximo passo é o Cloudflare Turnstile (grátis), que não está incluído.
- Configuração do negócio: a linha `configuracao` (id = 1) é criada pelo `06` e não pode ser apagada. Se ela faltar mesmo assim, o agendamento usa o fuso `America/Porto_Velho`.
- Os dados iniciais (`03`) trazem contato e endereço vazios e só os WhatsApp reais dos barbeiros; os preços ainda são exemplos. Preencha pelo painel. Se você já rodou uma versão antiga do `03`, rode também o `05-remover-exemplos.sql` (apaga só os números e o endereço de exemplo antigos).
