-- =====================================================================
-- 041: Prédios (unidades) e condomínios horizontais nos territórios
--   * Prédio (tipo 'predio'): um retângulo no mapa, com unidades (apartamentos)
--     dentro. As unidades são linhas de territorio_imoveis (tipo 'unidade',
--     predio_id), com o mesmo contorno do prédio; o registro do trabalho, o
--     "não visitar", os capitães e a fila offline continuam usando imovel_id.
--     Quem é marcado em campo são as unidades; o prédio com unidades não é
--     marcável (marcavel = false). Prédio sem unidades funciona como uma casa.
--   * Condomínio horizontal (tipo 'condominio'): só o perímetro; as casas dentro
--     dele ficam ligadas por condominio_id (calculado pelo ponto interno da casa,
--     como a quadra). O condomínio nunca é marcado nem contado como casa.
--     "Não visitar" no prédio ou no condomínio vale para tudo o que há dentro.
--   * Unidades por salvar_unidades (lista completa; o gerador de rótulos fica
--     no app). Sem observações nem nomes de moradores, como nas casas (040).
--   * Unidade que já tem registro de trabalho não pode ser excluída (nem pelo prédio).
--   * Cobertura do território continua vindo só de territorio_trabalhos.concluida.
--   * imoveis_do_territorio e salvar_imovel mudam de assinatura/regras;
--     territorio_para_campo e compartilhamento_para_capitao devolvem pai_id e
--     marcavel; as contagens de casas ignoram unidades e condomínios.
-- =====================================================================

alter table public.territorio_imoveis
  add column if not exists predio_id uuid references public.territorio_imoveis (id) on delete cascade,
  add column if not exists condominio_id uuid references public.territorio_imoveis (id) on delete set null,
  add column if not exists marcavel boolean not null default true;

create index if not exists territorio_imoveis_predio_idx on public.territorio_imoveis (predio_id) where predio_id is not null;
create index if not exists territorio_imoveis_condominio_idx on public.territorio_imoveis (condominio_id) where condominio_id is not null;

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_tipo_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_tipo_check
  check (tipo in ('casa', 'moradia_irmao', 'salao', 'predio', 'condominio', 'unidade'));

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_unidade_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_unidade_check
  check ((tipo = 'unidade') = (predio_id is not null));

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_condominio_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_condominio_check
  check (condominio_id is null or tipo in ('casa', 'moradia_irmao', 'salao', 'predio'));

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_marcavel_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_marcavel_check
  check (tipo <> 'condominio' or not marcavel);

-- Contorno com área máxima à escolha (condomínio é maior que uma casa).
create or replace function public.contorno_imovel(contorno_geojson jsonb, area_maxima double precision)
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
  -- De 2 m² até a área máxima (galpões grandes cabem; erro de desenho não).
  if extensions.st_area(g::extensions.geography) not between 2 and area_maxima then
    return null;
  end if;
  return g;
end;
$$;

revoke execute on function public.contorno_imovel(jsonb, double precision) from public, anon, authenticated;

-- A versão de sempre: de 2 m² a 20.000 m².
create or replace function public.contorno_imovel(contorno_geojson jsonb)
returns extensions.geometry
language sql
immutable
set search_path = ''
as $$
  select public.contorno_imovel(contorno_geojson, 20000);
$$;

-- ---------------------------------------------------------------------
-- Regras e gatilhos
-- ---------------------------------------------------------------------

-- Confere o prédio/condomínio da linha; a unidade copia o contorno do prédio.
-- (Nome com "a_" para rodar antes do gatilho que atribui a quadra.)
create or replace function public.validar_pai_imovel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  pai public.territorio_imoveis%rowtype;
begin
  -- Condomínio nunca é marcável; prédio só enquanto não tem unidades.
  new.marcavel := new.tipo <> 'condominio'
    and not exists (select 1 from public.territorio_imoveis u where u.predio_id = new.id);
  if new.predio_id is not null then
    select * into pai from public.territorio_imoveis p where p.id = new.predio_id;
    if not found or pai.tipo <> 'predio' or pai.territorio_id <> new.territorio_id then
      raise exception 'Prédio inválido para esta unidade.';
    end if;
    new.contorno := pai.contorno;
    new.tipo := 'unidade';
  end if;
  if new.condominio_id is not null then
    select * into pai from public.territorio_imoveis p where p.id = new.condominio_id;
    if not found or pai.tipo <> 'condominio' or pai.territorio_id <> new.territorio_id then
      raise exception 'Condomínio inválido para esta casa.';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_pai_imovel() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_a_pai on public.territorio_imoveis;
create trigger territorio_imoveis_a_pai
  before insert or update of predio_id, condominio_id, tipo, territorio_id on public.territorio_imoveis
  for each row execute function public.validar_pai_imovel();

-- O prédio só é marcável enquanto não tem unidades.
create or replace function public.sincronizar_predio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  alvo uuid;
begin
  for alvo in
    select distinct x from unnest(array[
      case when tg_op in ('UPDATE', 'DELETE') then old.predio_id end,
      case when tg_op in ('UPDATE', 'INSERT') then new.predio_id end
    ]) as x
    where x is not null
  loop
    update public.territorio_imoveis p
    set marcavel = not exists (select 1 from public.territorio_imoveis u where u.predio_id = p.id)
    where p.id = alvo and p.tipo = 'predio';
  end loop;
  return null;
end;
$$;

revoke execute on function public.sincronizar_predio() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_sincroniza_predio on public.territorio_imoveis;
create trigger territorio_imoveis_sincroniza_predio
  after insert or delete or update of predio_id on public.territorio_imoveis
  for each row execute function public.sincronizar_predio();

-- Unidade com registro de trabalho não se exclui (o histórico do campo fica).
create or replace function public.bloquear_exclusao_unidade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.territorio_trabalho_casas k where k.imovel_id = old.id)
     or exists (select 1 from public.territorio_compartilhamento_casas k where k.imovel_id = old.id) then
    raise exception 'A unidade % já tem registro de trabalho e não pode ser excluída.', coalesce(old.numero, '');
  end if;
  return old;
end;
$$;

revoke execute on function public.bloquear_exclusao_unidade() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_bloqueia_exclusao_unidade on public.territorio_imoveis;
create trigger territorio_imoveis_bloqueia_exclusao_unidade
  before delete on public.territorio_imoveis
  for each row when (old.tipo = 'unidade')
  execute function public.bloquear_exclusao_unidade();

-- Mexeu no desenho do prédio: as unidades acompanham.
create or replace function public.acompanhar_contorno_predio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.territorio_imoveis u set contorno = new.contorno where u.predio_id = new.id;
  return null;
end;
$$;

revoke execute on function public.acompanhar_contorno_predio() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_contorno_predio on public.territorio_imoveis;
create trigger territorio_imoveis_contorno_predio
  after update of contorno on public.territorio_imoveis
  for each row when (new.tipo = 'predio')
  execute function public.acompanhar_contorno_predio();

-- "Não visitar" no prédio ou condomínio vale para tudo o que há dentro.
create or replace function public.propagar_nao_visitar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.territorio_imoveis f
  set nao_visitar = new.nao_visitar, atualizado_em = now(), atualizado_por = new.atualizado_por
  where (f.predio_id = new.id or f.condominio_id = new.id) and f.nao_visitar is distinct from new.nao_visitar;
  return null;
end;
$$;

revoke execute on function public.propagar_nao_visitar() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_propaga_nao_visitar on public.territorio_imoveis;
create trigger territorio_imoveis_propaga_nao_visitar
  after update of nao_visitar on public.territorio_imoveis
  for each row when (new.tipo in ('predio', 'condominio') and old.nao_visitar is distinct from new.nao_visitar)
  execute function public.propagar_nao_visitar();

-- Liga cada casa ao condomínio que contém o seu ponto interno (e desliga a que
-- saiu). Casa nova num condomínio "não visitar" já nasce "não visitar".
create or replace function public.reatribuir_condominios(territorio uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.territorio_imoveis c where c.territorio_id = territorio and c.tipo = 'condominio'
  ) and not exists (
    select 1 from public.territorio_imoveis i where i.territorio_id = territorio and i.condominio_id is not null
  ) then
    return;
  end if;
  with novo as (
    select i.id,
           c.id as condominio,
           coalesce(c.nao_visitar, false) as bloqueado
    from public.territorio_imoveis i
    left join lateral (
      select k.id, k.nao_visitar
      from public.territorio_imoveis k
      where k.territorio_id = i.territorio_id and k.tipo = 'condominio'
        and extensions.st_intersects(k.contorno, extensions.st_pointonsurface(i.contorno))
      order by k.criado_em, k.id
      limit 1
    ) c on true
    where i.territorio_id = territorio and i.tipo in ('casa', 'moradia_irmao', 'salao', 'predio')
  )
  update public.territorio_imoveis i
  set condominio_id = n.condominio,
      nao_visitar = i.nao_visitar or (n.bloqueado and i.condominio_id is distinct from n.condominio)
  from novo n
  where n.id = i.id and i.condominio_id is distinct from n.condominio;
end;
$$;

revoke execute on function public.reatribuir_condominios(uuid) from public, anon, authenticated;

-- Unidades de um prédio: recebe a lista completa [{ "id": uuid|null, "numero": "101" }].
-- Quem tem id é renomeado; sem id, é criada; a que ficou de fora é excluída
-- (junto com o que foi registrado nela). Lista vazia tira todas as unidades.
create or replace function public.salvar_unidades(predio uuid, unidades jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.territorio_imoveis%rowtype;
  item jsonb;
  rotulos text[] := '{}';
  rotulo text;
  mantidos uuid[] := '{}';
  id_item uuid;
  total integer;
begin
  select * into p from public.territorio_imoveis x where x.id = predio;
  if not found or p.tipo <> 'predio' then
    raise exception 'Prédio não encontrado.';
  end if;
  if not public.pode_editar_territorio(p.territorio_id) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(coalesce(unidades, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(unidades, '[]'::jsonb)) > 500 then
    raise exception 'Um prédio pode ter até 500 unidades.';
  end if;

  for item in select value from jsonb_array_elements(coalesce(unidades, '[]'::jsonb)) loop
    rotulo := btrim(coalesce(item ->> 'numero', ''));
    if rotulo = '' or length(rotulo) > 30 then
      raise exception 'Cada unidade precisa de um número de até 30 caracteres.';
    end if;
    if lower(rotulo) = any (rotulos) then
      raise exception 'A unidade "%" aparece mais de uma vez.', rotulo;
    end if;
    rotulos := rotulos || lower(rotulo);
    id_item := nullif(item ->> 'id', '')::uuid;
    if id_item is not null then
      if not exists (select 1 from public.territorio_imoveis u where u.id = id_item and u.predio_id = predio) then
        raise exception 'Uma das unidades não pertence a este prédio.';
      end if;
      if id_item = any (mantidos) then
        raise exception 'Unidade repetida na lista.';
      end if;
      mantidos := mantidos || id_item;
    end if;
  end loop;

  delete from public.territorio_imoveis u where u.predio_id = predio and not (u.id = any (mantidos));

  for item in select value from jsonb_array_elements(coalesce(unidades, '[]'::jsonb)) loop
    rotulo := btrim(item ->> 'numero');
    id_item := nullif(item ->> 'id', '')::uuid;
    if id_item is not null then
      update public.territorio_imoveis u
      set numero = rotulo, atualizado_em = now(), atualizado_por = auth.uid()
      where u.id = id_item and u.numero is distinct from rotulo;
    else
      insert into public.territorio_imoveis
        (territorio_id, contorno, origem, numero, nao_visitar, tipo, predio_id, atualizado_por)
      values
        (p.territorio_id, p.contorno, 'manual', rotulo, p.nao_visitar, 'unidade', predio, auth.uid());
    end if;
  end loop;

  select count(*)::integer into total from public.territorio_imoveis u where u.predio_id = predio;
  return total;
end;
$$;

revoke execute on function public.salvar_unidades(uuid, jsonb) from public, anon;
grant execute on function public.salvar_unidades(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Funções existentes, com as regras novas
-- ---------------------------------------------------------------------

-- Casas do território, agora com pai_id (prédio ou condomínio) e marcavel (a assinatura muda).
drop function if exists public.imoveis_do_territorio(uuid);
create function public.imoveis_do_territorio(territorio uuid)
returns table (
  id uuid,
  contorno jsonb,
  origem text,
  numero text,
  observacoes text,
  nao_visitar boolean,
  divisao_id uuid,
  tipo text,
  pai_id uuid,
  marcavel boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.pode_ver_territorio(territorio) then
    raise exception 'Você não tem acesso a este território.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select i.id, extensions.st_asgeojson(i.contorno, 7)::jsonb, i.origem, i.numero,
         case when public.cuida_territorios_da(public.minha_congregacao_id()) then i.observacoes end,
         i.nao_visitar, i.divisao_id, i.tipo, coalesce(i.predio_id, i.condominio_id), i.marcavel
  from public.territorio_imoveis i
  where i.territorio_id = territorio
  order by i.criado_em, i.id;
end;
$$;

revoke execute on function public.imoveis_do_territorio(uuid) from public, anon;
grant execute on function public.imoveis_do_territorio(uuid) to authenticated;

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
  if not public.pode_ver_territorio(territorio) then
    raise exception 'Você não tem acesso a este território.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select d.id, d.nome, d.ordem, extensions.st_asgeojson(d.contorno, 7)::jsonb,
         case when public.cuida_territorios_da(public.minha_congregacao_id()) then d.observacoes end,
         (select count(*)::integer from public.territorio_imoveis i where i.divisao_id = d.id and i.tipo not in ('unidade', 'condominio')),
         extensions.st_area(d.contorno::extensions.geography)
  from public.territorio_divisoes d
  where d.territorio_id = territorio
  order by d.ordem, d.id;
end;
$$;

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
  if congregacao is null or not public.ve_territorios_da(congregacao) then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select i.territorio_id, count(*)::integer, count(*) filter (where i.nao_visitar)::integer
  from public.territorio_imoveis i
  join public.territorios t on t.id = i.territorio_id
  where t.congregacao_id = congregacao and i.tipo not in ('unidade', 'condominio')
  group by i.territorio_id;
end;
$$;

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
      where i.territorio_id = territorio and i.tipo <> 'condominio'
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

  if inseridos > 0 then
    perform public.reatribuir_condominios(territorio);
  end if;

  return jsonb_build_object('inseridos', inseridos, 'repetidos', repetidos, 'fora', fora, 'invalidos', invalidos);
end;
$$;

-- salvar_imovel: aceita prédio e condomínio; refaz a ligação com condomínios.
drop function if exists public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean, text);
create function public.salvar_imovel(
  imovel uuid,
  territorio uuid,
  contorno_geojson jsonb,
  numero_imovel text,
  observacoes_imovel text,
  nao_visitar_imovel boolean,
  tipo_imovel text default null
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
  tipo_atual text;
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
  if tipo_imovel is not null and tipo_imovel not in ('casa', 'moradia_irmao', 'salao', 'predio', 'condominio') then
    raise exception 'Tipo de imóvel inválido.';
  end if;

  if contorno_geojson is not null then
    g := public.contorno_imovel(contorno_geojson, case when coalesce(tipo_imovel, (select x.tipo from public.territorio_imoveis x where x.id = imovel)) = 'condominio' then 2000000 else 20000 end);
    if g is null then
      raise exception 'O desenho é inválido (de 2 m² a 20.000 m²; condomínio, até 2 km²).';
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
      (territorio_id, contorno, origem, numero, observacoes, nao_visitar, tipo, atualizado_por)
    values
      (territorio, g, 'manual', nullif(btrim(numero_imovel), ''), nullif(btrim(observacoes_imovel), ''),
       coalesce(nao_visitar_imovel, false), coalesce(tipo_imovel, 'casa'), auth.uid())
    returning id into salvo;
  else
    select i.nao_visitar, i.tipo into atual, tipo_atual
    from public.territorio_imoveis i
    where i.id = imovel and i.territorio_id = territorio;
    if atual is null then
      raise exception 'Casa não encontrada.';
    end if;
    if tipo_atual = 'unidade' then
      raise exception 'Edite as unidades pelo prédio.';
    end if;
    if tipo_imovel = 'condominio' and exists (select 1 from public.territorio_imoveis y where y.id = imovel and y.condominio_id is not null) then
      raise exception 'Esta casa está dentro de um condomínio; um condomínio não pode ficar dentro de outro.';
    end if;
    if tipo_imovel is not null and tipo_imovel <> tipo_atual and tipo_atual = 'predio'
       and exists (select 1 from public.territorio_imoveis u where u.predio_id = imovel) then
      raise exception 'Remova as unidades antes de mudar o tipo do prédio.';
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
        tipo = coalesce(tipo_imovel, tipo),
        atualizado_em = now(),
        atualizado_por = auth.uid()
    where id = imovel and territorio_id = territorio
    returning id into salvo;
  end if;
  perform public.reatribuir_condominios(territorio);
  return salvo;
end;
$$;

revoke execute on function public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean, text) from public, anon;
grant execute on function public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean, text) to authenticated;

-- Em campo só se marca o que é marcável (unidade, casa, prédio sem unidades).
create or replace function public.registrar_trabalho(
  saida bigint,
  semana_ref date,
  territorio_trabalhado uuid,
  divisao_trabalhada uuid,
  trabalho_concluido boolean,
  motivo_mudanca text,
  casas jsonb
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
    if not exists (
      select 1 from public.territorio_imoveis i
      where i.id = (item ->> 'imovel')::uuid and i.territorio_id = territorio_trabalhado
        and i.marcavel
        and (divisao_trabalhada is null or i.divisao_id = divisao_trabalhada)
    ) then
      raise exception 'Uma das casas não pertence ao território ou à quadra escolhida (em prédio, marque as unidades; em condomínio, as casas).';
    end if;
    if exists (
      select 1 from public.territorio_imoveis i
      where i.id = (item ->> 'imovel')::uuid and i.nao_visitar
    ) then
      raise exception 'Casa marcada "não visitar" não entra no registro.';
    end if;
  end loop;

  insert into public.territorio_trabalhos
    (congregacao_id, saida_id, semana, territorio_id, divisao_id, territorio_inteiro, dirigente_id, concluida, diferente, motivo, registrado_por)
  values
    (c, saida, semana_ref, territorio_trabalhado, divisao_trabalhada, divisao_trabalhada is null,
     public.dirigente_efetivo(saida, semana_ref), coalesce(trabalho_concluido, false), mudou,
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

  -- Todas as unidades cobertas: fecha o ciclo e o território recomeça.
  if coalesce(trabalho_concluido, false) and public.territorio_completo(territorio_trabalhado) then
    update public.territorios
    set ciclo_inicio = now(), ciclo_concluido_em = now()
    where id = territorio_trabalhado;
    ciclo_fechou := true;
  end if;

  return jsonb_build_object('diferente', mudou, 'ciclo_concluido', ciclo_fechou);
end;
$$;

create or replace function public.registrar_casas_capitao(comp uuid, casas jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
begin
  if not exists (
    select 1 from public.territorio_compartilhamentos x
    where x.id = comp and x.capitao_id = public.minha_pessoa_id()
      and x.semana in (public.segunda_br(), public.segunda_br() - 7)
  ) then
    raise exception 'Você não tem acesso a este compartilhamento.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(coalesce(casas, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(casas, '[]'::jsonb)) > 5000 then
    raise exception 'Casas inválidas.';
  end if;
  for item in select value from jsonb_array_elements(coalesce(casas, '[]'::jsonb)) loop
    if coalesce(item ->> 'estado', '') not in ('feito', 'nao_encontrado') then
      raise exception 'Estado de casa inválido.';
    end if;
    if not public.casa_do_compartilhamento(comp, (item ->> 'imovel')::uuid) then
      raise exception 'Uma das casas não faz parte do que foi compartilhado com você.';
    end if;
    if not exists (select 1 from public.territorio_imoveis i where i.id = (item ->> 'imovel')::uuid and i.marcavel) then
      raise exception 'Em prédio, marque as unidades; em condomínio, as casas.';
    end if;
    if exists (select 1 from public.territorio_imoveis i where i.id = (item ->> 'imovel')::uuid and i.nao_visitar) then
      raise exception 'Casa marcada "não visitar" não entra no registro.';
    end if;
  end loop;

  delete from public.territorio_compartilhamento_casas k where k.compartilhamento_id = comp;
  insert into public.territorio_compartilhamento_casas (compartilhamento_id, imovel_id, estado)
  select comp, (e.value ->> 'imovel')::uuid, e.value ->> 'estado'
  from jsonb_array_elements(coalesce(casas, '[]'::jsonb)) e
  on conflict do nothing;
end;
$$;

create or replace function public.compartilhar_territorio(
  saida bigint,
  semana_ref date,
  capitao uuid,
  divisao uuid,
  casas uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  des public.territorio_designacoes%rowtype;
  novo uuid;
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
  if not exists (
    select 1 from public.pessoas p
    where p.id = capitao and p.congregacao_id = c and p.ativo and p.usuario_id is not null
      and p.id is distinct from public.minha_pessoa_id()
  ) then
    raise exception 'Escolha um publicador da congregação que tenha acesso ao Baruk.';
  end if;
  if (divisao is null) = (coalesce(cardinality(casas), 0) = 0) then
    raise exception 'Escolha uma quadra ou um conjunto de casas.';
  end if;
  if coalesce(cardinality(casas), 0) > 500 then
    raise exception 'Compartilhe no máximo 500 casas por vez.';
  end if;
  if (select count(*) from public.territorio_compartilhamentos s
      where s.saida_id = saida and s.semana = semana_ref) >= 10 then
    raise exception 'Esta saída já tem 10 compartilhamentos.';
  end if;

  if divisao is not null then
    if not exists (
      select 1 from public.territorio_divisoes v
      where v.id = divisao and v.territorio_id = des.territorio_id
        and (des.divisao_id is null or v.id = des.divisao_id)
    ) then
      raise exception 'A quadra não faz parte do território designado a esta saída.';
    end if;
  else
    if exists (
      select 1 from unnest(casas) as x(id)
      where not exists (
        select 1 from public.territorio_imoveis i
        where i.id = x.id and i.territorio_id = des.territorio_id and not i.nao_visitar and i.marcavel
          and (des.divisao_id is null or i.divisao_id = des.divisao_id)
      )
    ) then
      raise exception 'Uma das casas não faz parte do território designado (ou está marcada "não visitar").';
    end if;
  end if;

  insert into public.territorio_compartilhamentos (congregacao_id, saida_id, semana, capitao_id, divisao_id, imoveis, criado_por)
  values (c, saida, semana_ref, capitao, divisao,
          case when divisao is null then (select array_agg(distinct x) from unnest(casas) x) end,
          public.minha_pessoa_id())
  returning id into novo;
  return novo;
end;
$$;

create or replace function public.compartilhamentos_da_saida(saida bigint, semana_ref date)
returns table (
  id uuid,
  capitao_id uuid,
  capitao_nome text,
  divisao_nome text,
  casas integer,
  marcadas integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not (public.cuida_territorios_da(c) or public.sou_dirigente(saida, semana_ref)) then
    raise exception 'Você não é o dirigente desta saída.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select s.id, s.capitao_id, p.nome, v.nome,
         case when s.divisao_id is not null
              then (select count(*)::integer from public.territorio_imoveis i where i.divisao_id = s.divisao_id and not i.nao_visitar and i.marcavel)
              else cardinality(s.imoveis) end,
         (select count(*)::integer from public.territorio_compartilhamento_casas k where k.compartilhamento_id = s.id)
  from public.territorio_compartilhamentos s
  join public.pessoas p on p.id = s.capitao_id
  left join public.territorio_divisoes v on v.id = s.divisao_id
  where s.saida_id = saida and s.semana = semana_ref and s.congregacao_id = c
  order by s.criado_em;
end;
$$;

create or replace function public.meus_compartilhamentos()
returns table (
  id uuid,
  saida_id bigint,
  semana date,
  dia_semana smallint,
  horario time,
  territorio_id uuid,
  territorio_numero text,
  territorio_nome text,
  divisao_id uuid,
  divisao_nome text,
  dirigente text,
  casas integer,
  marcadas integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or public.minha_pessoa_id() is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select s.id, s.saida_id, s.semana, sc.dia_semana, sc.horario, t.id, t.numero, t.nome, s.divisao_id, v.nome,
         (select pd.nome from public.pessoas pd where pd.id = public.dirigente_efetivo(s.saida_id, s.semana)),
         case when s.divisao_id is not null
              then (select count(*)::integer from public.territorio_imoveis i where i.divisao_id = s.divisao_id and not i.nao_visitar and i.marcavel)
              else cardinality(s.imoveis) end,
         (select count(*)::integer from public.territorio_compartilhamento_casas k where k.compartilhamento_id = s.id)
  from public.territorio_compartilhamentos s
  join public.territorio_designacoes d on d.saida_id = s.saida_id and d.semana = s.semana
  join public.saidas_campo sc on sc.id = s.saida_id
  join public.territorios t on t.id = d.territorio_id
  left join public.territorio_divisoes v on v.id = s.divisao_id
  where s.capitao_id = public.minha_pessoa_id() and s.congregacao_id = c
    and s.semana in (public.segunda_br(), public.segunda_br() - 7)
  order by s.semana desc, sc.dia_semana, sc.horario;
end;
$$;

create or replace function public.compartilhamento_para_capitao(comp uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.territorio_compartilhamentos%rowtype;
  des public.territorio_designacoes%rowtype;
  resultado jsonb;
begin
  select * into s from public.territorio_compartilhamentos x
  where x.id = comp and x.capitao_id = public.minha_pessoa_id()
    and x.semana in (public.segunda_br(), public.segunda_br() - 7);
  if not found then
    raise exception 'Você não tem acesso a este compartilhamento.' using errcode = 'insufficient_privilege';
  end if;
  select * into des from public.territorio_designacoes d where d.saida_id = s.saida_id and d.semana = s.semana;
  if not found then
    raise exception 'A designação desta saída foi removida.';
  end if;

  select jsonb_build_object(
    'id', t.id, 'numero', t.numero, 'nome', t.nome, 'tipo', t.tipo,
    'limite', extensions.st_asgeojson(t.limite, 7)::jsonb,
    'divisoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'nome', d.nome, 'ordem', d.ordem,
        'contorno', extensions.st_asgeojson(d.contorno, 7)::jsonb) order by d.ordem, d.id)
      from public.territorio_divisoes d where d.territorio_id = t.id and d.id = s.divisao_id
    ), '[]'::jsonb),
    'casas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'contorno', extensions.st_asgeojson(i.contorno, 7)::jsonb, 'numero', i.numero,
        'observacoes', null,
        'nao_visitar', i.nao_visitar, 'tipo', i.tipo,
        'divisao_id', i.divisao_id, 'pai_id', coalesce(i.predio_id, i.condominio_id), 'marcavel', i.marcavel,
        'estado', coalesce(k.estado, (
          select w2.estado from public.territorio_trabalhos w
          join public.territorio_trabalho_casas w2 on w2.trabalho_id = w.id
          where w.saida_id = s.saida_id and w.semana = s.semana and w2.imovel_id = i.id))
      ) order by i.criado_em, i.id)
      from public.territorio_imoveis i
      left join public.territorio_compartilhamento_casas k on k.compartilhamento_id = s.id and k.imovel_id = i.id
      where i.territorio_id = t.id and public.casa_do_compartilhamento(s.id, i.id)
    ), '[]'::jsonb)
  )
  into resultado
  from public.territorios t
  where t.id = des.territorio_id;
  return resultado;
end;
$$;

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
    'casas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'contorno', extensions.st_asgeojson(i.contorno, 7)::jsonb, 'numero', i.numero,
        'observacoes', case when public.cuida_territorios_da(c) then i.observacoes end,
        'nao_visitar', i.nao_visitar, 'tipo', i.tipo,
        'divisao_id', i.divisao_id, 'pai_id', coalesce(i.predio_id, i.condominio_id), 'marcavel', i.marcavel,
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

