-- =====================================================================
-- Migração 013: campos do Registro de Publicador (S-21).
--
-- • pessoas: sexo, esperança (outras ovelhas / ungido), data de nascimento,
--   data de batismo, pioneiro especial e missionário em campo.
--   Editados só pelo secretário (como o resto do cadastro); a leitura segue
--   as policies de pessoas (comissão de serviço, SG do grupo e a própria pessoa).
-- • Pioneiro regular, pioneiro especial e missionário em campo são
--   excludentes (no máximo um).
-- • relatorios.tipo_servico ganha 'pioneiro_especial' e 'missionario_campo'
--   (relatam horas, como os pioneiros).
--
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

begin;

-- 1. Pessoas ------------------------------------------------------------
alter table public.pessoas
  add column if not exists sexo text
    constraint pessoas_sexo_check check (sexo in ('masculino', 'feminino')),
  add column if not exists esperanca text not null default 'outras_ovelhas'
    constraint pessoas_esperanca_check check (esperanca in ('outras_ovelhas', 'ungido')),
  add column if not exists data_nascimento date,
  add column if not exists data_batismo date,
  add column if not exists pioneiro_especial boolean not null default false,
  add column if not exists missionario_campo boolean not null default false;

alter table public.pessoas drop constraint if exists pessoas_um_servico_integral_check;
alter table public.pessoas add constraint pessoas_um_servico_integral_check
  check (pioneiro_regular::int + pioneiro_especial::int + missionario_campo::int <= 1);

-- Ancião e servo ministerial são irmãos.
alter table public.pessoas drop constraint if exists pessoas_designacao_sexo_check;
alter table public.pessoas add constraint pessoas_designacao_sexo_check
  check (designacao = 'publicador' or sexo is distinct from 'feminino');

-- 2. Relatórios: novos tipos de serviço no mês -------------------------
alter table public.relatorios drop constraint if exists relatorios_tipo_servico_check;
alter table public.relatorios add constraint relatorios_tipo_servico_check
  check (tipo_servico in (
    'publicador', 'pioneiro_auxiliar', 'pioneiro_regular',
    'pioneiro_especial', 'missionario_campo'
  ));

-- 3. Tipos permanentes exigem o cadastro (ou o secretário) ---------------
-- Pioneiro regular, especial e missionário em campo: só quem tem essa
-- condição no cadastro relata assim; o secretário pode registrar qualquer
-- mês (histórico de outra congregação); um relatório que já era do tipo
-- pode continuar.
create or replace function public.preparar_relatorio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
  permitido boolean;
begin
  select pioneiro_regular, pioneiro_especial, missionario_campo, congregacao_id
  into p
  from public.pessoas where id = new.publicador_id;

  if tg_op = 'INSERT' then
    new.congregacao_id := p.congregacao_id;
  else
    new.congregacao_id := old.congregacao_id;
  end if;

  if new.tipo_servico in ('pioneiro_regular', 'pioneiro_especial', 'missionario_campo') then
    permitido := case new.tipo_servico
      when 'pioneiro_regular' then coalesce(p.pioneiro_regular, false)
      when 'pioneiro_especial' then coalesce(p.pioneiro_especial, false)
      else coalesce(p.missionario_campo, false)
    end;

    if not permitido
      and not (tg_op = 'UPDATE' and old.tipo_servico = new.tipo_servico)
      and not public.secretario_da(new.congregacao_id) then
      raise exception 'Este publicador não tem essa condição de serviço no cadastro.'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

commit;
