# Worker: manter o Supabase ativo

Consulta o banco todo dia (18h UTC), de graça, para o plano grátis do Supabase não pausar o projeto.

**Já publicado** na Cloudflare como `vecxo-manter-ativo` (agendamento diário). Os passos abaixo só servem para republicar.

## Publicar (uma vez)

Dentro desta pasta, com Node instalado:

```bash
npx wrangler login
npx wrangler secret put SUPABASE_URL        # cole a Project URL
npx wrangler secret put SUPABASE_ANON_KEY   # cole a chave pública (anon/publishable)
npx wrangler deploy
```

Depois confira em dash.cloudflare.com > Workers & Pages > `vecxo-manter-ativo` > *Triggers* que o agendamento aparece.

## Testar na hora

```bash
npx wrangler dev --test-scheduled
# em outro terminal:
curl "http://localhost:8787/__scheduled"
```

Nunca coloque a chave `service_role` aqui. Só a chave pública (anon).
