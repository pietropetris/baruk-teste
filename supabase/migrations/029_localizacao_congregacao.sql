-- =====================================================================
-- 029: Localização da congregação
--   * congregacoes ganha o município (ou bairro) escolhido numa busca de
--     lugares: nome exibido, ponto central e a caixa [oeste, sul, leste,
--     norte] para enquadrar o mapa de Territórios.
--   * definir_localizacao_congregacao: o coordenador da congregação ou o
--     administrador da instalação definem (nome nulo = apagar).
--   * congregacoes_da_instalacao passa a devolver o nome do local (o
--     administrador continua sem ver os dados da congregação).
-- =====================================================================

alter table public.congregacoes add column if not exists localizacao_nome text;
alter table public.congregacoes add column if not exists localizacao_lat double precision;
alter table public.congregacoes add column if not exists localizacao_lon double precision;
alter table public.congregacoes add column if not exists localizacao_caixa double precision[];

alter table public.congregacoes drop constraint if exists congregacoes_localizacao_check;
alter table public.congregacoes add constraint congregacoes_localizacao_check check (
  (localizacao_nome is null and localizacao_lat is null and localizacao_lon is null and localizacao_caixa is null)
  or (
    length(localizacao_nome) between 1 and 200
    and localizacao_lat is not null and localizacao_lon is not null
    and localizacao_lat between -90 and 90
    and localizacao_lon between -180 and 180
    and (
      localizacao_caixa is null
      or (
        array_ndims(localizacao_caixa) = 1
        and array_lower(localizacao_caixa, 1) = 1
        and array_length(localizacao_caixa, 1) = 4
        and array_position(localizacao_caixa, null) is null
        and localizacao_caixa[1] between -180 and 180
        and localizacao_caixa[3] between -180 and 180
        and localizacao_caixa[2] between -90 and 90
        and localizacao_caixa[4] between -90 and 90
        and localizacao_caixa[1] <= localizacao_caixa[3]
        and localizacao_caixa[2] <= localizacao_caixa[4]
      )
    )
  )
);

create or replace function public.definir_localizacao_congregacao(
  congregacao integer,
  nome_local text,
  latitude double precision,
  longitude double precision,
  caixa double precision[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.coordenador_da(congregacao) or public.admin_da_instalacao()) then
    raise exception 'Apenas o coordenador ou o administrador da instalação definem a localização.'
      using errcode = 'insufficient_privilege';
  end if;

  if nome_local is null or btrim(nome_local) = '' then
    update public.congregacoes
    set localizacao_nome = null, localizacao_lat = null, localizacao_lon = null, localizacao_caixa = null
    where id = congregacao;
    return;
  end if;

  if latitude is null or longitude is null
     or latitude not between -90 and 90 or longitude not between -180 and 180 then
    raise exception 'Escolha um lugar da lista.';
  end if;
  if length(btrim(nome_local)) > 200 then
    raise exception 'O nome do lugar é longo demais.';
  end if;
  if caixa is not null and (
    array_ndims(caixa) <> 1 or array_lower(caixa, 1) <> 1 or array_length(caixa, 1) <> 4
    or array_position(caixa, null) is not null
    or coalesce(not (
      caixa[1] between -180 and 180 and caixa[3] between -180 and 180
      and caixa[2] between -90 and 90 and caixa[4] between -90 and 90
      and caixa[1] <= caixa[3] and caixa[2] <= caixa[4]
    ), true)
  ) then
    raise exception 'A área do lugar é inválida.';
  end if;

  update public.congregacoes
  set localizacao_nome = btrim(nome_local),
      localizacao_lat = latitude,
      localizacao_lon = longitude,
      localizacao_caixa = caixa
  where id = congregacao;
  if not found then
    raise exception 'Congregação não encontrada.';
  end if;
end;
$$;

revoke execute on function public.definir_localizacao_congregacao(integer, text, double precision, double precision, double precision[]) from public, anon;
grant execute on function public.definir_localizacao_congregacao(integer, text, double precision, double precision, double precision[]) to authenticated;

-- Mesma função da 020, com o nome do local (muda o retorno: recria).
drop function if exists public.congregacoes_da_instalacao();
create function public.congregacoes_da_instalacao()
returns table (
  id                  integer,
  nome                text,
  coordenador_id      uuid,
  coordenador_nome    text,
  coordenador_email   text,
  coordenador_entrou  boolean,
  pessoas_ativas      integer,
  localizacao_nome    text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.admin_da_instalacao() then
    raise exception 'Apenas o administrador da instalação.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select c.id, c.nome, co.id, co.nome, u.email::text, u.last_sign_in_at is not null,
           (select count(*)::integer from public.pessoas p where p.congregacao_id = c.id and p.ativo),
           c.localizacao_nome
    from public.congregacoes c
    left join public.pessoas co
      on co.congregacao_id = c.id and co.ativo and 'coordenador' = any (co.funcoes)
    left join auth.users u on u.id = co.usuario_id
    order by c.nome;
end;
$$;

revoke execute on function public.congregacoes_da_instalacao() from public, anon;
grant execute on function public.congregacoes_da_instalacao() to authenticated;
