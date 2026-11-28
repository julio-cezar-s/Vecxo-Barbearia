-- ==========================================================
-- Vecxo Barbearia · 04 · Tempo real nos agendamentos
-- Faz o painel receber os novos agendamentos na hora (sem recarregar).
-- Rode DEPOIS do 03. Pode rodar mais de uma vez sem problema.
-- (Se preferir, ligue em Database > Replication/Publications > agendamentos.)
-- ==========================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'agendamentos'
     ) then
    alter publication supabase_realtime add table public.agendamentos;
  end if;
end $$;
