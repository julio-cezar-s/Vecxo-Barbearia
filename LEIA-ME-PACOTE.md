# Pacote de correções · Vecxo Barbearia

Copie o conteúdo desta pasta para a raiz do repositório, mantendo os caminhos. Este arquivo (`LEIA-ME-PACOTE.md`) é só explicação: não precisa ir para o GitHub.

## Novos (não existem no repositório)

| Arquivo | Finalidade |
|---|---|
| `supabase/06-protecao-agendamento.sql` | Garante a linha de configuração (id = 1) e impede apagá-la; fuso padrão se faltar. Troca `criar_agendamento` por versão protegida (limites por IP, telefone e geral, ficha assinada de uso único, campo-isca, validação de nome/telefone, lista de bloqueio) que responde `{ok, codigo, mensagem}` sem erro técnico. Cria `iniciar_agendamento()`. Rodar no Supabase depois do 04 (ou do 05), uma única vez; pode repetir sem problema. |
| `testes/banco/rodar.sh` | Roda a suíte do banco num PostgreSQL local descartável (regressão, segurança, concorrência). Nunca aponte para o banco real. |
| `testes/banco/testes.sql` | Casos de teste do banco (A–E). |
| `testes/banco/stubs-supabase.sql` | Simula `auth`, `storage` e papéis do Supabase no PostgreSQL local. |
| `testes/site/agendamento.teste.mjs` | Testa o formulário de agendamento em navegador simulado (jsdom). |

## Substituem arquivos existentes

| Arquivo | O que mudou |
|---|---|
| `scripts/secoes/agendamento.js` | Usa a ficha anti-spam (`iniciar_agendamento`) e a resposta estruturada; só mostra mensagens do servidor, qualquer erro técnico vira aviso genérico; "hoje" e horários passados no fuso da barbearia; fuso inválido/ausente cai no padrão. |
| `scripts/nucleo/carregar-dados.js` | Valida o fuso vindo do banco ou do cache (vazio/inválido vira `America/Porto_Velho`). |
| `package.json` | Só acrescenta `jsdom` em devDependencies e os scripts `teste` e `teste:banco`. Necessário para rodar os testes; não afeta o build da Cloudflare. |

## Incluído, sem alteração

| Arquivo | Observação |
|---|---|
| `supabase/05-remover-exemplos.sql` | Idêntico ao do repositório (incluído a pedido). Só é preciso rodar se você já rodou uma versão antiga do `03`. |

## Observações
- Depois de copiar, rode `npm install` na raiz (instala o jsdom, só para testes). O `package-lock.json` da raiz será criado; pode ou não ser versionado.
- O site novo só agenda depois que o `06` for rodado no Supabase.
- Não incluídos de propósito: `README.md`, `LEIA-ME.md` e `supabase/LEIA-ME.md` (só documentação; os textos atualizados estão no ZIP completo anterior).
