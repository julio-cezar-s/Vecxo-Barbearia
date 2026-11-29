# Vecxo Barbearia

Site da barbearia (HTML, CSS e JavaScript puros) com painel do administrador em React e banco de dados no Supabase.

## Como funciona

- **Site público** (`index.html`): lê serviços, equipe, horários e contatos do Supabase. Se o banco estiver fora do ar, usa a última cópia guardada no navegador e, por fim, o arquivo `scripts/dados/configuracao.js`.
- **Agendamento:** o cliente escolhe serviço, profissional, dia e horário; os horários ocupados já aparecem bloqueados. O pedido é gravado no banco e a barbearia confirma pelo WhatsApp.
- **Painel** (`/administrador/`): login com e-mail e senha. Resumo, agendamentos (confirmar, concluir, cancelar), dados do negócio, horários, serviços, equipe e cópia de reserva. Atualiza sozinho quando chega um agendamento.

## Estrutura

```
vecxo-barbearia/
├── index.html                  Página principal do site
├── package.json                Comandos (instalar, painel, build)
├── _headers                    Cabeçalhos de segurança (Cloudflare)
├── README.md                   Passo a passo para publicar
├── LEIA-ME.md                  Este arquivo
├── estilos/                    CSS do site (base, componentes, seções)
├── scripts/
│   ├── dados/                  configuracao.js (reserva) e supabase-config.js (URL e chave)
│   ├── nucleo/                 Utilitários, tema, menu, cliente do Supabase, carregamento
│   └── secoes/                 Serviços, equipe, agendamento, horários, contato
├── imagens/                    Logo oficial (logo-vecxo.png e logo-vecxo-transparente.png) e ícones
├── painel/                     Painel do administrador (React + Vite)
│   └── src/                    paginas, componentes, dados, contexto, utilitarios, estilos
├── supabase/                   SQL das tabelas, segurança, dados iniciais, tempo real e proteção contra spam
├── testes/                     Testes do banco (PostgreSQL) e do formulário (jsdom)
├── ferramentas/                montar-site.mjs (junta site e painel na pasta dist)
├── workers/manter-ativo/       Worker da Cloudflare que evita a pausa do Supabase
└── .github/workflows/          Robô do GitHub que também evita a pausa
```

Cada subpasta da pasta principal tem bem menos que 99 arquivos (limite para enviar ao GitHub).

## Configurar a ligação com o Supabase

Preencha **um único arquivo**: `scripts/dados/supabase-config.js` (URL do projeto e chave pública). O site e o painel leem dele. Use só a chave pública (anon/publishable), nunca a `service_role`.

## Rodar no seu computador

```bash
npm run instalar     # instala o painel (uma vez)
npm run painel       # abre o painel em http://localhost:5173
npm run build        # gera a pasta dist/ com site + painel
```

Para ver o site, abra `index.html` (ou sirva a pasta `dist/`).

## Testes

```bash
npm install            # instala o jsdom (só para os testes)
npm run teste          # formulário de agendamento (navegador simulado)
npm run teste:banco    # banco: precisa de um PostgreSQL local descartável (veja testes/banco/rodar.sh)
```

## Dados de exemplo

Contato e endereço vêm **vazios**: o site só mostra o que for preenchido e não monta link de WhatsApp sem um número principal cadastrado. Os dois WhatsApp dos barbeiros (Julio e Caynã) são reais; nenhum está marcado como principal. Preencha os dados oficiais no bloco "DADOS OFICIAIS" de `scripts/dados/configuracao.js` (ou pelo painel, com o Supabase ligado). Os preços e serviços que acompanham o projeto ainda são exemplos.
