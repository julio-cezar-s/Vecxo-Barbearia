-- ==========================================================
-- Vecxo Barbearia · 06 · Configuração obrigatória + proteção contra spam de agendamentos
-- Rode DEPOIS do 05 (ou depois do 04). Pode rodar mais de uma vez sem problema.
--
-- O que faz:
--  1. Garante a linha de configuração (id = 1) e impede que ela seja apagada.
--     Mesmo se ela sumir, o agendamento usa o fuso America/Porto_Velho em vez de dar erro.
--  2. Troca a função criar_agendamento por uma versão protegida (limites no servidor,
--     ficha de uso único, campo-isca, validação de nome e telefone, lista de bloqueio).
--     A nova função nunca devolve erro técnico: responde sempre com {ok, codigo, mensagem}.
--  3. Cria iniciar_agendamento(), que entrega a ficha assinada que o formulário precisa.
-- ==========================================================

create extension if not exists pgcrypto with schema extensions;

-- ----------------------------------------------------------
-- 1. Configuração sempre presente
-- ----------------------------------------------------------
insert into public.configuracao (id) values (1) on conflict (id) do nothing;

create or replace function public.configuracao_nao_apagar()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'A configuração do negócio não pode ser apagada. Edite os campos em vez de remover.';
end;
$$;

drop trigger if exists configuracao_nao_apagar on public.configuracao;
create trigger configuracao_nao_apagar before delete on public.configuracao
  for each row execute function public.configuracao_nao_apagar();

-- Fuso horário da barbearia, com reserva se a configuração faltar ou estiver inválida
create or replace function public.fuso_barbearia()
returns text
language plpgsql stable security definer set search_path = public, pg_temp
as $$
declare v text;
begin
  select nullif(btrim(fuso_horario), '') into v from public.configuracao where id = 1;
  if v is null then return 'America/Porto_Velho'; end if;
  begin
    perform now() at time zone v;
  exception when others then
    return 'America/Porto_Velho';
  end;
  return v;
end;
$$;
revoke all on function public.fuso_barbearia() from public, anon, authenticated;

-- Horários ocupados: agora não depende da linha de configuração
create or replace function public.horarios_ocupados(p_data date)
returns table (barbeiro_id text, inicio timestamptz, fim timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$
  select a.barbeiro_id, a.inicio, a.fim
  from public.agendamentos a
  where a.status in ('pendente', 'confirmado')
    and (a.inicio at time zone public.fuso_barbearia())::date = p_data;
$$;
revoke all on function public.horarios_ocupados(date) from public;
grant execute on function public.horarios_ocupados(date) to anon, authenticated;

-- ----------------------------------------------------------
-- 2. Tabelas internas (ninguém de fora acessa: RLS ligado, sem política, sem permissão)
-- ----------------------------------------------------------
create table if not exists public.antispam_config (
  id                      int primary key default 1 check (id = 1),
  chave                   text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  max_tentativas_ip_hora  int not null default 40 check (max_tentativas_ip_hora > 0),
  max_criados_ip_hora     int not null default 10 check (max_criados_ip_hora > 0),
  max_tentativas_tel_hora int not null default 8  check (max_tentativas_tel_hora > 0),
  max_ativos_tel          int not null default 2  check (max_ativos_tel > 0),
  max_criados_tel_dia     int not null default 3  check (max_criados_tel_dia > 0),
  max_criados_geral_hora  int not null default 40 check (max_criados_geral_hora > 0),
  ficha_espera_seg        int not null default 3  check (ficha_espera_seg >= 0),
  ficha_validade_seg      int not null default 7200 check (ficha_validade_seg > 60)
);
insert into public.antispam_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.tentativas_agendamento (
  id        bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  ip_hash   text not null,
  tel_hash  text,
  resultado text not null default 'tentativa'
);
create index if not exists tentativas_ip_idx  on public.tentativas_agendamento (ip_hash, criado_em);
create index if not exists tentativas_tel_idx on public.tentativas_agendamento (tel_hash, criado_em) where tel_hash is not null;
create index if not exists tentativas_data_idx on public.tentativas_agendamento (criado_em);

create table if not exists public.fichas_usadas (
  nonce    text primary key,
  usada_em timestamptz not null default now()
);

-- Telefones barrados à mão (SQL Editor): insert into public.telefones_bloqueados (telefone, motivo) values ('69999999999', 'spam');
create table if not exists public.telefones_bloqueados (
  telefone  text primary key check (telefone ~ '^[0-9]{10,11}$'),
  motivo    text not null default '',
  criado_em timestamptz not null default now()
);

alter table public.antispam_config        enable row level security;
alter table public.tentativas_agendamento enable row level security;
alter table public.fichas_usadas          enable row level security;
alter table public.telefones_bloqueados   enable row level security;
revoke all on public.antispam_config, public.tentativas_agendamento, public.fichas_usadas, public.telefones_bloqueados from public, anon, authenticated;

-- ----------------------------------------------------------
-- Funções de apoio (internas)
-- Todas com search_path fixo (vazio): nenhuma depende do que estiver no caminho de busca do chamador.
-- ----------------------------------------------------------
create or replace function public.antispam_falha(p_codigo text, p_mensagem text)
returns jsonb language sql immutable set search_path = ''
as $$ select jsonb_build_object('ok', false, 'codigo', p_codigo, 'mensagem', p_mensagem) $$;

-- Impressão digital do visitante (o IP nunca é guardado, só um hash com segredo do servidor).
-- Usa o cabeçalho cf-connecting-ip (colocado pela Cloudflare, que o visitante não consegue forjar).
-- IPv6: quem tem IPv6 recebe um bloco inteiro (um /64 tem 2^64 endereços) e poderia trocar de
-- endereço a cada pedido para fugir dos limites. Por isso todo o bloco /64 conta como UM visitante.
-- IPv4 embutido em IPv6 (::ffff:a.b.c.d) conta como o próprio IPv4. IPv4 comum não muda.
create or replace function public.antispam_ip_hash()
returns text
language plpgsql stable security definer set search_path = public, extensions, pg_temp
as $$
declare h json; v_ip text; v_chave text; v_inet inet;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    h := null;
  end;
  -- Só confiamos no cabeçalho que a Cloudflare define na borda.
  -- x-real-ip e x-forwarded-for podem ser enviados pelo próprio visitante.
  -- Se cf-connecting-ip faltar, todos os pedidos sem IP confiável compartilham
  -- a chave "desconhecido" (modo conservador; não aceita IP autodeclarado).
  v_ip := coalesce(
    nullif(btrim(h ->> 'cf-connecting-ip'), ''),
    'desconhecido');
  begin
    v_inet := v_ip::inet;
    if family(v_inet) = 6 then
      if v_inet << '::ffff:0:0/96'::inet then
        v_ip := regexp_replace(host(v_inet), '^::ffff:', '', 'i');                 -- IPv4 embutido
      else
        v_ip := host(network(set_masklen(v_inet, 64))) || '/64';                   -- bloco /64
      end if;
    else
      v_ip := host(v_inet);                                                        -- IPv4 (mesmo texto de sempre)
    end if;
  exception when others then
    null;  -- valor que não é endereço (ex.: 'desconhecido'): usa o texto como está
  end;
  select chave into v_chave from public.antispam_config where id = 1;
  return encode(digest(v_ip || ':' || coalesce(v_chave, ''), 'sha256'), 'hex');
end;
$$;

create or replace function public.antispam_hash(p_texto text)
returns text
language plpgsql stable security definer set search_path = public, extensions, pg_temp
as $$
declare v_chave text;
begin
  select chave into v_chave from public.antispam_config where id = 1;
  return encode(digest(coalesce(p_texto, '') || ':' || coalesce(v_chave, ''), 'sha256'), 'hex');
end;
$$;

-- Telefone sem o 55 do país (só quando há 12 ou 13 dígitos)
create or replace function public.antispam_telefone_normal(p_tel text)
returns text language sql immutable set search_path = ''
as $$
  select case when length(p_tel) in (12, 13) and p_tel like '55%' then substr(p_tel, 3) else p_tel end
$$;

-- Telefone brasileiro plausível: DDD existente, celular com 9, sem sequências óbvias
create or replace function public.antispam_telefone_ok(p_tel text)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare n text; ddd text; local text;
begin
  if p_tel is null or p_tel !~ '^[0-9]{10,13}$' then return false; end if;
  n := public.antispam_telefone_normal(p_tel);
  if length(n) not in (10, 11) then return false; end if;
  ddd := substr(n, 1, 2);
  if ddd not in ('11','12','13','14','15','16','17','18','19','21','22','24','27','28',
                 '31','32','33','34','35','37','38','41','42','43','44','45','46','47','48','49',
                 '51','53','54','55','61','62','63','64','65','66','67','68','69',
                 '71','73','74','75','77','79','81','82','83','84','85','86','87','88','89',
                 '91','92','93','94','95','96','97','98','99') then
    return false;
  end if;
  local := substr(n, 3);
  if length(n) = 11 and substr(local, 1, 1) <> '9' then return false; end if;
  if length(n) = 10 and substr(local, 1, 1) !~ '[2-9]' then return false; end if;
  if right(local, 8) ~ '^(.)\1+$' then return false; end if;
  if right(local, 8) in ('12345678', '87654321', '01234567', '98765432') then return false; end if;
  return true;
end;
$$;

-- Nome plausível: sem link, sem e-mail, sem número de telefone, sem repetição absurda
create or replace function public.antispam_nome_ok(p_nome text)
returns boolean
language plpgsql immutable set search_path = ''
as $$
begin
  if p_nome is null or char_length(p_nome) not between 2 and 80 then return false; end if;
  if p_nome !~ '[[:alpha:]].*[[:alpha:]]' then return false; end if;
  if p_nome ~ '[\x01-\x1f\x7f]' then return false; end if;
  if p_nome ~* '(https?:|www\.|@|\.(com|net|org|br|xyz|top|info)\y)' then return false; end if;
  if p_nome ~ '[0-9]{4}' then return false; end if;
  if p_nome ~ '(.)\1{4,}' then return false; end if;
  return true;
end;
$$;

revoke all on function public.antispam_falha(text, text), public.antispam_ip_hash(), public.antispam_hash(text),
  public.antispam_telefone_normal(text), public.antispam_telefone_ok(text), public.antispam_nome_ok(text)
  from public, anon, authenticated;

-- Confere a ficha assinada. motivo nulo = válida.
create or replace function public.antispam_ficha_conferir(p_ficha text, p_espera int, p_validade int, out motivo text, out nonce text)
language plpgsql stable security definer set search_path = public, extensions, pg_temp
as $$
declare p text[]; v_chave text; v_idade numeric;
begin
  if p_ficha is null or length(p_ficha) > 200 then motivo := 'invalida'; return; end if;
  p := string_to_array(p_ficha, '.');
  if array_length(p, 1) is distinct from 3
     or p[1] !~ '^[0-9]{1,12}$' or p[2] !~ '^[0-9a-f]{24}$' or p[3] !~ '^[0-9a-f]{64}$' then
    motivo := 'invalida'; return;
  end if;
  select chave into v_chave from public.antispam_config where id = 1;
  if encode(hmac(p[1] || '.' || p[2], v_chave, 'sha256'), 'hex') <> p[3] then motivo := 'invalida'; return; end if;
  v_idade := extract(epoch from now()) - p[1]::bigint;
  if v_idade < p_espera then motivo := 'cedo'; return; end if;
  if v_idade > p_validade then motivo := 'expirada'; return; end if;
  nonce := p[2];
end;
$$;
revoke all on function public.antispam_ficha_conferir(text, int, int) from public, anon, authenticated;

-- ----------------------------------------------------------
-- Ficha do formulário (o site pede uma ao abrir a página)
-- ----------------------------------------------------------
create or replace function public.iniciar_agendamento()
returns text
language plpgsql volatile security definer set search_path = public, extensions, pg_temp
as $$
declare v_chave text; v_iat bigint := floor(extract(epoch from now()))::bigint; v_nonce text := encode(gen_random_bytes(12), 'hex');
begin
  select chave into v_chave from public.antispam_config where id = 1;
  if v_chave is null then
    insert into public.antispam_config (id) values (1) on conflict (id) do nothing;
    select chave into v_chave from public.antispam_config where id = 1;
  end if;
  return v_iat || '.' || v_nonce || '.' || encode(hmac(v_iat || '.' || v_nonce, v_chave, 'sha256'), 'hex');
end;
$$;
revoke all on function public.iniciar_agendamento() from public;
grant execute on function public.iniciar_agendamento() to anon, authenticated;

-- ----------------------------------------------------------
-- Núcleo do agendamento (interno). Respostas esperadas voltam como jsonb, sem exceção.
-- ----------------------------------------------------------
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
    where b.ativo and not exists (
      select 1 from public.agendamentos a
      where a.barbeiro_id = b.id and a.status in ('pendente', 'confirmado')
        and tstzrange(a.inicio, a.fim) && tstzrange(v_inicio, v_fim));
  else
    select coalesce(array_agg(b.id), '{}') into v_cands from public.barbeiros b where b.id = p_barbeiro and b.ativo;
    if cardinality(v_cands) = 0 then return public.antispam_falha('profissional', 'Profissional inválido.'); end if;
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

-- ----------------------------------------------------------
-- criar_agendamento: a única porta de entrada dos visitantes
-- ----------------------------------------------------------
drop function if exists public.criar_agendamento(text, text, date, time, text, text);

create or replace function public.criar_agendamento(
  p_servico  text,
  p_barbeiro text,
  p_data     date,
  p_hora     time,
  p_nome     text,
  p_telefone text,
  p_ficha    text,
  p_site     text
)
returns jsonb
language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare
  cfg   public.antispam_config%rowtype;
  v_ip  text;
  v_log bigint;
  v_res jsonb;
  v_n   numeric;
begin
  insert into public.antispam_config (id) values (1) on conflict (id) do nothing;
  select * into cfg from public.antispam_config where id = 1;

  v_ip := public.antispam_ip_hash();
  perform pg_advisory_xact_lock(hashtextextended('vecxo:ip:' || v_ip, 0));

  -- Limite por visitante (robô pesa 5). Passou do limite: não grava mais nada.
  select coalesce(sum(case when resultado = 'robo' then 5 else 1 end), 0) into v_n
  from public.tentativas_agendamento where ip_hash = v_ip and criado_em > now() - interval '1 hour';
  if v_n >= cfg.max_tentativas_ip_hora then
    return public.antispam_falha('limite', 'Muitas tentativas em pouco tempo. Aguarde alguns minutos ou chame a barbearia no WhatsApp.');
  end if;

  insert into public.tentativas_agendamento (ip_hash) values (v_ip) returning id into v_log;

  begin
    v_res := public.antispam_processar(p_servico, p_barbeiro, p_data, p_hora, p_nome, p_telefone, p_ficha, p_site, v_ip, v_log, cfg);
  exception when others then
    -- Nada de erro técnico para o cliente: o detalhe vai só para o log do servidor
    raise log 'criar_agendamento falhou: % (%)', sqlerrm, sqlstate;
    v_res := public.antispam_falha('erro', 'Não foi possível agendar agora. Tente de novo ou envie pelo WhatsApp.');
  end;

  update public.tentativas_agendamento
  set resultado = case when (v_res ->> 'ok')::boolean
                       then (case when v_res ? 'simulado' then 'robo' else 'criado' end)
                       else coalesce(v_res ->> 'codigo', 'erro') end
  where id = v_log;

  -- Limpeza de rotina (mantém as tabelas pequenas no plano grátis)
  if random() < 0.02 then
    delete from public.tentativas_agendamento where criado_em < now() - interval '3 days';
    delete from public.fichas_usadas where usada_em < now() - interval '1 day';
  end if;

  return v_res - 'simulado';
end;
$$;
revoke all on function public.criar_agendamento(text, text, date, time, text, text, text, text) from public;
grant execute on function public.criar_agendamento(text, text, date, time, text, text, text, text) to anon, authenticated;
