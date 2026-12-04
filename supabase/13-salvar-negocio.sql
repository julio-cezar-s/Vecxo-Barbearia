-- ==========================================================
-- Vecxo Barbearia · 13 · Salvar "Dados do negócio" de uma vez só (tudo ou nada)
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- Só cria uma função nova: não mexe em tabelas nem em dados.
--
-- Por quê: o painel gravava em três passos (dados gerais, "tirar o principal", contatos). Se um passo
-- falhasse no meio, o site ficava com dados pela metade e, pior, SEM WhatsApp principal (o principal
-- era desmarcado antes de gravar os novos). Aqui tudo acontece numa transação: ou grava tudo, ou nada.
-- Só administradores podem chamar.
-- ==========================================================

create or replace function public.salvar_negocio(p_config jsonb, p_contatos jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fuso text;
begin
  if not public.eh_admin() then
    raise exception 'Sem permissão para salvar os dados do negócio.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_config) is distinct from 'object' or jsonb_typeof(p_contatos) is distinct from 'array' then
    raise exception 'Dados inválidos.' using errcode = '22023';
  end if;

  v_fuso := p_config ->> 'fuso_horario';
  if v_fuso is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = v_fuso) then
    raise exception 'Fuso horário inválido.' using errcode = '22023';
  end if;
  -- cada contato precisa trazer o seu id: a lista enviada é a lista final (o que não estiver nela é removido)
  if exists (select 1 from jsonb_to_recordset(p_contatos) as x(id uuid) where x.id is null) then
    raise exception 'Todo contato precisa de um identificador.' using errcode = '22023';
  end if;

  insert into public.configuracao (id, email, instagram, endereco, referencia, fuso_horario, atualizado_em)
  values (1, coalesce(p_config ->> 'email', ''), coalesce(p_config ->> 'instagram', ''), coalesce(p_config ->> 'endereco', ''),
          coalesce(p_config ->> 'referencia', ''), v_fuso, now())
  on conflict (id) do update
    set email = excluded.email, instagram = excluded.instagram, endereco = excluded.endereco,
        referencia = excluded.referencia, fuso_horario = excluded.fuso_horario, atualizado_em = excluded.atualizado_em;

  -- libera o "principal" antigo (só pode haver um); se algo falhar daqui para baixo, a transação inteira volta
  update public.contatos set principal = false where principal;

  insert into public.contatos (id, rotulo, tipo, numero, exibicao, principal, ordem)
  select x.id, x.rotulo, x.tipo, x.numero, x.exibicao, coalesce(x.principal, false), coalesce(x.ordem, 0)
    from jsonb_to_recordset(p_contatos) as x(id uuid, rotulo text, tipo text, numero text, exibicao text, principal boolean, ordem int)
  on conflict (id) do update
    set rotulo = excluded.rotulo, tipo = excluded.tipo, numero = excluded.numero,
        exibicao = excluded.exibicao, principal = excluded.principal, ordem = excluded.ordem;

  delete from public.contatos
   where id not in (select x.id from jsonb_to_recordset(p_contatos) as x(id uuid));
end;
$$;

revoke all on function public.salvar_negocio(jsonb, jsonb) from public, anon;
grant execute on function public.salvar_negocio(jsonb, jsonb) to authenticated;
