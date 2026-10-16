-- =====================================================================
-- Migração 011: tipo de serviço livre para o secretário.
--
-- Antes, ao criar um relatório de quem HOJE é pioneiro regular, o banco
-- forçava tipo_servico = 'pioneiro_regular' — o que impedia o secretário de
-- lançar o histórico de quem foi publicador ou PA antes de virar PR.
--
-- Agora:
--   • o banco não força mais o tipo (o app do publicador já o define pelo
--     cadastro);
--   • 'pioneiro_regular' continua exigindo que a pessoa seja PR — exceto
--     quando quem grava é o secretário da congregação (ex.: histórico de quem
--     foi PR em outra congregação), ou quando o relatório já era PR.
--
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

create or replace function public.preparar_relatorio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  regular boolean;
  congregacao integer;
begin
  select p.pioneiro_regular, p.congregacao_id into regular, congregacao
  from public.pessoas p where p.id = new.publicador_id;

  if tg_op = 'INSERT' then
    new.congregacao_id := congregacao;
  else
    new.congregacao_id := old.congregacao_id;
  end if;

  if new.tipo_servico = 'pioneiro_regular'
    and not coalesce(regular, false)
    and not (tg_op = 'UPDATE' and old.tipo_servico = 'pioneiro_regular')
    and not public.secretario_da(new.congregacao_id) then
    raise exception 'Este publicador não é pioneiro regular.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
