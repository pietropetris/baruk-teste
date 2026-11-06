-- =====================================================================
-- 027: Famílias e situação para partes
--   * Famílias (cônjuges, pais, filhos, irmãos…): o secretário cria em
--     Pessoas da Congregação; uma pessoa fica em uma família só. Nas partes
--     do ministério, designado e ajudante precisam ser do mesmo sexo ou da
--     mesma família (trigger em partes_reuniao).
--   * Situação para partes, por pessoa: "limitado" (idoso ou com limitações:
--     recebe poucas partes), "nao_habilitado" e "repreendido" (não recebe
--     partes, apoio nem dirigência de campo: pessoa_apta). Tabela própria:
--     só o secretário grava e só a comissão lê. Quem monta as designações
--     recebe de pessoas_designaveis só "pode_partes" e "limitado", sem o
--     motivo.
--   * Sem coluna de congregação em situacoes_partes nem em familias_membros
--     (a congregação vem da pessoa ou da família): tabelas com chave para
--     pessoas e congregacoes ao mesmo tempo confundem a API (ver 026).
-- =====================================================================

-- Famílias -----------------------------------------------------------------
create table if not exists public.familias (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  nome           text not null constraint familias_nome_check check (char_length(btrim(nome)) between 1 and 60),
  criado_em      timestamptz not null default now()
);

create index if not exists familias_congregacao_idx on public.familias (congregacao_id);

create table if not exists public.familias_membros (
  pessoa_id  uuid primary key references public.pessoas (id) on delete cascade,
  familia_id bigint not null references public.familias (id) on delete cascade
);

create index if not exists familias_membros_familia_idx on public.familias_membros (familia_id);

alter table public.familias enable row level security;
alter table public.familias_membros enable row level security;

-- Comissão lê; o secretário grava. Quem monta as designações recebe só o id
-- da família por pessoas_designaveis.
drop policy if exists "familias_select" on public.familias;
create policy "familias_select" on public.familias
  for select to authenticated
  using (public.ve_registros_da(congregacao_id));

drop policy if exists "familias_write" on public.familias;
create policy "familias_write" on public.familias
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

drop policy if exists "familias_membros_select" on public.familias_membros;
create policy "familias_membros_select" on public.familias_membros
  for select to authenticated
  using (exists (
    select 1 from public.familias f where f.id = familia_id and public.ve_registros_da(f.congregacao_id)
  ));

drop policy if exists "familias_membros_write" on public.familias_membros;
create policy "familias_membros_write" on public.familias_membros
  for all to authenticated
  using (exists (
    select 1 from public.familias f where f.id = familia_id and public.secretario_da(f.congregacao_id)
  ))
  with check (exists (
    select 1 from public.familias f where f.id = familia_id and public.secretario_da(f.congregacao_id)
  ));

-- Membro: pessoa ativa da congregação da família.
create or replace function public.validar_membro_familia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.pessoas p
    join public.familias f on f.congregacao_id = p.congregacao_id
    where p.id = new.pessoa_id and f.id = new.familia_id and p.ativo
  ) then
    raise exception 'Escolha uma pessoa ativa da congregação.';
  end if;
  return new;
end;
$$;

drop trigger if exists familias_membros_validar on public.familias_membros;
create trigger familias_membros_validar
  before insert or update on public.familias_membros
  for each row execute function public.validar_membro_familia();

revoke execute on function public.validar_membro_familia() from public, anon, authenticated;

-- Situação para partes --------------------------------------------------------
create table if not exists public.situacoes_partes (
  pessoa_id     uuid primary key references public.pessoas (id) on delete cascade,
  situacao      text not null
                constraint situacoes_partes_situacao_check
                check (situacao in ('limitado', 'nao_habilitado', 'repreendido')),
  atualizado_em timestamptz not null default now()
);

alter table public.situacoes_partes enable row level security;

-- Só a comissão lê (o motivo é confidencial). Sem policy de escrita: só
-- definir_situacao_partes grava.
drop policy if exists "situacoes_partes_select" on public.situacoes_partes;
create policy "situacoes_partes_select" on public.situacoes_partes
  for select to authenticated
  using (exists (
    select 1 from public.pessoas p where p.id = pessoa_id and public.ve_registros_da(p.congregacao_id)
  ));

revoke all on public.situacoes_partes from authenticated, anon;
grant select on public.situacoes_partes to authenticated;

-- 'normal' (ou nulo) tira a situação. Só o secretário.
create or replace function public.definir_situacao_partes(alvo uuid, nova_situacao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer;
begin
  select congregacao_id into congregacao from public.pessoas where id = alvo;
  if congregacao is null or not public.secretario_da(congregacao) then
    raise exception 'Apenas o secretário define a situação para partes.' using errcode = 'insufficient_privilege';
  end if;
  if nova_situacao is null or nova_situacao = 'normal' then
    delete from public.situacoes_partes where pessoa_id = alvo;
  elsif nova_situacao in ('limitado', 'nao_habilitado', 'repreendido') then
    insert into public.situacoes_partes (pessoa_id, situacao) values (alvo, nova_situacao)
    on conflict (pessoa_id) do update set situacao = excluded.situacao, atualizado_em = now();
    -- Quem deixa de receber partes sai das designações desta semana em
    -- diante (senão, editar essas semanas daria erro).
    if nova_situacao in ('nao_habilitado', 'repreendido') then
      delete from public.partes_reuniao
      where congregacao_id = congregacao and secao = 'apoio' and designado_id = alvo
        and semana >= date_trunc('week', current_date)::date;
      update public.partes_reuniao set designado_id = null
      where congregacao_id = congregacao and designado_id = alvo
        and semana >= date_trunc('week', current_date)::date;
      update public.partes_reuniao set ajudante_id = null
      where congregacao_id = congregacao and ajudante_id = alvo
        and semana >= date_trunc('week', current_date)::date;
      update public.designacoes_campo set dirigente_id = null
      where congregacao_id = congregacao and dirigente_id = alvo
        and semana >= date_trunc('week', current_date)::date;
      update public.saidas_campo set dirigente_fixo_id = null
      where congregacao_id = congregacao and dirigente_fixo_id = alvo;
    end if;
  else
    raise exception 'Situação inválida.';
  end if;
end;
$$;

revoke execute on function public.definir_situacao_partes(uuid, text) from public, anon;
grant execute on function public.definir_situacao_partes(uuid, text) to authenticated;

-- Quem pode cada designação: agora também sem repreensão nem "não habilitado".
create or replace function public.pessoa_apta(congregacao integer, alvo uuid, regra text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pessoas p
    where p.id = alvo
      and p.congregacao_id = congregacao
      and p.ativo
      and not exists (
        select 1 from public.situacoes_partes s
        where s.pessoa_id = p.id and s.situacao in ('nao_habilitado', 'repreendido')
      )
      and case regra
        when 'qualquer' then true
        when 'homem' then p.sexo = 'masculino' or p.designacao <> 'publicador'
        when 'batizado' then
          p.data_batismo is not null or p.designacao <> 'publicador'
          or p.pioneiro_regular or p.pioneiro_especial or p.missionario_campo
        when 'homem_batizado' then
          (p.sexo = 'masculino' or p.designacao <> 'publicador')
          and (p.data_batismo is not null or p.designacao <> 'publicador'
               or p.pioneiro_regular or p.pioneiro_especial or p.missionario_campo)
        when 'servo_anciao' then p.designacao in ('servo_ministerial', 'anciao')
        when 'anciao' then p.designacao = 'anciao'
        else false
      end
  );
$$;

revoke execute on function public.pessoa_apta(integer, uuid, text) from public, anon, authenticated;

-- Par de uma parte do ministério: mesmo sexo (conhecido) ou mesma família.
create or replace function public.podem_fazer_par(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pessoas pa, public.pessoas pb
    where pa.id = a and pb.id = b
      and (
        coalesce(pa.sexo, case when pa.designacao <> 'publicador' then 'masculino' end)
          = coalesce(pb.sexo, case when pb.designacao <> 'publicador' then 'masculino' end)
        or exists (
          select 1 from public.familias_membros fa
          join public.familias_membros fb on fb.familia_id = fa.familia_id
          where fa.pessoa_id = a and fb.pessoa_id = b
        )
      )
  );
$$;

revoke execute on function public.podem_fazer_par(uuid, uuid) from public, anon, authenticated;

create or replace function public.validar_par_parte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.tipo in ('iniciando_conversas', 'cultivando_interesse', 'fazendo_discipulos', 'explicando_crencas')
     and new.designado_id is not null and new.ajudante_id is not null
     and not public.podem_fazer_par(new.designado_id, new.ajudante_id) then
    raise exception 'Na parte "%", designado e ajudante precisam ser do mesmo sexo ou da mesma família.',
      public.rotulo_parte(new.tipo);
  end if;
  return new;
end;
$$;

drop trigger if exists partes_reuniao_validar_par on public.partes_reuniao;
create trigger partes_reuniao_validar_par
  before insert or update on public.partes_reuniao
  for each row execute function public.validar_par_parte();

revoke execute on function public.validar_par_parte() from public, anon, authenticated;

-- Pessoas para as designações: agora com sexo, família, se pode receber
-- partes e se é limitado (só para quem edita alguma área; o motivo de não
-- poder nunca vai). O tipo de retorno mudou: recriar.
drop function if exists public.pessoas_designaveis();
create function public.pessoas_designaveis()
returns table (
  id uuid, nome text, homem boolean, batizado boolean, designacao text, ativo boolean,
  sexo text, familia_id bigint, pode_partes boolean, limitado boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with editor as (
    select cardinality(public.minhas_areas_designacoes()) > 0 as pode
  )
  select p.id, p.nome,
         case when e.pode then coalesce(p.sexo = 'masculino', false) or p.designacao <> 'publicador' end,
         case when e.pode then p.data_batismo is not null or p.designacao <> 'publicador'
           or p.pioneiro_regular or p.pioneiro_especial or p.missionario_campo end,
         case when e.pode then p.designacao end,
         p.ativo,
         case when e.pode then coalesce(p.sexo, case when p.designacao <> 'publicador' then 'masculino' end) end,
         case when e.pode then fm.familia_id end,
         case when e.pode then coalesce(s.situacao not in ('nao_habilitado', 'repreendido'), true) end,
         case when e.pode then coalesce(s.situacao = 'limitado', false) end
  from public.pessoas p
  cross join editor e
  left join public.familias_membros fm on fm.pessoa_id = p.id
  left join public.situacoes_partes s on s.pessoa_id = p.id
  where p.congregacao_id = (select public.minha_congregacao_id())
  order by p.nome;
$$;

revoke execute on function public.pessoas_designaveis() from public, anon;
grant execute on function public.pessoas_designaveis() to authenticated;

-- Cadastro desativado sai da família.
create or replace function public.liberar_designacoes_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.ativo then
    delete from public.editores_designacoes where pessoa_id = new.id;
    delete from public.grupos_limpeza_membros where pessoa_id = new.id;
    delete from public.familias_membros where pessoa_id = new.id;
  end if;
  return null;
end;
$$;

revoke execute on function public.liberar_designacoes_pessoa() from public, anon, authenticated;
