-- =====================================================================
-- 030: Casas e construções dos territórios (etapa 2)
--   * territorio_imoveis: contorno (Polygon, SRID 4326) de cada casa ou
--     construção de um território, com a origem (VIDA — Google, Microsoft
--     ou OSM —, OpenStreetMap ou manual), número, observações e
--     "não visitar". Mesmo acesso dos territórios (cuida_territorios_da).
--   * Grava-se só pelas funções: imoveis_do_territorio (leitura em
--     GeoJSON), salvar_imovel, excluir_imoveis e importar_imoveis (em
--     lotes; ignora o que já existe no mesmo lugar e o que cai fora do
--     território).
--   Decisões em docs/territorios.md.
-- =====================================================================

create table if not exists public.territorio_imoveis (
  id             uuid primary key default gen_random_uuid(),
  territorio_id  uuid not null references public.territorios (id) on delete cascade,
  contorno       extensions.geometry(Polygon, 4326) not null,
  origem         text not null default 'manual'
                 constraint territorio_imoveis_origem_check
                 check (origem in ('manual', 'osm', 'vida_google', 'vida_microsoft', 'vida_osm')),
  numero         text
                 constraint territorio_imoveis_numero_check check (numero is null or length(numero) <= 30),
  observacoes    text
                 constraint territorio_imoveis_observacoes_check check (observacoes is null or length(observacoes) <= 1000),
  nao_visitar    boolean not null default false,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid
);

create index if not exists territorio_imoveis_territorio_idx on public.territorio_imoveis (territorio_id);
create index if not exists territorio_imoveis_contorno_idx on public.territorio_imoveis using gist (contorno);

alter table public.territorio_imoveis enable row level security;
revoke all on public.territorio_imoveis from anon;
revoke insert, update, delete on public.territorio_imoveis from authenticated;

drop policy if exists "territorio_imoveis_select" on public.territorio_imoveis;
create policy "territorio_imoveis_select" on public.territorio_imoveis
  for select to authenticated
  using (
    exists (
      select 1 from public.territorios t
      where t.id = territorio_id and public.cuida_territorios_da(t.congregacao_id)
    )
  );

-- O território é desta congregação e o usuário cuida dos territórios?
create or replace function public.pode_editar_territorio(territorio uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.territorios t
    where t.id = territorio
      and t.congregacao_id = public.minha_congregacao_id()
      and public.cuida_territorios_da(t.congregacao_id)
  );
$$;

revoke execute on function public.pode_editar_territorio(uuid) from public, anon, authenticated;

-- Contorno de uma casa a partir do GeoJSON (Polygon ou MultiPolygon de uma
-- parte só); null se inválido.
create or replace function public.contorno_imovel(contorno_geojson jsonb)
returns extensions.geometry
language plpgsql
immutable
set search_path = ''
as $$
declare
  g extensions.geometry;
begin
  if coalesce(contorno_geojson ->> 'type', '') not in ('Polygon', 'MultiPolygon')
     or length(contorno_geojson::text) > 20000 then
    return null;
  end if;
  begin
    g := extensions.st_setsrid(extensions.st_geomfromgeojson(contorno_geojson::text), 4326);
  exception when others then
    return null;
  end;
  g := extensions.st_force2d(extensions.st_collectionextract(extensions.st_makevalid(g), 3));
  if extensions.st_isempty(g) or extensions.st_numgeometries(g) <> 1 then
    return null;
  end if;
  g := extensions.st_geometryn(g, 1);
  if extensions.st_npoints(g) > 500
     or extensions.st_xmin(g) < -180 or extensions.st_xmax(g) > 180
     or extensions.st_ymin(g) < -90 or extensions.st_ymax(g) > 90 then
    return null;
  end if;
  -- De 2 m² a 20.000 m² (galpões grandes cabem; erro de desenho não).
  if extensions.st_area(g::extensions.geography) not between 2 and 20000 then
    return null;
  end if;
  return g;
end;
$$;

revoke execute on function public.contorno_imovel(jsonb) from public, anon, authenticated;

-- Casas de um território (GeoJSON), para o mapa.
create or replace function public.imoveis_do_territorio(territorio uuid)
returns table (
  id uuid,
  contorno jsonb,
  origem text,
  numero text,
  observacoes text,
  nao_visitar boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não tem acesso a este território.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select i.id, extensions.st_asgeojson(i.contorno, 7)::jsonb, i.origem, i.numero, i.observacoes, i.nao_visitar
  from public.territorio_imoveis i
  where i.territorio_id = territorio
  order by i.criado_em, i.id;
end;
$$;

revoke execute on function public.imoveis_do_territorio(uuid) from public, anon;
grant execute on function public.imoveis_do_territorio(uuid) to authenticated;

-- Cria (imovel nulo, com contorno) ou altera uma casa. Sem contorno na
-- alteração, mantém o desenho e muda só os dados.
create or replace function public.salvar_imovel(
  imovel uuid,
  territorio uuid,
  contorno_geojson jsonb,
  numero_imovel text,
  observacoes_imovel text,
  nao_visitar_imovel boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  g extensions.geometry;
  salvo uuid;
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  if length(coalesce(numero_imovel, '')) > 30 then
    raise exception 'O número pode ter até 30 caracteres.';
  end if;
  if length(coalesce(observacoes_imovel, '')) > 1000 then
    raise exception 'As observações podem ter até 1000 caracteres.';
  end if;

  if contorno_geojson is not null then
    g := public.contorno_imovel(contorno_geojson);
    if g is null then
      raise exception 'O desenho da casa é inválido (de 2 m² a 20.000 m²).';
    end if;
    if not exists (
      select 1 from public.territorios t
      where t.id = territorio and extensions.st_intersects(t.limite, extensions.st_pointonsurface(g))
    ) then
      raise exception 'A casa precisa ficar dentro do território.';
    end if;
  end if;

  if imovel is null then
    if g is null then
      raise exception 'Desenhe a casa no mapa.';
    end if;
    if (select count(*) from public.territorio_imoveis i where i.territorio_id = territorio) >= 20000 then
      raise exception 'Este território já tem casas demais.';
    end if;
    insert into public.territorio_imoveis
      (territorio_id, contorno, origem, numero, observacoes, nao_visitar, atualizado_por)
    values
      (territorio, g, 'manual', nullif(btrim(numero_imovel), ''), nullif(btrim(observacoes_imovel), ''),
       coalesce(nao_visitar_imovel, false), auth.uid())
    returning id into salvo;
  else
    update public.territorio_imoveis
    set contorno = coalesce(g, contorno),
        numero = nullif(btrim(numero_imovel), ''),
        observacoes = nullif(btrim(observacoes_imovel), ''),
        nao_visitar = coalesce(nao_visitar_imovel, false),
        atualizado_em = now(),
        atualizado_por = auth.uid()
    where id = imovel and territorio_id = territorio
    returning id into salvo;
    if salvo is null then
      raise exception 'Casa não encontrada.';
    end if;
  end if;
  return salvo;
end;
$$;

revoke execute on function public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean) from public, anon;
grant execute on function public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean) to authenticated;

create or replace function public.excluir_imoveis(territorio uuid, imoveis uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(array_length(imoveis, 1), 0) > 10000 then
    raise exception 'Casas demais de uma vez.';
  end if;
  delete from public.territorio_imoveis
  where territorio_id = territorio and id = any (imoveis);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.excluir_imoveis(uuid, uuid[]) from public, anon;
grant execute on function public.excluir_imoveis(uuid, uuid[]) to authenticated;

-- Importa um lote (até 500) de casas: [{ "contorno": GeoJSON, "origem": … }].
-- Ignora as inválidas, as com o centro fora do território e as que cobrem
-- mais da metade de uma casa já cadastrada (ou vice-versa).
create or replace function public.importar_imoveis(territorio uuid, imoveis jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  limite_territorio extensions.geometry;
  item jsonb;
  g extensions.geometry;
  origem_item text;
  inseridos integer := 0;
  repetidos integer := 0;
  fora integer := 0;
  invalidos integer := 0;
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(imoveis) <> 'array' or jsonb_array_length(imoveis) > 500
     or pg_column_size(imoveis) > 5000000 then
    raise exception 'Envie no máximo 500 casas por vez.';
  end if;

  -- Uma importação por vez em cada território (evita duplicar) e teto de casas.
  perform 1 from public.territorios t where t.id = territorio for update;
  if (select count(*) from public.territorio_imoveis i where i.territorio_id = territorio)
     + jsonb_array_length(imoveis) > 20000 then
    raise exception 'Este território já tem casas demais.';
  end if;

  select t.limite into limite_territorio from public.territorios t where t.id = territorio;

  for item in select value from jsonb_array_elements(imoveis) loop
    origem_item := coalesce(item ->> 'origem', '');
    g := public.contorno_imovel(item -> 'contorno');
    if g is null or origem_item not in ('osm', 'vida_google', 'vida_microsoft', 'vida_osm') then
      invalidos := invalidos + 1;
    elsif not extensions.st_intersects(limite_territorio, extensions.st_pointonsurface(g)) then
      fora := fora + 1;
    elsif exists (
      select 1 from public.territorio_imoveis i
      where i.territorio_id = territorio
        and extensions.st_intersects(i.contorno, g)
        and extensions.st_area(extensions.st_intersection(i.contorno, g))
            > 0.5 * least(extensions.st_area(i.contorno), extensions.st_area(g))
    ) then
      repetidos := repetidos + 1;
    else
      insert into public.territorio_imoveis (territorio_id, contorno, origem, atualizado_por)
      values (territorio, g, origem_item, auth.uid());
      inseridos := inseridos + 1;
    end if;
  end loop;

  return jsonb_build_object('inseridos', inseridos, 'repetidos', repetidos, 'fora', fora, 'invalidos', invalidos);
end;
$$;

revoke execute on function public.importar_imoveis(uuid, jsonb) from public, anon;
grant execute on function public.importar_imoveis(uuid, jsonb) to authenticated;

-- Quantas casas cada território tem (para a lista).
create or replace function public.contagem_imoveis()
returns table (territorio_id uuid, casas integer, nao_visitar integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
begin
  if congregacao is null or not public.cuida_territorios_da(congregacao) then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select i.territorio_id, count(*)::integer, count(*) filter (where i.nao_visitar)::integer
  from public.territorio_imoveis i
  join public.territorios t on t.id = i.territorio_id
  where t.congregacao_id = congregacao
  group by i.territorio_id;
end;
$$;

revoke execute on function public.contagem_imoveis() from public, anon;
grant execute on function public.contagem_imoveis() to authenticated;
