-- =====================================================================
-- 054: Saídas de campo avulsas e anulação de saídas por evento
--   * saidas_campo.data: saída avulsa (feriado, visita do superintendente, outra ocasião).
--     Só existe na semana da data; o dia da semana vem da data (e não alterna local).
--     saidas_campo.descricao: o motivo ("Feriado", "Saída com o superintendente"…).
--   * semanas_reuniao.assembleia_data: o dia da assembleia (dentro da semana do evento).
--   * saida_vale_na_semana(saida, semana): a regra única de quais saídas valem numa semana:
--       - avulsa: só na semana da data;
--       - visita do superintendente: as saídas normais da semana são anuladas (valem as avulsas);
--       - congresso: sexta, sábado e domingo são anulados (todas as saídas);
--       - assembleia: as saídas do dia da assembleia são anuladas.
--     É usada por sou_dirigente, designar_territorios_semana e saida_em_curso.
--   * definir_assembleia_data(): grava o dia da assembleia (quem edita as reuniões).
-- =====================================================================

alter table public.saidas_campo
  add column if not exists data date,
  add column if not exists descricao text;

alter table public.saidas_campo drop constraint if exists saidas_campo_descricao_check;
alter table public.saidas_campo add constraint saidas_campo_descricao_check
  check (descricao is null or char_length(descricao) <= 80);

alter table public.saidas_campo drop constraint if exists saidas_campo_data_check;
alter table public.saidas_campo add constraint saidas_campo_data_check
  check (data is null or (extract(isodow from data) = dia_semana and local <> 'alternado'));

create index if not exists saidas_campo_data_idx on public.saidas_campo (congregacao_id, data) where data is not null;

alter table public.semanas_reuniao
  add column if not exists assembleia_data date;

alter table public.semanas_reuniao drop constraint if exists semanas_reuniao_assembleia_data_check;
alter table public.semanas_reuniao add constraint semanas_reuniao_assembleia_data_check
  check (assembleia_data is null or (assembleia_data between semana and semana + 6));

-- A data da assembleia só vale com o evento "assembleia".
create or replace function public.limpar_data_assembleia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.evento <> 'assembleia' then
    new.assembleia_data := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.limpar_data_assembleia() from public, anon, authenticated;

drop trigger if exists semanas_reuniao_data_assembleia on public.semanas_reuniao;
create trigger semanas_reuniao_data_assembleia
  before insert or update on public.semanas_reuniao
  for each row execute function public.limpar_data_assembleia();

-- Saída avulsa: o dia da semana acompanha a data; avulsa não alterna.
create or replace function public.validar_saida_campo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.dirigente_fixo_id is not null
     and (tg_op = 'INSERT'
          or (new.dirigente_fixo_id, new.congregacao_id) is distinct from (old.dirigente_fixo_id, old.congregacao_id))
     and not public.pessoa_apta(new.congregacao_id, new.dirigente_fixo_id, 'dirigente_campo') then
    raise exception 'O dirigente precisa ser um irmão batizado habilitado como dirigente de campo.';
  end if;
  if new.data is not null then
    new.dia_semana := extract(isodow from new.data)::smallint;
    if new.local = 'alternado' then
      raise exception 'Uma saída avulsa precisa ser urbana ou rural.';
    end if;
  else
    new.descricao := null;
  end if;
  if new.local <> 'alternado' then
    new.alternancia_inicio := null;
    new.alternancia_local := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_saida_campo() from public, anon, authenticated;

-- A saída vale nesta semana? (a semana é a segunda-feira)
create or replace function public.saida_vale_na_semana(saida bigint, semana_ref date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (s.data is null or s.data = semana_ref + (s.dia_semana - 1))
    and not (s.data is null and coalesce(w.evento, 'normal') = 'visita_superintendente')
    and not (coalesce(w.evento, 'normal') = 'congresso' and s.dia_semana >= 5)
    and not (coalesce(w.evento, 'normal') = 'assembleia'
             and w.assembleia_data is not null
             and w.assembleia_data = semana_ref + (s.dia_semana - 1))
  from public.saidas_campo s
  left join public.semanas_reuniao w on w.congregacao_id = s.congregacao_id and w.semana = semana_ref
  where s.id = saida;
$$;

revoke execute on function public.saida_vale_na_semana(bigint, date) from public, anon, authenticated;

-- Dirigente só de saída que vale na semana.
create or replace function public.sou_dirigente(saida bigint, semana_ref date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select semana_ref in (public.segunda_br(), public.segunda_br() - 7)
    and public.dirigente_efetivo(saida, semana_ref) is not distinct from public.minha_pessoa_id()
    and public.minha_pessoa_id() is not null
    and coalesce(public.saida_vale_na_semana(saida, semana_ref), false);
$$;

revoke execute on function public.sou_dirigente(bigint, date) from public, anon, authenticated;

-- Designar territórios da semana: pula saídas anuladas.
create or replace function public.designar_territorios_semana(semana_ref date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  s record;
  alvo record;
  feitas integer := 0;
  sem_unidade integer := 0;
begin
  if c is null or not public.pode_designar_territorio(c) then
    raise exception 'Você não pode designar territórios.' using errcode = 'insufficient_privilege';
  end if;
  if extract(isodow from semana_ref) <> 1 then
    raise exception 'Semana inválida.';
  end if;

  perform 1 from public.congregacoes g where g.id = c for update;
  perform public.fechar_ciclos_completos(c);

  for s in
    select sc.id, sc.grupo_id from public.saidas_campo sc
    where sc.congregacao_id = c
      and public.saida_vale_na_semana(sc.id, semana_ref)
      and not exists (
        select 1 from public.territorio_designacoes d where d.saida_id = sc.id and d.semana = semana_ref
      )
    order by sc.dia_semana, sc.horario, sc.id
  loop
    select p.territorio_id, p.divisao_id into alvo
    from public.proxima_unidade(c, public.local_da_saida(s.id, semana_ref), null, null, s.grupo_id) p;
    if alvo.territorio_id is null then
      sem_unidade := sem_unidade + 1;
    else
      insert into public.territorio_designacoes
        (saida_id, semana, congregacao_id, territorio_id, divisao_id, automatica, designado_por)
      values (s.id, semana_ref, c, alvo.territorio_id, alvo.divisao_id, true, auth.uid());
      feitas := feitas + 1;
    end if;
  end loop;

  return jsonb_build_object('designadas', feitas, 'sem_unidade', sem_unidade);
end;
$$;

revoke execute on function public.designar_territorios_semana(date) from public, anon;
grant execute on function public.designar_territorios_semana(date) to authenticated;

-- Saída em curso: só as que valem na semana.
create or replace function public.saida_em_curso()
returns table (saida_id bigint, semana date, territorio_id uuid, divisao_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  meu_grupo bigint := (select p.grupo_id from public.pessoas p where p.id = public.minha_pessoa_id());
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
    and (s.grupo_id is null or s.grupo_id = meu_grupo)
    and public.saida_vale_na_semana(s.id, d.semana)
    and now() between
          (((d.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo') - interval '15 minutes'
      and (((d.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo')
          + make_interval(mins => s.duracao_minutos)
  order by (s.grupo_id is null), s.dia_semana, s.horario;
end;
$$;

revoke execute on function public.saida_em_curso() from public, anon;
grant execute on function public.saida_em_curso() to authenticated;

-- Dia da assembleia (dentro da semana do evento).
create or replace function public.definir_assembleia_data(
  congregacao integer, semana_reuniao date, data_nova date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.pode_editar_designacoes(congregacao, 'meio_semana')
          or public.pode_editar_designacoes(congregacao, 'fim_semana')) then
    raise exception 'Você não edita as reuniões.' using errcode = 'insufficient_privilege';
  end if;
  if data_nova is not null and (data_nova < semana_reuniao or data_nova > semana_reuniao + 6) then
    raise exception 'A data da assembleia precisa estar dentro da semana.';
  end if;
  update public.semanas_reuniao
  set assembleia_data = data_nova, atualizado_em = now()
  where congregacao_id = congregacao and semana = semana_reuniao and evento = 'assembleia';
  if not found then
    raise exception 'Marque a semana como Assembleia antes de informar a data.';
  end if;
end;
$$;

revoke execute on function public.definir_assembleia_data(integer, date, date) from public, anon;
grant execute on function public.definir_assembleia_data(integer, date, date) to authenticated;
