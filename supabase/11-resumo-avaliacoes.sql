-- ==========================================================
-- Vecxo Barbearia · 11 · Nota média e total de avaliações por barbeiro
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- Só cria uma função nova: não mexe em nada que já existe.
--
-- Por quê: o site baixa só as 200 avaliações mais recentes (para os depoimentos). Calcular a média
-- com elas dá número errado quando passa de 200. Aqui o banco conta TODAS as aprovadas.
-- Só entram avaliações aprovadas; pendentes e ocultas nunca aparecem, e nenhum dado pessoal sai.
-- ==========================================================

create or replace function public.resumo_avaliacoes()
returns table (barbeiro_id text, total integer, media_barbeiro numeric, media_servico numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select a.barbeiro_id,
         count(*)::integer,
         round(avg(a.nota_barbeiro)::numeric, 2),
         round(avg(a.nota_servico)::numeric, 2)
    from public.avaliacoes a
   where a.status = 'aprovada'
   group by a.barbeiro_id
$$;

revoke all on function public.resumo_avaliacoes() from public;
grant execute on function public.resumo_avaliacoes() to anon, authenticated;
