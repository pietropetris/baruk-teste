-- =====================================================================
-- Schema do App Congregação (estado atual, equivalente às migrações 002–006)
-- Para um banco NOVO: execute este arquivo no Supabase Dashboard → SQL Editor.
-- Para um banco existente: rode apenas as migrações que ainda faltam.
-- =====================================================================

-- Grupos de campo -----------------------------------------------------
create table if not exists public.grupos (
  id         bigint generated always as identity primary key,
  nome       text not null unique,
  created_at timestamptz not null default now()
);

-- Perfis (1:1 com auth.users) ----------------------------------------
-- designacao: publicador / servo ministerial / ancião (fixo por pessoa)
-- pioneiro_regular: condição permanente, definida pelo secretário
-- funcoes: privilégios administrativos no app (hoje só 'secretario')
create table if not exists public.perfis (
  id               uuid primary key references auth.users (id) on delete cascade,
  nome             text not null,
  designacao       text not null default 'publicador'
                   constraint perfis_designacao_check
                   check (designacao in ('publicador', 'servo_ministerial', 'anciao')),
  pioneiro_regular boolean not null default false,
  funcoes          text[] not null default '{}'
                   constraint perfis_funcoes_check
                   check (funcoes <@ array['secretario']::text[]),
  grupo_id         bigint references public.grupos (id) on delete set null,
  ativo            boolean not null default true,
  created_at       timestamptz not null default now()
);

-- Superintendente do grupo (depende de perfis, por isso vem depois).
alter table public.grupos
  add column if not exists superintendente_id uuid
    references public.perfis (id) on delete set null;

-- Relatórios mensais --------------------------------------------------
-- "mes" é sempre o primeiro dia do mês (ex.: 2026-10-01).
-- tipo_servico guarda a condição no mês: só pioneiros relatam horas;
-- os demais gravam horas = 0 e marcam participação.
create table if not exists public.relatorios (
  id                    bigint generated always as identity primary key,
  publicador_id         uuid not null references public.perfis (id) on delete cascade,
  mes                   date not null check (extract(day from mes) = 1),
  tipo_servico          text not null default 'publicador'
                        constraint relatorios_tipo_servico_check
                        check (tipo_servico in ('publicador', 'pioneiro_auxiliar', 'pioneiro_regular')),
  horas                 integer not null default 0 check (horas between 0 and 744),
  estudos               integer not null default 0 check (estudos between 0 and 999),
  participou_ministerio boolean not null default false,
  observacoes           text,
  enviado_em            timestamptz not null default now(),
  unique (publicador_id, mes),
  constraint relatorios_horas_so_pioneiros check (tipo_servico <> 'publicador' or horas = 0)
);

create index if not exists relatorios_mes_idx on public.relatorios (mes);

-- Funções auxiliares (usadas pelas policies) ----------------------------
-- SECURITY DEFINER evita recursão infinita nas policies de "perfis".
create or replace function public.tem_funcao(funcao text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfis
    where id = (select auth.uid()) and ativo and funcao = any (funcoes)
  );
$$;

create or replace function public.is_secretario()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.tem_funcao('secretario');
$$;

-- O usuário atual é superintendente do grupo deste publicador?
create or replace function public.supervisiona(publicador uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.perfis p
    join public.grupos g on g.id = p.grupo_id
    where p.id = publicador and g.superintendente_id = (select auth.uid())
  );
$$;

-- Meses que o próprio publicador pode enviar/editar: o atual e o anterior
-- (horário de Brasília).
create or replace function public.mes_aberto(mes date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select mes between
    (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month')::date
    and date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
$$;

-- Triggers --------------------------------------------------------------
-- Cria o perfil automaticamente quando um usuário se cadastra.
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

-- Pioneiro regular é definido pelo perfil, nunca pelo formulário.
create or replace function public.validar_tipo_servico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  regular boolean;
begin
  select p.pioneiro_regular into regular
  from public.perfis p where p.id = new.publicador_id;

  if tg_op = 'INSERT' and coalesce(regular, false) then
    new.tipo_servico := 'pioneiro_regular';
  elsif new.tipo_servico = 'pioneiro_regular'
    and not coalesce(regular, false)
    and (tg_op = 'INSERT' or old.tipo_servico <> 'pioneiro_regular') then
    raise exception 'Este publicador não é pioneiro regular.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists relatorios_validar_tipo_servico on public.relatorios;
create trigger relatorios_validar_tipo_servico
  before insert or update on public.relatorios
  for each row execute function public.validar_tipo_servico();

-- A congregação nunca fica sem secretário ativo (evita perder o acesso).
create or replace function public.proteger_ultimo_secretario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if 'secretario' = any (old.funcoes)
    and not (tg_op = 'UPDATE' and 'secretario' = any (new.funcoes) and new.ativo)
    and not exists (
      select 1 from public.perfis
      where id <> old.id and ativo and 'secretario' = any (funcoes)
    ) then
    raise exception 'A congregação precisa de pelo menos um secretário ativo.';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists perfis_proteger_ultimo_secretario on public.perfis;
create trigger perfis_proteger_ultimo_secretario
  before update or delete on public.perfis
  for each row execute function public.proteger_ultimo_secretario();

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

-- perfis: cada um lê o seu; superintendente lê o próprio grupo;
-- secretário lê e altera todos. (Publicadores não alteram o próprio perfil.)
drop policy if exists "perfis_select" on public.perfis;
create policy "perfis_select" on public.perfis
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_secretario())
    or public.supervisiona(id)
  );

drop policy if exists "perfis_update_secretario" on public.perfis;
create policy "perfis_update_secretario" on public.perfis
  for update to authenticated
  using ((select public.is_secretario()))
  with check ((select public.is_secretario()));

-- relatorios: o publicador envia/edita os seus no mês atual ou anterior;
-- superintendente lê os do grupo; secretário lê, lança, corrige e exclui.
drop policy if exists "relatorios_select" on public.relatorios;
create policy "relatorios_select" on public.relatorios
  for select to authenticated
  using (
    publicador_id = (select auth.uid())
    or (select public.is_secretario())
    or public.supervisiona(publicador_id)
  );

drop policy if exists "relatorios_insert" on public.relatorios;
create policy "relatorios_insert" on public.relatorios
  for insert to authenticated
  with check (
    (publicador_id = (select auth.uid()) and public.mes_aberto(mes))
    or (select public.is_secretario())
  );

drop policy if exists "relatorios_update" on public.relatorios;
create policy "relatorios_update" on public.relatorios
  for update to authenticated
  using (
    (publicador_id = (select auth.uid()) and public.mes_aberto(mes))
    or (select public.is_secretario())
  )
  with check (
    (publicador_id = (select auth.uid()) and public.mes_aberto(mes))
    or (select public.is_secretario())
  );

drop policy if exists "relatorios_delete" on public.relatorios;
create policy "relatorios_delete" on public.relatorios
  for delete to authenticated
  using ((select public.is_secretario()));

-- =====================================================================
-- Dados de exemplo (opcional)
-- =====================================================================
-- insert into public.grupos (nome) values ('Grupo 1'), ('Grupo 2'), ('Grupo 3');
--
-- Depois de criar os usuários em Authentication → Users:
-- update public.perfis set grupo_id = 1 where nome = 'Fulano';
-- update public.perfis set designacao = 'anciao', funcoes = array['secretario']
--   where id = '<uuid-do-secretario>';
-- update public.grupos set superintendente_id = '<uuid-do-irmao>' where nome = 'Grupo 1';
-- update public.perfis set pioneiro_regular = true where nome = 'Beltrano';
