-- ==========================================================
-- Vecxo Barbearia · 15 · Cada profissional troca a própria foto (login próprio)
-- Cole no SQL Editor do Supabase e clique em Run. Pode rodar mais de uma vez.
-- Não mexe em dados existentes: cria uma tabela, um "balde" de fotos e duas funções.
--
-- Como funciona:
--   * A foto fica no Supabase Storage (bucket "fotos-profissionais"), FORA do banco: não pesa no limite do banco.
--   * Um arquivo só por profissional ("<id-do-barbeiro>.jpg"), sempre sobrescrito: o espaço usado nunca cresce.
--   * O bucket só aceita JPEG de até 300 KB (o painel já reduz a foto antes de enviar).
--   * Cada login de profissional só consegue escrever o arquivo do SEU barbeiro; administradores, qualquer um.
--   * A função definir_minha_foto grava o endereço da foto em barbeiros.foto_url (o profissional não tem
--     permissão de escrita direta na tabela barbeiros: só essa função, que só mexe nesse campo).
-- ==========================================================

-- ----------------------------------------------------------
-- 1. Quem é quem: login -> barbeiro (um login por barbeiro)
-- ----------------------------------------------------------
create table if not exists public.profissionais_usuarios (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  barbeiro_id text not null unique references public.barbeiros (id) on delete cascade,
  criado_em   timestamptz not null default now()
);
alter table public.profissionais_usuarios enable row level security;

drop policy if exists "profissional ve o proprio vinculo" on public.profissionais_usuarios;
create policy "profissional ve o proprio vinculo" on public.profissionais_usuarios
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "admin gerencia vinculos" on public.profissionais_usuarios;
create policy "admin gerencia vinculos" on public.profissionais_usuarios
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

revoke all on public.profissionais_usuarios from anon, authenticated;
grant select, insert, update, delete on public.profissionais_usuarios to authenticated;  -- as políticas acima limitam
grant select, insert, update, delete on public.profissionais_usuarios to service_role;

-- qual barbeiro é o usuário logado (nulo se não for profissional)
create or replace function public.meu_barbeiro()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.barbeiro_id from public.profissionais_usuarios p where p.user_id = (select auth.uid())
$$;
revoke all on function public.meu_barbeiro() from public, anon;
grant execute on function public.meu_barbeiro() to authenticated;

-- ----------------------------------------------------------
-- 2. O bucket: público para leitura, só JPEG, até 300 KB
-- ----------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-profissionais', 'fotos-profissionais', true, 307200, array['image/jpeg'])
on conflict (id) do update
  set public = true, file_size_limit = 307200, allowed_mime_types = array['image/jpeg'];

-- Escrever: profissional só no arquivo do próprio barbeiro; administrador em qualquer "<id>.jpg".
-- (O SELECT é necessário para o envio com "substituir"; o bucket é público, então ver a foto não depende dele.)
drop policy if exists "fotos-profissionais: ver" on storage.objects;
create policy "fotos-profissionais: ver" on storage.objects for select to authenticated
  using (bucket_id = 'fotos-profissionais'
         and (public.eh_admin() or name = (select public.meu_barbeiro()) || '.jpg'));

drop policy if exists "fotos-profissionais: enviar" on storage.objects;
create policy "fotos-profissionais: enviar" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-profissionais'
              and ((public.eh_admin() and name ~ '^[a-z0-9-]+\.jpg$')
                   or name = (select public.meu_barbeiro()) || '.jpg'));

drop policy if exists "fotos-profissionais: substituir" on storage.objects;
create policy "fotos-profissionais: substituir" on storage.objects for update to authenticated
  using (bucket_id = 'fotos-profissionais'
         and ((public.eh_admin() and name ~ '^[a-z0-9-]+\.jpg$')
              or name = (select public.meu_barbeiro()) || '.jpg'))
  with check (bucket_id = 'fotos-profissionais'
              and ((public.eh_admin() and name ~ '^[a-z0-9-]+\.jpg$')
                   or name = (select public.meu_barbeiro()) || '.jpg'));

drop policy if exists "fotos-profissionais: apagar" on storage.objects;
create policy "fotos-profissionais: apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-profissionais'
         and ((public.eh_admin() and name ~ '^[a-z0-9-]+\.jpg$')
              or name = (select public.meu_barbeiro()) || '.jpg'));

-- ----------------------------------------------------------
-- 3. Gravar o endereço da foto no barbeiro (só esse campo)
-- ----------------------------------------------------------
create or replace function public.definir_minha_foto(p_barbeiro text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meu   text := public.meu_barbeiro();
  v_admin boolean := public.eh_admin();
  v_id    text;
  v_quando timestamptz;
  v_url   text;
begin
  if auth.uid() is null or (not v_admin and v_meu is null) then
    raise exception 'Sem permissão para trocar a foto.' using errcode = '42501';
  end if;
  -- administrador pode indicar qual barbeiro; profissional só mexe no próprio
  v_id := coalesce(p_barbeiro, v_meu);
  if v_id is null then
    raise exception 'Informe de qual profissional é a foto.' using errcode = '22023';
  end if;
  if not v_admin and v_id is distinct from v_meu then
    raise exception 'Sem permissão para trocar a foto de outro profissional.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.barbeiros where id = v_id) then
    raise exception 'Profissional não encontrado.' using errcode = '22023';
  end if;

  select o.updated_at into v_quando from storage.objects o
   where o.bucket_id = 'fotos-profissionais' and o.name = v_id || '.jpg';
  if not found then
    raise exception 'Envie a foto primeiro.' using errcode = '22023';
  end if;

  -- o "?v=" muda a cada troca, para o navegador e a rede de entrega buscarem a foto nova
  v_url := 'https://ekirbhaxxeazroelljdr.supabase.co/storage/v1/object/public/fotos-profissionais/' || v_id || '.jpg?v='
           || floor(extract(epoch from coalesce(v_quando, now())))::bigint;
  update public.barbeiros set foto_url = v_url where id = v_id;
  return v_url;
end;
$$;
revoke all on function public.definir_minha_foto(text) from public, anon;
grant execute on function public.definir_minha_foto(text) to authenticated;

-- ----------------------------------------------------------
-- 4. O profissional logado lê a própria ficha (nome e foto) para o painel mostrar "Minha foto"
--    (os demais barbeiros continuam invisíveis para ele; escrita continua só pela função acima)
-- ----------------------------------------------------------
drop policy if exists "profissional le o proprio barbeiro" on public.barbeiros;
create policy "profissional le o proprio barbeiro" on public.barbeiros
  for select to authenticated using (id = (select public.meu_barbeiro()));
