-- =====================================================================
-- Migração 002: novos papéis e campo "participou_ministerio"
-- Execute no Supabase Dashboard → SQL Editor (para quem já rodou o schema.sql).
-- =====================================================================

-- Novos papéis
alter table public.perfis drop constraint if exists perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check
  check (papel in (
    'publicador',
    'servo_ministerial',
    'anciao',
    'pioneiro_auxiliar',
    'pioneiro_regular',
    'secretario'
  ));

-- Participação no ministério
alter table public.relatorios
  add column if not exists participou_ministerio boolean not null default false;

-- Relatórios antigos com horas contam como participação
update public.relatorios set participou_ministerio = true where horas > 0;
