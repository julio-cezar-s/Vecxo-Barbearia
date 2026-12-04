-- ==========================================================
-- Vecxo Barbearia · 14 · Pequenos ajustes de desempenho (avisos do Supabase)
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- Não muda quem pode ver ou gravar o quê, nem nenhum dado.
--
-- 1) A política "ver a si mesmo" chamava auth.uid() para CADA linha; com (select auth.uid()) o banco calcula uma vez só.
-- 2) Três chaves estrangeiras sem índice: apagar/alterar o registro "pai" (serviço, categoria, usuário) varria a tabela inteira.
-- ==========================================================

drop policy if exists "ver a si mesmo" on public.administradores;
create policy "ver a si mesmo" on public.administradores for select to authenticated using (user_id = (select auth.uid()));

create index if not exists agendamentos_servico_id_idx on public.agendamentos (servico_id);
create index if not exists dispositivos_notificacao_user_id_idx on public.dispositivos_notificacao (user_id);
create index if not exists servicos_categoria_idx on public.servicos (categoria);
