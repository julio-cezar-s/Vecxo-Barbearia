create schema extensions; create schema auth; create schema storage;
create extension btree_gist with schema extensions;
create extension pgcrypto with schema extensions;
create table auth.users(id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text);
alter table storage.objects enable row level security;
grant usage on schema auth, extensions to anon, authenticated;
