-- =====================================================================
-- Migração 004: alinha as tabelas existentes com o que o app espera.
-- Motivo: a consulta do app falhou com
--   "column perfis.grupo_id does not exist" (42703)
-- Tudo aqui é idempotente: só cria o que estiver faltando.
-- Execute no Supabase Dashboard → SQL Editor.
--
-- ANTES de rodar, confira as colunas atuais (se já existir uma coluna de
-- grupo com outro nome, ex. "grupo" ou "grupo_campo_id", me avise em vez
-- de criar uma duplicada):
--
-- select table_name, column_name, data_type
-- from information_schema.columns
-- where table_schema = 'public' and table_name in ('perfis', 'grupos', 'relatorios')
-- order by table_name, ordinal_position;
-- =====================================================================

-- Helper usado pelas policies (recria caso não exista)
create or replace function public.is_secretario()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfis
    where id = (select auth.uid()) and papel = 'secretario'
  );
$$;

-- Grupos de campo
create table if not exists public.grupos (
  id         bigint generated always as identity primary key,
  nome       text not null unique,
  created_at timestamptz not null default now()
);

alter table public.grupos enable row level security;

drop policy if exists "grupos_select" on public.grupos;
create policy "grupos_select" on public.grupos
  for select to authenticated using (true);

drop policy if exists "grupos_write" on public.grupos;
create policy "grupos_write" on public.grupos
  for all to authenticated
  using ((select public.is_secretario()))
  with check ((select public.is_secretario()));

-- Colunas que o app lê em perfis
alter table public.perfis
  add column if not exists grupo_id bigint references public.grupos (id) on delete set null;

alter table public.perfis
  add column if not exists ativo boolean not null default true;
