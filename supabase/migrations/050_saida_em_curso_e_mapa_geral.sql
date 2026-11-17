-- =====================================================================
-- 050: Saída em curso e mapa geral dos territórios
--   * saidas_campo.duracao_minutos: quanto dura a saída (padrão 120 min; de 15 a 480). Com ela o
--     app sabe se uma saída está em curso (de 15 min antes do horário até o fim).
--   * saida_em_curso(): saídas da congregação com território designado nesta semana que estão em
--     curso agora (horário de Brasília). Qualquer publicador com cadastro lê (só o que já é aberto
--     a todos: qual território foi designado a cada saída).
--   * territorios_leitura_limites(): o contorno de todos os territórios, para o mapa geral de
--     "Usar em campo" (só leitura, qualquer publicador com cadastro).
-- =====================================================================

alter table public.saidas_campo
  add column if not exists duracao_minutos smallint not null default 120;

alter table public.saidas_campo drop constraint if exists saidas_campo_duracao_check;
alter table public.saidas_campo add constraint saidas_campo_duracao_check
  check (duracao_minutos between 15 and 480);

create or replace function public.saida_em_curso()
returns table (saida_id bigint, semana date, territorio_id uuid, divisao_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if not public.pode_ver_territorios_leitura() then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select s.id, d.semana, d.territorio_id, d.divisao_id
  from public.territorio_designacoes d
  join public.saidas_campo s on s.id = d.saida_id
  where d.congregacao_id = c
    and d.semana = public.segunda_br()
    and now() between
          (((d.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo') - interval '15 minutes'
      and (((d.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo')
          + make_interval(mins => s.duracao_minutos)
  order by s.dia_semana, s.horario;
end;
$$;

revoke execute on function public.saida_em_curso() from public, anon;
grant execute on function public.saida_em_curso() to authenticated;

create or replace function public.territorios_leitura_limites()
returns table (id uuid, numero text, nome text, tipo text, limite jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if not public.pode_ver_territorios_leitura() then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select t.id, t.numero, t.nome, t.tipo, extensions.st_asgeojson(t.limite, 6)::jsonb
  from public.territorios t
  where t.congregacao_id = c
  order by length(t.numero), t.numero;
end;
$$;

revoke execute on function public.territorios_leitura_limites() from public, anon;
grant execute on function public.territorios_leitura_limites() to authenticated;
