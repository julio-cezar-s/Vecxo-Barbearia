-- ==========================================================
-- Vecxo Barbearia · 07 · Vagas de contratação ("Trabalhe conosco")
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- Só cria uma tabela nova: não mexe em nada que já existe.
-- ==========================================================

create table if not exists public.vagas (
  id           text primary key,
  titulo       text not null check (length(btrim(titulo)) between 2 and 80),
  -- cadeira = aluguel de cadeira (mensalidade) · comissao · fixo = salário fixo · outro = texto livre
  modelo       text not null check (modelo in ('cadeira', 'comissao', 'fixo', 'outro')),
  modelo_texto text not null default '' check (length(modelo_texto) <= 60),
  descricao    text not null default '' check (length(descricao) <= 600),
  requisitos   text not null default '' check (length(requisitos) <= 400),
  ativo        boolean not null default false,
  ordem        int not null default 0,
  -- no modelo "outro" o nome da forma de contratação é obrigatório
  check (modelo <> 'outro' or length(btrim(modelo_texto)) >= 2)
);

alter table public.vagas enable row level security;

drop policy if exists "leitura publica" on public.vagas;
drop policy if exists "admin le" on public.vagas;
drop policy if exists "admin escreve" on public.vagas;

-- Visitante só enxerga vagas anunciadas (ativas)
create policy "leitura publica" on public.vagas for select to anon using (ativo);
-- Administrador enxerga todas e gerencia
create policy "admin le" on public.vagas for select to authenticated using (public.eh_admin());
create policy "admin escreve" on public.vagas for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

grant select on public.vagas to anon, authenticated;
grant insert, update, delete on public.vagas to authenticated;
