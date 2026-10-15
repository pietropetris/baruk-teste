-- =====================================================================
-- Migração 012: abono de horas (LDC) dos pioneiros regulares.
--
-- Horas de abono (ex.: construção de Salões do Reino — LDC) não são horas de
-- campo: ficam registradas à parte e contam no total do pioneiro só até
-- completar 55 horas no mês (regra aplicada no app; ver lib/abono.ts).
-- O valor registrado é sempre preservado, mesmo a parte que passa do limite.
--
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

begin;

alter table public.relatorios
  add column if not exists horas_abono integer not null default 0
    constraint relatorios_horas_abono_check check (horas_abono between 0 and 744);

-- Só pioneiros regulares registram abono (auxiliares não).
alter table public.relatorios drop constraint if exists relatorios_abono_so_pioneiros;
alter table public.relatorios add constraint relatorios_abono_so_pioneiros
  check (tipo_servico = 'pioneiro_regular' or horas_abono = 0);

commit;
