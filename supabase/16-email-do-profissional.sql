-- ==========================================================
-- Vecxo Barbearia · 16 · Guarda o e-mail do login de cada profissional (só para o painel mostrar)
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- Só acrescenta uma coluna opcional na tabela criada no 15. A senha NUNCA é guardada aqui (fica só no Supabase Auth).
-- ==========================================================
alter table public.profissionais_usuarios add column if not exists email text;
