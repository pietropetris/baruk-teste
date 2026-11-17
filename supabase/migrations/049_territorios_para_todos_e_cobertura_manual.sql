-- =====================================================================
-- 049: Territórios visíveis a todos e cobertura editada pelo SS e pelo servo de territórios
--   * Todo publicador ativo vê os territórios (mapa, quadras e casas) em "Usar em campo",
--     só para ler: territorios_leitura e territorio_leitura. Sem observações, sem o estado
--     de nenhum registro e, para quem não vê os "não visitar" (dirigentes de campo, SGs e
--     quem cuida), sem essa marca. Marcar como feito continua só com o dirigente da saída
--     e os capitães.
--   * Cobertura manual: o superintendente de serviço e o servo de territórios (edita_cobertura_da)
--     informam, a qualquer hora, que uma quadra (ou o território) foi feita, SEMPRE com data e
--     hora (registrar_cobertura), e desfazem uma cobertura (desfazer_cobertura). A cobertura
--     manual cria um registro sem saída (saida_id nulo), com as casas da unidade como feitas,
--     e conta no ciclo só se a data for do ciclo atual.
--   * analise_atividades passa a informar se o registro foi manual e quem o informou.
-- =====================================================================

-- Leitura dos territórios por qualquer publicador ------------------------------------
create or replace function public.pode_ver_territorios_leitura()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.minha_pessoa_id() is not null and public.minha_congregacao_id() is not null;
$$;

revoke execute on function public.pode_ver_territorios_leitura() from public, anon, authenticated;

create or replace function public.territorios_leitura()
returns table (id uuid, numero text, nome text, tipo text, divisoes jsonb, casas integer)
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
  select t.id, t.numero, t.nome, t.tipo,
         coalesce((
           select jsonb_agg(jsonb_build_object('id', d.id, 'nome', d.nome) order by d.ordem, d.id)
           from public.territorio_divisoes d where d.territorio_id = t.id
         ), '[]'::jsonb),
         (select count(*)::integer from public.territorio_imoveis i where i.territorio_id = t.id and i.marcavel and not i.nao_visitar)
  from public.territorios t
  where t.congregacao_id = c
  order by length(t.numero), t.numero;
end;
$$;

revoke execute on function public.territorios_leitura() from public, anon;
grant execute on function public.territorios_leitura() to authenticated;

create or replace function public.territorio_leitura(territorio uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  ve_nao_visitar boolean;
  resultado jsonb;
begin
  if not public.pode_ver_territorios_leitura() then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.territorios t where t.id = territorio and t.congregacao_id = c) then
    raise exception 'Território não encontrado.';
  end if;
  ve_nao_visitar := coalesce(public.ve_territorios_da(c), false);

  select jsonb_build_object(
    'id', t.id, 'numero', t.numero, 'nome', t.nome, 'tipo', t.tipo,
    'limite', extensions.st_asgeojson(t.limite, 7)::jsonb,
    'divisoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'nome', d.nome, 'ordem', d.ordem,
        'contorno', extensions.st_asgeojson(d.contorno, 7)::jsonb) order by d.ordem, d.id)
      from public.territorio_divisoes d where d.territorio_id = t.id
    ), '[]'::jsonb),
    'quadras_feitas', '[]'::jsonb,
    'casas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'contorno', extensions.st_asgeojson(i.contorno, 7)::jsonb, 'numero', i.numero,
        'observacoes', null,
        'nao_visitar', i.nao_visitar and ve_nao_visitar, 'tipo', i.tipo,
        'divisao_id', i.divisao_id, 'pai_id', coalesce(i.predio_id, i.condominio_id), 'nome', i.nome,
        'bloco', i.bloco, 'andar', i.andar, 'marcavel', i.marcavel, 'estado', null
      ) order by i.criado_em, i.id)
      from public.territorio_imoveis i
      where i.territorio_id = t.id
    ), '[]'::jsonb)
  )
  into resultado
  from public.territorios t
  where t.id = territorio;
  return resultado;
end;
$$;

revoke execute on function public.territorio_leitura(uuid) from public, anon;
grant execute on function public.territorio_leitura(uuid) to authenticated;

-- Cobertura manual ------------------------------------------------------------------------
-- Superintendente de serviço e servo de territórios.
create or replace function public.edita_cobertura_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.superintendente_servico_da(congregacao)
    or exists (
      select 1
      from public.servos_designados s
      join public.pessoas p on p.id = s.pessoa_id
      where s.congregacao_id = congregacao
        and s.funcao = 'servo_territorios'
        and p.usuario_id = (select auth.uid())
        and p.ativo
    );
$$;

revoke execute on function public.edita_cobertura_da(integer) from public, anon, authenticated;

-- Para a tela: o login atual edita a cobertura?
create or replace function public.posso_editar_cobertura()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.edita_cobertura_da(public.minha_congregacao_id()), false);
$$;

revoke execute on function public.posso_editar_cobertura() from public, anon;
grant execute on function public.posso_editar_cobertura() to authenticated;

-- A última cobertura de cada unidade (quadra, ou o território sem quadras) de um território.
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
         (w.saida_id is null),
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

-- Marca uma quadra (ou o território inteiro, com divisao nulo) como feita numa data e hora.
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
     concluida, diferente, motivo, registrado_por, criado_em, atualizado_em)
  values
    (c, null, date_trunc('week', data_cobertura::timestamp)::date, territorio_coberto, divisao_coberta, divisao_coberta is null,
     null, true, false, 'Cobertura informada pela administração dos territórios.', auth.uid(), ocorreu, now())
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

-- Desfaz uma cobertura (a quadra volta a ficar pendente no ciclo; um ciclo já fechado não reabre).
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

-- Análise: agora com "manual" e quem informou -------------------------------------------------
drop function if exists public.analise_atividades(date, date, boolean);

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
         (w.saida_id is null),
         case when w.saida_id is null then q.nome end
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
