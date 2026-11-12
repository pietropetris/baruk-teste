-- =============================================================================
-- 038: Capitães de território
--
--  O dirigente da saída (ou quem cuida dos territórios) compartilha uma parte
--  do território designado — uma quadra/parte ou um conjunto de casas — com
--  um publicador que tenha login (o "capitão"). O capitão vê só essa parte
--  e marca as casas feitas ou não encontradas, na mesma janela do dirigente
--  (semana da saída e a seguinte). Quem fecha o trabalho continua sendo o
--  dirigente: as marcas do capitão aparecem no mapa dele e entram no registro.
--
--  Tabelas fechadas (sem policy, sem grant): tudo por funções security definer.
--  Também reforça o revoke de designacoes_avisadas (037).
-- =============================================================================

-- 037: reforço (a revisão pediu depois do primeiro push). Idempotente.
revoke all on public.designacoes_avisadas from anon, authenticated;
alter table public.designacoes_avisadas
  drop constraint if exists designacoes_avisadas_itens_check;
alter table public.designacoes_avisadas
  add constraint designacoes_avisadas_itens_check check (cardinality(itens) <= 50);

-- Tabelas -----------------------------------------------------------------------
create table if not exists public.territorio_compartilhamentos (
  id             uuid primary key default gen_random_uuid(),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  saida_id       bigint not null references public.saidas_campo (id) on delete cascade,
  semana         date not null
                 constraint territorio_compartilhamentos_segunda_check check (extract(isodow from semana) = 1),
  capitao_id     uuid not null references public.pessoas (id) on delete cascade,
  -- Uma quadra/parte OU um conjunto de casas (exatamente um dos dois).
  divisao_id     uuid references public.territorio_divisoes (id) on delete cascade,
  imoveis        uuid[],
  criado_por     uuid references public.pessoas (id) on delete set null,
  criado_em      timestamptz not null default now(),
  constraint territorio_compartilhamentos_parte_check check (
    (divisao_id is not null and imoveis is null)
    or (divisao_id is null and imoveis is not null and cardinality(imoveis) between 1 and 500)
  )
);

create index if not exists territorio_compartilhamentos_saida_idx
  on public.territorio_compartilhamentos (saida_id, semana);
create index if not exists territorio_compartilhamentos_capitao_idx
  on public.territorio_compartilhamentos (capitao_id, semana);

create table if not exists public.territorio_compartilhamento_casas (
  compartilhamento_id uuid not null references public.territorio_compartilhamentos (id) on delete cascade,
  imovel_id           uuid not null references public.territorio_imoveis (id) on delete cascade,
  estado              text not null
                      constraint territorio_compartilhamento_casas_estado_check check (estado in ('feito', 'nao_encontrado')),
  primary key (compartilhamento_id, imovel_id)
);

alter table public.territorio_compartilhamentos enable row level security;
alter table public.territorio_compartilhamento_casas enable row level security;
revoke all on public.territorio_compartilhamentos, public.territorio_compartilhamento_casas from anon, authenticated;

-- Designação trocada ou removida: os compartilhamentos dela perdem o sentido ------
create or replace function public.limpar_compartilhamentos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE'
     or old.territorio_id is distinct from new.territorio_id
     or old.divisao_id is distinct from new.divisao_id then
    delete from public.territorio_compartilhamentos s
    where s.saida_id = old.saida_id and s.semana = old.semana;
  end if;
  return null;
end;
$$;

revoke execute on function public.limpar_compartilhamentos() from public, anon, authenticated;

drop trigger if exists limpar_compartilhamentos on public.territorio_designacoes;
create trigger limpar_compartilhamentos
  after update or delete on public.territorio_designacoes
  for each row execute function public.limpar_compartilhamentos();

-- A casa pertence à parte compartilhada? ---------------------------------------
create or replace function public.casa_do_compartilhamento(comp uuid, casa uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.territorio_compartilhamentos s
    join public.territorio_designacoes d on d.saida_id = s.saida_id and d.semana = s.semana
    join public.territorio_imoveis i on i.id = casa and i.territorio_id = d.territorio_id
    where s.id = comp
      and (
        (s.divisao_id is not null and i.divisao_id = s.divisao_id)
        or (s.imoveis is not null and i.id = any (s.imoveis))
      )
  );
$$;

revoke execute on function public.casa_do_compartilhamento(uuid, uuid) from public, anon, authenticated;

-- Quem pode ser capitão (para o dirigente escolher) --------------------------------
create or replace function public.capitaes_possiveis()
returns table (id uuid, nome text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.pode_ver_territorio_campo() then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select p.id, p.nome
  from public.pessoas p
  where p.congregacao_id = c and p.ativo and p.usuario_id is not null
    and p.id is distinct from public.minha_pessoa_id()
  order by p.nome;
end;
$$;

revoke execute on function public.capitaes_possiveis() from public, anon;
grant execute on function public.capitaes_possiveis() to authenticated;

-- Compartilhar ------------------------------------------------------------------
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
        where i.id = x.id and i.territorio_id = des.territorio_id and not i.nao_visitar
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

revoke execute on function public.compartilhar_territorio(bigint, date, uuid, uuid, uuid[]) from public, anon;
grant execute on function public.compartilhar_territorio(bigint, date, uuid, uuid, uuid[]) to authenticated;

-- O dirigente vê com quem compartilhou ------------------------------------------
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
              then (select count(*)::integer from public.territorio_imoveis i where i.divisao_id = s.divisao_id and not i.nao_visitar)
              else cardinality(s.imoveis) end,
         (select count(*)::integer from public.territorio_compartilhamento_casas k where k.compartilhamento_id = s.id)
  from public.territorio_compartilhamentos s
  join public.pessoas p on p.id = s.capitao_id
  left join public.territorio_divisoes v on v.id = s.divisao_id
  where s.saida_id = saida and s.semana = semana_ref and s.congregacao_id = c
  order by s.criado_em;
end;
$$;

revoke execute on function public.compartilhamentos_da_saida(bigint, date) from public, anon;
grant execute on function public.compartilhamentos_da_saida(bigint, date) to authenticated;

-- Remover (o dirigente, quem cuida ou o próprio capitão) -------------------------
create or replace function public.remover_compartilhamento(comp uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  s public.territorio_compartilhamentos%rowtype;
begin
  select * into s from public.territorio_compartilhamentos x where x.id = comp and x.congregacao_id = c;
  if not found then
    raise exception 'Compartilhamento não encontrado.';
  end if;
  if not (public.cuida_territorios_da(c) or public.sou_dirigente(s.saida_id, s.semana)
          or (s.capitao_id = public.minha_pessoa_id()
              and s.semana in (public.segunda_br(), public.segunda_br() - 7))) then
    raise exception 'Sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.territorio_compartilhamentos where id = comp;
end;
$$;

revoke execute on function public.remover_compartilhamento(uuid) from public, anon;
grant execute on function public.remover_compartilhamento(uuid) to authenticated;

-- O que o capitão tem para fazer (semana atual e anterior) ------------------------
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
              then (select count(*)::integer from public.territorio_imoveis i where i.divisao_id = s.divisao_id and not i.nao_visitar)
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

revoke execute on function public.meus_compartilhamentos() from public, anon;
grant execute on function public.meus_compartilhamentos() to authenticated;

-- O território do capitão: só a parte compartilhada --------------------------------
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
        'divisao_id', i.divisao_id,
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

revoke execute on function public.compartilhamento_para_capitao(uuid) from public, anon;
grant execute on function public.compartilhamento_para_capitao(uuid) to authenticated;

-- O capitão marca as casas (substitui as marcas anteriores dele) -------------------
-- casas: [{ "imovel": uuid, "estado": "feito" | "nao_encontrado" }]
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

revoke execute on function public.registrar_casas_capitao(uuid, jsonb) from public, anon;
grant execute on function public.registrar_casas_capitao(uuid, jsonb) to authenticated;

-- O mapa do dirigente passa a mostrar as marcas dos capitães -----------------------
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
        'divisao_id', i.divisao_id,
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
