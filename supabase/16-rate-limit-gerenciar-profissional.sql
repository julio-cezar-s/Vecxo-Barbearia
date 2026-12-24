-- ==========================================================
-- Vecxo Barbearia · 16 · Limite de operações administrativas
-- Protege a Edge Function gerenciar-profissional por administrador.
-- Não exige MFA: o enforcement de MFA será ativado separadamente,
-- somente depois que as duas contas administrativas forem validadas.
-- ==========================================================

create table if not exists public.tentativas_gerenciar_profissional (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);

create index if not exists tentativas_gerenciar_profissional_user_data_idx
  on public.tentativas_gerenciar_profissional (user_id, criado_em desc);

alter table public.tentativas_gerenciar_profissional enable row level security;
revoke all on public.tentativas_gerenciar_profissional from public, anon, authenticated;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create or replace function private.limitar_tentativas_gerenciar_profissional()
returns boolean
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, private, pg_temp
as $
declare
  v_user uuid := auth.uid();
  v_10min int;
  v_1hora int;
begin
  if v_user is null then
    return false;
  end if;

  if not exists (
    select 1 from public.administradores where user_id = v_user
  ) then
    return false;
  end if;

  -- Serializa chamadas simultâneas do mesmo administrador.
  perform pg_advisory_xact_lock(
    hashtextextended('vecxo:gerenciar-profissional:' || v_user::text, 0)
  );

  delete from public.tentativas_gerenciar_profissional
  where user_id = v_user
    and criado_em < now() - interval '1 hour';

  select count(*)::int into v_10min
  from public.tentativas_gerenciar_profissional
  where user_id = v_user
    and criado_em > now() - interval '10 minutes';

  select count(*)::int into v_1hora
  from public.tentativas_gerenciar_profissional
  where user_id = v_user
    and criado_em > now() - interval '1 hour';

  if v_10min >= 10 or v_1hora >= 30 then
    return false;
  end if;

  insert into public.tentativas_gerenciar_profissional (user_id)
  values (v_user);

  return true;
end;
$$;

revoke all on function private.limitar_tentativas_gerenciar_profissional() from public, anon;
grant execute on function private.limitar_tentativas_gerenciar_profissional() to authenticated;

-- Wrapper sem privilégios elevados: mantém a chamada simples pelo cliente Supabase.
create or replace function public.limitar_tentativas_gerenciar_profissional()
returns boolean
language sql
volatile
security invoker
set search_path = pg_catalog, public, private, pg_temp
as $
  select private.limitar_tentativas_gerenciar_profissional();
$;

revoke all on function public.limitar_tentativas_gerenciar_profissional() from public, anon;
grant execute on function public.limitar_tentativas_gerenciar_profissional() to authenticated;
