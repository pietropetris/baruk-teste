-- =====================================================================
-- Schema do App Congregação
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

-- Grupos de campo -----------------------------------------------------
create table if not exists public.grupos (
  id         bigint generated always as identity primary key,
  nome       text not null unique,
  created_at timestamptz not null default now()
);

-- Perfis (1:1 com auth.users) ----------------------------------------
create table if not exists public.perfis (
  id         uuid primary key references auth.users (id) on delete cascade,
  nome       text not null,
  papel      text not null default 'publicador'
             constraint perfis_papel_check
             check (papel in (
               'publicador', 'servo_ministerial', 'anciao',
               'pioneiro_auxiliar', 'pioneiro_regular', 'secretario'
             )),
  grupo_id   bigint references public.grupos (id) on delete set null,
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);

-- Relatórios mensais --------------------------------------------------
-- "mes" é sempre o primeiro dia do mês (ex.: 2026-10-01).
-- Só pioneiros relatam horas; os demais gravam horas = 0 e marcam participação.
create table if not exists public.relatorios (
  id             bigint generated always as identity primary key,
  publicador_id  uuid not null references public.perfis (id) on delete cascade,
  mes            date not null check (extract(day from mes) = 1),
  horas          integer not null default 0 check (horas between 0 and 744),
  estudos        integer not null default 0 check (estudos between 0 and 999),
  participou_ministerio boolean not null default false,
  observacoes    text,
  enviado_em     timestamptz not null default now(),
  unique (publicador_id, mes)
);

create index if not exists relatorios_mes_idx on public.relatorios (mes);

-- Helper: o usuário atual é secretário? --------------------------------
-- SECURITY DEFINER evita recursão infinita nas policies de "perfis".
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

-- Cria o perfil automaticamente quando um usuário se cadastra ---------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfis (id, nome)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', new.email));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Row Level Security --------------------------------------------------
alter table public.grupos     enable row level security;
alter table public.perfis     enable row level security;
alter table public.relatorios enable row level security;

-- grupos: qualquer usuário logado lê; só o secretário altera.
drop policy if exists "grupos_select" on public.grupos;
create policy "grupos_select" on public.grupos
  for select to authenticated using (true);

drop policy if exists "grupos_write" on public.grupos;
create policy "grupos_write" on public.grupos
  for all to authenticated
  using ((select public.is_secretario()))
  with check ((select public.is_secretario()));

-- perfis: cada um lê o seu; secretário lê e altera todos.
drop policy if exists "Permitir leitura do próprio perfil" on public.perfis;
create policy "Permitir leitura do próprio perfil" on public.perfis
  for select to authenticated
  using ((select auth.uid()) = id);

-- (Publicadores não podem alterar o próprio papel.)
drop policy if exists "perfis_select" on public.perfis;
create policy "perfis_select" on public.perfis
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_secretario()));

drop policy if exists "perfis_update_secretario" on public.perfis;
create policy "perfis_update_secretario" on public.perfis
  for update to authenticated
  using ((select public.is_secretario()))
  with check ((select public.is_secretario()));

-- relatorios: cada publicador lê/insere/edita os seus; secretário lê todos.
drop policy if exists "relatorios_select" on public.relatorios;
create policy "relatorios_select" on public.relatorios
  for select to authenticated
  using (publicador_id = (select auth.uid()) or (select public.is_secretario()));

drop policy if exists "relatorios_insert" on public.relatorios;
create policy "relatorios_insert" on public.relatorios
  for insert to authenticated
  with check (publicador_id = (select auth.uid()));

drop policy if exists "relatorios_update" on public.relatorios;
create policy "relatorios_update" on public.relatorios
  for update to authenticated
  using (publicador_id = (select auth.uid()))
  with check (publicador_id = (select auth.uid()));

-- =====================================================================
-- Dados de exemplo (opcional)
-- =====================================================================
-- insert into public.grupos (nome) values ('Grupo 1'), ('Grupo 2'), ('Grupo 3');
--
-- Depois de criar os usuários em Authentication → Users:
-- update public.perfis set grupo_id = 1 where nome = 'Fulano';
-- update public.perfis set papel = 'secretario' where id = '<uuid-do-secretario>';
