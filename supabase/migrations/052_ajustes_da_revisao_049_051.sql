-- =====================================================================
-- 052: Ajustes da revisão das migrações 049 a 051
--   * territorio_trabalhos.manual: a cobertura informada pela administração dos territórios agora
--     tem marca própria (antes se deduzia de saida_id nulo, que também acontece quando a saída é
--     excluída). cobertura_territorio, analise_atividades e desfazer_cobertura usam a marca.
--   * desfazer_cobertura só desfaz cobertura manual: o registro de uma saída de campo não é apagado.
--   * dirigente_efetivo confere a congregação do dirigente do encontro.
--   * encontros_dirigentes: revoke de anon (como as demais tabelas).
--   * designar_territorio: designar à mão um território de outro grupo de campo à saída de um grupo
--     é recusado (a sequência automática já respeitava o grupo).
-- =====================================================================

alter table public.territorio_trabalhos add column if not exists manual boolean not null default false;

update public.territorio_trabalhos
set manual = true
where saida_id is null and not manual and motivo = 'Cobertura informada pela administração dos territórios.';

revoke all on public.encontros_dirigentes from anon;

create or replace function public.registrar_cobertura(
  territorio_coberto uuid,
  divisao_coberta uuid,
  data_cobertura date,
  hora_cobertura time
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  ocorreu timestamptz;
  id_trabalho uuid;
  ciclo_fechou boolean := false;
begin
  if c is null or not public.edita_cobertura_da(c) then
    raise exception 'Só o superintendente de serviço e o servo de territórios editam a cobertura.'
      using errcode = 'insufficient_privilege';
  end if;
  if data_cobertura is null then
    raise exception 'Informe a data da cobertura.';
  end if;
  if data_cobertura > hoje then
    raise exception 'A data da cobertura não pode ser futura.';
  end if;
  if data_cobertura < date '2000-01-01' then
    raise exception 'Data da cobertura inválida.';
  end if;
  ocorreu := ((data_cobertura + coalesce(hora_cobertura, time '09:00')) at time zone 'America/Sao_Paulo');
  if ocorreu > now() then
    raise exception 'A hora da cobertura ainda não chegou.';
  end if;

  -- Um registro por vez em cada território (o fechamento do ciclo vê tudo).
  perform 1 from public.territorios t where t.id = territorio_coberto and t.congregacao_id = c for update;
  if not found then
    raise exception 'Território não encontrado.';
  end if;
  if divisao_coberta is not null and not exists (
    select 1 from public.territorio_divisoes v where v.id = divisao_coberta and v.territorio_id = territorio_coberto
  ) then
    raise exception 'A quadra não pertence a este território.';
  end if;

  insert into public.territorio_trabalhos
    (congregacao_id, saida_id, semana, territorio_id, divisao_id, territorio_inteiro, dirigente_id,
     concluida, diferente, motivo, registrado_por, criado_em, atualizado_em, manual)
  values
    (c, null, date_trunc('week', data_cobertura::timestamp)::date, territorio_coberto, divisao_coberta, divisao_coberta is null,
     null, true, false, 'Cobertura informada pela administração dos territórios.', auth.uid(), ocorreu, now(), true)
  returning id into id_trabalho;

  insert into public.territorio_trabalho_casas (trabalho_id, imovel_id, estado)
  select id_trabalho, i.id, 'feito'
  from public.territorio_imoveis i
  where i.territorio_id = territorio_coberto
    and i.marcavel
    and not i.nao_visitar
    and (divisao_coberta is null or i.divisao_id = divisao_coberta);

  insert into public.territorio_atividades
    (congregacao_id, trabalho_id, territorio_id, divisao_id, territorio_inteiro, dirigente_id, ocorreu_em,
     registrado_em, casas_total, casas_feitas, casas_nao_encontradas, casas_pendentes)
  select c, id_trabalho, territorio_coberto, divisao_coberta, divisao_coberta is null, null, ocorreu,
         least(ocorreu, now()), n.total, n.feitas, n.nao_encontradas, n.pendentes
  from public.contar_casas_atividade(id_trabalho, territorio_coberto, divisao_coberta) n;

  if public.territorio_completo(territorio_coberto) then
    update public.territorios
    set ciclo_inicio = now(), ciclo_concluido_em = now()
    where id = territorio_coberto;
    ciclo_fechou := true;
  end if;

  return jsonb_build_object('ciclo_concluido', ciclo_fechou);
end;
$$;
revoke execute on function public.registrar_cobertura(uuid, uuid, date, time) from public, anon;
grant execute on function public.registrar_cobertura(uuid, uuid, date, time) to authenticated;

create or replace function public.cobertura_territorio(territorio uuid)
returns table (
  divisao_id uuid,
  divisao_nome text,
  divisao_ordem integer,
  atividade_id uuid,
  data_local date,
  hora_local time,
  manual boolean,
  no_ciclo boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.edita_cobertura_da(c) then
    raise exception 'Só o superintendente de serviço e o servo de territórios editam a cobertura.'
      using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.territorios t where t.id = territorio and t.congregacao_id = c) then
    raise exception 'Território não encontrado.';
  end if;
  return query
  with unidades as (
    select d.id as did, d.nome as dnome, d.ordem as dordem
    from public.territorio_divisoes d where d.territorio_id = territorio
    union all
    select null::uuid, null::text, 0
    where not exists (select 1 from public.territorio_divisoes d where d.territorio_id = territorio)
  )
  select u.did, u.dnome, u.dordem, a.id,
         (a.ocorreu_em at time zone 'America/Sao_Paulo')::date,
         (a.ocorreu_em at time zone 'America/Sao_Paulo')::time,
         w.manual,
         (a.registrado_em > te.ciclo_inicio)
  from unidades u
  join public.territorios te on te.id = territorio
  left join lateral (
    select x.id, x.ocorreu_em, x.registrado_em, x.trabalho_id
    from public.territorio_atividades x
    where x.territorio_id = territorio
      and (x.territorio_inteiro or (u.did is not null and x.divisao_id = u.did))
    order by x.ocorreu_em desc
    limit 1
  ) a on true
  left join public.territorio_trabalhos w on w.id = a.trabalho_id
  order by u.dordem, u.did;
end;
$$;
revoke execute on function public.cobertura_territorio(uuid) from public, anon;
grant execute on function public.cobertura_territorio(uuid) to authenticated;

create or replace function public.desfazer_cobertura(atividade uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  a public.territorio_atividades%rowtype;
  w public.territorio_trabalhos%rowtype;
begin
  if c is null or not public.edita_cobertura_da(c) then
    raise exception 'Só o superintendente de serviço e o servo de territórios editam a cobertura.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.territorio_atividades x where x.id = atividade and x.congregacao_id = c;
  if not found then
    raise exception 'Cobertura não encontrada.';
  end if;
  select * into w from public.territorio_trabalhos t where t.id = a.trabalho_id;
  if not w.manual then
    raise exception 'Cobertura de saída de campo não se desfaz pela administração dos territórios.';
  end if;

  delete from public.territorio_atividades x where x.id = a.id;
  if w.saida_id is null then
    -- Cobertura manual: o registro some junto.
    delete from public.territorio_trabalhos t where t.id = w.id;
  elsif w.divisao_id is not distinct from a.divisao_id then
    update public.territorio_trabalhos t set concluida = false, atualizado_em = now() where t.id = w.id;
  end if;
end;
$$;
revoke execute on function public.desfazer_cobertura(uuid) from public, anon;
grant execute on function public.desfazer_cobertura(uuid) to authenticated;

create or replace function public.analise_atividades(desde date, ate date, so_ultimas boolean default false)
returns table (
  atividade_id uuid,
  territorio_id uuid,
  territorio_numero text,
  territorio_nome text,
  divisao_id uuid,
  divisao_nome text,
  divisao_ordem integer,
  territorio_inteiro boolean,
  dirigente_nome text,
  data_local date,
  hora_local time,
  dia_semana integer,
  casas_total integer,
  casas_feitas integer,
  casas_nao_encontradas integer,
  casas_pendentes integer,
  manual boolean,
  informado_por text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.analisa_territorios_da(c) then
    raise exception 'Você não tem acesso à análise dos territórios.' using errcode = 'insufficient_privilege';
  end if;

  return query
  with base as (
    select a.id as aid, a.trabalho_id as wid, a.territorio_id as tid, a.divisao_id as did,
           a.territorio_inteiro as inteiro, a.dirigente_id as pid, a.ocorreu_em,
           a.casas_total as ct, a.casas_feitas as cf, a.casas_nao_encontradas as cn, a.casas_pendentes as cp,
           (a.ocorreu_em at time zone 'America/Sao_Paulo') as quando
    from public.territorio_atividades a
    where a.congregacao_id = c
  ),
  escolhidas as (
    select * from base b
    where (not so_ultimas and b.quando::date between desde and ate)
    union all
    select u.* from (
      select distinct on (b.tid, coalesce(b.did, '00000000-0000-0000-0000-000000000000'::uuid)) b.*
      from base b
      order by b.tid, coalesce(b.did, '00000000-0000-0000-0000-000000000000'::uuid), b.ocorreu_em desc
    ) u
    where so_ultimas
  )
  select e.aid, e.tid, t.numero, t.nome, e.did, d.nome, d.ordem, e.inteiro, p.nome,
         e.quando::date, e.quando::time, extract(isodow from e.quando)::integer,
         e.ct, e.cf, e.cn, e.cp,
         w.manual,
         case when w.manual then q.nome end
  from escolhidas e
  join public.territorios t on t.id = e.tid
  left join public.territorio_divisoes d on d.id = e.did
  left join public.pessoas p on p.id = e.pid and p.congregacao_id = c
  left join public.territorio_trabalhos w on w.id = e.wid
  left join public.pessoas q on q.usuario_id = w.registrado_por and q.congregacao_id = c
  order by e.ocorreu_em desc
  limit 3000;
end;
$$;
revoke execute on function public.analise_atividades(date, date, boolean) from public, anon;
grant execute on function public.analise_atividades(date, date, boolean) to authenticated;

create or replace function public.dirigente_efetivo(saida bigint, semana_ref date)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    s.dirigente_fixo_id,
    d.dirigente_id,
    (select e.dirigente_id from public.encontros_dirigentes e
      where e.encontro_id = s.encontro_id and e.semana = semana_ref
        and e.congregacao_id = s.congregacao_id),
    s.encontro_dirigente_fixo_id
  )
  from public.saidas_campo s
  left join public.designacoes_campo d on d.saida_id = s.id and d.semana = semana_ref
  where s.id = saida;
$$;
revoke execute on function public.dirigente_efetivo(bigint, date) from public, anon, authenticated;

create or replace function public.designar_territorio(
  saida bigint, semana_ref date, territorio uuid, divisao uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  tipo_local text;
  grupo_da_saida bigint;
  alvo_territorio uuid := territorio;
  alvo_divisao uuid := divisao;
  foi_automatica boolean := false;
begin
  if c is null or not public.pode_designar_territorio(c) then
    raise exception 'Você não pode designar territórios.' using errcode = 'insufficient_privilege';
  end if;
  if extract(isodow from semana_ref) <> 1 then
    raise exception 'Semana inválida.';
  end if;
  select s.grupo_id into grupo_da_saida from public.saidas_campo s where s.id = saida and s.congregacao_id = c;
  if not found then
    raise exception 'Saída de campo não encontrada.';
  end if;

  -- Uma designação por vez em cada congregação (evita duas saídas na mesma quadra).
  perform 1 from public.congregacoes g where g.id = c for update;
  perform public.fechar_ciclos_completos(c);

  if exists (select 1 from public.territorio_trabalhos w where w.saida_id = saida and w.semana = semana_ref) then
    raise exception 'Esta saída já tem trabalho registrado nesta semana; não dá para mudar o território.';
  end if;
  if territorio is null and divisao is not null then
    raise exception 'Escolha o território da quadra.';
  end if;

  if alvo_territorio is null then
    tipo_local := public.local_da_saida(saida, semana_ref);
    select p.territorio_id, p.divisao_id into alvo_territorio, alvo_divisao
    from public.proxima_unidade(c, tipo_local, saida, semana_ref, grupo_da_saida) p;
    if alvo_territorio is null then
      raise exception 'Não há % disponível: cadastre territórios % ou aguarde os trabalhos registrados.',
        'território', case tipo_local when 'rural' then 'rurais' else 'urbanos' end;
    end if;
    foi_automatica := true;
  else
    if not exists (select 1 from public.territorios t where t.id = alvo_territorio and t.congregacao_id = c) then
      raise exception 'Território não encontrado.';
    end if;
    if grupo_da_saida is not null and exists (
      select 1 from public.territorios t
      where t.id = alvo_territorio and t.grupo_id is not null and t.grupo_id <> grupo_da_saida
    ) then
      raise exception 'Este território é de outro grupo de campo.';
    end if;
    if alvo_divisao is not null and not exists (
      select 1 from public.territorio_divisoes d where d.id = alvo_divisao and d.territorio_id = alvo_territorio
    ) then
      raise exception 'A quadra não pertence a este território.';
    end if;
  end if;

  insert into public.territorio_designacoes
    (saida_id, semana, congregacao_id, territorio_id, divisao_id, automatica, designado_por)
  values (saida, semana_ref, c, alvo_territorio, alvo_divisao, foi_automatica, auth.uid())
  on conflict (saida_id, semana) do update
    set territorio_id = excluded.territorio_id,
        divisao_id = excluded.divisao_id,
        automatica = excluded.automatica,
        designado_por = excluded.designado_por,
        criado_em = now();

  return jsonb_build_object('territorio_id', alvo_territorio, 'divisao_id', alvo_divisao, 'automatica', foi_automatica);
end;
$$;
revoke execute on function public.designar_territorio(bigint, date, uuid, uuid) from public, anon;
grant execute on function public.designar_territorio(bigint, date, uuid, uuid) to authenticated;
