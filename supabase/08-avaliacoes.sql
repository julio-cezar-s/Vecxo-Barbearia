-- ==========================================================
-- Vecxo Barbearia · 08 · Avaliações dos clientes (barbeiro e serviço)
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- Só cria tabelas e funções novas: não mexe em nada que já existe.
--
-- Regras:
--  • só avalia quem teve um atendimento CONCLUÍDO (o site confere pelo telefone do agendamento)
--  • uma avaliação por atendimento
--  • a avaliação nasce "pendente": só aparece no site depois que o administrador aprova
--  • o site público só lê avaliações aprovadas e nunca vê telefone nem o agendamento
-- ==========================================================

create table if not exists public.avaliacoes (
  id             uuid primary key default gen_random_uuid(),
  agendamento_id uuid not null unique references public.agendamentos (id) on delete cascade,
  barbeiro_id    text not null,
  servico_id     text not null,
  nome           text not null check (char_length(nome) between 2 and 40),   -- só o primeiro nome
  nota_barbeiro  smallint not null check (nota_barbeiro between 1 and 5),
  nota_servico   smallint not null check (nota_servico between 1 and 5),
  comentario     text not null default '' check (char_length(comentario) <= 300),
  status         text not null default 'pendente' check (status in ('pendente', 'aprovada', 'oculta')),
  criado_em      timestamptz not null default now()
);
create index if not exists avaliacoes_status_idx on public.avaliacoes (status, criado_em desc);

create table if not exists public.tentativas_avaliacao (
  id        bigserial primary key,
  ip_hash   text not null,
  tel_hash  text not null,
  resultado text not null default '',
  criado_em timestamptz not null default now()
);
create index if not exists tentativas_avaliacao_ip_idx  on public.tentativas_avaliacao (ip_hash, criado_em);
create index if not exists tentativas_avaliacao_tel_idx on public.tentativas_avaliacao (tel_hash, criado_em);

alter table public.avaliacoes           enable row level security;
alter table public.tentativas_avaliacao enable row level security;

revoke all on public.avaliacoes, public.tentativas_avaliacao from public, anon, authenticated;
revoke all on sequence public.tentativas_avaliacao_id_seq from public, anon, authenticated;

drop policy if exists "leitura publica" on public.avaliacoes;
drop policy if exists "admin le" on public.avaliacoes;
drop policy if exists "admin altera" on public.avaliacoes;
drop policy if exists "admin apaga" on public.avaliacoes;

-- Visitante: só aprovadas, e só estas colunas (nunca o agendamento)
create policy "leitura publica" on public.avaliacoes for select to anon using (status = 'aprovada');
grant select (id, barbeiro_id, servico_id, nome, nota_barbeiro, nota_servico, comentario, criado_em) on public.avaliacoes to anon;

-- Administrador: lê tudo, aprova/oculta e apaga. Criar avaliação só pela função abaixo.
create policy "admin le"    on public.avaliacoes for select to authenticated using (public.eh_admin());
create policy "admin altera" on public.avaliacoes for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy "admin apaga" on public.avaliacoes for delete to authenticated using (public.eh_admin());
grant select, delete on public.avaliacoes to authenticated;
grant update (status) on public.avaliacoes to authenticated;

-- ----------------------------------------------------------
-- Envio da avaliação (o único jeito de criar uma)
-- ----------------------------------------------------------
create or replace function public.enviar_avaliacao(
  p_telefone       text,
  p_nota_barbeiro  int,
  p_nota_servico   int,
  p_comentario     text
)
returns jsonb
language plpgsql volatile security definer set search_path = public, extensions, pg_temp
as $$
declare
  v_tel     text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_coment  text := btrim(regexp_replace(coalesce(p_comentario, ''), '[\x01-\x08\x0b-\x1f\x7f]', '', 'g'));
  v_ip      text;
  v_telh    text;
  v_n       int;
  v_log     bigint;
  v_ag      public.agendamentos%rowtype;
  v_nome    text;
  v_res     jsonb;
begin
  insert into public.antispam_config (id) values (1) on conflict (id) do nothing;

  if p_nota_barbeiro is null or p_nota_barbeiro not between 1 and 5 or p_nota_servico is null or p_nota_servico not between 1 and 5 then
    return public.antispam_falha('dados', 'Escolha uma nota de 1 a 5 para o barbeiro e para o serviço.');
  end if;
  if char_length(v_coment) > 300 then
    return public.antispam_falha('comentario', 'O comentário pode ter no máximo 300 letras.');
  end if;
  if v_coment ~* '(https?:|www\.|@|\.(com|net|org|br|xyz|top|info)\y)' or v_coment ~ '[0-9][^0-9]{0,2}[0-9][^0-9]{0,2}[0-9][^0-9]{0,2}[0-9][^0-9]{0,2}[0-9][^0-9]{0,2}[0-9][^0-9]{0,2}[0-9][^0-9]{0,2}[0-9]' then
    return public.antispam_falha('comentario', 'O comentário não pode ter links, e-mails ou números de telefone.');
  end if;
  if not public.antispam_telefone_ok(v_tel) then
    return public.antispam_falha('telefone', 'Número de telefone incorreto. Digite o mesmo telefone usado no agendamento.');
  end if;

  v_ip := public.antispam_ip_hash();
  v_telh := public.antispam_hash(public.antispam_telefone_normal(v_tel));
  perform pg_advisory_xact_lock(hashtextextended('vecxo:aval:' || v_ip, 0));

  -- Limites contra quem fica testando telefones: por visitante e por telefone
  select count(*) into v_n from public.tentativas_avaliacao where ip_hash = v_ip and criado_em > now() - interval '1 hour';
  if v_n >= 20 then
    return public.antispam_falha('limite', 'Muitas tentativas em pouco tempo. Tente de novo daqui a um tempo.');
  end if;
  select count(*) into v_n from public.tentativas_avaliacao where tel_hash = v_telh and criado_em > now() - interval '1 hour';
  if v_n >= 6 then
    return public.antispam_falha('limite', 'Muitas tentativas com esse telefone. Tente de novo daqui a um tempo.');
  end if;
  insert into public.tentativas_avaliacao (ip_hash, tel_hash) values (v_ip, v_telh) returning id into v_log;

  -- Atendimento concluído mais recente (últimos 60 dias) desse telefone que ainda não foi avaliado
  select a.* into v_ag
  from public.agendamentos a
  where a.status = 'concluido'
    and public.antispam_telefone_normal(a.telefone) = public.antispam_telefone_normal(v_tel)
    and a.inicio > now() - interval '60 days'
    and not exists (select 1 from public.avaliacoes v where v.agendamento_id = a.id)
  order by a.inicio desc
  limit 1;

  if not found then
    if exists (select 1 from public.agendamentos a
               where a.status = 'concluido' and public.antispam_telefone_normal(a.telefone) = public.antispam_telefone_normal(v_tel)
                 and a.inicio > now() - interval '60 days') then
      v_res := public.antispam_falha('ja_avaliou', 'Você já avaliou o seu último atendimento. Obrigado!');
    else
      v_res := public.antispam_falha('sem_atendimento', 'Não encontramos um atendimento concluído com esse telefone. Use o mesmo telefone do agendamento. Se acabou de ser atendido, peça para a barbearia concluir o atendimento.');
    end if;
    update public.tentativas_avaliacao set resultado = v_res ->> 'codigo' where id = v_log;
    return v_res;
  end if;

  v_nome := left(split_part(btrim(v_ag.nome), ' ', 1), 40);
  v_nome := upper(left(v_nome, 1)) || lower(substr(v_nome, 2));
  if char_length(v_nome) < 2 then v_nome := 'Cliente'; end if;

  begin
    insert into public.avaliacoes (agendamento_id, barbeiro_id, servico_id, nome, nota_barbeiro, nota_servico, comentario)
    values (v_ag.id, v_ag.barbeiro_id, v_ag.servico_id, v_nome, p_nota_barbeiro, p_nota_servico, v_coment);
  exception when unique_violation then
    update public.tentativas_avaliacao set resultado = 'ja_avaliou' where id = v_log;
    return public.antispam_falha('ja_avaliou', 'Você já avaliou o seu último atendimento. Obrigado!');
  end;

  update public.tentativas_avaliacao set resultado = 'criada' where id = v_log;
  if random() < 0.02 then delete from public.tentativas_avaliacao where criado_em < now() - interval '3 days'; end if;

  return jsonb_build_object('ok', true);
exception when others then
  raise log 'enviar_avaliacao falhou: % (%)', sqlerrm, sqlstate;
  return public.antispam_falha('erro', 'Não foi possível enviar agora. Tente de novo em instantes.');
end;
$$;
revoke all on function public.enviar_avaliacao(text, int, int, text) from public;
grant execute on function public.enviar_avaliacao(text, int, int, text) to anon, authenticated;
