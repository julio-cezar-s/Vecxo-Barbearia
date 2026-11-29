# Vecxo Barbearia

Site da Vecxo Barbearia (Cacoal, RO), feito só com HTML, CSS e JavaScript, sem etapa de build.
Detalhes da estrutura e do painel do administrador estão no [LEIA-ME.md](LEIA-ME.md).

## Publicar pela primeira vez

### 1. GitHub

1. Em github.com, crie um repositório **vazio** chamado `vecxo-barbearia` (sem README, sem .gitignore).
2. No terminal, dentro desta pasta:

```bash
git init
git add .
git commit -m "Primeira versão do site"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/vecxo-barbearia.git
git push -u origin main
```

### 2. Cloudflare (grátis)

1. Em dash.cloudflare.com, abra **Workers & Pages** > **Create** > **Pages** > **Connect to Git**.
2. Autorize o GitHub e escolha o repositório `vecxo-barbearia`.
3. Configure:
   - **Framework preset:** None
   - **Build command:** `npm --prefix painel ci && npm run build`
   - **Build output directory:** `dist`
4. Clique em **Save and Deploy**. O site fica em `https://vecxo-barbearia.pages.dev` e o painel em `/administrador/`.

O build junta o site público e o painel React na pasta `dist/`. Antes do primeiro deploy, preencha `scripts/dados/supabase-config.js` (veja `supabase/LEIA-ME.md`).

## Atualizar o site

Edite os arquivos, depois:

```bash
git add .
git commit -m "Descreva a mudança"
git push
```

A Cloudflare publica sozinha em cerca de um minuto.

## Cuidados

- O repositório é público: **nunca** coloque senhas, tokens nem a chave `service_role` do Supabase aqui. A chave pública (`anon`) do Supabase pode ficar no código, desde que as regras RLS estejam ativas.
- O arquivo `_headers` já aplica cabeçalhos de segurança e impede o Google de indexar o `/administrador/`.
- - A URL e a chave pública do Supabase ficam em `scripts/dados/supabase-config.js` e podem ir para o GitHub.
- Se mudar o repositório para privado depois, a Cloudflare continua funcionando (pode ser preciso reautorizar o GitHub).

## Manter o Supabase ativo (plano grátis)

Dois robôs consultam o banco de tempos em tempos para o projeto não pausar:

- **GitHub Actions:** `.github/workflows/manter-supabase-ativo.yml` (cadastre os secrets `SUPABASE_URL` e `SUPABASE_ANON_KEY` no repositório).
- **Cloudflare Worker:** `workers/manter-ativo/` (veja o [LEIA-ME](workers/manter-ativo/LEIA-ME.md) da pasta).

Só entram em ação depois que o projeto Supabase existir.

## Próximos passos

1. Criar o projeto no Supabase e rodar os SQL da pasta [`supabase/`](supabase/LEIA-ME.md) (01 a 04 e o 06).
2. Preencher `scripts/dados/supabase-config.js`, subir para o GitHub e publicar.
3. Aviso de novo agendamento por Telegram ou e-mail (grátis).
