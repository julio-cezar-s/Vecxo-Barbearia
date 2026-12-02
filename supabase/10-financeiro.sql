-- ==========================================================
-- Vecxo Barbearia · 10 · Financeiro (aba "Financeiro" do painel)
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- Só cria duas tabelas novas: não mexe em nada que já existe.
-- Quem pode ver e mexer: apenas administradores (public.eh_admin()). O visitante do site não tem acesso nenhum.
-- ==========================================================

-- Ganhos, gastos e investimentos (cada linha é um lançamento)
create table if not exists public.financeiro_lancamentos (
  id         uuid primary key default gen_random_uuid(),
  data       date not null check (data between date '2020-01-01' and date '2100-01-01'),
  tipo       text not null check (tipo in ('ganho', 'gasto', 'investimento')),
  categoria  text not null check (length(btrim(categoria)) between 2 and 40),
  descricao  text not null default '' check (length(descricao) <= 200),
  valor      numeric(12, 2) not null check (valor > 0 and valor <= 10000000),
  forma      text check (forma in ('pix', 'dinheiro', 'debito', 'credito', 'transferencia', 'outro')),
  criado_em  timestamptz not null default now(),
  criado_por uuid default auth.uid()
);
create index if not exists financeiro_lancamentos_data_idx on public.financeiro_lancamentos (data desc);

-- Consumo de energia, água, lâminas e outros itens (quantidade usada; o custo é opcional e é só informativo:
-- ele NÃO entra no saldo. O valor pago vira um lançamento de "gasto" acima)
create table if not exists public.financeiro_consumo (
  id         uuid primary key default gen_random_uuid(),
  data       date not null check (data between date '2020-01-01' and date '2100-01-01'),
  item       text not null check (length(btrim(item)) between 2 and 60),
  quantidade numeric(14, 3) not null check (quantidade > 0 and quantidade <= 1000000000),
  unidade    text not null check (length(btrim(unidade)) between 1 and 12),
  custo      numeric(12, 2) check (custo is null or (custo >= 0 and custo <= 10000000)),
  observacao text not null default '' check (length(observacao) <= 200),
  criado_em  timestamptz not null default now(),
  criado_por uuid default auth.uid()
);
create index if not exists financeiro_consumo_data_idx on public.financeiro_consumo (data desc);

alter table public.financeiro_lancamentos enable row level security;
alter table public.financeiro_consumo enable row level security;

drop policy if exists "admin gerencia" on public.financeiro_lancamentos;
drop policy if exists "admin gerencia" on public.financeiro_consumo;
create policy "admin gerencia" on public.financeiro_lancamentos for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy "admin gerencia" on public.financeiro_consumo for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

revoke all on public.financeiro_lancamentos from public, anon;
revoke all on public.financeiro_consumo from public, anon;
grant select, insert, update, delete on public.financeiro_lancamentos to authenticated;
grant select, insert, update, delete on public.financeiro_consumo to authenticated;
