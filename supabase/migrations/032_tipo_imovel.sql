-- =====================================================================
-- 032: Tipo do imóvel — casa, moradia de irmão ou Salão do Reino
--   * territorio_imoveis.tipo: 'casa' (padrão), 'moradia_irmao' (aparece em
--     azul no mapa) ou 'salao' (Salão do Reino, em verde). Quem edita o
--     território (pode_editar_territorio) define; quem vê o território vê
--     as cores. Importações entram sempre como 'casa'.
--   * salvar_imovel ganha o parâmetro tipo_imovel (nulo mantém o atual) e
--     imoveis_do_territorio devolve o tipo.
--   Decisões em docs/territorios.md.
-- =====================================================================

alter table public.territorio_imoveis
  add column if not exists tipo text not null default 'casa';

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_tipo_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_tipo_check
  check (tipo in ('casa', 'moradia_irmao', 'salao'));

-- Casas de um território (GeoJSON), agora com o tipo.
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
  tipo text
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
         i.nao_visitar, i.divisao_id, i.tipo
  from public.territorio_imoveis i
  where i.territorio_id = territorio
  order by i.criado_em, i.id;
end;
$$;

revoke execute on function public.imoveis_do_territorio(uuid) from public, anon;
grant execute on function public.imoveis_do_territorio(uuid) to authenticated;

-- Mesma função da 031, com o tipo (a assinatura muda: a antiga sai).
drop function if exists public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean);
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
  if tipo_imovel is not null and tipo_imovel not in ('casa', 'moradia_irmao', 'salao') then
    raise exception 'Tipo de imóvel inválido.';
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
      (territorio_id, contorno, origem, numero, observacoes, nao_visitar, tipo, atualizado_por)
    values
      (territorio, g, 'manual', nullif(btrim(numero_imovel), ''), nullif(btrim(observacoes_imovel), ''),
       coalesce(nao_visitar_imovel, false), coalesce(tipo_imovel, 'casa'), auth.uid())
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
        tipo = coalesce(tipo_imovel, tipo),
        atualizado_em = now(),
        atualizado_por = auth.uid()
    where id = imovel and territorio_id = territorio
    returning id into salvo;
  end if;
  return salvo;
end;
$$;

revoke execute on function public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean, text) from public, anon;
grant execute on function public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean, text) to authenticated;
