-- ==========================================================
-- Vecxo Barbearia · 17 · Bloqueio de horários pela barbearia (feriado, folga, meio expediente)
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- Não mexe em dados existentes: cria a tabela "bloqueios" e atualiza duas funções.
--
-- Como funciona:
--   * O administrador cadastra um bloqueio: uma data (ou período de dias inteiros), o dia todo ou uma faixa de horas,
--     para todos os profissionais ou só um, com um motivo opcional (só o painel vê o motivo).
--   * O servidor RECUSA qualquer agendamento que encoste num bloqueio (criar_agendamento), mesmo que alguém tente
--     burlar o site. Quem escolhe "sem preferência" só pega profissionais não bloqueados.
--   * O site passa a não oferecer esses horários: horarios_ocupados também devolve os bloqueios como "ocupado"
--     (sem motivo e sem nenhum dado de cliente), então o site funciona sem mudança.
--   * Agendamentos que já existiam no período NÃO são cancelados (o painel avisa quantos são).
-- ==========================================================

create table if not exists public.bloqueios (
  id          uuid primary key default gen_random_uuid(),
  data        date not null,
  data_fim    date,
  inicio      time,
  fim         time,
  barbeiro_id text references public.barbeiros (id) on delete cascade,
  motivo      text not null default '' check (char_length(motivo) <= 120),
  criado_em   timestamptz not null default now(),
  constraint bloqueios_periodo check (data_fim is null or data_fim >= data),
  constraint bloqueios_horas check ((inicio is null and fim is null) or (inicio is not null and fim is not null and fim > inicio)),
  constraint bloqueios_varios_dias check (data_fim is null or data_fim = data or inicio is null)
);
create index if not exists bloqueios_data_idx on public.bloqueios (data, data_fim);
create index if not exists bloqueios_barbeiro_idx on public.bloqueios (barbeiro_id);

alter table public.bloqueios enable row level security;
drop policy if exists "admin gerencia bloqueios" on public.bloqueios;
create policy "admin gerencia bloqueios" on public.bloqueios
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
revoke all on public.bloqueios from public, anon, authenticated;
grant select, insert, update, delete on public.bloqueios to authenticated;  -- a política acima limita a administradores
grant select, insert, update, delete on public.bloqueios to service_role;

-- Este horário (em minutos do dia) está bloqueado para este profissional? (uso interno)
create or replace function public.horario_bloqueado(p_barbeiro text, p_data date, p_ini int, p_fim int)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.bloqueios b
    where p_data between b.data and coalesce(b.data_fim, b.data)
      and (b.barbeiro_id is null or b.barbeiro_id = p_barbeiro)
      and (b.inicio is null
           or (p_ini < (extract(hour from b.fim) * 60 + extract(minute from b.fim))::int
               and p_fim > (extract(hour from b.inicio) * 60 + extract(minute from b.inicio))::int))
  )
$$;
revoke all on function public.horario_bloqueado(text, date, int, int) from public, anon, authenticated;

-- O site lê os horários ocupados do dia: agora os bloqueios entram como ocupados (dia todo termina 23:59)
create or replace function public.horarios_ocupados(p_data date)
returns table (barbeiro_id text, inicio timestamptz, fim timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$
  select a.barbeiro_id, a.inicio, a.fim
  from public.agendamentos a
  where a.status in ('pendente', 'confirmado')
    and (a.inicio at time zone public.fuso_barbearia())::date = p_data
  union all
  select br.id,
         (p_data + coalesce(b.inicio, time '00:00')) at time zone public.fuso_barbearia(),
         (p_data + coalesce(b.fim, time '23:59')) at time zone public.fuso_barbearia()
  from public.bloqueios b
  join public.barbeiros br on br.ativo and (b.barbeiro_id is null or b.barbeiro_id = br.id)
  where p_data between b.data and coalesce(b.data_fim, b.data);
$$;
revoke all on function public.horarios_ocupados(date) from public;
grant execute on function public.horarios_ocupados(date) to anon, authenticated;

-- criar_agendamento passa a respeitar os bloqueios (mesma função do 06, com duas linhas novas)
create or replace function public.antispam_processar(
  p_servico text, p_barbeiro text, p_data date, p_hora time, p_nome text, p_telefone text,
  p_ficha text, p_site text, p_ip text, p_log bigint, cfg public.antispam_config
)
returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare
  v_fuso    text := public.fuso_barbearia();
  v_serv    public.servicos%rowtype;
  v_h       public.horarios%rowtype;
  v_inicio  timestamptz;
  v_fim     timestamptz;
  v_min     int;
  v_nome    text;
  v_tel     text;
  v_tel_n   text;
  v_telhash text;
  v_motivo  text;
  v_nonce   text;
  v_n       int;
  v_cands   text[];
  v_cand    text;
  v_id      uuid;
  v_criou   boolean := false;
begin
  -- Campo-isca preenchido = robô: finge sucesso e não grava nada
  if btrim(coalesce(p_site, '')) <> '' then
    return jsonb_build_object('ok', true, 'id', null, 'simulado', true);
  end if;

  select f.motivo, f.nonce into v_motivo, v_nonce
  from public.antispam_ficha_conferir(p_ficha, cfg.ficha_espera_seg, cfg.ficha_validade_seg) f;
  if v_motivo = 'cedo' then
    return public.antispam_falha('cedo', 'Só mais um instante, estamos conferindo. Tente de novo.');
  elsif v_motivo is not null then
    return public.antispam_falha('ficha', 'A página ficou aberta por muito tempo. Atualize e tente de novo.');
  end if;

  if p_servico is null or p_data is null or p_hora is null then
    return public.antispam_falha('dados', 'Escolha serviço, data e horário.');
  end if;

  v_nome := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
  if not public.antispam_nome_ok(v_nome) then
    return public.antispam_falha('nome', 'Informe seu nome.');
  end if;
  v_tel := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  if not public.antispam_telefone_ok(v_tel) then
    return public.antispam_falha('telefone', 'Informe um telefone com DDD.');
  end if;
  v_tel_n := public.antispam_telefone_normal(v_tel);
  v_telhash := public.antispam_hash(v_tel_n);
  update public.tentativas_agendamento set tel_hash = v_telhash where id = p_log;

  if exists (select 1 from public.telefones_bloqueados where telefone = v_tel_n) then
    return public.antispam_falha('bloqueado', 'Não foi possível agendar por aqui. Chame a barbearia no WhatsApp.');
  end if;

  -- Trava por telefone (ordem das travas: IP, telefone, geral; sempre a mesma, para não travar uma na outra)
  perform pg_advisory_xact_lock(hashtextextended('vecxo:tel:' || v_telhash, 0));
  select count(*) into v_n from public.tentativas_agendamento
  where tel_hash = v_telhash and id <> p_log and criado_em > now() - interval '1 hour';
  if v_n >= cfg.max_tentativas_tel_hora then
    return public.antispam_falha('limite', 'Muitas tentativas em pouco tempo. Aguarde alguns minutos ou chame a barbearia no WhatsApp.');
  end if;

  select * into v_serv from public.servicos where id = p_servico and ativo;
  if not found then return public.antispam_falha('servico', 'Serviço inválido.'); end if;

  v_inicio := (p_data + p_hora) at time zone v_fuso;
  v_fim    := v_inicio + make_interval(mins => v_serv.duracao_min);
  if v_inicio <= now() then return public.antispam_falha('passado', 'Esse horário já passou.'); end if;
  if p_data > (now() at time zone v_fuso)::date + 60 then
    return public.antispam_falha('longe', 'Agendamos até 60 dias à frente.');
  end if;

  select * into v_h from public.horarios where dia_semana = extract(dow from p_data)::int;
  if not found or v_h.abre is null then
    return public.antispam_falha('fechado', 'A barbearia fecha neste dia.');
  end if;
  v_min := (extract(hour from p_hora) * 60 + extract(minute from p_hora))::int;
  if v_min < v_h.abre * 60 or v_min + v_serv.duracao_min > v_h.fecha * 60 then
    return public.antispam_falha('expediente', 'Horário fora do expediente.');
  end if;

  -- Reservas falsas: limite de horários abertos por telefone e sem sobreposição do mesmo cliente
  select count(*) into v_n from public.agendamentos
  where public.antispam_telefone_normal(telefone) = v_tel_n
    and status in ('pendente', 'confirmado') and fim > now();
  if v_n >= cfg.max_ativos_tel then
    return public.antispam_falha('ativos', 'Você já tem ' || cfg.max_ativos_tel || ' horários em aberto. Para mudar ou cancelar, chame a barbearia no WhatsApp.');
  end if;
  if exists (
    select 1 from public.agendamentos
    where public.antispam_telefone_normal(telefone) = v_tel_n
      and status in ('pendente', 'confirmado')
      and tstzrange(inicio, fim) && tstzrange(v_inicio, v_fim)
  ) then
    return public.antispam_falha('duplicado', 'Você já tem um horário nesse período.');
  end if;

  -- Trava geral: daqui em diante um pedido por vez (limites e horário livre sem corrida)
  perform pg_advisory_xact_lock(hashtextextended('vecxo:geral', 0));

  select count(*) into v_n from public.tentativas_agendamento
  where ip_hash = p_ip and resultado = 'criado' and criado_em > now() - interval '1 hour';
  if v_n >= cfg.max_criados_ip_hora then
    return public.antispam_falha('limite', 'Muitas tentativas em pouco tempo. Aguarde alguns minutos ou chame a barbearia no WhatsApp.');
  end if;
  select count(*) into v_n from public.tentativas_agendamento
  where tel_hash = v_telhash and resultado = 'criado' and criado_em > now() - interval '24 hours';
  if v_n >= cfg.max_criados_tel_dia then
    return public.antispam_falha('limite', 'Você já fez vários pedidos hoje. Chame a barbearia no WhatsApp.');
  end if;
  select count(*) into v_n from public.tentativas_agendamento
  where resultado = 'criado' and criado_em > now() - interval '1 hour';
  if v_n >= cfg.max_criados_geral_hora then
    return public.antispam_falha('geral', 'Estamos com muitos pedidos agora. Chame a barbearia no WhatsApp para garantir seu horário.');
  end if;

  -- Quem pode atender: o escolhido, ou os livres na ordem (com "sem preferência")
  if p_barbeiro is null or p_barbeiro = 'qualquer' then
    select coalesce(array_agg(b.id order by b.ordem, b.nome), '{}') into v_cands
    from public.barbeiros b
    where b.ativo
      and not public.horario_bloqueado(b.id, p_data, v_min, v_min + v_serv.duracao_min)
      and not exists (
        select 1 from public.agendamentos a
        where a.barbeiro_id = b.id and a.status in ('pendente', 'confirmado')
          and tstzrange(a.inicio, a.fim) && tstzrange(v_inicio, v_fim));
  else
    select coalesce(array_agg(b.id), '{}') into v_cands from public.barbeiros b where b.id = p_barbeiro and b.ativo;
    if cardinality(v_cands) = 0 then return public.antispam_falha('profissional', 'Profissional inválido.'); end if;
    -- horário bloqueado pela barbearia (feriado, folga...): ninguém é candidato, cai em "indisponível"
    if public.horario_bloqueado(p_barbeiro, p_data, v_min, v_min + v_serv.duracao_min) then v_cands := '{}'; end if;
  end if;

  foreach v_cand in array v_cands loop
    begin
      insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone)
      values (v_serv.id, v_cand, v_inicio, v_fim, v_nome, v_tel)
      returning id into v_id;
      insert into public.fichas_usadas (nonce) values (v_nonce);  -- ficha de uso único
      v_criou := true;
      exit;
    exception
      when exclusion_violation then v_id := null;  -- outro pedido pegou o horário: tenta o próximo
      when unique_violation then
        return public.antispam_falha('ficha', 'A página ficou aberta por muito tempo. Atualize e tente de novo.');
    end;
  end loop;

  if not v_criou then return public.antispam_falha('indisponivel', 'Horário indisponível. Escolha outro.'); end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;
revoke all on function public.antispam_processar(text, text, date, time, text, text, text, text, text, bigint, public.antispam_config)
  from public, anon, authenticated;
