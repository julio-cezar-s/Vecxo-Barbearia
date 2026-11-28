-- ==========================================================
-- Vecxo Barbearia · 01 · Tabelas
-- Cole no SQL Editor do Supabase e clique em Run.
-- ==========================================================

create extension if not exists btree_gist;

-- Dados gerais da barbearia (sempre uma única linha, id = 1)
create table if not exists public.configuracao (
  id            int primary key default 1 check (id = 1),
  email         text not null default '',
  instagram     text not null default '',
  endereco      text not null default '',
  referencia    text not null default '',
  fuso_horario  text not null default 'America/Porto_Velho',
  atualizado_em timestamptz not null default now()
);

-- Telefones e WhatsApp exibidos no site
create table if not exists public.contatos (
  id        uuid primary key default gen_random_uuid(),
  rotulo    text not null,
  tipo      text not null check (tipo in ('whatsapp', 'telefone')),
  numero    text not null check (numero ~ '^[0-9]{10,15}$'),
  exibicao  text not null,
  principal boolean not null default false,
  ordem     int not null default 0
);
-- Só um contato pode ser o principal (recebe os agendamentos)
create unique index if not exists contatos_um_principal on public.contatos (principal) where principal;

-- Horário de funcionamento: 0 = domingo ... 6 = sábado. abre/fecha em horas cheias; nulos = fechado
create table if not exists public.horarios (
  dia_semana smallint primary key check (dia_semana between 0 and 6),
  abre       smallint check (abre between 0 and 23),
  fecha      smallint check (fecha between 1 and 24),
  check ((abre is null and fecha is null) or (abre is not null and fecha is not null and abre < fecha))
);

create table if not exists public.categorias (
  id    text primary key,
  nome  text not null,
  ordem int not null default 0
);

create table if not exists public.servicos (
  id          text primary key,
  nome        text not null,
  categoria   text not null references public.categorias (id) on update cascade,
  descricao   text not null default '',
  duracao_min int not null check (duracao_min > 0),
  preco       numeric(8, 2) not null check (preco >= 0),
  ordem       int not null default 0,
  ativo       boolean not null default true
);

create table if not exists public.barbeiros (
  id             text primary key,
  nome           text not null,
  funcao         text not null default 'Barbeiro',
  bio            text not null default '',
  especialidades text[] not null default '{}',
  dias           text not null default 'Seg a sáb',
  foto_url       text,
  ordem          int not null default 0,
  ativo          boolean not null default true
);

-- Quem pode editar o site (Julio e Caynã)
create table if not exists public.administradores (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- Agendamentos feitos pelo site
create table if not exists public.agendamentos (
  id          uuid primary key default gen_random_uuid(),
  criado_em   timestamptz not null default now(),
  servico_id  text not null references public.servicos (id),
  barbeiro_id text not null references public.barbeiros (id),
  inicio      timestamptz not null,
  fim         timestamptz not null,
  nome        text not null check (char_length(nome) between 2 and 80),
  telefone    text not null check (telefone ~ '^[0-9]{10,13}$'),
  status      text not null default 'pendente' check (status in ('pendente', 'confirmado', 'cancelado', 'concluido')),
  check (fim > inicio),
  -- Impede dois agendamentos sobrepostos para o mesmo barbeiro
  constraint agendamentos_sem_choque exclude using gist (
    barbeiro_id with =,
    tstzrange(inicio, fim) with &&
  ) where (status in ('pendente', 'confirmado'))
);
create index if not exists agendamentos_inicio_idx on public.agendamentos (inicio);
