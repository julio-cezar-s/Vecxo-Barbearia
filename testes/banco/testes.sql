-- Testes do banco (regressão + segurança). Cada linha imprime PASS ou FAIL.
-- Rodar com: testes/banco/rodar.sh
\set ON_ERROR_STOP off
create schema if not exists teste;
create table if not exists teste.param (k text primary key, v text);

create or replace function teste.chk(nome text, cond boolean) returns void language plpgsql as $$
begin
  if cond is true then raise notice 'PASS | %', nome; else raise notice 'FAIL | %', nome; end if;
end $$;

create or replace function teste.dia(k text) returns date language sql stable as $$ select v::date from teste.param where k = $1 $$;

-- agenda como visitante anônimo: IP simulado, ficha nova (a menos que seja passada)
create or replace function teste.ag(ip int, barb text, hora time, tel text,
  nome text default 'Cliente Teste', serv text default 'corte', dia date default null,
  ficha text default null, site text default '') returns jsonb language plpgsql as $$
declare r jsonb; f text;
begin
  perform set_config('request.headers', json_build_object('cf-connecting-ip', '10.0.0.' || ip)::text, true);
  set local role anon;
  f := coalesce(ficha, public.iniciar_agendamento());
  r := public.criar_agendamento(serv, barb, coalesce(dia, teste.dia('terca')), hora, nome, tel, f, site);
  reset role;
  return r;
end $$;

grant usage on schema teste to anon, authenticated;
grant select on teste.param to anon, authenticated;

create or replace function teste.limpar() returns void language plpgsql as $$
begin
  delete from public.agendamentos; delete from public.tentativas_agendamento; delete from public.fichas_usadas;
  delete from public.telefones_bloqueados;
  update public.antispam_config set max_tentativas_ip_hora = 40, max_criados_ip_hora = 10, max_tentativas_tel_hora = 8,
    max_ativos_tel = 2, max_criados_tel_dia = 3, max_criados_geral_hora = 40, ficha_espera_seg = 0, ficha_validade_seg = 7200;
end $$;

-- datas: uma terça (aberto 9-19), um domingo (fechado), a partir de 8 dias à frente
insert into teste.param values
  ('terca',   (current_date + ((2 - extract(dow from current_date)::int + 7) % 7) + 14)::text),
  ('domingo', (current_date + ((0 - extract(dow from current_date)::int + 7) % 7) + 14)::text),
  ('terca2',  (current_date + ((2 - extract(dow from current_date)::int + 7) % 7) + 21)::text)
on conflict (k) do update set v = excluded.v;

select teste.limpar();
\echo === A. CONFIGURACAO AUSENTE
-- A1: a linha não pode ser apagada
do $$ begin
  begin delete from public.configuracao where id = 1; perform teste.chk('A1 apagar configuracao é bloqueado', false);
  exception when others then perform teste.chk('A1 apagar configuracao é bloqueado', sqlerrm like 'A configuração%'); end;
end $$;
-- A2: mesmo com a linha ausente (trigger desligado à força), agendar funciona e devolve resposta limpa
alter table public.configuracao disable trigger configuracao_nao_apagar;
delete from public.configuracao;
select teste.chk('A2 sem configuracao: agendamento criado', (teste.ag(1, 'julio-cezar', '10:00', '69992736701')->>'ok')::boolean);
select teste.chk('A3 sem configuracao: horarios_ocupados enxerga a reserva',
  (select count(*) from public.horarios_ocupados(teste.dia('terca'))) = 1);
select teste.chk('A4 sem configuracao: horário correto (10:00 no fuso de Porto Velho = 14:00 UTC)',
  (select to_char(inicio at time zone 'UTC','HH24:MI') from public.agendamentos) = '14:00');
-- A5: fuso inválido salvo na configuração também não derruba
insert into public.configuracao (id, fuso_horario) values (1, 'Lugar/Nenhum');
select teste.chk('A5 fuso inválido: usa o padrão e agenda', (teste.ag(2, 'cayna', '11:00', '69984159277')->>'ok')::boolean);
select teste.chk('A5b fuso inválido: horarios_ocupados não quebra', (select count(*) from public.horarios_ocupados(teste.dia('terca'))) = 2);
update public.configuracao set fuso_horario = 'America/Porto_Velho' where id = 1;
alter table public.configuracao enable trigger configuracao_nao_apagar;
select teste.chk('A6 migração 06 recria a linha ausente', (select count(*) from public.configuracao) = 1);
select teste.limpar();

\echo === B. REGRESSAO FUNCIONAL
select teste.chk('B1 agendamento normal', (teste.ag(1,'julio-cezar','10:00','69992736701')->>'ok')::boolean);
select teste.chk('B2 mesmo horário/barbeiro: indisponível', teste.ag(2,'julio-cezar','10:00','69984159277')->>'codigo' = 'indisponivel');
select teste.chk('B3 sem preferência: pedido aceito', (teste.ag(3,'qualquer','10:00','69981112233')->>'ok')::boolean);
select teste.chk('B3b sem preferência caiu no outro barbeiro (Caynã)', (select count(*) from public.agendamentos where barbeiro_id = 'cayna') = 1);
select teste.chk('B4 terceiro no mesmo horário: indisponível', teste.ag(4,null,'10:00','69982223344')->>'codigo' = 'indisponivel');
select teste.chk('B5 sobreposição parcial (corte 40min às 10:30) bloqueada', teste.ag(5,'julio-cezar','10:30','69983334455')->>'codigo' = 'indisponivel');
select teste.chk('B6 horário seguinte livre (10:40+ => 11:00)', (teste.ag(6,'julio-cezar','11:00','69983334455')->>'ok')::boolean);
select teste.chk('B7 domingo fechado', teste.ag(7,'julio-cezar','10:00','69984445566', dia => teste.dia('domingo'))->>'codigo' = 'fechado');
select teste.chk('B8 fora do expediente (18:45 corte 40min)', teste.ag(8,'cayna','18:45','69985556677')->>'codigo' = 'expediente');
select teste.chk('B9 antes de abrir', teste.ag(8,'cayna','08:00','69985556677')->>'codigo' = 'expediente');
select teste.chk('B10 serviço inválido', teste.ag(9,'cayna','14:00','69986667788', serv => 'nao-existe')->>'codigo' = 'servico');
select teste.chk('B11 profissional inválido', teste.ag(9,'fantasma','14:00','69986667788')->>'codigo' = 'profissional');
select teste.chk('B12 data passada', teste.ag(9,'cayna','14:00','69986667788', dia => current_date - 3)->>'codigo' = 'passado');
select teste.chk('B13 mais de 60 dias', teste.ag(9,'cayna','14:00','69986667788', dia => current_date + 90)->>'codigo' in ('longe','fechado'));
select teste.chk('B14 data/hora nulas: mensagem limpa', teste.ag(9,'cayna',null,'69986667788')->>'codigo' = 'dados');
-- cancelado libera o horário
update public.agendamentos set status = 'cancelado' where barbeiro_id='julio-cezar' and (inicio at time zone 'America/Porto_Velho')::time = '10:00';
select teste.chk('B15 horário cancelado volta a ficar livre', (teste.ag(10,'julio-cezar','10:00','69987778899')->>'ok')::boolean);
select teste.chk('B16 horarios_ocupados não expõe nome/telefone (só barbeiro, início, fim)',
  pg_get_function_result('public.horarios_ocupados(date)'::regprocedure) = 'TABLE(barbeiro_id text, inicio timestamp with time zone, fim timestamp with time zone)');
select teste.chk('B17 telefone com 55 e formatação é aceito (Caynã: 55 69 8415-9277)', (teste.ag(11,'cayna','15:00','55 (69) 8415-9277')->>'ok')::boolean);
select teste.limpar();

\echo === C. SEGURANCA - permissoes
do $$ declare t text; begin
  foreach t in array array['agendamentos','tentativas_agendamento','antispam_config','fichas_usadas','telefones_bloqueados','administradores'] loop
    begin
      execute 'set local role anon'; execute 'select count(*) from public.' || t; execute 'reset role';
      perform teste.chk('C1 anon NÃO lê ' || t, false);
    exception when insufficient_privilege then perform teste.chk('C1 anon NÃO lê ' || t, true); reset role;
              when others then perform teste.chk('C1 anon NÃO lê ' || t || ' (' || sqlerrm || ')', false); reset role; end;
  end loop;
end $$;
do $$ begin
  begin set local role anon;
    insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone) values ('corte','cayna',now()+interval '9 days',now()+interval '9 days 1 hour','Falso Teste','69999999999');
    perform teste.chk('C2 anon NÃO insere direto em agendamentos', false); reset role;
  exception when insufficient_privilege then perform teste.chk('C2 anon NÃO insere direto em agendamentos', true); reset role; end;
  begin set local role anon; perform public.antispam_processar('corte','cayna',current_date,'10:00','x','x','x','','x',1,(select c from public.antispam_config c));
    perform teste.chk('C3 anon NÃO executa antispam_processar', false); reset role;
  exception when insufficient_privilege then perform teste.chk('C3 anon NÃO executa antispam_processar', true); reset role; end;
  begin set local role anon; perform public.fuso_barbearia(); perform teste.chk('C4 anon NÃO executa fuso_barbearia', false); reset role;
  exception when insufficient_privilege then perform teste.chk('C4 anon NÃO executa fuso_barbearia', true); reset role; end;
  begin set local role anon; perform public.antispam_ip_hash(); perform teste.chk('C5 anon NÃO executa antispam_ip_hash', false); reset role;
  exception when insufficient_privilege then perform teste.chk('C5 anon NÃO executa antispam_ip_hash', true); reset role; end;
  begin set local role anon; update public.configuracao set email = 'x@x.com'; reset role;
    perform teste.chk('C6 anon NÃO altera configuracao', (select email from public.configuracao) = '');
  exception when insufficient_privilege then perform teste.chk('C6 anon NÃO altera configuracao', true); reset role; end;
end $$;
select teste.chk('C7 função antiga de 6 parâmetros não existe mais',
  to_regprocedure('public.criar_agendamento(text,text,date,time,text,text)') is null);
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','adm@x.com'), ('00000000-0000-0000-0000-0000000000b2','comum@x.com') on conflict do nothing;
insert into public.administradores (user_id) values ('00000000-0000-0000-0000-0000000000a1') on conflict do nothing;
select teste.ag(1,'julio-cezar','10:00','69992736701');
do $$ declare n int; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b2', true); set local role authenticated;
  select count(*) into n from public.agendamentos; reset role;
  perform teste.chk('C8 usuário logado comum NÃO vê agendamentos', n = 0);
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); set local role authenticated;
  select count(*) into n from public.agendamentos; reset role;
  perform teste.chk('C9 administrador vê agendamentos', n = 1);
  begin set local role authenticated; select count(*) into n from public.antispam_config; reset role;
    perform teste.chk('C10 nem admin logado lê o segredo (antispam_config)', false);
  exception when insufficient_privilege then perform teste.chk('C10 nem admin logado lê o segredo (antispam_config)', true); reset role; end;
end $$;
select teste.limpar();

\echo === D. SEGURANCA - ficha, isca, validacao
select teste.chk('D1 sem ficha é recusado', teste.ag(1,'cayna','10:00','69992736701', ficha => '')->>'codigo' = 'ficha');
select teste.chk('D2 ficha lixo é recusada', teste.ag(1,'cayna','10:00','69992736701', ficha => 'abc.def.ghi')->>'codigo' = 'ficha');
select teste.chk('D3 ficha adulterada (iat trocado) é recusada',
  teste.ag(1,'cayna','10:00','69992736701', ficha => regexp_replace(public.iniciar_agendamento(), '^[0-9]+', '1'))->>'codigo' = 'ficha');
select teste.chk('D4 ficha com assinatura zerada é recusada',
  teste.ag(1,'cayna','10:00','69992736701', ficha => (split_part(public.iniciar_agendamento(),'.',1) || '.' || split_part(public.iniciar_agendamento(),'.',2) || '.' || repeat('0',64)))->>'codigo' = 'ficha');
update public.antispam_config set ficha_validade_seg = 61;
select teste.chk('D5 ficha vencida (assinada corretamente, 120s atrás) é recusada',
  teste.ag(1,'cayna','10:00','69992736701', ficha => (floor(extract(epoch from now()))::bigint - 120) || '.' || repeat('a',24) || '.' ||
     encode(extensions.hmac((floor(extract(epoch from now()))::bigint - 120) || '.' || repeat('a',24), (select chave from public.antispam_config), 'sha256'),'hex'))->>'codigo' = 'ficha');
update public.antispam_config set ficha_validade_seg = 7200;
select public.iniciar_agendamento() as ficha \gset
select teste.chk('D6 ficha válida cria agendamento', (teste.ag(1,'cayna','10:00','69992736701', ficha => :'ficha')->>'ok')::boolean);
select teste.chk('D7 reaproveitar a mesma ficha é recusado', teste.ag(1,'cayna','12:00','69984159277', ficha => :'ficha')->>'codigo' = 'ficha');
select teste.chk('D8 só 1 agendamento existe após reuso', (select count(*) from public.agendamentos) = 1);
select public.iniciar_agendamento() as ficha \gset
select teste.chk('D9 erro de telefone não gasta a ficha', teste.ag(2,'julio-cezar','13:00','123', ficha => :'ficha')->>'codigo' = 'telefone');
select teste.chk('D10 corrigido o telefone, a mesma ficha funciona', (teste.ag(2,'julio-cezar','13:00','69984159277', ficha => :'ficha')->>'ok')::boolean);
update public.antispam_config set ficha_espera_seg = 5;
select teste.chk('D11 ficha recém-emitida: "cedo" (espera de 5s)', teste.ag(3,'cayna','14:00','69981112233')->>'codigo' = 'cedo');
update public.antispam_config set ficha_espera_seg = 0;
select teste.limpar();
select teste.chk('D12 isca preenchida: finge sucesso', (teste.ag(4,'cayna','10:00','69992736701', site => 'http://spam')->>'ok')::boolean);
select teste.chk('D13 isca preenchida: NADA gravado', (select count(*) from public.agendamentos) = 0);
select teste.chk('D14 isca não revela que é isca (sem campo "simulado")', not (teste.ag(4,'cayna','10:00','69992736701', site => 'x') ? 'simulado'));
select teste.chk('D15 isca registrada como robô', (select count(*) from public.tentativas_agendamento where resultado = 'robo') = 2);
select teste.limpar();
-- nome
select teste.chk('D16 nome "A" recusado',            teste.ag(1,'cayna','10:00','69992736701', nome => 'A')->>'codigo' = 'nome');
select teste.chk('D17 nome com link recusado',       teste.ag(1,'cayna','10:00','69992736701', nome => 'compre em www.spam.com')->>'codigo' = 'nome');
select teste.chk('D18 nome com e-mail recusado',     teste.ag(1,'cayna','10:00','69992736701', nome => 'a@b.com')->>'codigo' = 'nome');
select teste.chk('D19 nome com telefone recusado',   teste.ag(1,'cayna','10:00','69992736701', nome => 'Joao 69999990000')->>'codigo' = 'nome');
select teste.chk('D20 nome repetitivo recusado',     teste.ag(1,'cayna','10:00','69992736701', nome => 'aaaaaaaaa')->>'codigo' = 'nome');
select teste.chk('D21 nome só de espaços recusado',  teste.ag(1,'cayna','10:00','69992736701', nome => '    ')->>'codigo' = 'nome');
select teste.chk('D22 nome 81 letras recusado',      teste.ag(1,'cayna','10:00','69992736701', nome => repeat('ab ', 28))->>'codigo' = 'nome');
select teste.chk('D23 nomes reais passam (acento, apóstrofo, hífen, "Jr.")',
  (teste.ag(1,'cayna','10:00','69992736701', nome => 'José D''Ávila-Souza Jr.')->>'ok')::boolean);
select teste.chk('D24 SQL injection no nome: aceito como texto', (teste.ag(2,'julio-cezar','10:00','69984159277', nome => 'Robert''); drop table agendamentos;--')->>'ok')::boolean);
select teste.chk('D24b tabela segue de pé e o nome foi gravado literalmente', to_regclass('public.agendamentos') is not null
  and exists (select 1 from public.agendamentos where nome like 'Robert%drop table%'));
select teste.limpar();
-- telefone
select teste.chk('D25 DDD inexistente (00)',   teste.ag(1,'cayna','10:00','00992736701')->>'codigo' = 'telefone');
select teste.chk('D26 DDD inexistente (10)',   teste.ag(1,'cayna','10:00','10992736701')->>'codigo' = 'telefone');
select teste.chk('D27 celular sem 9',          teste.ag(1,'cayna','10:00','69892736701')->>'codigo' = 'telefone');
select teste.chk('D28 número repetido',        teste.ag(1,'cayna','10:00','69999999999')->>'codigo' = 'telefone');
select teste.chk('D29 sequência 12345678',     teste.ag(1,'cayna','10:00','6912345678')->>'codigo' = 'telefone');
select teste.chk('D30 letras no telefone viram dígitos vazios', teste.ag(1,'cayna','10:00','abcdefghij')->>'codigo' = 'telefone');
select teste.chk('D31 fixo de 10 dígitos legítimo (Caynã 69 8415-9277) passa', (teste.ag(1,'cayna','10:00','6984159277')->>'ok')::boolean);
select teste.chk('D32 celular de 11 dígitos (Julio) passa', (teste.ag(2,'julio-cezar','10:00','69992736701')->>'ok')::boolean);
select teste.chk('D33 DDD 55 (RS) com 11 dígitos não é confundido com +55', (teste.ag(3,'cayna','14:00','55991234567')->>'ok')::boolean);
select teste.limpar();
-- lista de bloqueio
insert into public.telefones_bloqueados (telefone, motivo) values ('69992736701','teste');
select teste.chk('D34 telefone bloqueado é recusado (inclusive com 55)', teste.ag(1,'cayna','10:00','5569992736701')->>'codigo' = 'bloqueado');
select teste.chk('D35 bloqueio não afeta outros números', (teste.ag(1,'cayna','10:00','69984159277')->>'ok')::boolean);
select teste.limpar();

\echo === E. SEGURANCA - limites no servidor
-- por telefone: horários abertos
select teste.chk('E1 1º horário do telefone', (teste.ag(1,'julio-cezar','09:00','69992736701')->>'ok')::boolean);
select teste.chk('E2 2º horário do telefone', (teste.ag(1,'julio-cezar','10:00','69992736701')->>'ok')::boolean);
select teste.chk('E3 3º horário em aberto: recusado', teste.ag(1,'julio-cezar','11:00','69992736701')->>'codigo' = 'ativos');
select teste.chk('E4 mesmo telefone com 55 também conta', teste.ag(1,'julio-cezar','11:00','5569992736701')->>'codigo' = 'ativos');
select teste.chk('E5 outro telefone, mesmo IP, não é afetado', (teste.ag(1,'julio-cezar','11:00','69984159277')->>'ok')::boolean);
select teste.limpar();
-- sobreposição do mesmo cliente
select teste.chk('E7 cliente marca com Julio 10:00', (teste.ag(1,'julio-cezar','10:00','69992736701')->>'ok')::boolean);
select teste.chk('E8 mesmo cliente tenta Caynã no mesmo horário: duplicado', teste.ag(1,'cayna','10:00','69992736701')->>'codigo' = 'duplicado');
select teste.limpar();
-- limite diário por telefone (3 criados em 24h, mesmo cancelando)
update public.antispam_config set max_ativos_tel = 5;
select teste.chk('E9 1º', (teste.ag(1,'julio-cezar','09:00','69992736701')->>'ok')::boolean);
select teste.chk('E10 2º', (teste.ag(1,'julio-cezar','10:00','69992736701')->>'ok')::boolean);
select teste.chk('E11 3º', (teste.ag(1,'julio-cezar','11:00','69992736701')->>'ok')::boolean);
update public.agendamentos set status = 'cancelado';
select teste.chk('E12 4º no dia (mesmo após cancelar): recusado', teste.ag(1,'julio-cezar','12:00','69992736701')->>'codigo' = 'limite');
select teste.limpar();
-- tentativas por telefone: erros repetidos
update public.antispam_config set max_tentativas_tel_hora = 3;
select teste.ag(1,'cayna','10:00','69992736701', serv => 'x');
select teste.ag(1,'cayna','10:00','69992736701', serv => 'x');
select teste.ag(1,'cayna','10:00','69992736701', serv => 'x');
select teste.chk('E13 4ª tentativa do mesmo telefone na hora: limite', teste.ag(2,'cayna','10:00','69992736701')->>'codigo' = 'limite');
select teste.chk('E14 outro telefone, outro IP, segue normal', (teste.ag(3,'cayna','10:00','69984159277')->>'ok')::boolean);
select teste.limpar();
-- por IP: tentativas
update public.antispam_config set max_tentativas_ip_hora = 5;
select teste.ag(7,'cayna','10:00','69992736701', nome => 'x') from generate_series(1,5);
select teste.chk('E15 6ª tentativa do IP: limite (mesmo válida)', teste.ag(7,'cayna','10:00','69984159277')->>'codigo' = 'limite');
select teste.chk('E16 outro IP não é afetado', (teste.ag(8,'cayna','10:00','69984159277')->>'ok')::boolean);
select teste.chk('E17 bloqueio por limite não enche a tabela de log', (select count(*) from public.tentativas_agendamento where ip_hash = (select ip_hash from public.tentativas_agendamento limit 1)) <= 6);
select teste.limpar();
-- por IP: criados
update public.antispam_config set max_criados_ip_hora = 2, max_ativos_tel = 5;
select teste.chk('E18 IP cria 1', (teste.ag(5,'julio-cezar','09:00','69992736701')->>'ok')::boolean);
select teste.chk('E19 IP cria 2', (teste.ag(5,'julio-cezar','10:00','69984159277')->>'ok')::boolean);
select teste.chk('E20 IP 3º criado: limite', teste.ag(5,'julio-cezar','11:00','69981112233')->>'codigo' = 'limite');
select teste.chk('E21 outro IP cria', (teste.ag(6,'julio-cezar','11:00','69981112233')->>'ok')::boolean);
select teste.limpar();
-- global
update public.antispam_config set max_criados_geral_hora = 2;
select teste.ag(1,'julio-cezar','09:00','69992736701'); select teste.ag(2,'julio-cezar','10:00','69984159277');
select teste.chk('E22 limite geral: 3º pedido recebe mensagem para usar WhatsApp', teste.ag(3,'julio-cezar','11:00','69981112233')->>'codigo' = 'geral');
select teste.chk('E23 mensagem do limite geral manda para o WhatsApp', teste.ag(3,'julio-cezar','11:00','69981112233')->>'mensagem' like '%WhatsApp%');
select teste.limpar();
-- isca pesa 5 no limite do IP
update public.antispam_config set max_tentativas_ip_hora = 10;
select teste.ag(9,'cayna','10:00','69992736701', site => 'x') from generate_series(1,2);
select teste.chk('E24 2 iscas (peso 5) bloqueiam o IP do robô', teste.ag(9,'cayna','10:00','69984159277')->>'codigo' = 'limite');
select teste.limpar();
-- privacidade
select teste.ag(1,'cayna','10:00','69992736701');
select teste.chk('E25 log não guarda IP nem telefone em claro',
  (select count(*) from public.tentativas_agendamento where ip_hash like '10.0.0.%' or tel_hash like '%69992736701%') = 0
  and (select length(ip_hash) from public.tentativas_agendamento limit 1) = 64);
-- limpeza de rotina não derruba
select teste.chk('E26 mensagens nunca contêm texto técnico (null value, violates, constraint)',
  not exists (select 1 from (select teste.ag(1,'cayna','10:00', t, nome => n, serv => s)::text as r
     from (values ('69992736701','Ana','corte'),(null,'Ana','corte'),('69992736701',null,'corte'),('69992736701','Ana',null)) v(t,n,s)) q
     where r ~* 'null value|violates|constraint|relation|syntax|sqlstate'));
select teste.limpar();
\echo === F. VAGAS (Trabalhe conosco)
delete from public.vagas;
insert into public.vagas (id, titulo, modelo, ativo, ordem) values ('v-ativa', 'Barbeiro', 'cadeira', true, 1), ('v-rascunho', 'Auxiliar', 'comissao', false, 2);
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'admin@teste'), ('00000000-0000-0000-0000-0000000000b2', 'outro@teste') on conflict do nothing;
insert into public.administradores (user_id) values ('00000000-0000-0000-0000-0000000000a1') on conflict do nothing;
do $$
declare n int;
begin
  set local role anon;
  select count(*) into n from public.vagas;
  reset role;
  perform teste.chk('F1 visitante vê só as vagas ativas (1 de 2)', n = 1);

  begin set local role anon; insert into public.vagas (id, titulo, modelo) values ('x', 'Hack', 'fixo');
    perform teste.chk('F2 visitante NÃO cria vaga', false); reset role;
  exception when insufficient_privilege then perform teste.chk('F2 visitante NÃO cria vaga', true); reset role; end;

  begin set local role anon; update public.vagas set ativo = false;
    perform teste.chk('F3 visitante NÃO altera vaga', false); reset role;
  exception when insufficient_privilege then perform teste.chk('F3 visitante NÃO altera vaga', true); reset role; end;

  begin set local role anon; delete from public.vagas;
    perform teste.chk('F4 visitante NÃO apaga vaga', false); reset role;
  exception when insufficient_privilege then perform teste.chk('F4 visitante NÃO apaga vaga', true); reset role; end;

  -- usuário logado que NÃO é administrador
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', true);
  set local role authenticated;
  select count(*) into n from public.vagas;
  reset role;
  perform teste.chk('F5 logado não-admin não lê nenhuma vaga', n = 0);
  begin set local role authenticated; insert into public.vagas (id, titulo, modelo) values ('x', 'Hack', 'fixo');
    perform teste.chk('F6 logado não-admin NÃO cria vaga', false); reset role;
  exception when others then perform teste.chk('F6 logado não-admin NÃO cria vaga', sqlstate = '42501'); reset role; end;

  -- administrador
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  set local role authenticated;
  select count(*) into n from public.vagas;
  reset role;
  perform teste.chk('F7 admin lê todas as vagas (2)', n = 2);
  begin
    set local role authenticated;
    insert into public.vagas (id, titulo, modelo, ativo) values ('v-nova', 'Barbeiro parceiro', 'outro', false);
    reset role;
    perform teste.chk('F8 admin cria vaga (modelo outro sem texto é recusado)', false);
  exception when check_violation then reset role; perform teste.chk('F8 admin cria vaga (modelo outro sem texto é recusado)', true); end;
  set local role authenticated;
  insert into public.vagas (id, titulo, modelo, modelo_texto, ativo) values ('v-nova', 'Barbeiro parceiro', 'outro', 'Parceria', false);
  update public.vagas set ativo = true where id = 'v-nova';
  reset role;
  perform teste.chk('F9 admin cria e ativa vaga', (select ativo from public.vagas where id = 'v-nova'));
  set local role authenticated;
  delete from public.vagas where id = 'v-nova';
  reset role;
  perform teste.chk('F10 admin apaga vaga', not exists (select 1 from public.vagas where id = 'v-nova'));
end $$;
do $$
begin
  begin insert into public.vagas (id, titulo, modelo) values ('z1', 'Barbeiro', 'invalido');
    perform teste.chk('F11 modelo inválido é recusado', false);
  exception when check_violation then perform teste.chk('F11 modelo inválido é recusado', true); end;
  begin insert into public.vagas (id, titulo, modelo) values ('z2', ' ', 'fixo');
    perform teste.chk('F12 título vazio é recusado', false);
  exception when check_violation then perform teste.chk('F12 título vazio é recusado', true); end;
  begin insert into public.vagas (id, titulo, modelo, descricao) values ('z3', 'Barbeiro', 'fixo', repeat('a', 601));
    perform teste.chk('F13 descrição enorme é recusada', false);
  exception when check_violation then perform teste.chk('F13 descrição enorme é recusada', true); end;
end $$;
delete from public.vagas;

\echo === G · avaliações
create or replace function teste.av(ip int, tel text, nb int, ns int, com text default '') returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.headers', json_build_object('cf-connecting-ip', '10.1.0.' || ip)::text, true);
  set local role anon;
  r := public.enviar_avaliacao(tel, nb, ns, com);
  reset role;
  return r;
end $$;
create or replace function teste.limpar_av() returns void language plpgsql as $$
begin delete from public.avaliacoes; delete from public.tentativas_avaliacao; delete from public.agendamentos; end $$;

do $$
declare r jsonb; v_id uuid; b text; s text;
begin
  perform teste.limpar_av();
  select id into b from public.barbeiros limit 1; select id into s from public.servicos limit 1;
  insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone, status)
    values (s, b, now() - interval '2 days', now() - interval '2 days' + interval '30 min', 'joão da silva', '69992345678', 'concluido') returning id into v_id;
  insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone, status)
    values (s, b, now() - interval '1 days', now() - interval '1 days' + interval '30 min', 'Maria', '69991112223', 'confirmado');

  r := teste.av(1, '69992345678', 0, 5);
  perform teste.chk('G1 nota fora de 1-5 é recusada', r ->> 'ok' = 'false');
  r := teste.av(1, '69992345678', 5, 5, 'chama no zap 69 99999-1111');
  perform teste.chk('G2 comentário com telefone é recusado', r ->> 'ok' = 'false');
  r := teste.av(1, '69992345678', 5, 5, 'veja www.site.com');
  perform teste.chk('G3 comentário com link é recusado', r ->> 'ok' = 'false');
  r := teste.av(1, '123', 5, 5);
  perform teste.chk('G4 telefone inválido é recusado', r ->> 'ok' = 'false');
  r := teste.av(1, '69991112223', 5, 5);
  perform teste.chk('G5 atendimento não concluído não avalia', r ->> 'ok' = 'false' and r ->> 'codigo' = 'sem_atendimento');
  r := teste.av(1, '69988887777', 5, 5);
  perform teste.chk('G6 telefone sem atendimento não avalia', r ->> 'ok' = 'false');
  r := teste.av(1, '69992345678', 5, 4, 'Excelente corte!');
  perform teste.chk('G7 atendimento concluído avalia', r ->> 'ok' = 'true');
  perform teste.chk('G8 nasce pendente, só primeiro nome', (select status = 'pendente' and nome = 'João' and nota_barbeiro = 5 and nota_servico = 4 and agendamento_id = v_id from public.avaliacoes));
  r := teste.av(1, '69992345678', 5, 5);
  perform teste.chk('G9 segunda avaliação do mesmo atendimento é recusada', r ->> 'ok' = 'false' and r ->> 'codigo' = 'ja_avaliou');
end $$;
do $$
declare n int;
begin
  set local role anon;
  select count(*) into n from public.avaliacoes;
  reset role;
  perform teste.chk('G10 visitante não vê avaliação pendente', n = 0);
  update public.avaliacoes set status = 'aprovada';
  set local role anon;
  select count(*) into n from public.avaliacoes;
  reset role;
  perform teste.chk('G11 visitante vê avaliação aprovada', n = 1);
  begin
    set local role anon; perform agendamento_id from public.avaliacoes; reset role;
    perform teste.chk('G12 visitante não lê agendamento_id', false);
  exception when insufficient_privilege then reset role; perform teste.chk('G12 visitante não lê agendamento_id', true); end;
  begin
    set local role anon; insert into public.avaliacoes (agendamento_id, barbeiro_id, servico_id, nome, nota_barbeiro, nota_servico) select id, barbeiro_id, servico_id, 'X1', 5, 5 from public.agendamentos limit 1; reset role;
    perform teste.chk('G13 visitante não insere direto', false);
  exception when insufficient_privilege then reset role; perform teste.chk('G13 visitante não insere direto', true); end;
  begin
    set local role anon; update public.avaliacoes set status = 'aprovada'; reset role;
    perform teste.chk('G14 visitante não altera', false);
  exception when insufficient_privilege then reset role; perform teste.chk('G14 visitante não altera', true); end;
  begin
    set local role anon; perform tel_hash from public.tentativas_avaliacao; reset role;
    perform teste.chk('G15 visitante não lê tentativas', false);
  exception when insufficient_privilege then reset role; perform teste.chk('G15 visitante não lê tentativas', true); end;
end $$;
do $$
declare r jsonb; i int; ok_ int := 0; b text; s text;
begin
  perform teste.limpar_av();
  select id into b from public.barbeiros limit 1; select id into s from public.servicos limit 1;
  for i in 1..8 loop
    r := teste.av(2, '6999000000' || i, 5, 5);
  end loop;
  for i in 1..30 loop
    r := teste.av(3, '6998' || lpad(i::text, 7, '1'), 5, 5);
    if r ->> 'codigo' = 'limite' then ok_ := ok_ + 1; end if;
  end loop;
  perform teste.chk('G16 muitas tentativas do mesmo visitante são bloqueadas', ok_ > 0);
  delete from public.tentativas_avaliacao;
  insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone, status)
    values (s, b, now() - interval '90 days', now() - interval '90 days' + interval '30 min', 'Antigo', '69992345678', 'concluido');
  r := teste.av(4, '69992345678', 5, 5);
  perform teste.chk('G17 atendimento com mais de 60 dias não avalia', r ->> 'ok' = 'false');
end $$;
select teste.limpar_av();
\echo === H. IPv6 conta por bloco /64
-- Quem tem IPv6 recebe um bloco inteiro (um /64 tem 2^64 endereços). Se cada endereço fosse um "visitante",
-- os limites por IP não valeriam nada. Aqui o endereço vem como texto, igual ao cabeçalho cf-connecting-ip.
create or replace function teste.hash_ip(ip text) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.headers', json_build_object('cf-connecting-ip', ip)::text, true);
  r := public.antispam_ip_hash();
  return r;
end $$;

create or replace function teste.agip(ip text, barb text, hora time, tel text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.headers', json_build_object('cf-connecting-ip', ip)::text, true);
  set local role anon;
  r := public.criar_agendamento('corte', barb, teste.dia('terca'), hora, 'Cliente Teste', tel, public.iniciar_agendamento(), '');
  reset role;
  return r;
end $$;

select teste.limpar();
select teste.chk('H1 IPv4 não mudou (hash igual ao de antes da correção)',
  teste.hash_ip('10.0.0.5') = encode(extensions.digest('10.0.0.5:' || (select chave from public.antispam_config where id = 1), 'sha256'), 'hex'));
select teste.chk('H2 endereços do mesmo /64 dão o mesmo hash',
  teste.hash_ip('2001:db8:1:1::1') = teste.hash_ip('2001:db8:1:1:aaaa:bbbb:cccc:dddd'));
select teste.chk('H3 /64 diferentes dão hashes diferentes',
  teste.hash_ip('2001:db8:1:1::1') <> teste.hash_ip('2001:db8:1:2::1'));
select teste.chk('H4 mesmo IPv6 escrito de formas diferentes (comprimido, maiúsculas, zeros) dá o mesmo hash',
  teste.hash_ip('2001:db8:1:1::1') = teste.hash_ip('2001:0DB8:0001:0001:0000:0000:0000:0001'));
select teste.chk('H5 IPv4 embutido em IPv6 (::ffff:a.b.c.d) conta como o IPv4',
  teste.hash_ip('::ffff:10.0.0.9') = teste.hash_ip('10.0.0.9'));
select teste.chk('H6 valor inválido não dá erro (cai no hash do texto)',
  teste.hash_ip('lixo') is not null and teste.hash_ip('lixo') <> teste.hash_ip('desconhecido'));
select teste.chk('H7 IPv4 diferentes continuam diferentes',
  teste.hash_ip('10.0.0.5') <> teste.hash_ip('10.0.0.6'));

-- Limite de criações por IP: o atacante troca de endereço dentro do mesmo /64 a cada pedido
update public.antispam_config set max_criados_ip_hora = 2, max_ativos_tel = 5;
select teste.chk('H8 endereço A do /64 cria 1', (teste.agip('2001:db8:2:1::a','julio-cezar','09:00','69992736701')->>'ok')::boolean);
select teste.chk('H9 endereço B do mesmo /64 cria 2', (teste.agip('2001:db8:2:1::b','julio-cezar','10:00','69984159277')->>'ok')::boolean);
select teste.chk('H10 endereço C do mesmo /64 é limitado (trocar de endereço não adianta)',
  teste.agip('2001:db8:2:1::c','julio-cezar','11:00','69981112233')->>'codigo' = 'limite');
select teste.chk('H11 outro /64 não é afetado', (teste.agip('2001:db8:2:2::a','julio-cezar','11:00','69981112233')->>'ok')::boolean);

-- Limite de tentativas por IP: mesmo efeito
select teste.limpar();
update public.antispam_config set max_tentativas_ip_hora = 3;
select teste.agip('2001:db8:3:1::1','cayna','09:00','1');
select teste.agip('2001:db8:3:1::2','cayna','09:00','1');
select teste.agip('2001:db8:3:1::3','cayna','09:00','1');
select teste.chk('H12 4ª tentativa de outro endereço do mesmo /64 é limitada',
  teste.agip('2001:db8:3:1::4','cayna','10:00','69984159277')->>'codigo' = 'limite');
select teste.chk('H13 limite aparece mesmo com o 1º endereço já repetido',
  teste.agip('2001:db8:3:1::1','cayna','10:00','69984159277')->>'codigo' = 'limite');
select teste.limpar();
\echo === I. search_path fixo nas funções
-- Função sem search_path fixo depende do caminho de busca de quem chama (alerta do Supabase "function_search_path_mutable").
select teste.chk('I1 toda função do schema public tem search_path fixo',
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')) = 0);
select teste.chk('I2 lista de quem está sem search_path fica vazia (nomes)',
  coalesce((select string_agg(p.proname, ',') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), '') = '');
-- as funções continuam funcionando com o caminho de busca vazio
select teste.chk('I3 telefone válido', public.antispam_telefone_ok('69992736701'));
select teste.chk('I4 telefone inválido', not public.antispam_telefone_ok('1') and not public.antispam_telefone_ok('00000000000'));
select teste.chk('I5 telefone com 55 normaliza', public.antispam_telefone_normal('5569992736701') = '69992736701' and public.antispam_telefone_normal('69992736701') = '69992736701');
select teste.chk('I6 nome válido', public.antispam_nome_ok('Julio Cezar'));
select teste.chk('I7 nome com link, só número ou repetição é recusado',
  not public.antispam_nome_ok('http://x.com') and not public.antispam_nome_ok('12345') and not public.antispam_nome_ok('aaaaaaa'));
select teste.chk('I8 antispam_falha monta a resposta',
  public.antispam_falha('limite', 'msg') = '{"ok": false, "codigo": "limite", "mensagem": "msg"}'::jsonb);
do $$ begin
  begin delete from public.configuracao where id = 1; perform teste.chk('I9 trigger de configuração continua bloqueando', false);
  exception when others then perform teste.chk('I9 trigger de configuração continua bloqueando', sqlerrm like 'A configuração%'); end;
end $$;
\echo === J. Resumo das avaliações (média sobre TODAS as aprovadas)
do $$
declare b1 text; b2 text; s text; r record; i int;
begin
  perform teste.limpar_av();
  select id into b1 from public.barbeiros order by ordem limit 1;
  select id into b2 from public.barbeiros order by ordem offset 1 limit 1;
  select id into s from public.servicos limit 1;
  -- 300 atendimentos concluídos do barbeiro 1 (um a cada 30 min, no passado)
  insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone, status)
    select s, b1, now() - interval '40 days' + (g * interval '30 min'), now() - interval '40 days' + (g * interval '30 min') + interval '30 min',
           'Cliente ' || g, '6999' || lpad(g::text, 7, '0'), 'concluido' from generate_series(1, 306) g;
  -- as 100 mais antigas com nota 1, as 200 mais novas com nota 5 (todas aprovadas); as 6 últimas: 3 pendentes e 3 ocultas, nota 1
  insert into public.avaliacoes (agendamento_id, barbeiro_id, servico_id, nome, nota_barbeiro, nota_servico, status, criado_em)
    select id, barbeiro_id, servico_id, 'Cli', case when n <= 100 then 1 else 5 end, case when n <= 100 then 2 else 4 end,
           case when n <= 300 then 'aprovada' when n <= 303 then 'pendente' else 'oculta' end, now() - interval '30 days' + (n * interval '1 minute')
      from (select a.*, row_number() over (order by a.inicio) n from public.agendamentos a) a;
  -- barbeiro 2: duas aprovadas (4 e 5)
  insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone, status)
    select s, b2, now() - interval '20 days' + (g * interval '30 min'), now() - interval '20 days' + (g * interval '30 min') + interval '30 min', 'Outro ' || g, '6998' || lpad(g::text, 7, '0'), 'concluido' from generate_series(1, 2) g;
  insert into public.avaliacoes (agendamento_id, barbeiro_id, servico_id, nome, nota_barbeiro, nota_servico, status)
    select id, barbeiro_id, servico_id, 'Cli', 3 + row_number() over (order by inicio), 5, 'aprovada' from public.agendamentos where barbeiro_id = b2;

  select * into r from public.resumo_avaliacoes() where barbeiro_id = b1;
  perform teste.chk('J1 total conta TODAS as aprovadas (300), não só as 200 mais recentes', r.total = 300);
  perform teste.chk('J2 média do barbeiro sobre todas (3,67), não só as 200 recentes (5,00)', r.media_barbeiro = 3.67);
  perform teste.chk('J3 média do serviço sobre todas (3,33)', r.media_servico = 3.33);
  select * into r from public.resumo_avaliacoes() where barbeiro_id = b2;
  perform teste.chk('J4 outro barbeiro: 2 avaliações, média 4,5', r.total = 2 and r.media_barbeiro = 4.5);
  perform teste.chk('J5 uma linha por barbeiro', (select count(*) from public.resumo_avaliacoes()) = 2);

  set local role anon;
  select count(*) into i from public.resumo_avaliacoes();
  reset role;
  perform teste.chk('J6 visitante (anon) consegue chamar', i = 2);
  begin
    set local role anon; perform status, agendamento_id from public.avaliacoes limit 1; reset role;
    perform teste.chk('J7 visitante continua sem ler status nem agendamento direto na tabela', false);
  exception when others then reset role; perform teste.chk('J7 visitante continua sem ler status nem agendamento direto na tabela', true); end;
  perform teste.chk('J8 função com search_path fixo e security definer',
    (select prosecdef and exists (select 1 from unnest(proconfig) c where c like 'search_path=%') from pg_proc where proname = 'resumo_avaliacoes'));
  perform teste.chk('J9 público (PUBLIC) não tem execute',
    not exists (select 1 from pg_proc p, unnest(p.proacl) a where p.proname = 'resumo_avaliacoes' and a::text like '=%'));
  perform teste.limpar_av();
end $$;
\echo === K. Notificações (09): acesso, segredo e gatilho
-- ajudantes: rodam um comando com o papel e o usuário pedidos e dizem se deu erro / quantas linhas mexeu
create or replace function teste.erra(papel text, uid text, cmd text) returns boolean language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  execute 'set local role ' || papel;
  begin execute cmd; reset role; return false;
  exception when others then reset role; return true; end;
end $$;
create or replace function teste.afeta(papel text, uid text, cmd text) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  execute 'set local role ' || papel;
  begin execute cmd; get diagnostics n = row_count; reset role; return n;
  exception when others then reset role; return -1; end;
end $$;
create or replace function teste.conta(papel text, uid text, tabela text) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid, ''), true);
  execute 'set local role ' || papel;
  begin execute 'select count(*) from ' || tabela into n; reset role; return n;
  exception when others then reset role; return -1; end;
end $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'adm@teste.com'), ('00000000-0000-0000-0000-0000000000b2', 'comum@teste.com') on conflict do nothing;
insert into public.administradores (user_id) values ('00000000-0000-0000-0000-0000000000a1') on conflict do nothing;
delete from public.dispositivos_notificacao;

-- K1..K4: aparelhos cadastrados
select teste.chk('K1 visitante (anon) não lê nem grava aparelhos',
  teste.erra('anon', null, 'select 1 from public.dispositivos_notificacao') and
  teste.erra('anon', null, $q$insert into public.dispositivos_notificacao (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000a1', 'https://push.exemplo/1', 'p', 'a')$q$));
select teste.chk('K2 usuário logado que NÃO é admin não cadastra aparelho',
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000b2', $q$insert into public.dispositivos_notificacao (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000b2', 'https://push.exemplo/2', 'p', 'a')$q$));
select teste.chk('K3 admin cadastra aparelho',
  teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000a1', $q$insert into public.dispositivos_notificacao (user_id, endpoint, p256dh, auth, rotulo) values ('00000000-0000-0000-0000-0000000000a1', 'https://push.exemplo/3', 'p', 'a', 'celular')$q$) = 1);
select teste.chk('K4 não-admin não enxerga os aparelhos do admin', teste.conta('authenticated', '00000000-0000-0000-0000-0000000000b2', 'public.dispositivos_notificacao') = 0);
select teste.chk('K5 admin enxerga o aparelho', teste.conta('authenticated', '00000000-0000-0000-0000-0000000000a1', 'public.dispositivos_notificacao') = 1);
select teste.chk('K6 não-admin não apaga nem altera aparelho (0 linhas)',
  teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000b2', 'delete from public.dispositivos_notificacao') = 0 and
  teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000b2', $q$update public.dispositivos_notificacao set rotulo = 'x'$q$) = 0);
select teste.chk('K7 endereço de entrega precisa ser https',
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000a1', $q$insert into public.dispositivos_notificacao (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000a1', 'http://inseguro/4', 'p', 'a')$q$));
select teste.chk('K8 mesmo endereço não cadastra duas vezes',
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000a1', $q$insert into public.dispositivos_notificacao (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000a1', 'https://push.exemplo/3', 'p', 'a')$q$));
select teste.chk('K9 chaves e rótulo grandes demais são recusados',
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000a1', format($q$insert into public.dispositivos_notificacao (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000a1', 'https://push.exemplo/5', %L, 'a')$q$, repeat('x', 201))) and
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000a1', format($q$insert into public.dispositivos_notificacao (user_id, endpoint, p256dh, auth, rotulo) values ('00000000-0000-0000-0000-0000000000a1', 'https://push.exemplo/6', 'p', 'a', %L)$q$, repeat('x', 121))));
do $$
declare antes bigint; depois bigint;
begin
  select count(*) into antes from public.dispositivos_notificacao;
  delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1';
  select count(*) into depois from public.dispositivos_notificacao;
  perform teste.chk('K10 apagar o usuário apaga os aparelhos dele (cascata)', antes = 1 and depois = 0);
end $$;
-- (apagar o usuário também apagou o admin, pois administradores aponta para auth.users: recria os dois)
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'adm@teste.com') on conflict do nothing;
insert into public.administradores (user_id) values ('00000000-0000-0000-0000-0000000000a1') on conflict do nothing;

-- K11..K14: segredos do servidor
select teste.chk('K11 segredo do gatilho existe e é longo', (select length(valor) >= 60 from public.notificacao_config where chave = 'segredo'));
select teste.chk('K12 visitante e usuário logado (inclusive admin) NÃO leem os segredos',
  teste.erra('anon', null, 'select valor from public.notificacao_config') and
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000a1', 'select valor from public.notificacao_config'));
select teste.chk('K13 ninguém além do servidor grava segredo',
  teste.erra('anon', null, $q$insert into public.notificacao_config values ('x', 'y')$q$) and
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000a1', $q$insert into public.notificacao_config values ('x', 'y')$q$));
select teste.chk('K14 a função de borda (service_role) lê o segredo, mas não apaga nem altera',
  teste.conta('service_role', null, 'public.notificacao_config') >= 1 and
  teste.erra('service_role', null, 'delete from public.notificacao_config') and
  teste.erra('service_role', null, $q$update public.notificacao_config set valor = 'x'$q$));
select teste.chk('K15 service_role lê agendamentos mas não altera nem apaga',
  teste.conta('service_role', null, 'public.agendamentos') >= 0 and
  teste.erra('service_role', null, $q$update public.agendamentos set nome = 'x'$q$) and
  teste.erra('service_role', null, 'delete from public.agendamentos'));
select teste.chk('K16 o gatilho não pode ser chamado direto por visitante nem por logado',
  teste.erra('anon', null, 'select public.notificar_agendamento()') and
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000a1', 'select public.notificar_agendamento()'));

-- K17..K25: o gatilho em si
do $$
declare b text; s text; v_id uuid; seg text; n int; c record;
begin
  perform teste.limpar_av();
  select id into b from public.barbeiros order by ordem limit 1; select id into s from public.servicos limit 1;
  select valor into seg from public.notificacao_config where chave = 'segredo';
  delete from net.chamadas;

  insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone, status)
    values (s, b, now() + interval '3 days', now() + interval '3 days 30 min', 'Cliente K', '69990000001', 'pendente') returning id into v_id;
  select count(*) into n from net.chamadas;
  perform teste.chk('K17 agendamento novo dispara 1 aviso', n = 1);
  select * into c from net.chamadas order by id desc limit 1;
  perform teste.chk('K18 aviso vai para a função certa, com o tipo "novo" e o id do agendamento',
    c.url = 'https://ekirbhaxxeazroelljdr.supabase.co/functions/v1/notificar-agendamento' and c.body ->> 'tipo' = 'novo' and (c.body ->> 'agendamento_id')::uuid = v_id);
  perform teste.chk('K19 aviso leva o segredo no cabeçalho', c.headers ->> 'x-notificacao-segredo' = seg);
  perform teste.chk('K20 o corpo do aviso não leva nome nem telefone do cliente', c.body::text not like '%Cliente K%' and c.body::text not like '%69990000001%');

  delete from net.chamadas;
  update public.agendamentos set status = 'confirmado' where id = v_id;
  select count(*) into n from net.chamadas;
  perform teste.chk('K21 confirmar não dispara aviso', n = 0);

  update public.agendamentos set status = 'cancelado' where id = v_id;
  select * into c from net.chamadas order by id desc limit 1;
  perform teste.chk('K22 cancelar dispara 1 aviso do tipo "cancelado"', (select count(*) from net.chamadas) = 1 and c.body ->> 'tipo' = 'cancelado');

  delete from net.chamadas;
  update public.agendamentos set status = 'cancelado', nome = 'Outro nome' where id = v_id;
  select count(*) into n from net.chamadas;
  perform teste.chk('K23 já cancelado, mexer de novo não repete o aviso', n = 0);

  insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone, status)
    values (s, b, now() + interval '4 days', now() + interval '4 days 30 min', 'Cliente K2', '69990000002', 'cancelado');
  select count(*) into n from net.chamadas;
  perform teste.chk('K24 agendamento que já nasce cancelado não dispara aviso', n = 0);

  -- o aviso nunca pode impedir o agendamento: com o envio fora do ar, o agendamento é gravado do mesmo jeito
  perform set_config('teste.falha_net', '1', true);
  insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone, status)
    values (s, b, now() + interval '5 days', now() + interval '5 days 30 min', 'Cliente K3', '69990000003', 'pendente');
  perform teste.chk('K25 envio fora do ar: o agendamento é gravado mesmo assim', exists (select 1 from public.agendamentos where nome = 'Cliente K3'));
  update public.agendamentos set status = 'cancelado' where nome = 'Cliente K3';
  perform teste.chk('K26 envio fora do ar: o cancelamento também passa', (select status from public.agendamentos where nome = 'Cliente K3') = 'cancelado');
  perform set_config('teste.falha_net', '0', true);

  -- sem segredo cadastrado, nada é enviado (e nada quebra)
  delete from net.chamadas;
  update public.notificacao_config set valor = valor where false;
  perform set_config('teste.sem_segredo', '1', true);
  perform teste.limpar_av();
end $$;
-- K27: sem a linha do segredo o gatilho fica quieto
do $$
declare b text; s text; guardado text; n int;
begin
  select id into b from public.barbeiros order by ordem limit 1; select id into s from public.servicos limit 1;
  select valor into guardado from public.notificacao_config where chave = 'segredo';
  delete from public.notificacao_config where chave = 'segredo';
  delete from net.chamadas;
  insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone, status)
    values (s, b, now() + interval '6 days', now() + interval '6 days 30 min', 'Cliente K4', '69990000004', 'pendente');
  select count(*) into n from net.chamadas;
  perform teste.chk('K27 sem segredo cadastrado: nada é enviado e o agendamento é gravado', n = 0 and exists (select 1 from public.agendamentos where nome = 'Cliente K4'));
  insert into public.notificacao_config values ('segredo', guardado);
  perform teste.limpar_av();
end $$;

\echo === L. Financeiro (10): só administrador
delete from public.financeiro_lancamentos; delete from public.financeiro_consumo;
select teste.chk('L1 visitante (anon) não lê nem grava o financeiro',
  teste.erra('anon', null, 'select 1 from public.financeiro_lancamentos') and teste.erra('anon', null, 'select 1 from public.financeiro_consumo') and
  teste.erra('anon', null, $q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor) values (current_date, 'ganho', 'Corte', 10)$q$) and
  teste.erra('anon', null, $q$insert into public.financeiro_consumo (data, item, quantidade, unidade) values (current_date, 'Água', 1, 'm3')$q$));
select teste.chk('L2 logado que NÃO é admin não grava',
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000b2', $q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor) values (current_date, 'ganho', 'Corte', 10)$q$) and
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000b2', $q$insert into public.financeiro_consumo (data, item, quantidade, unidade) values (current_date, 'Água', 1, 'm3')$q$));
select teste.chk('L3 admin grava lançamento e consumo',
  teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000a1', $q$insert into public.financeiro_lancamentos (data, tipo, categoria, descricao, valor, forma) values (current_date, 'ganho', 'Corte', 'teste', 35.50, 'pix')$q$) = 1 and
  teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000a1', $q$insert into public.financeiro_consumo (data, item, quantidade, unidade, custo) values (current_date, 'Energia', 120.5, 'kWh', 80)$q$) = 1);
select teste.chk('L4 não-admin não enxerga nada do que o admin lançou',
  teste.conta('authenticated', '00000000-0000-0000-0000-0000000000b2', 'public.financeiro_lancamentos') = 0 and
  teste.conta('authenticated', '00000000-0000-0000-0000-0000000000b2', 'public.financeiro_consumo') = 0);
select teste.chk('L5 admin enxerga o que lançou',
  teste.conta('authenticated', '00000000-0000-0000-0000-0000000000a1', 'public.financeiro_lancamentos') = 1 and
  teste.conta('authenticated', '00000000-0000-0000-0000-0000000000a1', 'public.financeiro_consumo') = 1);
select teste.chk('L6 não-admin não altera nem apaga (0 linhas)',
  teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000b2', 'update public.financeiro_lancamentos set valor = 1') = 0 and
  teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000b2', 'delete from public.financeiro_lancamentos') = 0 and
  teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000b2', 'delete from public.financeiro_consumo') = 0 and
  (select count(*) from public.financeiro_lancamentos) = 1);
do $$
declare n_up bigint; n_del bigint; v numeric;
begin
  n_up := teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000a1', 'update public.financeiro_lancamentos set valor = 40');
  select valor into v from public.financeiro_lancamentos;
  n_del := teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000a1', 'delete from public.financeiro_consumo');
  perform teste.chk('L7 admin altera e apaga', n_up = 1 and v = 40 and n_del = 1);
end $$;
select teste.chk('L8 quem lançou fica registrado (criado_por = usuário logado)', (select criado_por = '00000000-0000-0000-0000-0000000000a1' from public.financeiro_lancamentos));

-- validações das tabelas (rodadas como admin, para só as regras de dados falharem)
create or replace function teste.lanca(cmd text) returns boolean language sql as $$ select teste.erra('authenticated', '00000000-0000-0000-0000-0000000000a1', cmd) $$;
select teste.chk('L9 lançamento: tipo inválido, valor zero/negativo/enorme são recusados',
  teste.lanca($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor) values (current_date, 'roubo', 'Corte', 10)$q$) and
  teste.lanca($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor) values (current_date, 'ganho', 'Corte', 0)$q$) and
  teste.lanca($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor) values (current_date, 'ganho', 'Corte', -5)$q$) and
  teste.lanca($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor) values (current_date, 'ganho', 'Corte', 10000000.01)$q$));
select teste.chk('L10 lançamento: data fora de 2020-2100, categoria curta, forma e descrição inválidas são recusadas',
  teste.lanca($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor) values ('2019-12-31', 'ganho', 'Corte', 10)$q$) and
  teste.lanca($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor) values ('2100-01-02', 'ganho', 'Corte', 10)$q$) and
  teste.lanca($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor) values (current_date, 'ganho', ' x ', 10)$q$) and
  teste.lanca($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor, forma) values (current_date, 'ganho', 'Corte', 10, 'cheque')$q$) and
  teste.lanca(format($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor, descricao) values (current_date, 'ganho', 'Corte', 10, %L)$q$, repeat('x', 201))));
select teste.chk('L11 lançamento: os três tipos e todas as formas válidas passam',
  not teste.lanca($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor, forma) values (current_date, 'gasto', 'Aluguel', 900, 'transferencia')$q$) and
  not teste.lanca($q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor, forma) values (current_date, 'investimento', 'Cadeira', 1200, null)$q$));
select teste.chk('L12 consumo: quantidade zero, custo negativo, unidade longa e item curto são recusados',
  teste.lanca($q$insert into public.financeiro_consumo (data, item, quantidade, unidade) values (current_date, 'Água', 0, 'm3')$q$) and
  teste.lanca($q$insert into public.financeiro_consumo (data, item, quantidade, unidade, custo) values (current_date, 'Água', 1, 'm3', -1)$q$) and
  teste.lanca($q$insert into public.financeiro_consumo (data, item, quantidade, unidade) values (current_date, 'Água', 1, 'unidades-demais')$q$) and
  teste.lanca($q$insert into public.financeiro_consumo (data, item, quantidade, unidade) values (current_date, 'A', 1, 'm3')$q$));
select teste.chk('L13 consumo: custo vazio ou zero é aceito', not teste.lanca($q$insert into public.financeiro_consumo (data, item, quantidade, unidade) values (current_date, 'Lâminas', 10, 'un')$q$) and not teste.lanca($q$insert into public.financeiro_consumo (data, item, quantidade, unidade, custo) values (current_date, 'Água', 3, 'm3', 0)$q$));
delete from public.financeiro_lancamentos; delete from public.financeiro_consumo; delete from public.dispositivos_notificacao; delete from net.chamadas;
\echo === M. Privilégios de tabela dos papéis da API
-- TRUNCATE ignora as regras de linha (RLS); TRIGGER e REFERENCES não servem para nada à API. Só o servidor (service_role) fica com eles.
select teste.chk('M1 anon e authenticated NÃO têm TRUNCATE em nenhuma tabela do schema public',
  not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated', 'public') and privilege_type = 'TRUNCATE'));
select teste.chk('M2 anon e authenticated NÃO têm TRIGGER nem REFERENCES em nenhuma tabela do schema public',
  not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated', 'public') and privilege_type in ('TRIGGER', 'REFERENCES')));
select teste.chk('M3 tabela nova não nasce com esses privilégios (privilégios padrão revisados)',
  (select count(*) from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace
    where n.nspname = 'public' and d.defaclobjtype = 'r' and exists (select 1 from aclexplode(d.defaclacl) a join pg_roles r on r.oid = a.grantee where r.rolname in ('anon', 'authenticated') and a.privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES'))) = 0);
select teste.chk('M4 o uso normal continua: anon lê serviços e authenticated (admin) grava financeiro',
  teste.conta('anon', null, 'public.servicos') >= 0 and
  teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000a1', $q$insert into public.financeiro_lancamentos (data, tipo, categoria, valor) values (current_date, 'ganho', 'Corte', 10)$q$) = 1);
select teste.chk('M5 TRUNCATE por visitante ou por logado é recusado',
  teste.erra('anon', null, 'truncate public.agendamentos') and teste.erra('authenticated', '00000000-0000-0000-0000-0000000000a1', 'truncate public.financeiro_lancamentos'));
delete from public.financeiro_lancamentos;
\echo === N. Salvar dados do negócio (13): tudo ou nada
do $$
declare
  adm text := '00000000-0000-0000-0000-0000000000a1'; comum text := '00000000-0000-0000-0000-0000000000b2';
  c1 uuid := '11111111-0000-0000-0000-000000000001'; c2 uuid := '11111111-0000-0000-0000-000000000002'; c3 uuid := '11111111-0000-0000-0000-000000000003';
  cfg jsonb := '{"email":"novo@teste.com","instagram":"@novo","endereco":"Rua Nova, 1","referencia":"Perto","fuso_horario":"America/Manaus"}';
  ok_lista jsonb; antes_cfg jsonb; antes_ct jsonb; depois_ct jsonb; n bigint; e boolean;
begin
  delete from public.contatos;
  update public.configuracao set email = 'antigo@teste.com', instagram = '@antigo', endereco = 'Rua Velha', referencia = '', fuso_horario = 'America/Porto_Velho' where id = 1;
  insert into public.contatos (id, rotulo, tipo, numero, exibicao, principal, ordem) values
    (c1, 'Recepção', 'whatsapp', '5569992736701', '(69) 99273-6701', true, 1),
    (c2, 'Fixo', 'telefone', '556934410000', '(69) 3441-0000', false, 2);
  ok_lista := jsonb_build_array(
    jsonb_build_object('id', c1, 'rotulo', 'Recepção', 'tipo', 'whatsapp', 'numero', '5569992736701', 'exibicao', '(69) 99273-6701', 'principal', true, 'ordem', 1),
    jsonb_build_object('id', c3, 'rotulo', 'Julio', 'tipo', 'whatsapp', 'numero', '5569988887777', 'exibicao', '(69) 98888-7777', 'principal', false, 'ordem', 2));

  perform teste.chk('N1 visitante (anon) não chama',
    teste.erra('anon', null, format('select public.salvar_negocio(%L::jsonb, %L::jsonb)', cfg, ok_lista)));
  perform teste.chk('N2 logado que NÃO é admin não chama e nada muda',
    teste.erra('authenticated', comum, format('select public.salvar_negocio(%L::jsonb, %L::jsonb)', cfg, ok_lista))
    and (select email from public.configuracao where id = 1) = 'antigo@teste.com' and (select count(*) from public.contatos) = 2);

  -- caminho feliz: troca o fixo (c2) por um novo WhatsApp (c3), mantém o principal em c1
  e := teste.erra('authenticated', adm, format('select public.salvar_negocio(%L::jsonb, %L::jsonb)', cfg, ok_lista));
  perform teste.chk('N3 admin salva sem erro', not e);
  perform teste.chk('N4 dados gerais gravados', (select (email, instagram, endereco, referencia, fuso_horario) = ('novo@teste.com', '@novo', 'Rua Nova, 1', 'Perto', 'America/Manaus') from public.configuracao where id = 1));
  perform teste.chk('N5 contatos: c1 mantido, c3 criado, c2 removido, ordem certa',
    (select string_agg(id::text || ':' || ordem, ',' order by ordem) from public.contatos) = c1 || ':1,' || c3 || ':2');
  perform teste.chk('N6 exatamente um principal e é o c1', (select count(*) from public.contatos where principal) = 1 and (select principal from public.contatos where id = c1));

  -- falhas no meio: nada pode mudar (nem os dados gerais, nem o principal)
  select to_jsonb(c) into antes_cfg from public.configuracao c where id = 1;
  select jsonb_agg(to_jsonb(x) order by id) into antes_ct from public.contatos x;

  e := teste.erra('authenticated', adm, format('select public.salvar_negocio(%L::jsonb, %L::jsonb)',
        '{"email":"mudou@teste.com","instagram":"","endereco":"","referencia":"","fuso_horario":"America/Manaus"}',
        jsonb_build_array(jsonb_build_object('id', c1, 'rotulo', 'Recepção', 'tipo', 'whatsapp', 'numero', '123', 'exibicao', 'x', 'principal', false, 'ordem', 1))));
  select jsonb_agg(to_jsonb(x) order by id) into depois_ct from public.contatos x;
  perform teste.chk('N7 número inválido no 2º passo: erro e NADA muda (dados gerais e principal intactos)',
    e and (select to_jsonb(c) from public.configuracao c where id = 1) = antes_cfg and depois_ct = antes_ct);

  e := teste.erra('authenticated', adm, format('select public.salvar_negocio(%L::jsonb, %L::jsonb)', '{"email":"x","instagram":"","endereco":"","referencia":"","fuso_horario":"Marte/Olympus"}', ok_lista));
  perform teste.chk('N8 fuso horário inexistente é recusado e nada muda', e and (select to_jsonb(c) from public.configuracao c where id = 1) = antes_cfg);

  e := teste.erra('authenticated', adm, format('select public.salvar_negocio(%L::jsonb, %L::jsonb)', cfg,
        jsonb_build_array(
          jsonb_build_object('id', c1, 'rotulo', 'A', 'tipo', 'whatsapp', 'numero', '5569992736701', 'exibicao', 'a', 'principal', true, 'ordem', 1),
          jsonb_build_object('id', c3, 'rotulo', 'B', 'tipo', 'whatsapp', 'numero', '5569988887777', 'exibicao', 'b', 'principal', true, 'ordem', 2))));
  select jsonb_agg(to_jsonb(x) order by id) into depois_ct from public.contatos x;
  perform teste.chk('N9 dois principais na lista: erro e nada muda', e and depois_ct = antes_ct);

  e := teste.erra('authenticated', adm, format('select public.salvar_negocio(%L::jsonb, %L::jsonb)', cfg,
        jsonb_build_array(jsonb_build_object('rotulo', 'Sem id', 'tipo', 'whatsapp', 'numero', '5569992736701', 'exibicao', 'a', 'principal', true, 'ordem', 1))));
  select jsonb_agg(to_jsonb(x) order by id) into depois_ct from public.contatos x;
  perform teste.chk('N10 contato sem id: erro e nada muda (nada é apagado por engano)', e and depois_ct = antes_ct);

  e := teste.erra('authenticated', adm, format('select public.salvar_negocio(%L::jsonb, %L::jsonb)', cfg, '{"nao":"e lista"}'::jsonb));
  perform teste.chk('N11 lista de contatos que não é lista é recusada', e);

  -- lista vazia remove todos os contatos (comportamento antigo do painel ao apagar todos)
  e := teste.erra('authenticated', adm, format('select public.salvar_negocio(%L::jsonb, %L::jsonb)', cfg, '[]'::jsonb));
  perform teste.chk('N12 lista vazia apaga os contatos (e só isso)', not e and (select count(*) from public.contatos) = 0 and (select email from public.configuracao where id = 1) = 'novo@teste.com');

  perform teste.chk('N13 função: security definer, search_path fixo, sem execute para público nem visitante',
    (select prosecdef and exists (select 1 from unnest(proconfig) c where c like 'search_path=%') from pg_proc where proname = 'salvar_negocio')
    and not has_function_privilege('anon', 'public.salvar_negocio(jsonb, jsonb)', 'execute')
    and has_function_privilege('authenticated', 'public.salvar_negocio(jsonb, jsonb)', 'execute')
    and not exists (select 1 from pg_proc p, unnest(p.proacl) a where p.proname = 'salvar_negocio' and a::text like '=%'));
  delete from public.contatos;
end $$;
\echo === O. Desempenho (14)
select teste.chk('O1 política "ver a si mesmo" calcula auth.uid() uma vez (select auth.uid())',
  (select qual ilike '%select auth.uid()%' from pg_policies where tablename = 'administradores' and policyname = 'ver a si mesmo'));
select teste.chk('O2 cada admin continua vendo só a si mesmo',
  teste.conta('authenticated', '00000000-0000-0000-0000-0000000000a1', 'public.administradores') = 1 and
  teste.conta('authenticated', '00000000-0000-0000-0000-0000000000b2', 'public.administradores') = 0 and
  teste.conta('anon', null, 'public.administradores') = -1);
select teste.chk('O3 as três chaves estrangeiras têm índice',
  (select count(*) from pg_indexes where schemaname = 'public' and indexname in ('agendamentos_servico_id_idx', 'dispositivos_notificacao_user_id_idx', 'servicos_categoria_idx')) = 3);
\echo === P. Fotos dos profissionais (15)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'julio@teste.com'), ('00000000-0000-0000-0000-0000000000c2', 'cayna@teste.com') on conflict do nothing;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'adm@teste.com'), ('00000000-0000-0000-0000-0000000000b2', 'comum@teste.com') on conflict do nothing;
insert into public.administradores (user_id) values ('00000000-0000-0000-0000-0000000000a1') on conflict do nothing;
do $$
declare
  adm text := '00000000-0000-0000-0000-0000000000a1'; comum text := '00000000-0000-0000-0000-0000000000b2';
  p1 text := '00000000-0000-0000-0000-0000000000c1'; p2 text := '00000000-0000-0000-0000-0000000000c2';
  e boolean; n bigint; u text; u2 text; foto_c text; foto_j_antes text; nome_j text;
begin
  select foto_url into foto_j_antes from public.barbeiros where id = 'julio-cezar';
  select foto_url into foto_c from public.barbeiros where id = 'cayna';
  select nome into nome_j from public.barbeiros where id = 'julio-cezar';

  -- vínculos: só administrador cria (aqui pelo "servidor", como a função de convite fará)
  insert into public.profissionais_usuarios (user_id, barbeiro_id) values (p1::uuid, 'julio-cezar'), (p2::uuid, 'cayna');
  perform teste.chk('P1 profissional vê só o próprio vínculo; admin vê todos; comum e visitante nenhum',
    teste.conta('authenticated', p1, 'public.profissionais_usuarios') = 1 and teste.conta('authenticated', p2, 'public.profissionais_usuarios') = 1
    and teste.conta('authenticated', adm, 'public.profissionais_usuarios') = 2 and teste.conta('authenticated', comum, 'public.profissionais_usuarios') = 0
    and teste.conta('anon', null, 'public.profissionais_usuarios') = -1);
  perform teste.chk('P2 profissional não consegue se vincular a outro barbeiro nem criar vínculo',
    teste.erra('authenticated', p1, format($q$insert into public.profissionais_usuarios (user_id, barbeiro_id) values (%L, 'cayna')$q$, comum))
    and teste.afeta('authenticated', p1, $q$update public.profissionais_usuarios set barbeiro_id = 'cayna'$q$) = 0
    and teste.afeta('authenticated', comum, format($q$insert into public.profissionais_usuarios (user_id, barbeiro_id) values (%L, 'julio-cezar')$q$, comum)) = -1
    and teste.afeta('authenticated', p1, $q$delete from public.profissionais_usuarios$q$) = 0);
  perform teste.chk('P3 um barbeiro só pode ter um login; admin consegue gerenciar',
    teste.erra('authenticated', adm, format($q$insert into public.profissionais_usuarios (user_id, barbeiro_id) values (%L, 'cayna')$q$, comum))
    and teste.afeta('authenticated', adm, format($q$delete from public.profissionais_usuarios where user_id = %L$q$, p2)) = 1);
  insert into public.profissionais_usuarios (user_id, barbeiro_id) values (p2::uuid, 'cayna');

  perform set_config('request.jwt.claim.sub', p1, true); set local role authenticated;
  select public.meu_barbeiro() into u; reset role;
  perform set_config('request.jwt.claim.sub', comum, true); set local role authenticated;
  select public.meu_barbeiro() into u2; reset role;
  perform teste.chk('P4 meu_barbeiro devolve o barbeiro certo (e nulo para quem não é profissional)', u = 'julio-cezar' and u2 is null);

  perform teste.chk('P4b profissional lê só a própria ficha em barbeiros; usuário comum nenhuma; admin todas',
    teste.conta('authenticated', p1, 'public.barbeiros') = 1 and teste.conta('authenticated', p2, 'public.barbeiros') = 1
    and teste.conta('authenticated', comum, 'public.barbeiros') = 0 and teste.conta('authenticated', adm, 'public.barbeiros') >= 2);

  update public.profissionais_usuarios set email = 'julio@teste.com' where user_id = p1::uuid;
  perform teste.chk('P4c coluna de e-mail (16): o profissional vê o próprio e-mail, e só o próprio vínculo',
    (select count(*) from information_schema.columns where table_name = 'profissionais_usuarios' and column_name = 'email') = 1
    and teste.afeta('authenticated', p1, $q$update public.profissionais_usuarios set email = 'outro@x.com'$q$) = 0
    and teste.conta('authenticated', p2, 'public.profissionais_usuarios') = 1
    and (select email from public.profissionais_usuarios where user_id = p1::uuid) = 'julio@teste.com');

  -- bucket
  perform teste.chk('P5 bucket público, só JPEG, até 300 KB',
    (select public and file_size_limit = 307200 and allowed_mime_types = array['image/jpeg'] from storage.buckets where id = 'fotos-profissionais'));

  -- envio de arquivos (políticas do Storage)
  perform teste.chk('P6 profissional envia o arquivo do próprio barbeiro',
    teste.afeta('authenticated', p1, $q$insert into storage.objects (bucket_id, name) values ('fotos-profissionais', 'julio-cezar.jpg')$q$) = 1);
  perform teste.chk('P7 profissional NÃO envia arquivo de outro barbeiro',
    teste.erra('authenticated', p1, $q$insert into storage.objects (bucket_id, name) values ('fotos-profissionais', 'cayna.jpg')$q$));
  perform teste.chk('P8 nome fora do padrão é recusado (outra extensão, pasta, nome livre)',
    teste.erra('authenticated', p1, $q$insert into storage.objects (bucket_id, name) values ('fotos-profissionais', 'julio-cezar.png')$q$)
    and teste.erra('authenticated', p1, $q$insert into storage.objects (bucket_id, name) values ('fotos-profissionais', 'x/julio-cezar.jpg')$q$)
    and teste.erra('authenticated', p1, $q$insert into storage.objects (bucket_id, name) values ('fotos-profissionais', 'extra.jpg')$q$)
    and teste.erra('authenticated', adm, $q$insert into storage.objects (bucket_id, name) values ('fotos-profissionais', 'pasta/x.jpg')$q$)
    and teste.erra('authenticated', adm, $q$insert into storage.objects (bucket_id, name) values ('fotos-profissionais', 'virus.exe')$q$));
  perform teste.chk('P9 usuário comum e visitante não enviam nada',
    teste.erra('authenticated', comum, $q$insert into storage.objects (bucket_id, name) values ('fotos-profissionais', 'julio-cezar.jpg')$q$)
    and teste.erra('anon', null, $q$insert into storage.objects (bucket_id, name) values ('fotos-profissionais', 'julio-cezar.jpg')$q$));
  perform teste.chk('P10 administrador envia a foto de qualquer barbeiro',
    teste.afeta('authenticated', adm, $q$insert into storage.objects (bucket_id, name) values ('fotos-profissionais', 'cayna.jpg')$q$) = 1);
  perform teste.chk('P11 profissional não enxerga, troca nem apaga o arquivo do outro; no próprio, sim',
    teste.afeta('authenticated', p1, $q$update storage.objects set metadata = '{}' where bucket_id = 'fotos-profissionais' and name = 'cayna.jpg'$q$) = 0
    and teste.afeta('authenticated', p1, $q$delete from storage.objects where bucket_id = 'fotos-profissionais' and name = 'cayna.jpg'$q$) = 0
    and teste.afeta('authenticated', p1, $q$update storage.objects set metadata = '{}' where bucket_id = 'fotos-profissionais' and name = 'julio-cezar.jpg'$q$) = 1
    and (select count(*) from storage.objects where bucket_id = 'fotos-profissionais') = 2);
  perform teste.chk('P12 profissional não consegue mexer no bucket antigo "fotos" (só admin)',
    teste.erra('authenticated', p1, $q$insert into storage.objects (bucket_id, name) values ('fotos', 'julio-cezar.jpg')$q$)
    and teste.afeta('authenticated', p1, $q$delete from storage.objects where bucket_id = 'fotos'$q$) = 0);

  -- definir_minha_foto
  perform teste.chk('P13 o profissional não consegue gravar direto em barbeiros (nem foto, nem nome)',
    teste.afeta('authenticated', p1, $q$update public.barbeiros set foto_url = 'https://mal.exemplo/x.jpg' where id = 'julio-cezar'$q$) = 0
    and teste.afeta('authenticated', p1, $q$update public.barbeiros set nome = 'Hackeado'$q$) = 0
    and (select nome from public.barbeiros where id = 'julio-cezar') = nome_j);
  perform set_config('request.jwt.claim.sub', p1, true); set local role authenticated;
  select public.definir_minha_foto() into u; reset role;
  perform teste.chk('P14 definir_minha_foto grava o endereço do arquivo do próprio barbeiro, com versão',
    u like 'https://ekirbhaxxeazroelljdr.supabase.co/storage/v1/object/public/fotos-profissionais/julio-cezar.jpg?v=%'
    and (select foto_url from public.barbeiros where id = 'julio-cezar') = u
    and (select foto_url from public.barbeiros where id = 'cayna') is not distinct from foto_c);
  perform teste.chk('P15 profissional não troca a foto de outro, mesmo indicando o id',
    teste.erra('authenticated', p1, $q$select public.definir_minha_foto('cayna')$q$)
    and (select foto_url from public.barbeiros where id = 'cayna') is not distinct from foto_c);
  perform teste.chk('P16 usuário comum e visitante não chamam definir_minha_foto',
    teste.erra('authenticated', comum, $q$select public.definir_minha_foto()$q$)
    and teste.erra('authenticated', comum, $q$select public.definir_minha_foto('julio-cezar')$q$)
    and teste.erra('anon', null, $q$select public.definir_minha_foto('julio-cezar')$q$));
  perform teste.chk('P17 sem arquivo enviado, não grava endereço (o foto_url não aponta para o nada)',
    teste.erra('authenticated', adm, $q$select public.definir_minha_foto('inexistente')$q$)
    and (select count(*) from public.barbeiros where foto_url like '%inexistente%') = 0);
  delete from storage.objects where bucket_id = 'fotos-profissionais' and name = 'julio-cezar.jpg';
  perform teste.chk('P18 arquivo ausente: erro claro e foto anterior preservada',
    teste.erra('authenticated', p1, $q$select public.definir_minha_foto()$q$)
    and (select foto_url from public.barbeiros where id = 'julio-cezar') = u);
  e := teste.erra('authenticated', adm, $q$select public.definir_minha_foto('cayna')$q$);
  select foto_url into u from public.barbeiros where id = 'cayna';
  perform teste.chk('P19 administrador define a foto de qualquer barbeiro',
    not e and u like '%/fotos-profissionais/cayna.jpg?v=%');
  perform teste.chk('P19b administrador sem vínculo precisa indicar de qual barbeiro é a foto',
    teste.erra('authenticated', adm, $q$select public.definir_minha_foto()$q$));
  select foto_url into u from public.barbeiros where id = 'julio-cezar';

  -- versão muda quando o arquivo muda (evita foto antiga no cache)
  insert into storage.objects (bucket_id, name, updated_at) values ('fotos-profissionais', 'julio-cezar.jpg', now() + interval '1 hour');
  perform set_config('request.jwt.claim.sub', p1, true); set local role authenticated;
  select public.definir_minha_foto() into u2; reset role;
  perform teste.chk('P20 trocar a foto muda o "?v=" do endereço', u2 <> u and u2 like '%julio-cezar.jpg?v=%');

  perform teste.chk('P21 funções: security definer, search_path fixo, sem execute para público nem visitante',
    (select bool_and(prosecdef and exists (select 1 from unnest(proconfig) c where c like 'search_path=%')) from pg_proc where proname in ('definir_minha_foto', 'meu_barbeiro'))
    and not has_function_privilege('anon', 'public.definir_minha_foto(text)', 'execute')
    and not has_function_privilege('anon', 'public.meu_barbeiro()', 'execute')
    and not exists (select 1 from pg_proc p, unnest(p.proacl) a where p.proname in ('definir_minha_foto', 'meu_barbeiro') and a::text like '=%'));

  -- cascata: apagar barbeiro ou usuário remove o vínculo
  insert into public.barbeiros (id, nome) values ('temp-p', 'Temp');
  insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c3', 'temp@teste.com');
  insert into public.profissionais_usuarios (user_id, barbeiro_id) values ('00000000-0000-0000-0000-0000000000c3', 'temp-p');
  delete from public.barbeiros where id = 'temp-p';
  perform teste.chk('P22 apagar o barbeiro apaga o vínculo', not exists (select 1 from public.profissionais_usuarios where barbeiro_id = 'temp-p'));
  insert into public.barbeiros (id, nome) values ('temp-q', 'Temp');
  insert into public.profissionais_usuarios (user_id, barbeiro_id) values ('00000000-0000-0000-0000-0000000000c3', 'temp-q');
  delete from auth.users where id = '00000000-0000-0000-0000-0000000000c3';
  perform teste.chk('P23 apagar o login apaga o vínculo', not exists (select 1 from public.profissionais_usuarios where barbeiro_id = 'temp-q'));
  delete from public.barbeiros where id = 'temp-q';

  -- limpeza
  delete from storage.objects where bucket_id = 'fotos-profissionais';
  delete from public.profissionais_usuarios;
  update public.barbeiros set foto_url = foto_j_antes where id = 'julio-cezar';
  update public.barbeiros set foto_url = foto_c where id = 'cayna';
end $$;
\echo === Q. Bloqueio de horários (17)
create or replace function teste.tel(n int) returns text language sql immutable as $$
  select (array['69992736701','69984159277','69981112233','69982223344','69983334455','69985556677','69986667788','69987778899'])[n] $$;
create or replace function teste.bloq(cmd text) returns boolean language sql as $$ select teste.erra('authenticated', '00000000-0000-0000-0000-0000000000a1', cmd) $$;
select teste.limpar();
delete from public.bloqueios;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'adm@teste.com'), ('00000000-0000-0000-0000-0000000000b2', 'comum@teste.com') on conflict do nothing;
insert into public.administradores (user_id) values ('00000000-0000-0000-0000-0000000000a1') on conflict do nothing;

-- Q1..Q3: quem mexe e o que é aceito
select teste.chk('Q1 só administrador lê e escreve bloqueios (visitante e usuário comum não veem nem o motivo)',
  teste.conta('anon', null, 'public.bloqueios') = -1 and teste.conta('authenticated', '00000000-0000-0000-0000-0000000000b2', 'public.bloqueios') = 0
  and not teste.bloq(format($q$insert into public.bloqueios (data, motivo) values (%L, 'Feriado')$q$, teste.dia('terca'))));
select teste.chk('Q2 usuário comum e visitante não criam, alteram nem apagam bloqueios',
  teste.erra('authenticated', '00000000-0000-0000-0000-0000000000b2', format($q$insert into public.bloqueios (data) values (%L)$q$, teste.dia('terca')))
  and teste.erra('anon', null, format($q$insert into public.bloqueios (data) values (%L)$q$, teste.dia('terca')))
  and teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000b2', $q$update public.bloqueios set motivo = 'x'$q$) = 0
  and teste.afeta('authenticated', '00000000-0000-0000-0000-0000000000b2', $q$delete from public.bloqueios$q$) = 0
  and (select count(*) from public.bloqueios) = 1);
select teste.chk('Q2b admin enxerga o bloqueio e o motivo', teste.conta('authenticated', '00000000-0000-0000-0000-0000000000a1', 'public.bloqueios') = 1
  and (select motivo from public.bloqueios) = 'Feriado');
delete from public.bloqueios;
select teste.chk('Q3 dados inválidos são recusados (fim antes do início, só um horário, vários dias com horas, período invertido, motivo enorme, profissional inexistente)',
  teste.bloq(format($q$insert into public.bloqueios (data, inicio, fim) values (%L, '15:00', '12:00')$q$, teste.dia('terca')))
  and teste.bloq(format($q$insert into public.bloqueios (data, inicio, fim) values (%L, '12:00', '12:00')$q$, teste.dia('terca')))
  and teste.bloq(format($q$insert into public.bloqueios (data, inicio) values (%L, '12:00')$q$, teste.dia('terca')))
  and teste.bloq(format($q$insert into public.bloqueios (data, data_fim, inicio, fim) values (%L, %L, '12:00', '15:00')$q$, teste.dia('terca'), teste.dia('terca2')))
  and teste.bloq(format($q$insert into public.bloqueios (data, data_fim) values (%L, %L)$q$, teste.dia('terca2'), teste.dia('terca')))
  and teste.bloq(format($q$insert into public.bloqueios (data, motivo) values (%L, %L)$q$, teste.dia('terca'), repeat('x', 121)))
  and teste.bloq(format($q$insert into public.bloqueios (data, barbeiro_id) values (%L, 'fantasma')$q$, teste.dia('terca')))
  and (select count(*) from public.bloqueios) = 0);

-- Q4: meio expediente (feriado: atende até 12h, bloqueia o resto da tarde) para toda a barbearia
insert into public.bloqueios (data, inicio, fim, motivo) values (teste.dia('terca'), '12:00', '19:00', 'Feriado');
select teste.limpar_av();
select teste.chk('Q4 antes do bloqueio o cliente agenda normalmente (10:00)', (teste.ag(1, 'julio-cezar', '10:00', teste.tel(1))->>'ok')::boolean);
select teste.chk('Q4b o último horário que termina às 12:00 ainda é aceito (11:20 + 40 min)', (teste.ag(2, 'cayna', '11:20', teste.tel(2))->>'ok')::boolean);
select teste.chk('Q4c horário dentro do bloqueio é recusado (12:00 e 15:00, os dois profissionais)',
  teste.ag(3, 'julio-cezar', '12:00', teste.tel(3))->>'codigo' = 'indisponivel' and teste.ag(4, 'cayna', '15:00', teste.tel(4))->>'codigo' = 'indisponivel');
select teste.chk('Q4d "sem preferência" também é recusado no bloqueio', teste.ag(5, 'qualquer', '14:00', teste.tel(5))->>'codigo' = 'indisponivel');
select teste.chk('Q4e horário que COMEÇA antes mas invade o bloqueio é recusado (11:30 + 40 min passa de 12:00)', teste.ag(6, 'julio-cezar', '11:30', teste.tel(6))->>'codigo' = 'indisponivel');
select teste.chk('Q4f serviço longo (combo 70 min às 10:50) que invade o bloqueio é recusado; um combo às 09:30 cabe',
  teste.ag(7, 'cayna', '10:50', teste.tel(7), serv => 'combo')->>'codigo' = 'indisponivel'
  and (teste.ag(7, 'cayna', '09:30', teste.tel(7), serv => 'combo')->>'ok')::boolean);
select teste.chk('Q4g nada foi gravado pelos pedidos recusados (só os 3 aceitos: 10:00, 11:20 e o combo das 09:30)', (select count(*) from public.agendamentos) = 3);
select teste.chk('Q4h outro dia não é afetado', (teste.ag(8, 'cayna', '15:00', teste.tel(8), dia => teste.dia('terca2'))->>'ok')::boolean);

-- Q5: horarios_ocupados (o que o site usa) mostra o bloqueio como ocupado, sem motivo
select teste.chk('Q5 horarios_ocupados devolve o bloqueio para cada profissional ativo, no horário local certo',
  (select count(*) from public.horarios_ocupados(teste.dia('terca')) where inicio = (teste.dia('terca') + time '12:00') at time zone public.fuso_barbearia()
     and fim = (teste.dia('terca') + time '19:00') at time zone public.fuso_barbearia()) = 2);
select teste.chk('Q5b o resultado continua sem motivo, nome ou telefone',
  pg_get_function_result('public.horarios_ocupados(date)'::regprocedure) = 'TABLE(barbeiro_id text, inicio timestamp with time zone, fim timestamp with time zone)');
select teste.chk('Q5c visitante consegue consultar (é o que o site faz)', (select teste.conta('anon', null, $q$(select 1 from public.horarios_ocupados(current_date)) x$q$)) >= 0);

-- Q6: bloqueio de um profissional só
delete from public.bloqueios; select teste.limpar();
insert into public.bloqueios (data, inicio, fim, barbeiro_id) values (teste.dia('terca'), '10:00', '12:00', 'cayna');
select teste.chk('Q6 profissional bloqueado é recusado; o outro atende no mesmo horário',
  teste.ag(1, 'cayna', '10:00', teste.tel(1))->>'codigo' = 'indisponivel' and (teste.ag(2, 'julio-cezar', '10:00', teste.tel(2))->>'ok')::boolean);
select teste.chk('Q6b "sem preferência" cai no profissional livre, e depois não há mais vaga (um ocupado, outro bloqueado)',
  (teste.ag(3, 'qualquer', '11:00', teste.tel(3))->>'ok')::boolean and (select barbeiro_id from public.agendamentos where nome = 'Cliente Teste' order by inicio desc limit 1) = 'julio-cezar'
  and teste.ag(4, 'qualquer', '11:00', teste.tel(4))->>'codigo' = 'indisponivel');
select teste.chk('Q6c horarios_ocupados mostra o bloqueio só para o profissional bloqueado',
  (select count(*) from public.horarios_ocupados(teste.dia('terca')) where barbeiro_id = 'cayna') = 1);

-- Q7: dia inteiro e período de vários dias
delete from public.bloqueios; select teste.limpar();
insert into public.bloqueios (data, data_fim, motivo) values (teste.dia('terca'), teste.dia('terca2'), 'Férias');
select teste.chk('Q7 dia inteiro: nenhum horário (manhã, tarde, fim do dia), nos dois extremos do período',
  teste.ag(1, 'julio-cezar', '09:00', teste.tel(1))->>'codigo' = 'indisponivel' and teste.ag(2, 'cayna', '18:00', teste.tel(2))->>'codigo' = 'indisponivel'
  and teste.ag(3, 'qualquer', '13:00', teste.tel(3), dia => teste.dia('terca2'))->>'codigo' = 'indisponivel');
select teste.chk('Q7b o dia seguinte ao período está livre', (teste.ag(4, 'julio-cezar', '10:00', teste.tel(4), dia => teste.dia('terca2') + 1)->>'ok')::boolean
  or teste.ag(4, 'julio-cezar', '10:00', teste.tel(4), dia => teste.dia('terca2') + 1)->>'codigo' = 'fechado');
select teste.chk('Q7c o dia anterior ao período está livre', (teste.ag(5, 'julio-cezar', '10:00', teste.tel(5), dia => teste.dia('terca') - 1)->>'ok')::boolean
  or teste.ag(5, 'julio-cezar', '10:00', teste.tel(5), dia => teste.dia('terca') - 1)->>'codigo' = 'fechado');
select teste.chk('Q7d dia todo vira ocupado de 00:00 a 23:59 (cabe no cálculo de minutos do site)',
  (select count(*) from public.horarios_ocupados(teste.dia('terca')) where inicio = (teste.dia('terca') + time '00:00') at time zone public.fuso_barbearia()
     and fim = (teste.dia('terca') + time '23:59') at time zone public.fuso_barbearia()) = 2);

-- Q8: bloquear não cancela o que já existia; apagar o bloqueio libera
delete from public.bloqueios; select teste.limpar();
select teste.ag(1, 'julio-cezar', '14:00', teste.tel(1));
insert into public.bloqueios (data, inicio, fim) values (teste.dia('terca'), '13:00', '19:00');
select teste.chk('Q8 criar o bloqueio não cancela agendamento que já existia', (select count(*) from public.agendamentos where status = 'pendente') = 1);
select teste.chk('Q8b com o bloqueio, o horário fica recusado', teste.ag(2, 'cayna', '15:00', teste.tel(2))->>'codigo' = 'indisponivel');
delete from public.bloqueios;
select teste.chk('Q8c apagando o bloqueio, o horário volta a ser aceito', (teste.ag(3, 'cayna', '15:00', teste.tel(3))->>'ok')::boolean);

-- Q9: profissional apagado leva os bloqueios dele; função interna fechada
do $$
begin
  insert into public.barbeiros (id, nome) values ('temp-bq', 'Temp');
  insert into public.bloqueios (data, barbeiro_id) values (current_date + 10, 'temp-bq');
  delete from public.barbeiros where id = 'temp-bq';
  perform teste.chk('Q9 apagar o profissional apaga os bloqueios dele (cascata)', not exists (select 1 from public.bloqueios where barbeiro_id = 'temp-bq'));
end $$;
select teste.chk('Q9b horario_bloqueado é interna: sem execute para visitante, usuário logado ou público; função com search_path fixo',
  not has_function_privilege('anon', 'public.horario_bloqueado(text, date, int, int)', 'execute')
  and not has_function_privilege('authenticated', 'public.horario_bloqueado(text, date, int, int)', 'execute')
  and not exists (select 1 from pg_proc p, unnest(p.proacl) a where p.proname = 'horario_bloqueado' and a::text like '=%')
  and (select prosecdef and exists (select 1 from unnest(proconfig) c where c like 'search_path=%') from pg_proc where proname = 'horario_bloqueado'));
delete from public.bloqueios; select teste.limpar();
\echo === FIM
