-- =====================================================================
-- 042: Nome do prédio/condomínio e estrutura das unidades (bloco e andar)
--   * territorio_imoveis.nome: nome do prédio ou condomínio (até 60 caracteres;
--     nunca dado de morador). Aparece no mapa no lugar do título genérico.
--   * territorio_imoveis.bloco e .andar: onde a unidade fica (andar 0 = térreo),
--     para o editor de blocos/andares/apartamentos remontar a estrutura.
--     O rótulo (numero) continua único dentro do prédio (inclui o bloco).
--   * salvar_unidades recebe [{ id, numero, bloco, andar }]; imoveis_do_territorio,
--     territorio_para_campo e compartilhamento_para_capitao devolvem o nome;
--     salvar_imovel ganha nome_imovel (nulo mantém; vazio limpa).
-- =====================================================================

alter table public.territorio_imoveis
  add column if not exists nome text,
  add column if not exists bloco text,
  add column if not exists andar smallint;

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_nome_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_nome_check
  check (nome is null or length(nome) <= 60);
alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_bloco_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_bloco_check
  check (bloco is null or length(bloco) <= 30);
alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_andar_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_andar_check
  check (andar is null or andar between 0 and 99);

-- Casas do território: agora com nome, bloco e andar (a assinatura muda).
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
  marcavel boolean,
  nome text,
  bloco text,
  andar integer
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
         i.nao_visitar, i.divisao_id, i.tipo, coalesce(i.predio_id, i.condominio_id), i.marcavel,
         i.nome, i.bloco, i.andar::integer
  from public.territorio_imoveis i
  where i.territorio_id = territorio
  order by i.criado_em, i.id;
end;
$$;

revoke execute on function public.imoveis_do_territorio(uuid) from public, anon;
grant execute on function public.imoveis_do_territorio(uuid) to authenticated;

-- salvar_imovel ganha o nome (a assinatura muda: a antiga sai).
drop function if exists public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean, text);
create function public.salvar_imovel(
  imovel uuid,
  territorio uuid,
  contorno_geojson jsonb,
  numero_imovel text,
  observacoes_imovel text,
  nao_visitar_imovel boolean,
  tipo_imovel text default null,
  nome_imovel text default null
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
  if length(coalesce(nome_imovel, '')) > 60 then
    raise exception 'O nome pode ter até 60 caracteres.';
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
      (territorio_id, contorno, origem, numero, observacoes, nao_visitar, tipo, nome, atualizado_por)
    values
      (territorio, g, 'manual', nullif(btrim(numero_imovel), ''), nullif(btrim(observacoes_imovel), ''),
       coalesce(nao_visitar_imovel, false), coalesce(tipo_imovel, 'casa'), nullif(btrim(coalesce(nome_imovel, '')), ''), auth.uid())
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
        nome = case when nome_imovel is null then nome else nullif(btrim(nome_imovel), '') end,
        atualizado_em = now(),
        atualizado_por = auth.uid()
    where id = imovel and territorio_id = territorio
    returning id into salvo;
  end if;
  perform public.reatribuir_condominios(territorio);
  return salvo;
end;
$$;

revoke execute on function public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean, text, text) from public, anon;
grant execute on function public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean, text, text) to authenticated;

-- Unidades: [{ "id": uuid|null, "numero": "A-101", "bloco": "A"|null, "andar": 1|null }]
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
    if length(coalesce(item ->> 'bloco', '')) > 30 or coalesce(nullif(item ->> 'andar', '')::integer, 0) not between 0 and 99 then
      raise exception 'Bloco ou andar inválido.';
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
      set numero = rotulo,
          bloco = nullif(btrim(coalesce(item ->> 'bloco', '')), ''),
          andar = nullif(item ->> 'andar', '')::smallint,
          atualizado_em = now(), atualizado_por = auth.uid()
      where u.id = id_item;
    else
      insert into public.territorio_imoveis
        (territorio_id, contorno, origem, numero, nao_visitar, tipo, predio_id, bloco, andar, atualizado_por)
      values
        (p.territorio_id, p.contorno, 'manual', rotulo, p.nao_visitar, 'unidade', predio,
         nullif(btrim(coalesce(item ->> 'bloco', '')), ''), nullif(item ->> 'andar', '')::smallint, auth.uid());
    end if;
  end loop;

  select count(*)::integer into total from public.territorio_imoveis u where u.predio_id = predio;
  return total;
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
        'divisao_id', i.divisao_id, 'pai_id', coalesce(i.predio_id, i.condominio_id), 'nome', i.nome, 'bloco', i.bloco, 'andar', i.andar, 'marcavel', i.marcavel,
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
