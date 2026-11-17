-- =====================================================================
-- 048: Atividade dos territórios (quadras concluídas) e Análise de territórios
--   * territorio_atividades: uma linha para cada unidade (quadra/parte ou território
--     inteiro) dada como feita num registro de trabalho, com a quantidade de casas
--     feitas, não encontradas e pendentes NAQUELA hora (calculada no banco, não muda
--     depois), o dirigente e o dia e a hora da saída (`ocorreu_em`, fuso de Brasília).
--     Um mesmo registro pode concluir várias quadras ("Marcar quadra como feita").
--   * registrar_trabalho ganha `quadras_concluidas` (opcional): as quadras do mesmo
--     território que o dirigente deu como feitas. As casas podem ser de qualquer quadra
--     do território; as pendentes continuam pendentes. Quadra concluída a mais não exige
--     motivo (só trocar de território ou a quadra designada sem concluí-la, como antes).
--   * A cobertura do ciclo (unidade_coberta, proxima_unidade, fechar_ciclos_completos)
--     passa a vir das atividades; as já concluídas são copiadas de territorio_trabalhos.
--   * Análise de territórios: analise_atividades e analise_mapa, só para quem a
--     autorização confere (analisa_territorios_da: comissão, servo de territórios e SGs).
--     As tabelas continuam fechadas.
-- =====================================================================

create table if not exists public.territorio_atividades (
  id                    uuid primary key default gen_random_uuid(),
  congregacao_id        integer not null references public.congregacoes (id) on delete cascade,
  trabalho_id           uuid not null references public.territorio_trabalhos (id) on delete cascade,
  territorio_id         uuid not null references public.territorios (id) on delete cascade,
  -- Nulo com territorio_inteiro = o território todo (ou a quadra foi excluída depois).
  divisao_id            uuid references public.territorio_divisoes (id) on delete set null,
  territorio_inteiro    boolean not null default false,
  dirigente_id          uuid references public.pessoas (id) on delete set null,
  -- Dia e hora da saída de campo (ou do registro, se a saída foi excluída).
  ocorreu_em            timestamptz not null,
  registrado_em         timestamptz not null default now(),
  casas_total           integer not null default 0,
  casas_feitas          integer not null default 0,
  casas_nao_encontradas integer not null default 0,
  casas_pendentes       integer not null default 0,
  constraint territorio_atividades_casas_check
    check (casas_total >= 0 and casas_feitas >= 0 and casas_nao_encontradas >= 0 and casas_pendentes >= 0)
);

create unique index if not exists territorio_atividades_quadra_unico
  on public.territorio_atividades (trabalho_id, divisao_id) where divisao_id is not null;
create unique index if not exists territorio_atividades_inteiro_unico
  on public.territorio_atividades (trabalho_id) where territorio_inteiro;
create index if not exists territorio_atividades_territorio_idx
  on public.territorio_atividades (territorio_id, registrado_em);
create index if not exists territorio_atividades_congregacao_idx
  on public.territorio_atividades (congregacao_id, ocorreu_em desc);

alter table public.territorio_atividades enable row level security;
revoke all on public.territorio_atividades from anon, authenticated;

-- Casas contadas numa unidade ---------------------------------------------------
-- Total = casas marcáveis (sem "não visitar") da quadra (ou do território, se divisao for nulo);
-- feitas e não encontradas = o que o registro marcou; pendentes = o resto.
create or replace function public.contar_casas_atividade(trabalho uuid, territorio uuid, divisao uuid)
returns table (total integer, feitas integer, nao_encontradas integer, pendentes integer)
language sql
stable
security definer
set search_path = ''
as $$
  with casas as (
    select i.id, k.estado
    from public.territorio_imoveis i
    left join public.territorio_trabalho_casas k on k.trabalho_id = trabalho and k.imovel_id = i.id
    where i.territorio_id = territorio
      and i.marcavel
      and not i.nao_visitar
      and (divisao is null or i.divisao_id = divisao)
  )
  select count(*)::integer,
         (count(*) filter (where estado = 'feito'))::integer,
         (count(*) filter (where estado = 'nao_encontrado'))::integer,
         (count(*) filter (where estado is null))::integer
  from casas;
$$;

revoke execute on function public.contar_casas_atividade(uuid, uuid, uuid) from public, anon, authenticated;

-- Cobertura do ciclo (agora pelas atividades) -------------------------------------
create or replace function public.unidade_coberta(territorio uuid, divisao uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.territorios t
    join public.territorio_atividades a on a.territorio_id = t.id
    where t.id = territorio
      and a.registrado_em > t.ciclo_inicio
      and (a.territorio_inteiro or a.divisao_id = divisao)
  );
$$;

revoke execute on function public.unidade_coberta(uuid, uuid) from public, anon, authenticated;

create or replace function public.proxima_unidade(
  congregacao integer, tipo_local text, saida_excluida bigint, semana_excluida date
)
returns table (territorio_id uuid, divisao_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t record;
  achada uuid;
begin
  for t in
    select te.id,
           exists (
             select 1 from public.territorio_atividades a
             where a.territorio_id = te.id and a.registrado_em > te.ciclo_inicio
           ) as em_andamento,
           (
             select min(a.registrado_em) from public.territorio_atividades a
             where a.territorio_id = te.id and a.registrado_em > te.ciclo_inicio
           ) as primeiro
    from public.territorios te
    where te.congregacao_id = congregacao and te.tipo = tipo_local
    order by em_andamento desc, primeiro asc nulls last, te.ciclo_concluido_em asc nulls first,
             length(te.numero), te.numero
  loop
    if exists (select 1 from public.territorio_divisoes d where d.territorio_id = t.id) then
      select d.id into achada
      from public.territorio_divisoes d
      where d.territorio_id = t.id
        and not public.unidade_coberta(t.id, d.id)
        and not public.unidade_reservada(t.id, d.id, saida_excluida, semana_excluida)
      order by d.ordem, d.id
      limit 1;
      if achada is not null then
        return query select t.id, achada;
        return;
      end if;
    elsif not public.unidade_coberta(t.id, null)
          and not public.unidade_reservada(t.id, null, saida_excluida, semana_excluida) then
      return query select t.id, null::uuid;
      return;
    end if;
  end loop;
end;
$$;

revoke execute on function public.proxima_unidade(integer, text, bigint, date) from public, anon, authenticated;

create or replace function public.fechar_ciclos_completos(congregacao integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.territorios t
  set ciclo_inicio = now(), ciclo_concluido_em = now()
  where t.congregacao_id = congregacao
    and exists (
      select 1 from public.territorio_atividades a
      where a.territorio_id = t.id and a.registrado_em > t.ciclo_inicio
    )
    and public.territorio_completo(t.id);
$$;

revoke execute on function public.fechar_ciclos_completos(integer) from public, anon, authenticated;

-- Registro do trabalho -------------------------------------------------------------
-- casas: [{ "imovel": uuid, "estado": "feito" | "nao_encontrado" }]. quadras_concluidas:
-- quadras do território que o dirigente deu como feitas (além da designada, se concluída).
drop function if exists public.registrar_trabalho(bigint, date, uuid, uuid, boolean, text, jsonb);

create or replace function public.registrar_trabalho(
  saida bigint,
  semana_ref date,
  territorio_trabalhado uuid,
  divisao_trabalhada uuid,
  trabalho_concluido boolean,
  motivo_mudanca text,
  casas jsonb,
  quadras_concluidas uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  des public.territorio_designacoes%rowtype;
  mudou boolean;
  id_trabalho uuid;
  ciclo_fechou boolean := false;
  item jsonb;
  ocorreu timestamptz;
  quadras uuid[];
  inteiro boolean := coalesce(trabalho_concluido, false) and divisao_trabalhada is null;
  dirigente uuid;
  q uuid;
begin
  if c is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  if not (public.cuida_territorios_da(c) or public.sou_dirigente(saida, semana_ref)) then
    raise exception 'Você não é o dirigente desta saída.' using errcode = 'insufficient_privilege';
  end if;
  select * into des from public.territorio_designacoes d
  where d.saida_id = saida and d.semana = semana_ref and d.congregacao_id = c;
  if not found then
    raise exception 'Esta saída não tem território designado nesta semana.';
  end if;

  -- Um registro por vez em cada território (o fechamento do ciclo vê tudo).
  perform 1 from public.territorios t where t.id = territorio_trabalhado and t.congregacao_id = c for update;

  if not exists (select 1 from public.territorios t where t.id = territorio_trabalhado and t.congregacao_id = c) then
    raise exception 'Território não encontrado.';
  end if;
  if divisao_trabalhada is not null and not exists (
    select 1 from public.territorio_divisoes v
    where v.id = divisao_trabalhada and v.territorio_id = territorio_trabalhado
  ) then
    raise exception 'A quadra não pertence a este território.';
  end if;

  quadras := coalesce(quadras_concluidas, '{}'::uuid[]);
  if cardinality(quadras) > 200 then
    raise exception 'Quadras concluídas inválidas.';
  end if;
  foreach q in array quadras loop
    if not exists (
      select 1 from public.territorio_divisoes v where v.id = q and v.territorio_id = territorio_trabalhado
    ) then
      raise exception 'Uma das quadras concluídas não pertence a este território.';
    end if;
  end loop;
  if coalesce(trabalho_concluido, false) and divisao_trabalhada is not null then
    quadras := array(select distinct x from unnest(quadras || divisao_trabalhada) x);
  else
    quadras := array(select distinct x from unnest(quadras) x);
  end if;

  mudou := territorio_trabalhado <> des.territorio_id or divisao_trabalhada is distinct from des.divisao_id;
  if mudou and length(btrim(coalesce(motivo_mudanca, ''))) < 3 then
    raise exception 'Explique o motivo de ter trabalhado outro território ou outra quadra.';
  end if;
  if length(coalesce(motivo_mudanca, '')) > 1000 then
    raise exception 'O motivo pode ter até 1000 caracteres.';
  end if;

  if jsonb_typeof(coalesce(casas, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(casas, '[]'::jsonb)) > 5000 then
    raise exception 'Casas inválidas.';
  end if;
  for item in select value from jsonb_array_elements(coalesce(casas, '[]'::jsonb)) loop
    if coalesce(item ->> 'estado', '') not in ('feito', 'nao_encontrado') then
      raise exception 'Estado de casa inválido.';
    end if;
    -- As casas são do território; com várias quadras num mesmo registro, de qualquer uma delas.
    if not exists (
      select 1 from public.territorio_imoveis i
      where i.id = (item ->> 'imovel')::uuid and i.territorio_id = territorio_trabalhado
        and i.marcavel
    ) then
      raise exception 'Uma das casas não pertence ao território (em prédio, marque as unidades; em condomínio, as casas).';
    end if;
    if exists (
      select 1 from public.territorio_imoveis i
      where i.id = (item ->> 'imovel')::uuid and i.nao_visitar
    ) then
      raise exception 'Casa marcada "não visitar" não entra no registro.';
    end if;
  end loop;

  dirigente := public.dirigente_efetivo(saida, semana_ref);

  insert into public.territorio_trabalhos
    (congregacao_id, saida_id, semana, territorio_id, divisao_id, territorio_inteiro, dirigente_id, concluida, diferente, motivo, registrado_por)
  values
    (c, saida, semana_ref, territorio_trabalhado, divisao_trabalhada, divisao_trabalhada is null,
     dirigente, coalesce(trabalho_concluido, false), mudou,
     case when mudou then btrim(motivo_mudanca) else nullif(btrim(coalesce(motivo_mudanca, '')), '') end,
     auth.uid())
  on conflict (saida_id, semana) do update
    set territorio_id = excluded.territorio_id,
        divisao_id = excluded.divisao_id,
        criado_em = case
          when territorio_trabalhos.territorio_id is distinct from excluded.territorio_id
            or territorio_trabalhos.divisao_id is distinct from excluded.divisao_id
          then now() else territorio_trabalhos.criado_em end,
        territorio_inteiro = excluded.territorio_inteiro,
        concluida = excluded.concluida,
        diferente = excluded.diferente,
        motivo = excluded.motivo,
        registrado_por = excluded.registrado_por,
        atualizado_em = now()
  returning id into id_trabalho;

  delete from public.territorio_trabalho_casas k where k.trabalho_id = id_trabalho;
  insert into public.territorio_trabalho_casas (trabalho_id, imovel_id, estado)
  select id_trabalho, (e.value ->> 'imovel')::uuid, e.value ->> 'estado'
  from jsonb_array_elements(coalesce(casas, '[]'::jsonb)) e
  on conflict do nothing;

  -- Atividades: as unidades dadas como feitas neste registro (as que deixaram de estar saem).
  ocorreu := coalesce(
    (select ((semana_ref + (sc.dia_semana - 1)) + sc.horario) at time zone 'America/Sao_Paulo'
     from public.saidas_campo sc where sc.id = saida),
    now()
  );

  delete from public.territorio_atividades a
  where a.trabalho_id = id_trabalho
    and (a.territorio_id <> territorio_trabalhado
         or (a.divisao_id is not null and not (a.divisao_id = any (quadras)))
         or (a.territorio_inteiro and not inteiro)
         or (a.divisao_id is null and not a.territorio_inteiro));

  insert into public.territorio_atividades
    (congregacao_id, trabalho_id, territorio_id, divisao_id, territorio_inteiro, dirigente_id, ocorreu_em,
     casas_total, casas_feitas, casas_nao_encontradas, casas_pendentes)
  select c, id_trabalho, territorio_trabalhado, v, false, dirigente, ocorreu,
         n.total, n.feitas, n.nao_encontradas, n.pendentes
  from unnest(quadras) v
  cross join lateral public.contar_casas_atividade(id_trabalho, territorio_trabalhado, v) n
  on conflict (trabalho_id, divisao_id) where divisao_id is not null do update
    set casas_total = excluded.casas_total,
        casas_feitas = excluded.casas_feitas,
        casas_nao_encontradas = excluded.casas_nao_encontradas,
        casas_pendentes = excluded.casas_pendentes,
        dirigente_id = excluded.dirigente_id,
        ocorreu_em = excluded.ocorreu_em;

  if inteiro then
    insert into public.territorio_atividades
      (congregacao_id, trabalho_id, territorio_id, divisao_id, territorio_inteiro, dirigente_id, ocorreu_em,
       casas_total, casas_feitas, casas_nao_encontradas, casas_pendentes)
    select c, id_trabalho, territorio_trabalhado, null, true, dirigente, ocorreu,
           n.total, n.feitas, n.nao_encontradas, n.pendentes
    from public.contar_casas_atividade(id_trabalho, territorio_trabalhado, null) n
    on conflict (trabalho_id) where territorio_inteiro do update
      set casas_total = excluded.casas_total,
          casas_feitas = excluded.casas_feitas,
          casas_nao_encontradas = excluded.casas_nao_encontradas,
          casas_pendentes = excluded.casas_pendentes,
          dirigente_id = excluded.dirigente_id,
          ocorreu_em = excluded.ocorreu_em;
  end if;

  -- Todas as unidades cobertas: fecha o ciclo e o território recomeça.
  if (inteiro or cardinality(quadras) > 0) and public.territorio_completo(territorio_trabalhado) then
    update public.territorios
    set ciclo_inicio = now(), ciclo_concluido_em = now()
    where id = territorio_trabalhado;
    ciclo_fechou := true;
  end if;

  return jsonb_build_object('diferente', mudou, 'ciclo_concluido', ciclo_fechou);
end;
$$;

revoke execute on function public.registrar_trabalho(bigint, date, uuid, uuid, boolean, text, jsonb, uuid[]) from public, anon;
grant execute on function public.registrar_trabalho(bigint, date, uuid, uuid, boolean, text, jsonb, uuid[]) to authenticated;

-- Atividades que já estavam concluídas (cópia, uma vez) -----------------------------------
insert into public.territorio_atividades
  (congregacao_id, trabalho_id, territorio_id, divisao_id, territorio_inteiro, dirigente_id, ocorreu_em,
   registrado_em, casas_total, casas_feitas, casas_nao_encontradas, casas_pendentes)
select w.congregacao_id, w.id, w.territorio_id, w.divisao_id, w.territorio_inteiro, w.dirigente_id,
       coalesce(((w.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo', w.criado_em),
       w.criado_em, n.total, n.feitas, n.nao_encontradas, n.pendentes
from public.territorio_trabalhos w
left join public.saidas_campo s on s.id = w.saida_id
cross join lateral public.contar_casas_atividade(w.id, w.territorio_id, w.divisao_id) n
where w.concluida
  and not exists (select 1 from public.territorio_atividades a where a.trabalho_id = w.id);

-- Análise de territórios -----------------------------------------------------------------
-- Comissão de serviço, servo de territórios (cuida_territorios_da) e superintendentes de grupo.
create or replace function public.analisa_territorios_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.cuida_territorios_da(congregacao) or public.sou_sg_da(congregacao);
$$;

revoke execute on function public.analisa_territorios_da(integer) from public, anon, authenticated;

-- Atividades por data (desde/ate, dia local de Brasília) ou só a última de cada unidade.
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
  casas_pendentes integer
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
    select a.id as aid, a.territorio_id as tid, a.divisao_id as did, a.territorio_inteiro as inteiro,
           a.dirigente_id as pid, a.ocorreu_em, a.casas_total as ct, a.casas_feitas as cf,
           a.casas_nao_encontradas as cn, a.casas_pendentes as cp,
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
         e.ct, e.cf, e.cn, e.cp
  from escolhidas e
  join public.territorios t on t.id = e.tid
  left join public.territorio_divisoes d on d.id = e.did
  left join public.pessoas p on p.id = e.pid and p.congregacao_id = c
  order by e.ocorreu_em desc
  limit 3000;
end;
$$;

revoke execute on function public.analise_atividades(date, date, boolean) from public, anon;
grant execute on function public.analise_atividades(date, date, boolean) to authenticated;

-- Mapa das atividades: contornos dos territórios/quadras e o estado de cada casa na atividade
-- (feito, nao_encontrado, pendente ou nao_visitar). Prédio: feito se todas as unidades estão
-- feitas, pendente se alguma falta, nao_encontrado nos demais casos.
create or replace function public.analise_mapa(atividades uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  resultado jsonb;
begin
  if c is null or not public.analisa_territorios_da(c) then
    raise exception 'Você não tem acesso à análise dos territórios.' using errcode = 'insufficient_privilege';
  end if;
  if atividades is null or cardinality(atividades) = 0 then
    return jsonb_build_object('territorios', '[]'::jsonb, 'casas', '[]'::jsonb);
  end if;
  if cardinality(atividades) > 400 then
    raise exception 'Atividades demais para o mapa.';
  end if;

  with ativ as (
    select a.id, a.trabalho_id, a.territorio_id, a.divisao_id, a.territorio_inteiro
    from public.territorio_atividades a
    where a.id = any (atividades) and a.congregacao_id = c
  ),
  casas as (
    select av.id as atividade_id, i.id as imovel_id, i.tipo, i.contorno, i.nao_visitar,
           case
             when i.nao_visitar then 'nao_visitar'
             when i.tipo = 'predio' and exists (select 1 from public.territorio_imoveis u where u.predio_id = i.id) then (
               select case
                        when count(*) = 0 then 'nao_visitar'
                        when bool_or(k.estado is null) then 'pendente'
                        when bool_and(k.estado = 'feito') then 'feito'
                        else 'nao_encontrado'
                      end
               from public.territorio_imoveis u
               left join public.territorio_trabalho_casas k on k.trabalho_id = av.trabalho_id and k.imovel_id = u.id
               where u.predio_id = i.id and not u.nao_visitar)
             else coalesce(k2.estado, 'pendente')
           end as estado
    from ativ av
    join public.territorio_imoveis i on i.territorio_id = av.territorio_id
      and (av.divisao_id is null or i.divisao_id = av.divisao_id)
    left join public.territorio_trabalho_casas k2 on k2.trabalho_id = av.trabalho_id and k2.imovel_id = i.id
    where i.tipo in ('casa', 'moradia_irmao', 'salao', 'predio')
  )
  select jsonb_build_object(
    'territorios', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'numero', t.numero, 'nome', t.nome,
        'limite', extensions.st_asgeojson(t.limite, 6)::jsonb,
        'divisoes', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', d.id, 'nome', d.nome, 'ordem', d.ordem,
            'contorno', extensions.st_asgeojson(d.contorno, 6)::jsonb) order by d.ordem, d.id)
          from public.territorio_divisoes d where d.territorio_id = t.id), '[]'::jsonb)))
      from public.territorios t
      where t.id in (select territorio_id from ativ)), '[]'::jsonb),
    'casas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'atividade', ca.atividade_id, 'id', ca.imovel_id, 'tipo', ca.tipo, 'estado', ca.estado,
        'contorno', extensions.st_asgeojson(ca.contorno, 6)::jsonb))
      from casas ca), '[]'::jsonb)
  ) into resultado;
  return resultado;
end;
$$;

revoke execute on function public.analise_mapa(uuid[]) from public, anon;
grant execute on function public.analise_mapa(uuid[]) to authenticated;

-- Território para o campo: agora com as quadras já dadas como feitas neste registro.
create or replace function public.territorio_para_campo(territorio uuid, saida bigint, semana_ref date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  resultado jsonb;
begin
  if not public.pode_ver_territorio_campo() then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.territorios t where t.id = territorio and t.congregacao_id = c) then
    raise exception 'Território não encontrado.';
  end if;

  select jsonb_build_object(
    'id', t.id, 'numero', t.numero, 'nome', t.nome, 'tipo', t.tipo,
    'limite', extensions.st_asgeojson(t.limite, 7)::jsonb,
    'divisoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'nome', d.nome, 'ordem', d.ordem,
        'contorno', extensions.st_asgeojson(d.contorno, 7)::jsonb) order by d.ordem, d.id)
      from public.territorio_divisoes d where d.territorio_id = t.id
    ), '[]'::jsonb),
    'quadras_feitas', coalesce((
      select jsonb_agg(a.divisao_id)
      from public.territorio_atividades a
      join public.territorio_trabalhos w on w.id = a.trabalho_id
      where w.saida_id = saida and w.semana = semana_ref and w.territorio_id = t.id
        and a.divisao_id is not null
    ), '[]'::jsonb),
    'casas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'contorno', extensions.st_asgeojson(i.contorno, 7)::jsonb, 'numero', i.numero,
        'observacoes', case when public.cuida_territorios_da(c) then i.observacoes end,
        'nao_visitar', i.nao_visitar, 'tipo', i.tipo,
        'divisao_id', i.divisao_id, 'pai_id', coalesce(i.predio_id, i.condominio_id), 'nome', i.nome, 'bloco', i.bloco, 'andar', i.andar, 'marcavel', i.marcavel,
        'estado', coalesce(k.estado, (
          select cc.estado
          from public.territorio_compartilhamento_casas cc
          join public.territorio_compartilhamentos s on s.id = cc.compartilhamento_id
          where s.saida_id = saida and s.semana = semana_ref and s.congregacao_id = c and cc.imovel_id = i.id
          order by s.criado_em
          limit 1))
      ) order by i.criado_em, i.id)
      from public.territorio_imoveis i
      left join public.territorio_trabalhos w on w.saida_id = saida and w.semana = semana_ref and w.territorio_id = t.id
      left join public.territorio_trabalho_casas k on k.trabalho_id = w.id and k.imovel_id = i.id
      where i.territorio_id = t.id
    ), '[]'::jsonb)
  )
  into resultado
  from public.territorios t
  where t.id = territorio;
  return resultado;
end;
$$;

revoke execute on function public.territorio_para_campo(uuid, bigint, date) from public, anon;
grant execute on function public.territorio_para_campo(uuid, bigint, date) to authenticated;
