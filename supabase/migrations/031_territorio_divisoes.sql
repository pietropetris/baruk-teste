-- =====================================================================
-- 031: Quadras e partes internas dos territórios
--   * territorio_divisoes: divisões desenhadas dentro de um território.
--     No urbano são as quadras; no rural, partes internas (a quadra é
--     opcional nos dois). `ordem` é a sequência em que as designações
--     passam por elas (etapa seguinte). O contorno é recortado pelo limite
--     do território.
--   * territorio_imoveis.divisao_id: a casa pertence à divisão que contém o
--     seu ponto interno. Calculado pelo banco ao gravar a casa (trigger) e
--     de novo ao salvar ou excluir uma divisão; a UI não escolhe.
--   * Grava-se só pelas funções salvar_divisao, reordenar_divisoes e
--     excluir_divisao (mesmo acesso dos territórios: cuida_territorios_da).
--   * "Não visitar": só o superintendente de serviço, o servo de territórios
--     e os superintendentes de grupo criam, alteram, movem ou excluem a
--     casa marcada (salvar_imovel, excluir_imoveis). Os SGs só chegam a essas
--     funções quando tiverem acesso ao território (etapa seguinte).
--   Decisões em docs/territorios.md.
-- =====================================================================

create table if not exists public.territorio_divisoes (
  id             uuid primary key default gen_random_uuid(),
  territorio_id  uuid not null references public.territorios (id) on delete cascade,
  nome           text not null
                 constraint territorio_divisoes_nome_check check (length(btrim(nome)) between 1 and 60),
  ordem          integer not null default 0,
  contorno       extensions.geometry(MultiPolygon, 4326) not null,
  observacoes    text
                 constraint territorio_divisoes_observacoes_check check (observacoes is null or length(observacoes) <= 1000),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid,
  constraint territorio_divisoes_nome_unico unique (territorio_id, nome)
);

create index if not exists territorio_divisoes_territorio_idx on public.territorio_divisoes (territorio_id, ordem);
create index if not exists territorio_divisoes_contorno_idx on public.territorio_divisoes using gist (contorno);

alter table public.territorio_divisoes enable row level security;
revoke all on public.territorio_divisoes from anon;
revoke all on public.territorio_divisoes from authenticated;
grant select on public.territorio_divisoes to authenticated;
revoke truncate, references, trigger on public.territorio_imoveis, public.territorios from authenticated;

drop policy if exists "territorio_divisoes_select" on public.territorio_divisoes;
create policy "territorio_divisoes_select" on public.territorio_divisoes
  for select to authenticated
  using (
    exists (
      select 1 from public.territorios t
      where t.id = territorio_id and public.cuida_territorios_da(t.congregacao_id)
    )
  );

alter table public.territorio_imoveis
  add column if not exists divisao_id uuid references public.territorio_divisoes (id) on delete set null;

create index if not exists territorio_imoveis_divisao_idx on public.territorio_imoveis (divisao_id);

-- A divisão (a primeira na ordem) que contém o ponto interno de uma casa.
create or replace function public.divisao_da_casa(territorio uuid, casa extensions.geometry)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
  from public.territorio_divisoes d
  where d.territorio_id = territorio
    and extensions.st_intersects(d.contorno, extensions.st_pointonsurface(casa))
  order by d.ordem, d.id
  limit 1;
$$;

revoke execute on function public.divisao_da_casa(uuid, extensions.geometry) from public, anon, authenticated;

create or replace function public.atribuir_divisao_casa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.divisao_id := public.divisao_da_casa(new.territorio_id, new.contorno);
  return new;
end;
$$;

revoke execute on function public.atribuir_divisao_casa() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_divisao on public.territorio_imoveis;
create trigger territorio_imoveis_divisao
  before insert or update of contorno, territorio_id on public.territorio_imoveis
  for each row execute function public.atribuir_divisao_casa();

-- Recalcula a divisão de todas as casas de um território.
create or replace function public.reatribuir_casas(territorio uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  with novo as (
    select i.id, public.divisao_da_casa(i.territorio_id, i.contorno) as divisao
    from public.territorio_imoveis i
    where i.territorio_id = territorio
  )
  update public.territorio_imoveis i
  set divisao_id = n.divisao
  from novo n
  where n.id = i.id and i.divisao_id is distinct from n.divisao;
$$;

revoke execute on function public.reatribuir_casas(uuid) from public, anon, authenticated;

-- Contorno de uma divisão a partir do GeoJSON, recortado pelo território;
-- null se inválido ou fora dele.
create or replace function public.contorno_divisao(contorno_geojson jsonb, territorio uuid)
returns extensions.geometry
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  g extensions.geometry;
  limite_territorio extensions.geometry;
begin
  if coalesce(contorno_geojson ->> 'type', '') not in ('Polygon', 'MultiPolygon')
     or length(contorno_geojson::text) > 200000 then
    return null;
  end if;
  begin
    g := extensions.st_setsrid(extensions.st_geomfromgeojson(contorno_geojson::text), 4326);
  exception when others then
    return null;
  end;
  g := extensions.st_force2d(extensions.st_collectionextract(extensions.st_makevalid(g), 3));
  if extensions.st_isempty(g) or extensions.st_npoints(g) > 5000
     or extensions.st_xmin(g) < -180 or extensions.st_xmax(g) > 180
     or extensions.st_ymin(g) < -90 or extensions.st_ymax(g) > 90 then
    return null;
  end if;

  select t.limite into limite_territorio from public.territorios t where t.id = territorio;
  if limite_territorio is null then
    return null;
  end if;
  begin
    g := extensions.st_collectionextract(
      extensions.st_makevalid(extensions.st_intersection(g, limite_territorio)), 3);
  exception when others then
    return null;
  end;
  if extensions.st_isempty(g) or extensions.st_area(g::extensions.geography) < 10 then
    return null;
  end if;
  return extensions.st_multi(g);
end;
$$;

revoke execute on function public.contorno_divisao(jsonb, uuid) from public, anon, authenticated;

-- Divisões de um território (GeoJSON) com a contagem de casas.
create or replace function public.divisoes_do_territorio(territorio uuid)
returns table (
  id uuid,
  nome text,
  ordem integer,
  contorno jsonb,
  observacoes text,
  casas integer,
  area_m2 double precision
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
  select d.id, d.nome, d.ordem, extensions.st_asgeojson(d.contorno, 7)::jsonb, d.observacoes,
         (select count(*)::integer from public.territorio_imoveis i where i.divisao_id = d.id),
         extensions.st_area(d.contorno::extensions.geography)
  from public.territorio_divisoes d
  where d.territorio_id = territorio
  order by d.ordem, d.id;
end;
$$;

revoke execute on function public.divisoes_do_territorio(uuid) from public, anon;
grant execute on function public.divisoes_do_territorio(uuid) to authenticated;

-- Cria (divisao nula, com contorno) ou altera uma divisão. Sem contorno na
-- alteração, mantém o desenho e muda só os dados.
create or replace function public.salvar_divisao(
  divisao uuid,
  territorio uuid,
  nome_divisao text,
  contorno_geojson jsonb,
  observacoes_divisao text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  g extensions.geometry;
  salvo uuid;
  nome_limpo text := btrim(coalesce(nome_divisao, ''));
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  if nome_limpo = '' or length(nome_limpo) > 60 then
    raise exception 'Informe o nome (até 60 caracteres).';
  end if;
  if length(coalesce(observacoes_divisao, '')) > 1000 then
    raise exception 'As observações podem ter até 1000 caracteres.';
  end if;

  -- Uma gravação por vez em cada território (ordem e limite de divisões).
  perform 1 from public.territorios t where t.id = territorio for update;

  if contorno_geojson is not null then
    g := public.contorno_divisao(contorno_geojson, territorio);
    if g is null then
      raise exception 'O desenho é inválido ou está fora do território.';
    end if;
  end if;

  if exists (
    select 1 from public.territorio_divisoes d
    where d.territorio_id = territorio and d.nome = nome_limpo and d.id is distinct from divisao
  ) then
    raise exception 'Já existe uma divisão chamada "%" neste território.', nome_limpo;
  end if;

  if divisao is null then
    if g is null then
      raise exception 'Desenhe a divisão no mapa.';
    end if;
    if (select count(*) from public.territorio_divisoes d where d.territorio_id = territorio) >= 300 then
      raise exception 'Este território já tem divisões demais.';
    end if;
    insert into public.territorio_divisoes (territorio_id, nome, ordem, contorno, observacoes, atualizado_por)
    values (
      territorio, nome_limpo,
      coalesce((select max(d.ordem) from public.territorio_divisoes d where d.territorio_id = territorio), 0) + 1,
      g, nullif(btrim(observacoes_divisao), ''), auth.uid()
    )
    returning id into salvo;
  else
    update public.territorio_divisoes
    set nome = nome_limpo,
        contorno = coalesce(g, contorno),
        observacoes = nullif(btrim(observacoes_divisao), ''),
        atualizado_em = now(),
        atualizado_por = auth.uid()
    where id = divisao and territorio_id = territorio
    returning id into salvo;
    if salvo is null then
      raise exception 'Divisão não encontrada.';
    end if;
  end if;

  perform public.reatribuir_casas(territorio);
  return salvo;
end;
$$;

revoke execute on function public.salvar_divisao(uuid, uuid, text, jsonb, text) from public, anon;
grant execute on function public.salvar_divisao(uuid, uuid, text, jsonb, text) to authenticated;

-- Define a sequência das divisões: a lista traz todas, na nova ordem.
create or replace function public.reordenar_divisoes(territorio uuid, divisoes uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.territorios t where t.id = territorio for update;

  if coalesce(array_length(divisoes, 1), 0) <> (
       select count(*) from public.territorio_divisoes d where d.territorio_id = territorio
     )
     or exists (
       select 1 from unnest(divisoes) as x(id)
       where not exists (
         select 1 from public.territorio_divisoes d where d.id = x.id and d.territorio_id = territorio
       )
     )
     or (select count(distinct x) from unnest(divisoes) as x) <> array_length(divisoes, 1) then
    raise exception 'A lista de divisões não confere. Atualize a tela e tente de novo.';
  end if;

  update public.territorio_divisoes d
  set ordem = o.posicao, atualizado_em = now(), atualizado_por = auth.uid()
  from unnest(divisoes) with ordinality as o(id, posicao)
  where d.id = o.id and d.ordem <> o.posicao;

  perform public.reatribuir_casas(territorio);
end;
$$;

revoke execute on function public.reordenar_divisoes(uuid, uuid[]) from public, anon;
grant execute on function public.reordenar_divisoes(uuid, uuid[]) to authenticated;

-- Exclui a divisão; as casas dela passam para outra que as contenha ou ficam sem.
create or replace function public.excluir_divisao(territorio uuid, divisao uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.territorios t where t.id = territorio for update;
  delete from public.territorio_divisoes where id = divisao and territorio_id = territorio;
  if not found then
    raise exception 'Divisão não encontrada.';
  end if;
  perform public.reatribuir_casas(territorio);
end;
$$;

revoke execute on function public.excluir_divisao(uuid, uuid) from public, anon;
grant execute on function public.excluir_divisao(uuid, uuid) to authenticated;

-- "Não visitar" -----------------------------------------------------------------
-- Quem cria ou altera: superintendente de serviço, servo de territórios e
-- superintendentes de grupo da congregação.
create or replace function public.pode_marcar_nao_visitar(congregacao integer)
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
    )
    or exists (
      select 1
      from public.grupos g
      join public.pessoas p on p.id = g.superintendente_id
      where g.congregacao_id = congregacao
        and p.usuario_id = (select auth.uid())
        and p.ativo
    );
$$;

revoke execute on function public.pode_marcar_nao_visitar(integer) from public, anon, authenticated;

-- Para a tela: o usuário atual pode marcar "não visitar"?
create or replace function public.posso_marcar_nao_visitar()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.pode_marcar_nao_visitar(public.minha_congregacao_id()), false);
$$;

revoke execute on function public.posso_marcar_nao_visitar() from public, anon;
grant execute on function public.posso_marcar_nao_visitar() to authenticated;

-- Casas de um território (GeoJSON), agora com a divisão.
drop function if exists public.imoveis_do_territorio(uuid);
create function public.imoveis_do_territorio(territorio uuid)
returns table (
  id uuid,
  contorno jsonb,
  origem text,
  numero text,
  observacoes text,
  nao_visitar boolean,
  divisao_id uuid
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
  select i.id, extensions.st_asgeojson(i.contorno, 7)::jsonb, i.origem, i.numero, i.observacoes,
         i.nao_visitar, i.divisao_id
  from public.territorio_imoveis i
  where i.territorio_id = territorio
  order by i.criado_em, i.id;
end;
$$;

revoke execute on function public.imoveis_do_territorio(uuid) from public, anon;
grant execute on function public.imoveis_do_territorio(uuid) to authenticated;

-- Mesma função da 030, mas "não visitar" só muda para quem pode_marcar_nao_visitar
-- (nao_visitar_imovel nulo mantém o valor atual).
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
  atual boolean;
  congregacao integer := public.minha_congregacao_id();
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
    if coalesce(nao_visitar_imovel, false) and not public.pode_marcar_nao_visitar(congregacao) then
      raise exception 'Só o superintendente de serviço, o servo de territórios e os superintendentes de grupo marcam "não visitar".'
        using errcode = 'insufficient_privilege';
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
    select i.nao_visitar into atual
    from public.territorio_imoveis i
    where i.id = imovel and i.territorio_id = territorio;
    if atual is null then
      raise exception 'Casa não encontrada.';
    end if;
    if nao_visitar_imovel is not null and nao_visitar_imovel <> atual
       and not public.pode_marcar_nao_visitar(congregacao) then
      raise exception 'Só o superintendente de serviço, o servo de territórios e os superintendentes de grupo alteram "não visitar".'
        using errcode = 'insufficient_privilege';
    end if;
    if atual and g is not null and not public.pode_marcar_nao_visitar(congregacao) then
      raise exception 'Só o superintendente de serviço, o servo de territórios e os superintendentes de grupo movem casas marcadas "não visitar".'
        using errcode = 'insufficient_privilege';
    end if;
    update public.territorio_imoveis
    set contorno = coalesce(g, contorno),
        numero = nullif(btrim(numero_imovel), ''),
        observacoes = nullif(btrim(observacoes_imovel), ''),
        nao_visitar = coalesce(nao_visitar_imovel, atual),
        atualizado_em = now(),
        atualizado_por = auth.uid()
    where id = imovel and territorio_id = territorio
    returning id into salvo;
  end if;
  return salvo;
end;
$$;

revoke execute on function public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean) from public, anon;
grant execute on function public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean) to authenticated;

-- Mesma função da 030, mas apagar uma casa marcada "não visitar" também só vale
-- para quem pode_marcar_nao_visitar (senão excluir e recriar burlaria a regra).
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
  if not public.pode_marcar_nao_visitar(public.minha_congregacao_id()) and exists (
    select 1 from public.territorio_imoveis i
    where i.territorio_id = territorio and i.id = any (imoveis) and i.nao_visitar
  ) then
    raise exception 'Casa marcada como "não visitar" só é excluída pelo superintendente de serviço, pelo servo de territórios ou por um superintendente de grupo.'
      using errcode = 'insufficient_privilege';
  end if;
  delete from public.territorio_imoveis
  where territorio_id = territorio and id = any (imoveis);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.excluir_imoveis(uuid, uuid[]) from public, anon;
grant execute on function public.excluir_imoveis(uuid, uuid[]) to authenticated;

-- Casas já cadastradas passam a ter a divisão (a tabela de divisões está vazia
-- numa instalação nova; o recálculo é barato e idempotente).
update public.territorio_imoveis i
set divisao_id = public.divisao_da_casa(i.territorio_id, i.contorno)
where exists (select 1 from public.territorio_divisoes d where d.territorio_id = i.territorio_id);
