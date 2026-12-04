create schema extensions; create schema auth; create schema storage;
create extension btree_gist with schema extensions;
create extension pgcrypto with schema extensions;
create table auth.users(id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text, updated_at timestamptz default now(), metadata jsonb);
alter table storage.objects enable row level security;
grant usage on schema auth, extensions, storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;

-- pg_net de mentira: em vez de chamar a internet, anota cada chamada em net.chamadas.
-- Se a configuração teste.falha_net estiver ligada, a chamada dá erro (para provar que o gatilho nunca atrapalha o agendamento).
create schema net;
create table net.chamadas (id bigserial primary key, url text, headers jsonb, body jsonb, timeout_ms int);
create function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds int default 5000)
returns bigint language plpgsql as $$
begin
  if current_setting('teste.falha_net', true) = '1' then raise exception 'pg_net fora do ar (simulado)'; end if;
  insert into net.chamadas (url, headers, body, timeout_ms) values (url, headers, body, timeout_milliseconds);
  return 1;
end $$;

-- Em produção, toda tabela do schema public nasce com TRUNCATE, TRIGGER e REFERENCES para os papéis da API
-- (conferido no banco real: anon não tem SELECT em agendamentos, mas tem esses três). Imita isso, para os testes
-- enxergarem o mesmo cenário; o repositório depois fecha (12-privilegios-tabelas.sql).
alter default privileges in schema public grant truncate, references, trigger on tables to anon, authenticated, service_role;
