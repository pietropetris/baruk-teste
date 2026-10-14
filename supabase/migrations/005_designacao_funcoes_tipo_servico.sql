-- =====================================================================
-- Migração 005: separa designação, pioneiro regular e funções;
-- grava o tipo de serviço em cada relatório; RLS por função e por grupo.
-- Execute no Supabase Dashboard → SQL Editor.
--
-- ATENÇÃO: remove a coluna perfis.papel (o banco só tem dados de teste).
-- Os valores atuais são convertidos para o novo modelo antes da remoção.
-- =====================================================================

begin;

-- 0. Objetos legados criados fora das migrações --------------------------
-- "Ver perfis" consultava a própria tabela perfis dentro da policy (risco de
-- recursão infinita) e dependia da coluna papel. É substituída por perfis_select.
drop policy if exists "Ver perfis" on public.perfis;

-- Tabela antiga, vazia e sem uso pelo app (o app usa public.relatorios).
-- Suas policies dependiam de perfis.papel.
drop table if exists public.relatorios_campo;

-- 1. Perfis -----------------------------------------------------------
-- designacao: publicador / servo ministerial / ancião (fixo por pessoa)
-- pioneiro_regular: condição permanente, definida pelo secretário
-- funcoes: privilégios administrativos no app (hoje só 'secretario')
alter table public.perfis
  add column if not exists designacao text not null default 'publicador'
    constraint perfis_designacao_check
    check (designacao in ('publicador', 'servo_ministerial', 'anciao')),
  add column if not exists pioneiro_regular boolean not null default false,
  add column if not exists funcoes text[] not null default '{}'
    constraint perfis_funcoes_check
    check (funcoes <@ array['secretario']::text[]);

update public.perfis set
  designacao = case papel
    when 'anciao' then 'anciao'
    when 'secretario' then 'anciao'
    when 'servo_ministerial' then 'servo_ministerial'
    else 'publicador'
  end,
  pioneiro_regular = (papel = 'pioneiro_regular'),
  funcoes = case when papel = 'secretario' then array['secretario'] else '{}' end;

-- 2. Grupos: superintendente --------------------------------------------
alter table public.grupos
  add column if not exists superintendente_id uuid
    references public.perfis (id) on delete set null;

-- 3. Relatórios: tipo de serviço no mês ---------------------------------
-- Gravado em cada relatório para que o histórico não mude quando a pessoa
-- deixar (ou passar a ser) pioneira.
alter table public.relatorios
  add column if not exists tipo_servico text not null default 'publicador'
    constraint relatorios_tipo_servico_check
    check (tipo_servico in ('publicador', 'pioneiro_auxiliar', 'pioneiro_regular'));

update public.relatorios r set tipo_servico = case p.papel
    when 'pioneiro_regular' then 'pioneiro_regular'
    when 'pioneiro_auxiliar' then 'pioneiro_auxiliar'
    else 'publicador'
  end
from public.perfis p
where p.id = r.publicador_id;

-- Só pioneiros relatam horas.
update public.relatorios set horas = 0 where tipo_servico = 'publicador';
alter table public.relatorios drop constraint if exists relatorios_horas_so_pioneiros;
alter table public.relatorios add constraint relatorios_horas_so_pioneiros
  check (tipo_servico <> 'publicador' or horas = 0);

alter table public.perfis drop column if exists papel;

-- 4. Funções auxiliares (usadas pelas policies) -------------------------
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

-- 5. Triggers -----------------------------------------------------------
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

-- 6. Policies -----------------------------------------------------------
-- perfis: cada um lê o seu; superintendente lê o próprio grupo;
-- secretário lê e altera todos.
drop policy if exists "Permitir leitura do próprio perfil" on public.perfis;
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

commit;

-- ---------------------------------------------------------------------
-- Depois de rodar, defina os superintendentes (exemplo):
--
-- update public.grupos set superintendente_id = '<uuid-do-irmao>' where nome = 'Grupo 1';
-- update public.perfis set pioneiro_regular = true where nome = 'Fulano';
-- ---------------------------------------------------------------------
