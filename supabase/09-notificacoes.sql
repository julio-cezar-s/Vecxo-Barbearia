-- =====================================================================
-- 09 - Notificações no aparelho do administrador
-- Avisa no celular (e em qualquer aparelho com o painel ativado) quando
-- chega um agendamento novo ou quando um agendamento é cancelado.
--
-- Como funciona:
--   1. Cada aparelho que ativa as notificações no painel grava aqui o seu
--      endereço de entrega (tabela dispositivos_notificacao).
--   2. Um gatilho em "agendamentos" chama a função de borda
--      "notificar-agendamento" (supabase/funcoes/notificar-agendamento),
--      que envia a notificação para os aparelhos cadastrados.
--   3. As chaves de segurança ficam em notificacao_config, que só o
--      servidor acessa. Nada para digitar em nenhum painel.
--
-- Rode DEPOIS do 08. O gatilho nunca atrapalha o agendamento: se o envio
-- falhar por qualquer motivo, o agendamento é gravado do mesmo jeito.
-- =====================================================================

-- Chamadas HTTP assíncronas feitas pelo banco (usadas pelo gatilho)
do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'net') then
    create extension pg_net;
  end if;
end $$;

-- Aparelhos que querem receber as notificações
create table if not exists public.dispositivos_notificacao (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,
  endpoint  text not null unique check (endpoint like 'https://%' and length(endpoint) <= 1000),
  p256dh    text not null check (length(p256dh) <= 200),
  auth      text not null check (length(auth) <= 100),
  rotulo    text check (length(rotulo) <= 120),
  criado_em timestamptz not null default now()
);

alter table public.dispositivos_notificacao enable row level security;
drop policy if exists "admin gerencia" on public.dispositivos_notificacao;
create policy "admin gerencia" on public.dispositivos_notificacao
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

revoke all on public.dispositivos_notificacao from public, anon;
grant select, insert, update, delete on public.dispositivos_notificacao to authenticated;

-- Segredos do servidor (chaves de envio e senha do gatilho). Sem nenhuma regra de acesso:
-- só a função de borda (service_role) lê e escreve aqui.
create table if not exists public.notificacao_config (
  chave text primary key,
  valor text not null
);

alter table public.notificacao_config enable row level security;
revoke all on public.notificacao_config from public, anon, authenticated;

-- Senha usada pelo gatilho para provar à função de borda que a chamada é legítima (gerada aqui, ao acaso)
insert into public.notificacao_config (chave, valor)
values ('segredo', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (chave) do nothing;

-- Gatilho: avisa a função de borda quando há agendamento novo ou cancelado
create or replace function public.notificar_agendamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo    text;
  v_segredo text;
begin
  if tg_op = 'INSERT' then
    if new.status = 'cancelado' then return new; end if;
    v_tipo := 'novo';
  elsif new.status = 'cancelado' and old.status is distinct from 'cancelado' then
    v_tipo := 'cancelado';
  else
    return new;
  end if;

  begin
    select valor into v_segredo from public.notificacao_config where chave = 'segredo';
    if v_segredo is not null then
      perform net.http_post(
        url := 'https://ekirbhaxxeazroelljdr.supabase.co/functions/v1/notificar-agendamento',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-notificacao-segredo', v_segredo),
        body := jsonb_build_object('tipo', v_tipo, 'agendamento_id', new.id, 'ator', auth.uid()),
        timeout_milliseconds := 8000
      );
    end if;
  exception when others then
    null; -- o aviso nunca pode impedir o agendamento
  end;

  return new;
end;
$$;

revoke all on function public.notificar_agendamento() from public, anon, authenticated;

drop trigger if exists agendamento_notificar_novo on public.agendamentos;
create trigger agendamento_notificar_novo
  after insert on public.agendamentos
  for each row execute function public.notificar_agendamento();

drop trigger if exists agendamento_notificar_cancelamento on public.agendamentos;
create trigger agendamento_notificar_cancelamento
  after update of status on public.agendamentos
  for each row
  when (new.status = 'cancelado' and old.status is distinct from 'cancelado')
  execute function public.notificar_agendamento();

-- A função de borda lê com o papel service_role; neste projeto ele não tem permissões
-- automáticas, então damos só o mínimo necessário.
grant select, insert on public.notificacao_config to service_role;
grant select, delete on public.dispositivos_notificacao to service_role;
grant select on public.agendamentos, public.servicos, public.barbeiros, public.configuracao to service_role;
