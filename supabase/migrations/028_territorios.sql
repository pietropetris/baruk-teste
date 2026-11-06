-- =====================================================================
-- 028: Territórios (etapa 1: limites no mapa) e servo de territórios
--   * PostGIS: geometria no banco (sobreposição, área, e mais tarde "casas
--     dentro do território"). Fica no schema extensions; as funções usam
--     nomes qualificados (search_path vazio).
--   * servo_territorios: nova função de servo (servos_designados),
--     designada pelo superintendente de serviço.
--   * territorios: número, nome, tipo, observações e o limite (MultiPolygon,
--     SRID 4326). Leem a comissão de serviço e o servo de territórios
--     (cuida_territorios_da). Sem policy de escrita: grava-se só por
--     salvar_territorio / excluir_territorio, que convertem e validam o
--     GeoJSON. Mais tarde: dirigente da saída de campo e capitães.
--   Decisões em docs/territorios.md.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

-- Servo de territórios --------------------------------------------------------
alter table public.servos_designados drop constraint if exists servos_designados_funcao_check;
alter table public.servos_designados add constraint servos_designados_funcao_check
  check (funcao in ('servo_contas', 'servo_publicacoes', 'admin_conta_bancaria', 'servo_territorios'));

alter table public.historico_funcoes drop constraint if exists historico_funcoes_funcao_check;
alter table public.historico_funcoes add constraint historico_funcoes_funcao_check
  check (funcao in ('secretario', 'coordenador', 'superintendente_servico', 'superintendente_grupo',
                    'servo_contas', 'servo_publicacoes', 'admin_conta_bancaria', 'editor_designacoes',
                    'servo_territorios'));

-- Mesma função da 022, com o servo de territórios (designado pelo SS).
create or replace function public.designar_servo(congregacao integer, funcao_servo text, alvo uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if funcao_servo = 'servo_contas' then
    if not public.secretario_da(congregacao) then
      raise exception 'Apenas o secretário designa o servo de contas.' using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'servo_publicacoes' then
    if not public.superintendente_servico_da(congregacao) then
      raise exception 'Apenas o superintendente de serviço designa o servo de publicações.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'servo_territorios' then
    if not public.superintendente_servico_da(congregacao) then
      raise exception 'Apenas o superintendente de serviço designa o servo de territórios.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'admin_conta_bancaria' then
    if not public.coordenador_da(congregacao) then
      raise exception 'Apenas o coordenador designa o administrador da conta bancária.'
        using errcode = 'insufficient_privilege';
    end if;
  else
    raise exception 'Função inválida.';
  end if;

  if alvo is null then
    delete from public.servos_designados where congregacao_id = congregacao and funcao = funcao_servo;
    return;
  end if;

  if not exists (
    select 1 from public.pessoas
    where id = alvo
      and congregacao_id = congregacao
      and ativo
      and designacao in ('anciao', 'servo_ministerial')
  ) then
    raise exception 'Escolha um ancião ou servo ministerial ativo da congregação.';
  end if;

  insert into public.servos_designados (congregacao_id, funcao, pessoa_id)
  values (congregacao, funcao_servo, alvo)
  on conflict (congregacao_id, funcao)
  do update set pessoa_id = excluded.pessoa_id, designado_em = now()
  where public.servos_designados.pessoa_id <> excluded.pessoa_id;
end;
$$;

revoke execute on function public.designar_servo(integer, text, uuid) from public, anon;
grant execute on function public.designar_servo(integer, text, uuid) to authenticated;

-- O usuário atual cuida dos territórios desta congregação?
-- (comissão de serviço ou servo de territórios)
create or replace function public.cuida_territorios_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.ve_registros_da(congregacao)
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

revoke execute on function public.cuida_territorios_da(integer) from public, anon;
grant execute on function public.cuida_territorios_da(integer) to authenticated;

-- Territórios ---------------------------------------------------------------
create table if not exists public.territorios (
  id             uuid primary key default gen_random_uuid(),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  numero         text not null
                 constraint territorios_numero_check check (length(btrim(numero)) between 1 and 20),
  nome           text
                 constraint territorios_nome_check check (nome is null or length(nome) <= 120),
  tipo           text not null default 'urbano'
                 constraint territorios_tipo_check check (tipo in ('urbano', 'rural')),
  observacoes    text
                 constraint territorios_observacoes_check check (observacoes is null or length(observacoes) <= 2000),
  limite         extensions.geometry(MultiPolygon, 4326) not null,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid,
  constraint territorios_numero_unico unique (congregacao_id, numero)
);

create index if not exists territorios_limite_idx on public.territorios using gist (limite);

alter table public.territorios enable row level security;

drop policy if exists "territorios_select" on public.territorios;
create policy "territorios_select" on public.territorios
  for select to authenticated
  using (public.cuida_territorios_da(congregacao_id));

-- Lista para o mapa: limite em GeoJSON e área em m².
create or replace function public.territorios_mapa()
returns table (
  id uuid,
  numero text,
  nome text,
  tipo text,
  observacoes text,
  limite jsonb,
  area_m2 double precision,
  atualizado_em timestamptz
)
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
  select t.id, t.numero, t.nome, t.tipo, t.observacoes,
         extensions.st_asgeojson(t.limite, 7)::jsonb,
         extensions.st_area(t.limite::extensions.geography),
         t.atualizado_em
  from public.territorios t
  where t.congregacao_id = congregacao
  order by length(t.numero), t.numero;
end;
$$;

revoke execute on function public.territorios_mapa() from public, anon;
grant execute on function public.territorios_mapa() to authenticated;

-- Cria (territorio nulo) ou altera um território. O limite vem em GeoJSON
-- (Polygon ou MultiPolygon, lon/lat); o banco corrige pequenas falhas do
-- desenho. Devolve o id e os números dos territórios que se sobrepõem.
create or replace function public.salvar_territorio(
  territorio uuid,
  numero_territorio text,
  nome_territorio text,
  tipo_territorio text,
  observacoes_territorio text,
  limite_geojson jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
  geometria extensions.geometry;
  area double precision;
  salvo uuid;
  sobrepostos text[];
begin
  if congregacao is null or not public.cuida_territorios_da(congregacao) then
    raise exception 'Você não pode editar os territórios.' using errcode = 'insufficient_privilege';
  end if;

  if territorio is not null and not exists (
    select 1 from public.territorios where id = territorio and congregacao_id = congregacao
  ) then
    raise exception 'Território não encontrado.';
  end if;

  if numero_territorio is null or btrim(numero_territorio) = '' then
    raise exception 'Informe o número do território.';
  end if;

  if coalesce(limite_geojson ->> 'type', '') not in ('Polygon', 'MultiPolygon') then
    raise exception 'Desenhe o limite do território no mapa.';
  end if;
  if length(limite_geojson::text) > 1000000 then
    raise exception 'O desenho do limite é grande demais.';
  end if;
  if coalesce(tipo_territorio, 'urbano') not in ('urbano', 'rural') then
    raise exception 'Tipo de território inválido.';
  end if;
  if length(btrim(numero_territorio)) > 20 then
    raise exception 'O número do território pode ter até 20 caracteres.';
  end if;
  if length(coalesce(nome_territorio, '')) > 120 then
    raise exception 'O nome do território pode ter até 120 caracteres.';
  end if;
  if length(coalesce(observacoes_territorio, '')) > 2000 then
    raise exception 'As observações podem ter até 2000 caracteres.';
  end if;

  begin
    geometria := extensions.st_setsrid(extensions.st_geomfromgeojson(limite_geojson::text), 4326);
  exception when others then
    raise exception 'O desenho do limite é inválido.';
  end;

  geometria := extensions.st_multi(
    extensions.st_collectionextract(extensions.st_makevalid(geometria), 3)
  );
  if extensions.st_isempty(geometria) then
    raise exception 'O desenho do limite é inválido.';
  end if;
  geometria := extensions.st_force2d(geometria);
  if extensions.st_xmin(geometria) < -180 or extensions.st_xmax(geometria) > 180
     or extensions.st_ymin(geometria) < -90 or extensions.st_ymax(geometria) > 90 then
    raise exception 'O desenho do limite é inválido.';
  end if;
  if extensions.st_npoints(geometria) > 50000 then
    raise exception 'O desenho do limite tem pontos demais.';
  end if;

  area := extensions.st_area(geometria::extensions.geography);
  if area < 100 then
    raise exception 'O território está pequeno demais (menos de 100 m²).';
  end if;
  if area > 2000000000 then
    raise exception 'O território está grande demais.';
  end if;

  if exists (
    select 1 from public.territorios
    where congregacao_id = congregacao
      and numero = btrim(numero_territorio)
      and id is distinct from territorio
  ) then
    raise exception 'Já existe um território com o número %.', btrim(numero_territorio);
  end if;

  if territorio is null then
    insert into public.territorios
      (congregacao_id, numero, nome, tipo, observacoes, limite, atualizado_por)
    values
      (congregacao, btrim(numero_territorio), nullif(btrim(nome_territorio), ''),
       coalesce(tipo_territorio, 'urbano'), nullif(btrim(observacoes_territorio), ''),
       geometria, auth.uid())
    returning id into salvo;
  else
    update public.territorios
    set numero = btrim(numero_territorio),
        nome = nullif(btrim(nome_territorio), ''),
        tipo = coalesce(tipo_territorio, 'urbano'),
        observacoes = nullif(btrim(observacoes_territorio), ''),
        limite = geometria,
        atualizado_em = now(),
        atualizado_por = auth.uid()
    where id = territorio
    returning id into salvo;
  end if;

  -- Sobreposição real (mais de 1 m²): bordas que só se tocam não contam.
  -- Uma falha rara de topologia não impede o salvamento.
  begin
  select coalesce(array_agg(t.numero order by length(t.numero), t.numero), '{}')
  into sobrepostos
  from public.territorios t
  where t.congregacao_id = congregacao
    and t.id <> salvo
    and extensions.st_intersects(t.limite, geometria)
    and extensions.st_area(extensions.st_intersection(t.limite, geometria)::extensions.geography) > 1;

  exception when others then
    sobrepostos := '{}';
  end;

  return jsonb_build_object('id', salvo, 'sobrepostos', to_jsonb(sobrepostos));
end;
$$;

revoke execute on function public.salvar_territorio(uuid, text, text, text, text, jsonb) from public, anon;
grant execute on function public.salvar_territorio(uuid, text, text, text, text, jsonb) to authenticated;

create or replace function public.excluir_territorio(territorio uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
begin
  if congregacao is null or not public.cuida_territorios_da(congregacao) then
    raise exception 'Você não pode editar os territórios.' using errcode = 'insufficient_privilege';
  end if;

  delete from public.territorios where id = territorio and congregacao_id = congregacao;
  if not found then
    raise exception 'Território não encontrado.';
  end if;
end;
$$;

revoke execute on function public.excluir_territorio(uuid) from public, anon;
grant execute on function public.excluir_territorio(uuid) to authenticated;
