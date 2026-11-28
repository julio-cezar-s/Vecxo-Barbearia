# Supabase · Vecxo Barbearia (Fase 2)

Banco de dados e regras de segurança do site. Nenhum arquivo daqui vai para o navegador do visitante.

## Passo a passo

1. **Criar o projeto** em supabase.com (plano Free). Escolha a região **South America (São Paulo)** e guarde a senha do banco.
2. **Rodar os SQL**: em *SQL Editor* > *New query*, cole e execute, **nesta ordem**:
   1. `01-tabelas.sql`
   2. `02-seguranca.sql`
   3. `03-dados-iniciais.sql`
   4. `04-tempo-real.sql` (faz o painel receber agendamentos na hora)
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

A função `criar_agendamento` valida no servidor: serviço, horário de funcionamento, data futura (até 60 dias) e telefone. Ela escolhe o primeiro barbeiro livre quando o cliente marca "sem preferência". O banco também impede dois agendamentos sobrepostos para o mesmo barbeiro.

## Atenção

- No plano Free, o projeto **pausa depois de cerca de uma semana sem atividade**. Enquanto estiver pausado, o agendamento não funciona. O site usa a última cópia guardada no navegador e o `configuracao.js` como reserva para continuar mostrando as informações (baixe uma cópia atualizada na aba *Cópia de reserva* do painel). Se o movimento do site for baixo, vale lembrar de acessar o painel de vez em quando ou considerar um plano pago.
- Spam no formulário: a função valida os dados, mas não impede alguém de enviar muitos pedidos. Se virar problema, adicionamos o Cloudflare Turnstile (grátis).
- Os dados iniciais (`03`) trazem contato e endereço vazios e só os WhatsApp reais dos barbeiros; os preços ainda são exemplos. Preencha pelo painel. Se você já rodou uma versão antiga do `03`, rode também o `05-remover-exemplos.sql` (apaga só os números e o endereço de exemplo antigos).
