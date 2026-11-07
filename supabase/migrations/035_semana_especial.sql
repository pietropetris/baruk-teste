-- =====================================================================
-- 035: Semana especial com horário personalizado
--   * A reunião especial deixa de cancelar as reuniões: a semana segue como
--     uma semana normal (partes, apoio), com o rótulo "Semana Especial" para
--     todos e, se quiserem, o horário da reunião do meio e/ou do fim de semana
--     (semanas_reuniao.horario_meio / horario_fim). Assembleia e congresso
--     continuam cancelando as reuniões.
--   * salvar_reuniao e definir_evento_semana: as da 025 com essas mudanças
--     (a segunda limpa os horários quando a semana deixa de ser especial).
--   * definir_horario_semana: quem edita aquela reunião define o horário
--     (nulo limpa); só na semana de reunião especial.
--   Decisões em docs/designacoes.md.
-- =====================================================================

alter table public.semanas_reuniao
  add column if not exists horario_meio time,
  add column if not exists horario_fim time;

create or replace function public.salvar_reuniao(congregacao integer, semana_reuniao date, tipo_reuniao text, partes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev text;
  visita boolean;
  item record;
  v_secao text;
  v_tipo text;
  v_min integer;
  v_desig uuid;
  v_ajud uuid;
  v_tema text;
  v_externo text;
  regra text;
  regra_ajud text;
  n_min integer;
  n_vc integer;
  n_estudo integer;
begin
  if tipo_reuniao not in ('meio_semana', 'fim_semana') then
    raise exception 'Reunião inválida.';
  end if;
  if not public.pode_editar_designacoes(congregacao, tipo_reuniao) then
    raise exception 'Você não edita estas designações.' using errcode = 'insufficient_privilege';
  end if;
  if semana_reuniao is null or extract(isodow from semana_reuniao) <> 1
     or semana_reuniao not between current_date - 400 and current_date + 800 then
    raise exception 'Semana inválida.';
  end if;
  if partes is null or jsonb_typeof(partes) <> 'array' or jsonb_array_length(partes) > 40 then
    raise exception 'Partes inválidas.';
  end if;

  select evento into ev from public.semanas_reuniao
  where congregacao_id = congregacao and semana = semana_reuniao;
  ev := coalesce(ev, 'normal');
  if ev in ('assembleia', 'congresso') then
    raise exception 'Nesta semana não há reunião (assembleia ou congresso).';
  end if;
  visita := ev = 'visita_superintendente';

  delete from public.partes_reuniao
  where congregacao_id = congregacao and semana = semana_reuniao and reuniao = tipo_reuniao and secao <> 'apoio';

  for item in select value as parte, ordinality as n from jsonb_array_elements(partes) with ordinality loop
    v_secao := item.parte ->> 'secao';
    v_tipo := item.parte ->> 'tipo';
    v_min := nullif(item.parte ->> 'minutos', '')::integer;
    v_desig := nullif(item.parte ->> 'designado_id', '')::uuid;
    v_ajud := nullif(item.parte ->> 'ajudante_id', '')::uuid;
    v_tema := nullif(btrim(coalesce(item.parte ->> 'tema', '')), '');
    v_externo := nullif(btrim(coalesce(item.parte ->> 'nome_externo', '')), '');
    regra := null;
    regra_ajud := null;

    if tipo_reuniao = 'meio_semana' then
      if v_secao = 'abertura' and v_tipo = 'presidente' then
        regra := 'servo_anciao'; v_min := null;
      elsif v_secao = 'tesouros' and v_tipo in ('tesouros', 'joias') then
        regra := 'servo_anciao'; v_min := 10;
      elsif v_secao = 'tesouros' and v_tipo = 'leitura' then
        regra := 'homem'; v_min := 4;
      elsif v_secao = 'ministerio' and v_tipo in ('iniciando_conversas', 'cultivando_interesse',
                                                  'fazendo_discipulos', 'explicando_crencas') then
        regra := 'qualquer'; regra_ajud := 'qualquer';
        if v_min is null or v_min not between 1 and 5 then
          raise exception 'As partes do ministério têm de 1 a 5 minutos.';
        end if;
      elsif v_secao = 'ministerio' and v_tipo = 'discurso' then
        regra := 'homem';
        if v_min is null or v_min not between 1 and 5 then
          raise exception 'As partes do ministério têm de 1 a 5 minutos.';
        end if;
      elsif v_secao = 'vida_crista' and v_tipo in ('consideracao', 'boletim_cg', 'personalizada', 'necessidades_locais') then
        regra := case when v_tipo = 'necessidades_locais' then 'anciao' else 'servo_anciao' end;
        if v_min is null or v_min not between 3 and 20 then
          raise exception 'As partes de Nossa vida cristã têm de 3 a 20 minutos.';
        end if;
        if v_tipo = 'personalizada' and v_tema is null then
          raise exception 'Dê um tema à parte personalizada.';
        end if;
      elsif v_secao = 'vida_crista' and v_tipo = 'estudo_biblico' and not visita then
        regra := 'servo_anciao'; regra_ajud := 'homem'; v_min := 30;
      elsif v_secao = 'vida_crista' and v_tipo = 'discurso_superintendente' and visita then
        v_desig := null; v_min := 30;
      elsif v_secao = 'encerramento' and v_tipo = 'oracao_final' then
        regra := 'homem_batizado'; v_min := null;
      else
        raise exception 'Parte inválida para o meio de semana: %.', public.rotulo_parte(v_tipo);
      end if;
    else
      if v_secao = 'abertura' and v_tipo = 'presidente' then
        regra := 'homem_batizado'; v_min := null;
      elsif v_secao = 'publica' and v_tipo = 'discurso_publico' then
        regra := 'homem_batizado'; v_min := 30;
        if v_desig is not null then v_externo := null; end if;
      elsif v_secao = 'sentinela' and v_tipo = 'leitor_sentinela' and not visita then
        regra := 'homem_batizado'; v_min := null;
      elsif v_secao = 'sentinela' and v_tipo = 'discurso_superintendente' and visita then
        v_desig := null; v_min := 30;
      else
        raise exception 'Parte inválida para o fim de semana: %.', public.rotulo_parte(v_tipo);
      end if;
    end if;

    if v_tipo not in ('personalizada', 'discurso_publico') then v_tema := null; end if;
    if v_tipo <> 'discurso_publico' then v_externo := null; end if;
    if regra_ajud is null then v_ajud := null; end if;

    if v_desig is not null and not public.pessoa_apta(congregacao, v_desig, regra) then
      raise exception 'A pessoa escolhida não pode fazer a parte "%".', public.rotulo_parte(v_tipo);
    end if;
    if v_ajud is not null and not public.pessoa_apta(congregacao, v_ajud, regra_ajud) then
      raise exception 'A pessoa escolhida não pode ajudar na parte "%".', public.rotulo_parte(v_tipo);
    end if;

    insert into public.partes_reuniao
      (congregacao_id, semana, reuniao, secao, ordem, tipo, tema, minutos, designado_id, ajudante_id, nome_externo)
    values
      (congregacao, semana_reuniao, tipo_reuniao, v_secao, item.n, v_tipo, v_tema, v_min, v_desig, v_ajud, v_externo);
  end loop;

  if exists (
    select 1 from public.partes_reuniao
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = tipo_reuniao
      and secao <> 'apoio' and secao not in ('ministerio') and tipo not in ('consideracao', 'boletim_cg', 'personalizada', 'necessidades_locais')
    group by tipo having count(*) > 1
  ) then
    raise exception 'Há uma parte repetida na reunião.';
  end if;

  if tipo_reuniao = 'meio_semana' then
    select count(*) filter (where secao = 'ministerio'),
           count(*) filter (where secao = 'vida_crista' and tipo not in ('estudo_biblico', 'discurso_superintendente')),
           count(*) filter (where tipo in ('estudo_biblico', 'discurso_superintendente'))
      into n_min, n_vc, n_estudo
    from public.partes_reuniao
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'meio_semana' and secao <> 'apoio';

    if n_min not between 3 and 5 then
      raise exception 'Faça seu melhor no ministério tem de 3 a 5 partes.';
    end if;
    if n_vc not between 2 and 4 then
      raise exception 'Nossa vida cristã tem de 2 a 4 partes, além do estudo.';
    end if;
    if n_estudo <> 1 then
      raise exception 'Falta o Estudo Bíblico de Congregação (ou o discurso do superintendente).';
    end if;
  end if;

  insert into public.semanas_reuniao (congregacao_id, semana)
  values (congregacao, semana_reuniao)
  on conflict (congregacao_id, semana) do update set atualizado_em = now();
end;
$$;

create or replace function public.definir_evento_semana(
  congregacao integer, semana_reuniao date, evento_semana text, nome_superintendente text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  anterior text;
begin
  if not (public.pode_editar_designacoes(congregacao, 'meio_semana')
          or public.pode_editar_designacoes(congregacao, 'fim_semana')) then
    raise exception 'Você não edita as reuniões.' using errcode = 'insufficient_privilege';
  end if;
  if semana_reuniao is null or extract(isodow from semana_reuniao) <> 1
     or semana_reuniao not between current_date - 400 and current_date + 800 then
    raise exception 'Semana inválida.';
  end if;
  if evento_semana not in ('normal', 'visita_superintendente', 'assembleia', 'congresso', 'reuniao_especial') then
    raise exception 'Evento inválido.';
  end if;

  select evento into anterior from public.semanas_reuniao
  where congregacao_id = congregacao and semana = semana_reuniao;
  anterior := coalesce(anterior, 'normal');

  insert into public.semanas_reuniao (congregacao_id, semana, evento, superintendente_nome)
  values (congregacao, semana_reuniao, evento_semana,
          case when evento_semana = 'visita_superintendente' then nullif(btrim(nome_superintendente), '') end)
  on conflict (congregacao_id, semana) do update
    set evento = excluded.evento, superintendente_nome = excluded.superintendente_nome, atualizado_em = now(),
        -- O horário personalizado só vale na semana de reunião especial.
        horario_meio = case when excluded.evento = 'reuniao_especial' then semanas_reuniao.horario_meio end,
        horario_fim = case when excluded.evento = 'reuniao_especial' then semanas_reuniao.horario_fim end;

  if evento_semana = 'visita_superintendente' and anterior <> 'visita_superintendente' then
    update public.partes_reuniao
      set tipo = 'discurso_superintendente', designado_id = null, ajudante_id = null, minutos = 30
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'meio_semana' and tipo = 'estudo_biblico';
    delete from public.partes_reuniao
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'fim_semana' and tipo = 'leitor_sentinela';
    if exists (select 1 from public.partes_reuniao
               where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'fim_semana' and secao <> 'apoio') then
      insert into public.partes_reuniao (congregacao_id, semana, reuniao, secao, ordem, tipo, minutos)
      values (congregacao, semana_reuniao, 'fim_semana', 'sentinela', 99, 'discurso_superintendente', 30);
    end if;
  elsif evento_semana <> 'visita_superintendente' and anterior = 'visita_superintendente' then
    update public.partes_reuniao
      set tipo = 'estudo_biblico', designado_id = null, ajudante_id = null, minutos = 30
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'meio_semana'
      and tipo = 'discurso_superintendente';
    delete from public.partes_reuniao
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'fim_semana'
      and tipo = 'discurso_superintendente';
  end if;
end;
$$;

create or replace function public.definir_horario_semana(
  congregacao integer, semana_reuniao date, tipo_reuniao text, horario_novo time
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev text;
begin
  if tipo_reuniao not in ('meio_semana', 'fim_semana') then
    raise exception 'Reunião inválida.';
  end if;
  if not public.pode_editar_designacoes(congregacao, tipo_reuniao) then
    raise exception 'Você não edita estas designações.' using errcode = 'insufficient_privilege';
  end if;
  if semana_reuniao is null or extract(isodow from semana_reuniao) <> 1 then
    raise exception 'Semana inválida.';
  end if;

  select s.evento into ev from public.semanas_reuniao s
  where s.congregacao_id = congregacao and s.semana = semana_reuniao;
  if ev is distinct from 'reuniao_especial' then
    raise exception 'O horário personalizado vale só na semana de reunião especial.';
  end if;

  update public.semanas_reuniao s
  set horario_meio = case when tipo_reuniao = 'meio_semana' then horario_novo else s.horario_meio end,
      horario_fim = case when tipo_reuniao = 'fim_semana' then horario_novo else s.horario_fim end,
      atualizado_em = now()
  where s.congregacao_id = congregacao and s.semana = semana_reuniao;
end;
$$;

revoke execute on function public.definir_horario_semana(integer, date, text, time) from public, anon;
grant execute on function public.definir_horario_semana(integer, date, text, time) to authenticated;
