-- =====================================================================
-- 053: Testemunho público (carrinhos, displays e mesas de publicações)
--   * tp_equipamentos: cada carrinho, display ou mesa da congregação (o superintendente de serviço
--     cadastra conforme a quantia real). Grupo de campo opcional. Status "disponível" ou "em
--     manutenção" (indisponível para uso); o motivo da manutenção é curto e sem dados pessoais.
--   * tp_pontos: pontos de testemunho público no mapa (pontos azuis). Criam e editam: superintendente
--     de serviço, servo de territórios e superintendentes de grupo.
--   * tp_turnos: um horário de testemunho público num ponto, com uma ferramenta (carrinho, display ou
--     mesa) e até duas pessoas (tp_turno_pessoas). Pode ser avulso (uma data), dentro de uma saída
--     de campo (saida_id + semana; vários horários, cada um com a sua dupla) ou fixo (todo dia da
--     semana, num período de vigência).
--   * Quantidade: cada turno usa de 1 a N unidades da ferramenta; as sobrando podem ser usadas, mas a
--     conta nunca deixa faltar: tp_salvar_turno reduz primeiro os extras dos outros turnos que
--     coincidem no horário e só recusa se nem com 1 unidade para cada um houver o bastante.
--   * Quem designa: quem designa territórios (editores de Campo e quem cuida dos territórios).
--   * Leitura: todos da congregação veem tudo (as tabelas só leem; escrever, só pelas funções).
-- =====================================================================

create table if not exists public.tp_equipamentos (
  id             uuid primary key default gen_random_uuid(),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  tipo           text not null constraint tp_equipamentos_tipo_check check (tipo in ('carrinho', 'display', 'mesa')),
  nome           text not null constraint tp_equipamentos_nome_check check (char_length(btrim(nome)) between 1 and 40),
  grupo_id       bigint references public.grupos (id) on delete set null,
  status         text not null default 'disponivel'
                 constraint tp_equipamentos_status_check check (status in ('disponivel', 'manutencao')),
  motivo         text constraint tp_equipamentos_motivo_check check (motivo is null or char_length(motivo) <= 200),
  criado_em      timestamptz not null default now(),
  constraint tp_equipamentos_unico unique (congregacao_id, tipo, nome)
);

create table if not exists public.tp_pontos (
  id             uuid primary key default gen_random_uuid(),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  nome           text not null constraint tp_pontos_nome_check check (char_length(btrim(nome)) between 1 and 60),
  local          extensions.geometry(Point, 4326) not null,
  observacoes    text constraint tp_pontos_obs_check check (observacoes is null or char_length(observacoes) <= 300),
  criado_em      timestamptz not null default now(),
  constraint tp_pontos_nome_unico unique (congregacao_id, nome)
);

create index if not exists tp_pontos_local_idx on public.tp_pontos using gist (local);

create table if not exists public.tp_turnos (
  id             uuid primary key default gen_random_uuid(),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  ponto_id       uuid not null references public.tp_pontos (id) on delete cascade,
  tipo           text not null constraint tp_turnos_tipo_check check (tipo in ('carrinho', 'display', 'mesa')),
  fixo           boolean not null default false,
  -- Avulso ou de saída: a data. Fixo: nulo.
  data           date,
  -- 1 = segunda … 7 = domingo (também nos avulsos, derivado da data).
  dia_semana     smallint not null constraint tp_turnos_dia_check check (dia_semana between 1 and 7),
  inicio         time not null,
  fim            time not null,
  vigencia_desde date not null default (now() at time zone 'America/Sao_Paulo')::date,
  vigencia_ate   date,
  saida_id       bigint references public.saidas_campo (id) on delete set null,
  semana         date,
  quantidade     smallint not null default 1 constraint tp_turnos_quantidade_check check (quantidade between 1 and 20),
  criado_por     uuid,
  criado_em      timestamptz not null default now(),
  constraint tp_turnos_fixo_check check (fixo = (data is null)),
  constraint tp_turnos_hora_check check (fim > inicio),
  constraint tp_turnos_vigencia_check check (vigencia_ate is null or vigencia_ate >= vigencia_desde)
);

create index if not exists tp_turnos_data_idx on public.tp_turnos (congregacao_id, data);
create index if not exists tp_turnos_fixo_idx on public.tp_turnos (congregacao_id, dia_semana) where fixo;

create table if not exists public.tp_turno_pessoas (
  turno_id  uuid not null references public.tp_turnos (id) on delete cascade,
  pessoa_id uuid not null references public.pessoas (id) on delete cascade,
  primary key (turno_id, pessoa_id)
);

-- RLS: leem os da congregação; escrever só pelas funções abaixo.
alter table public.tp_equipamentos enable row level security;
alter table public.tp_pontos enable row level security;
alter table public.tp_turnos enable row level security;
alter table public.tp_turno_pessoas enable row level security;

revoke all on public.tp_equipamentos, public.tp_pontos, public.tp_turnos, public.tp_turno_pessoas from anon;
revoke all on public.tp_equipamentos, public.tp_pontos, public.tp_turnos, public.tp_turno_pessoas from authenticated;
grant select on public.tp_equipamentos, public.tp_turno_pessoas to authenticated;
-- tp_turnos sem criado_por (login de quem criou); tp_pontos tem geometria: a leitura é pela função tp_pontos_lista.
grant select (id, congregacao_id, ponto_id, tipo, fixo, data, dia_semana, inicio, fim, vigencia_desde, vigencia_ate, saida_id, semana, quantidade, criado_em)
  on public.tp_turnos to authenticated;

drop policy if exists "tp_equipamentos_select" on public.tp_equipamentos;
create policy "tp_equipamentos_select" on public.tp_equipamentos
  for select to authenticated using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "tp_turnos_select" on public.tp_turnos;
create policy "tp_turnos_select" on public.tp_turnos
  for select to authenticated using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "tp_turno_pessoas_select" on public.tp_turno_pessoas;
create policy "tp_turno_pessoas_select" on public.tp_turno_pessoas
  for select to authenticated
  using (exists (select 1 from public.tp_turnos t where t.id = turno_id and t.congregacao_id = (select public.minha_congregacao_id())));

-- Permissões -------------------------------------------------------------------------------------
-- Equipamentos: superintendente de serviço e servo de territórios (edita_cobertura_da, da 049).
-- Pontos: eles e os superintendentes de grupo.
create or replace function public.tp_pode_pontos(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.edita_cobertura_da(congregacao) or public.sou_sg_da(congregacao);
$$;

revoke execute on function public.tp_pode_pontos(integer) from public, anon, authenticated;

-- Para a tela: o que o login atual pode fazer no testemunho público.
create or replace function public.tp_permissoes()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'equipamentos', coalesce(public.edita_cobertura_da(c), false),
    'cadastrar', coalesce(public.superintendente_servico_da(c), false),
    'pontos', coalesce(public.tp_pode_pontos(c), false),
    'designar', coalesce(public.pode_designar_territorio(c), false)
  )
  from (select public.minha_congregacao_id() as c) x
  where c is not null;
$$;

revoke execute on function public.tp_permissoes() from public, anon;
grant execute on function public.tp_permissoes() to authenticated;

-- Equipamentos -------------------------------------------------------------------------------------
-- Cadastro (criar, alterar, excluir): só o superintendente de serviço.
create or replace function public.tp_salvar_equipamento(equipamento uuid, tipo_novo text, nome_novo text, grupo_novo bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  id_novo uuid := equipamento;
begin
  if c is null or not public.superintendente_servico_da(c) then
    raise exception 'Só o superintendente de serviço cadastra carrinhos, displays e mesas.' using errcode = 'insufficient_privilege';
  end if;
  if tipo_novo not in ('carrinho', 'display', 'mesa') then
    raise exception 'Escolha carrinho, display ou mesa.';
  end if;
  if char_length(btrim(coalesce(nome_novo, ''))) not between 1 and 40 then
    raise exception 'Dê um nome ou número de até 40 caracteres.';
  end if;
  if grupo_novo is not null and not exists (select 1 from public.grupos g where g.id = grupo_novo and g.congregacao_id = c) then
    raise exception 'Grupo de campo inválido.';
  end if;
  if equipamento is null then
    insert into public.tp_equipamentos (congregacao_id, tipo, nome, grupo_id)
    values (c, tipo_novo, btrim(nome_novo), grupo_novo)
    returning id into id_novo;
  else
    update public.tp_equipamentos e
    set nome = btrim(nome_novo), grupo_id = grupo_novo
    where e.id = equipamento and e.congregacao_id = c and e.tipo = tipo_novo;
    if not found then
      raise exception 'Equipamento não encontrado.';
    end if;
  end if;
  return id_novo;
exception when unique_violation then
  raise exception 'Já existe um(a) % com esse nome.', tipo_novo;
end;
$$;

revoke execute on function public.tp_salvar_equipamento(uuid, text, text, bigint) from public, anon;
grant execute on function public.tp_salvar_equipamento(uuid, text, text, bigint) to authenticated;

create or replace function public.tp_excluir_equipamento(equipamento uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  tipo_eq text;
  estava_ok boolean;
begin
  if c is null or not public.superintendente_servico_da(c) then
    raise exception 'Só o superintendente de serviço cadastra carrinhos, displays e mesas.' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('tp:' || c));
  select e.tipo, (e.status = 'disponivel') into tipo_eq, estava_ok
  from public.tp_equipamentos e where e.id = equipamento and e.congregacao_id = c;
  if tipo_eq is null then
    return;
  end if;
  if estava_ok and public.tp_faltas(c, tipo_eq, public.tp_disponiveis(c, tipo_eq) - 1) > 0 then
    raise exception 'Não dá para excluir: vão faltar % em horários já marcados. Mude os horários antes.', tipo_eq;
  end if;
  delete from public.tp_equipamentos e where e.id = equipamento and e.congregacao_id = c;
end;
$$;

revoke execute on function public.tp_excluir_equipamento(uuid) from public, anon;
grant execute on function public.tp_excluir_equipamento(uuid) to authenticated;

-- Quanto das ferramentas de um tipo está em uso ao mesmo tempo (no pior instante da janela), de um dia.
create or replace function public.tp_ocupacao(
  congregacao integer, tipo_ferramenta text, dia_ref date, hora_ini time, hora_fim time, excluir uuid
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with outros as (
    select t.inicio, t.fim, t.quantidade
    from public.tp_turnos t
    where t.congregacao_id = congregacao and t.tipo = tipo_ferramenta
      and (excluir is null or t.id <> excluir)
      and ((not t.fixo and t.data = dia_ref)
           or (t.fixo and t.dia_semana = extract(isodow from dia_ref)
               and t.vigencia_desde <= dia_ref and (t.vigencia_ate is null or t.vigencia_ate >= dia_ref)))
      and t.inicio < hora_fim and t.fim > hora_ini
  ),
  instantes as (
    select hora_ini as p
    union
    select o.inicio from outros o where o.inicio > hora_ini and o.inicio < hora_fim
  )
  select coalesce(max((select coalesce(sum(o.quantidade), 0) from outros o where o.inicio <= i.p and o.fim > i.p)), 0)::integer
  from instantes i;
$$;

revoke execute on function public.tp_ocupacao(integer, text, date, time, time, uuid) from public, anon, authenticated;

-- O instante (hora) da janela em que há mais unidades em uso: só os horários ativos ali ajudam a abrir espaço.
create or replace function public.tp_instante_pico(
  congregacao integer, tipo_ferramenta text, dia_ref date, hora_ini time, hora_fim time, excluir uuid
)
returns time
language sql
stable
security definer
set search_path = ''
as $$
  with outros as (
    select t.inicio, t.fim, t.quantidade
    from public.tp_turnos t
    where t.congregacao_id = congregacao and t.tipo = tipo_ferramenta
      and (excluir is null or t.id <> excluir)
      and ((not t.fixo and t.data = dia_ref)
           or (t.fixo and t.dia_semana = extract(isodow from dia_ref)
               and t.vigencia_desde <= dia_ref and (t.vigencia_ate is null or t.vigencia_ate >= dia_ref)))
      and t.inicio < hora_fim and t.fim > hora_ini
  ),
  instantes as (
    select hora_ini as p
    union
    select o.inicio from outros o where o.inicio > hora_ini and o.inicio < hora_fim
  )
  select i.p
  from instantes i
  order by (select coalesce(sum(o.quantidade), 0) from outros o where o.inicio <= i.p and o.fim > i.p) desc, i.p
  limit 1;
$$;

revoke execute on function public.tp_instante_pico(integer, text, date, time, time, uuid) from public, anon, authenticated;

-- Quantas unidades de um tipo estão disponíveis (fora de manutenção).
create or replace function public.tp_disponiveis(congregacao integer, tipo_ferramenta text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.tp_equipamentos e
  where e.congregacao_id = congregacao and e.tipo = tipo_ferramenta and e.status = 'disponivel';
$$;

revoke execute on function public.tp_disponiveis(integer, text) from public, anon, authenticated;

-- Dias a conferir de um turno: a data (avulso) ou as próximas 12 semanas do dia da semana (fixo).
create or replace function public.tp_dias_do_turno(eh_fixo boolean, data_ref date, dia integer, desde date, ate date)
returns setof date
language sql
stable
set search_path = ''
as $$
  select data_ref where not eh_fixo
  union all
  select d
  from (select greatest(desde, (now() at time zone 'America/Sao_Paulo')::date) + n as d from generate_series(0, 84) n) x
  where eh_fixo and extract(isodow from d) = dia and (ate is null or d <= ate);
$$;

revoke execute on function public.tp_dias_do_turno(boolean, date, integer, date, date) from public, anon, authenticated;

-- Em quantos horários (de hoje em diante) o uso ao mesmo tempo passa do total dado.
create or replace function public.tp_faltas(congregacao integer, tipo_ferramenta text, total integer)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t record;
  d date;
  faltas integer := 0;
begin
  for t in
    select * from public.tp_turnos x
    where x.congregacao_id = congregacao and x.tipo = tipo_ferramenta
      and (x.fixo or x.data >= (now() at time zone 'America/Sao_Paulo')::date)
  loop
    for d in select * from public.tp_dias_do_turno(t.fixo, t.data, t.dia_semana, t.vigencia_desde, t.vigencia_ate) loop
      if public.tp_ocupacao(congregacao, tipo_ferramenta, d, t.inicio, t.fim, null) > total then
        faltas := faltas + 1;
        exit;
      end if;
    end loop;
  end loop;
  return faltas;
end;
$$;

revoke execute on function public.tp_faltas(integer, text, integer) from public, anon, authenticated;

-- Status (disponível / em manutenção): superintendente de serviço e servo de territórios.
-- Devolve em quantos horários já marcados vão faltar unidades (o aviso para quem designa).
create or replace function public.tp_definir_status(equipamento uuid, novo_status text, motivo_novo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  tipo_eq text;
  faltas integer := 0;
begin
  if c is null or not public.edita_cobertura_da(c) then
    raise exception 'Só o superintendente de serviço e o servo de territórios mudam o status.' using errcode = 'insufficient_privilege';
  end if;
  if novo_status not in ('disponivel', 'manutencao') then
    raise exception 'Status inválido.';
  end if;
  perform pg_advisory_xact_lock(hashtext('tp:' || c));
  update public.tp_equipamentos e
  set status = novo_status, motivo = case when novo_status = 'manutencao' then nullif(left(btrim(coalesce(motivo_novo, '')), 200), '') else null end
  where e.id = equipamento and e.congregacao_id = c
  returning e.tipo into tipo_eq;
  if tipo_eq is null then
    raise exception 'Equipamento não encontrado.';
  end if;

  if novo_status = 'manutencao' then
    faltas := public.tp_faltas(c, tipo_eq, public.tp_disponiveis(c, tipo_eq));
  end if;
  return jsonb_build_object('faltas', faltas);
end;
$$;

revoke execute on function public.tp_definir_status(uuid, text, text) from public, anon;
grant execute on function public.tp_definir_status(uuid, text, text) to authenticated;

-- Pontos ---------------------------------------------------------------------------------------------
create or replace function public.tp_pontos_lista()
returns table (id uuid, nome text, lon double precision, lat double precision, observacoes text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select p.id, p.nome, extensions.st_x(p.local), extensions.st_y(p.local), p.observacoes
  from public.tp_pontos p where p.congregacao_id = c order by p.nome;
end;
$$;

revoke execute on function public.tp_pontos_lista() from public, anon;
grant execute on function public.tp_pontos_lista() to authenticated;

create or replace function public.tp_salvar_ponto(ponto uuid, nome_novo text, lon_novo double precision, lat_novo double precision, obs_novas text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  id_novo uuid := ponto;
  geo extensions.geometry;
begin
  if c is null or not public.tp_pode_pontos(c) then
    raise exception 'Só o superintendente de serviço, o servo de territórios e os superintendentes de grupo editam os pontos.'
      using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(nome_novo, ''))) not between 1 and 60 then
    raise exception 'Dê um nome de até 60 caracteres ao ponto.';
  end if;
  if lon_novo is null or lat_novo is null or lon_novo not between -180 and 180 or lat_novo not between -90 and 90 then
    raise exception 'Posição inválida.';
  end if;
  geo := extensions.st_setsrid(extensions.st_makepoint(lon_novo, lat_novo), 4326);
  if ponto is null then
    insert into public.tp_pontos (congregacao_id, nome, local, observacoes)
    values (c, btrim(nome_novo), geo, nullif(left(btrim(coalesce(obs_novas, '')), 300), ''))
    returning id into id_novo;
  else
    update public.tp_pontos p
    set nome = btrim(nome_novo), local = geo, observacoes = nullif(left(btrim(coalesce(obs_novas, '')), 300), '')
    where p.id = ponto and p.congregacao_id = c;
    if not found then
      raise exception 'Ponto não encontrado.';
    end if;
  end if;
  return id_novo;
exception when unique_violation then
  raise exception 'Já existe um ponto com esse nome.';
end;
$$;

revoke execute on function public.tp_salvar_ponto(uuid, text, double precision, double precision, text) from public, anon;
grant execute on function public.tp_salvar_ponto(uuid, text, double precision, double precision, text) to authenticated;

create or replace function public.tp_excluir_ponto(ponto uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.tp_pode_pontos(c) then
    raise exception 'Só o superintendente de serviço, o servo de territórios e os superintendentes de grupo editam os pontos.'
      using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.tp_turnos t where t.ponto_id = ponto and t.congregacao_id = c)
     and not public.pode_designar_territorio(c) then
    raise exception 'Só quem designa o testemunho público apaga um ponto que tem horários.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.tp_pontos p where p.id = ponto and p.congregacao_id = c;
end;
$$;

revoke execute on function public.tp_excluir_ponto(uuid) from public, anon;
grant execute on function public.tp_excluir_ponto(uuid) to authenticated;

-- Turnos ----------------------------------------------------------------------------------------------
-- Cria ou altera um horário. Dupla: até duas pessoas. Quantidade: unidades da ferramenta (1 ou mais, se
-- sobrarem). Devolve { id, quantidade, ajustes }: ajustes = outros horários que perderam unidades extras.
create or replace function public.tp_salvar_turno(
  turno uuid,
  ponto uuid,
  tipo_ferramenta text,
  eh_fixo boolean,
  data_turno date,
  dia integer,
  hora_ini time,
  hora_fim time,
  desde date,
  ate date,
  saida bigint,
  semana_saida date,
  qtd integer,
  pessoas uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  id_turno uuid := turno;
  data_final date := data_turno;
  dia_final integer := dia;
  q integer := greatest(coalesce(qtd, 1), 1);
  total integer;
  ajustes integer := 0;
  d date;
  ocupado integer;
  pico time;
  extra uuid;
  p uuid;
  gente uuid[] := array(select distinct x from unnest(coalesce(pessoas, '{}'::uuid[])) x);
begin
  if c is null or not public.pode_designar_territorio(c) then
    raise exception 'Você não pode designar o testemunho público.' using errcode = 'insufficient_privilege';
  end if;
  if tipo_ferramenta not in ('carrinho', 'display', 'mesa') then
    raise exception 'Ferramenta inválida.';
  end if;
  if not exists (select 1 from public.tp_pontos x where x.id = ponto and x.congregacao_id = c) then
    raise exception 'Ponto de testemunho público não encontrado.';
  end if;
  eh_fixo := coalesce(eh_fixo, false);
  if qtd is not null and (qtd < 1 or qtd > 20) then
    raise exception 'Use de 1 a 20 unidades.';
  end if;
  if desde is not null and ate is not null and ate < desde then
    raise exception 'A data final vem depois da inicial.';
  end if;
  if hora_ini is null or hora_fim is null or hora_fim <= hora_ini then
    raise exception 'O horário de término precisa ser depois do início.';
  end if;
  if cardinality(gente) > 2 then
    raise exception 'No máximo duas pessoas por horário.';
  end if;
  foreach p in array gente loop
    if not public.pessoa_apta(c, p, 'qualquer') then
      raise exception 'Uma das pessoas não está ativa na congregação.';
    end if;
  end loop;

  if saida is not null then
    -- Dentro de uma saída de campo: a data vem da saída e da semana.
    select s.dia_semana into dia_final from public.saidas_campo s where s.id = saida and s.congregacao_id = c;
    if not found or semana_saida is null or extract(isodow from semana_saida) <> 1 then
      raise exception 'Saída de campo ou semana inválida.';
    end if;
    data_final := semana_saida + (dia_final - 1);
    eh_fixo := false;
  elsif eh_fixo then
    data_final := null;
    if dia is null or dia not between 1 and 7 then
      raise exception 'Escolha o dia da semana.';
    end if;
  else
    if data_turno is null then
      raise exception 'Informe a data.';
    end if;
    dia_final := extract(isodow from data_turno);
  end if;

  perform pg_advisory_xact_lock(hashtext('tp:' || c));
  total := public.tp_disponiveis(c, tipo_ferramenta);
  if total = 0 then
    raise exception 'Não há % disponível (cadastre ou tire da manutenção).', tipo_ferramenta;
  end if;

  -- Cada dia afetado: cabe? Senão, tira os extras dos outros horários que coincidem; senão, os extras deste.
  foreach d in array array(select * from public.tp_dias_do_turno(eh_fixo, data_final, dia_final, coalesce(desde, (now() at time zone 'America/Sao_Paulo')::date), ate)) loop
    loop
      ocupado := public.tp_ocupacao(c, tipo_ferramenta, d, hora_ini, hora_fim, turno);
      exit when ocupado + q <= total;
      pico := public.tp_instante_pico(c, tipo_ferramenta, d, hora_ini, hora_fim, turno);
      select t.id into extra
      from public.tp_turnos t
      where t.congregacao_id = c and t.tipo = tipo_ferramenta and t.quantidade > 1 and (turno is null or t.id <> turno)
        and ((not t.fixo and t.data = d)
             or (t.fixo and t.dia_semana = extract(isodow from d)
                 and t.vigencia_desde <= d and (t.vigencia_ate is null or t.vigencia_ate >= d)))
        and t.inicio <= pico and t.fim > pico
      order by t.quantidade desc, t.criado_em desc
      limit 1;
      if extra is not null then
        update public.tp_turnos t set quantidade = t.quantidade - 1 where t.id = extra;
        ajustes := ajustes + 1;
      elsif q > 1 then
        q := q - 1;
      else
        raise exception 'Faltam unidades de % para esse horário: já estão todas em uso (% disponíveis).', tipo_ferramenta, total;
      end if;
    end loop;
  end loop;

  if turno is null then
    insert into public.tp_turnos
      (congregacao_id, ponto_id, tipo, fixo, data, dia_semana, inicio, fim, vigencia_desde, vigencia_ate, saida_id, semana, quantidade, criado_por)
    values
      (c, ponto, tipo_ferramenta, eh_fixo, data_final, dia_final, hora_ini, hora_fim, coalesce(desde, (now() at time zone 'America/Sao_Paulo')::date),
       case when eh_fixo then ate end, saida, case when saida is not null then semana_saida end, q, auth.uid())
    returning id into id_turno;
  else
    update public.tp_turnos t
    set ponto_id = ponto, tipo = tipo_ferramenta, fixo = eh_fixo, data = data_final, dia_semana = dia_final,
        inicio = hora_ini, fim = hora_fim, vigencia_desde = coalesce(desde, t.vigencia_desde),
        vigencia_ate = case when eh_fixo then ate end, saida_id = saida,
        semana = case when saida is not null then semana_saida end, quantidade = q
    where t.id = turno and t.congregacao_id = c;
    if not found then
      raise exception 'Horário não encontrado.';
    end if;
  end if;

  delete from public.tp_turno_pessoas x where x.turno_id = id_turno;
  insert into public.tp_turno_pessoas (turno_id, pessoa_id) select id_turno, g from unnest(gente) g;

  return jsonb_build_object('id', id_turno, 'quantidade', q, 'ajustes', ajustes);
end;
$$;

revoke execute on function public.tp_salvar_turno(uuid, uuid, text, boolean, date, integer, time, time, date, date, bigint, date, integer, uuid[]) from public, anon;
grant execute on function public.tp_salvar_turno(uuid, uuid, text, boolean, date, integer, time, time, date, date, bigint, date, integer, uuid[]) to authenticated;

create or replace function public.tp_excluir_turno(turno uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.pode_designar_territorio(c) then
    raise exception 'Você não pode designar o testemunho público.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.tp_turnos t where t.id = turno and t.congregacao_id = c;
end;
$$;

revoke execute on function public.tp_excluir_turno(uuid) from public, anon;
grant execute on function public.tp_excluir_turno(uuid) to authenticated;

-- Horários de um período (os avulsos e os fixos já nos dias em que valem), com as pessoas.
create or replace function public.tp_turnos_periodo(de date, ate date)
returns table (
  turno_id uuid, ponto_id uuid, ponto_nome text, tipo text, fixo boolean, data_local date, dia_semana integer,
  inicio time, fim time, quantidade integer, saida_id bigint, pessoas jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  if ate < de or ate - de > 400 then
    raise exception 'Período inválido.';
  end if;
  return query
  select t.id, t.ponto_id, p.nome, t.tipo, t.fixo, dd::date, extract(isodow from dd)::integer,
         t.inicio, t.fim, t.quantidade::integer, t.saida_id,
         coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome) order by x.nome)
                   from public.tp_turno_pessoas tp join public.pessoas x on x.id = tp.pessoa_id
                   where tp.turno_id = t.id), '[]'::jsonb)
  from generate_series(de, ate, interval '1 day') dd
  join public.tp_turnos t on t.congregacao_id = c
    and ((not t.fixo and t.data = dd::date)
         or (t.fixo and t.dia_semana = extract(isodow from dd)
             and t.vigencia_desde <= dd::date and (t.vigencia_ate is null or t.vigencia_ate >= dd::date)))
  join public.tp_pontos p on p.id = t.ponto_id
  order by dd, t.inicio, p.nome;
end;
$$;

revoke execute on function public.tp_turnos_periodo(date, date) from public, anon;
grant execute on function public.tp_turnos_periodo(date, date) to authenticated;

-- Horários fixos (todo dia da semana), com a vigência.
create or replace function public.tp_fixos()
returns table (
  turno_id uuid, ponto_id uuid, ponto_nome text, tipo text, dia_semana integer, inicio time, fim time,
  quantidade integer, vigencia_desde date, vigencia_ate date, pessoas jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select t.id, t.ponto_id, p.nome, t.tipo, t.dia_semana::integer, t.inicio, t.fim, t.quantidade::integer,
         t.vigencia_desde, t.vigencia_ate,
         coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome) order by x.nome)
                   from public.tp_turno_pessoas tp join public.pessoas x on x.id = tp.pessoa_id
                   where tp.turno_id = t.id), '[]'::jsonb)
  from public.tp_turnos t
  join public.tp_pontos p on p.id = t.ponto_id
  where t.congregacao_id = c and t.fixo
  order by t.dia_semana, t.inicio, p.nome;
end;
$$;

revoke execute on function public.tp_fixos() from public, anon;
grant execute on function public.tp_fixos() to authenticated;
