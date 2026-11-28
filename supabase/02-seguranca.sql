-- ==========================================================
-- Vecxo Barbearia · 02 · Segurança (RLS), funções e fotos
-- Rode DEPOIS do 01. Cole no SQL Editor e clique em Run.
-- ==========================================================

-- Verifica se quem está logado é administrador
create or replace function public.eh_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.administradores where user_id = auth.uid());
$$;
revoke all on function public.eh_admin() from public;
grant execute on function public.eh_admin() to anon, authenticated;

-- Liga a segurança em todas as tabelas
alter table public.configuracao    enable row level security;
alter table public.contatos        enable row level security;
alter table public.horarios        enable row level security;
alter table public.categorias      enable row level security;
alter table public.servicos        enable row level security;
alter table public.barbeiros       enable row level security;
alter table public.administradores enable row level security;
alter table public.agendamentos    enable row level security;

-- Leitura pública (o site mostra estes dados a qualquer visitante)
create policy "leitura publica" on public.configuracao for select to anon, authenticated using (true);
create policy "leitura publica" on public.contatos     for select to anon, authenticated using (true);
create policy "leitura publica" on public.horarios     for select to anon, authenticated using (true);
create policy "leitura publica" on public.categorias   for select to anon, authenticated using (true);
create policy "leitura publica" on public.servicos     for select to anon using (ativo);
create policy "leitura publica" on public.barbeiros    for select to anon using (ativo);

-- Administradores: leem tudo (inclusive itens desativados) e escrevem
create policy "admin le" on public.servicos  for select to authenticated using (public.eh_admin());
create policy "admin le" on public.barbeiros for select to authenticated using (public.eh_admin());

create policy "admin escreve" on public.configuracao for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy "admin escreve" on public.contatos     for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy "admin escreve" on public.horarios     for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy "admin escreve" on public.categorias   for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy "admin escreve" on public.servicos     for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy "admin escreve" on public.barbeiros    for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- Agendamentos: visitantes NÃO acessam a tabela (só pela função criar_agendamento).
-- Só administradores veem e gerenciam.
create policy "admin gerencia" on public.agendamentos for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- Lista de administradores: cada um só enxerga a si mesmo; ninguém escreve pelo site
create policy "ver a si mesmo" on public.administradores for select to authenticated using (user_id = auth.uid());

-- Permissões de acesso (o RLS acima é quem filtra de fato)
grant usage on schema public to anon, authenticated;
grant select on public.configuracao, public.contatos, public.horarios, public.categorias, public.servicos, public.barbeiros to anon, authenticated;
grant insert, update, delete on public.configuracao, public.contatos, public.horarios, public.categorias, public.servicos, public.barbeiros to authenticated;
grant select, insert, update, delete on public.agendamentos to authenticated;
grant select on public.administradores to authenticated;

-- ----------------------------------------------------------
-- Horários já ocupados de um dia (não expõe nome nem telefone)
-- ----------------------------------------------------------
create or replace function public.horarios_ocupados(p_data date)
returns table (barbeiro_id text, inicio timestamptz, fim timestamptz)
language sql stable security definer set search_path = public
as $$
  select a.barbeiro_id, a.inicio, a.fim
  from public.agendamentos a, public.configuracao c
  where c.id = 1
    and a.status in ('pendente', 'confirmado')
    and (a.inicio at time zone c.fuso_horario)::date = p_data;
$$;
revoke all on function public.horarios_ocupados(date) from public;
grant execute on function public.horarios_ocupados(date) to anon, authenticated;

-- ----------------------------------------------------------
-- Cria um agendamento com todas as validações no servidor.
-- p_barbeiro nulo ou 'qualquer' = primeiro barbeiro livre.
-- ----------------------------------------------------------
create or replace function public.criar_agendamento(
  p_servico  text,
  p_barbeiro text,
  p_data     date,
  p_hora     time,
  p_nome     text,
  p_telefone text
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_serv     public.servicos%rowtype;
  v_h        public.horarios%rowtype;
  v_fuso     text;
  v_inicio   timestamptz;
  v_fim      timestamptz;
  v_min      int;
  v_barbeiro text;
  v_tel      text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_nome     text := btrim(coalesce(p_nome, ''));
  v_id       uuid;
begin
  if char_length(v_nome) < 2 or char_length(v_nome) > 80 then
    raise exception 'Informe seu nome.';
  end if;
  if v_tel !~ '^[0-9]{10,13}$' then
    raise exception 'Informe um telefone com DDD.';
  end if;

  select * into v_serv from public.servicos where id = p_servico and ativo;
  if not found then raise exception 'Serviço inválido.'; end if;

  select fuso_horario into v_fuso from public.configuracao where id = 1;
  v_inicio := (p_data + p_hora) at time zone v_fuso;
  v_fim    := v_inicio + make_interval(mins => v_serv.duracao_min);

  if v_inicio <= now() then raise exception 'Esse horário já passou.'; end if;
  if p_data > (now() at time zone v_fuso)::date + 60 then
    raise exception 'Agendamos até 60 dias à frente.';
  end if;

  select * into v_h from public.horarios where dia_semana = extract(dow from p_data)::int;
  if not found or v_h.abre is null then
    raise exception 'A barbearia fecha neste dia.';
  end if;
  v_min := (extract(hour from p_hora) * 60 + extract(minute from p_hora))::int;
  if v_min < v_h.abre * 60 or v_min + v_serv.duracao_min > v_h.fecha * 60 then
    raise exception 'Horário fora do expediente.';
  end if;

  if p_barbeiro is null or p_barbeiro = 'qualquer' then
    select b.id into v_barbeiro
    from public.barbeiros b
    where b.ativo
      and not exists (
        select 1 from public.agendamentos a
        where a.barbeiro_id = b.id
          and a.status in ('pendente', 'confirmado')
          and tstzrange(a.inicio, a.fim) && tstzrange(v_inicio, v_fim)
      )
    order by b.ordem, b.nome
    limit 1;
    if v_barbeiro is null then raise exception 'Horário indisponível. Escolha outro.'; end if;
  else
    select id into v_barbeiro from public.barbeiros where id = p_barbeiro and ativo;
    if v_barbeiro is null then raise exception 'Profissional inválido.'; end if;
  end if;

  begin
    insert into public.agendamentos (servico_id, barbeiro_id, inicio, fim, nome, telefone)
    values (v_serv.id, v_barbeiro, v_inicio, v_fim, v_nome, v_tel)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'Horário indisponível. Escolha outro.';
  end;

  return v_id;
end;
$$;
revoke all on function public.criar_agendamento(text, text, date, time, text, text) from public;
grant execute on function public.criar_agendamento(text, text, date, time, text, text) to anon, authenticated;

-- ----------------------------------------------------------
-- Fotos (barbeiros e logo): todos veem, só administradores enviam
-- ----------------------------------------------------------
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true)
on conflict (id) do nothing;

create policy "fotos: admin envia"  on storage.objects for insert to authenticated with check (bucket_id = 'fotos' and public.eh_admin());
create policy "fotos: admin altera" on storage.objects for update to authenticated using (bucket_id = 'fotos' and public.eh_admin());
create policy "fotos: admin apaga"  on storage.objects for delete to authenticated using (bucket_id = 'fotos' and public.eh_admin());
