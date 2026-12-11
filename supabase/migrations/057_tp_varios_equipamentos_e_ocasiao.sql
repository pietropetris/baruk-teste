-- =====================================================================
-- 057: Vários equipamentos por horário de TP e ocasião
--   * Um horário de TP pode usar carrinhos, displays e mesas ao mesmo tempo: tp_turno_itens (tipo e
--     quantidade de cada um). tp_turnos.tipo e tp_turnos.quantidade saem (os horários antigos viram um item).
--     A conta de unidades é feita tipo por tipo; com só uma unidade livre de um tipo, todos os horários de TP
--     da saída usam o mesmo ponto. tp_salvar_turno recebe os itens (jsonb) e a ocasião; a assinatura antiga sai.
--   * Ocasião (tp_turnos.ocasiao, só no horário avulso fora de saída; saidas_campo.descricao na saída avulsa): texto curto
--     como "Campanha, evento…". saidas_campo.visita: a saída avulsa é da programação da visita do superintendente.
--   * tp_turnos_periodo() e tp_programacao() devolvem os itens e a ocasião; tp_fixos() (sem uso) sai.
-- =====================================================================

-- Equipamentos de cada horário: tipo e quantidade (um carrinho, dois displays…).
create table if not exists public.tp_turno_itens (
  turno_id   uuid not null references public.tp_turnos (id) on delete cascade,
  tipo       text not null constraint tp_turno_itens_tipo_check check (tipo in ('carrinho', 'display', 'mesa')),
  quantidade smallint not null constraint tp_turno_itens_quantidade_check check (quantidade between 1 and 20),
  primary key (turno_id, tipo)
);

alter table public.tp_turno_itens enable row level security;
revoke all on public.tp_turno_itens from anon, authenticated;
grant select on public.tp_turno_itens to authenticated;

drop policy if exists "tp_turno_itens_select" on public.tp_turno_itens;
create policy "tp_turno_itens_select" on public.tp_turno_itens
  for select to authenticated
  using (exists (select 1 from public.tp_turnos t where t.id = turno_id and t.congregacao_id = (select public.minha_congregacao_id())));

-- Os horários antigos (um tipo, uma quantidade) viram um item; as colunas antigas saem.
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tp_turnos' and column_name = 'tipo') then
    insert into public.tp_turno_itens (turno_id, tipo, quantidade)
    select t.id, t.tipo, t.quantidade from public.tp_turnos t
    on conflict do nothing;
    alter table public.tp_turnos drop column tipo, drop column quantidade;
  end if;
end
$$;

-- Ocasião do horário avulso de TP.
alter table public.tp_turnos add column if not exists ocasiao text;
grant select (ocasiao) on public.tp_turnos to authenticated;
alter table public.tp_turnos drop constraint if exists tp_turnos_ocasiao_check;
alter table public.tp_turnos add constraint tp_turnos_ocasiao_check check (ocasiao is null or char_length(ocasiao) <= 80);

-- Saída da programação da visita do superintendente (só avulsa).
alter table public.saidas_campo add column if not exists visita boolean not null default false;
alter table public.saidas_campo drop constraint if exists saidas_campo_visita_check;
alter table public.saidas_campo add constraint saidas_campo_visita_check check (not visita or data is not null);

-- Saída avulsa: dia acompanha a data, não alterna, e só ela tem ocasião (descricao) e marca de visita.
create or replace function public.validar_saida_campo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.dirigente_fixo_id is not null
     and (tg_op = 'INSERT'
          or (new.dirigente_fixo_id, new.congregacao_id) is distinct from (old.dirigente_fixo_id, old.congregacao_id))
     and not public.pessoa_apta(new.congregacao_id, new.dirigente_fixo_id, 'dirigente_campo') then
    raise exception 'O dirigente precisa ser um irmão batizado habilitado como dirigente de campo.';
  end if;
  if new.data is not null then
    new.dia_semana := extract(isodow from new.data)::smallint;
    if new.local = 'alternado' then
      raise exception 'Uma saída avulsa precisa ser urbana ou rural.';
    end if;
  else
    new.descricao := null;
    new.visita := false;
  end if;
  if new.local <> 'alternado' then
    new.alternancia_inicio := null;
    new.alternancia_local := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_saida_campo() from public, anon, authenticated;

drop function if exists public.tp_fixos();

create or replace function public.tp_salvar_ponto(
  ponto uuid, nome_novo text, lon_novo double precision, lat_novo double precision, obs_novas text, ferramentas_novas text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  id_novo uuid := ponto;
  geo extensions.geometry;
  tipos text[] := array(select distinct x from unnest(coalesce(ferramentas_novas, array['carrinho', 'display', 'mesa']::text[])) x);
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
  perform pg_advisory_xact_lock(hashtext('tp:' || c));
  if cardinality(tipos) = 0 or not (tipos <@ array['carrinho', 'display', 'mesa']::text[]) then
    raise exception 'Marque ao menos um tipo de trabalho do ponto: carrinho, display ou mesa.';
  end if;
  geo := extensions.st_setsrid(extensions.st_makepoint(lon_novo, lat_novo), 4326);
  if ponto is null then
    insert into public.tp_pontos (congregacao_id, nome, local, observacoes, ferramentas)
    values (c, btrim(nome_novo), geo, nullif(left(btrim(coalesce(obs_novas, '')), 300), ''), tipos)
    returning id into id_novo;
  else
    update public.tp_pontos p
    set nome = btrim(nome_novo), local = geo, observacoes = nullif(left(btrim(coalesce(obs_novas, '')), 300), ''), ferramentas = tipos
    where p.id = ponto and p.congregacao_id = c;
    if not found then
      raise exception 'Ponto não encontrado.';
    end if;
    -- Tirar um tipo do ponto não pode deixar horários marcados com ele (só os de hoje em diante).
    if exists (
      select 1
      from public.tp_turnos t
      join public.tp_turno_itens i on i.turno_id = t.id
      where t.ponto_id = ponto and t.congregacao_id = c and not (i.tipo = any (tipos))
        and ((t.fixo and (t.vigencia_ate is null or t.vigencia_ate >= (now() at time zone 'America/Sao_Paulo')::date))
             or (not t.fixo and t.data >= (now() at time zone 'America/Sao_Paulo')::date))
    ) then
      raise exception 'Há horários marcados neste ponto com um tipo que você tirou: mude ou exclua esses horários antes.';
    end if;
  end if;
  return id_novo;
exception when unique_violation then
  raise exception 'Já existe um ponto com esse nome.';
end;
$$;

revoke execute on function public.tp_salvar_ponto(uuid, text, double precision, double precision, text, text[]) from public, anon;
grant execute on function public.tp_salvar_ponto(uuid, text, double precision, double precision, text, text[]) to authenticated;

-- Ocupação de um tipo: ignora saída anulada e pode deixar de fora o TP de uma saída (regra da unidade única).
drop function if exists public.tp_ocupacao(integer, text, date, time, time, uuid);
create or replace function public.tp_ocupacao(
  congregacao integer, tipo_ferramenta text, dia_ref date, hora_ini time, hora_fim time, excluir uuid,
  excluir_saida bigint default null
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with outros as (
    select t.inicio, t.fim, i.quantidade
    from public.tp_turnos t
    join public.tp_turno_itens i on i.turno_id = t.id and i.tipo = tipo_ferramenta
    where t.congregacao_id = congregacao
      and (excluir is null or t.id <> excluir)
      and (excluir_saida is null or t.saida_id is distinct from excluir_saida)
      and ((not t.fixo and t.data = dia_ref)
           or (t.fixo and t.dia_semana = extract(isodow from dia_ref)
               and t.vigencia_desde <= dia_ref and (t.vigencia_ate is null or t.vigencia_ate >= dia_ref)))
      and public.tp_vale_no_dia(t.saida_id, dia_ref)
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

revoke execute on function public.tp_ocupacao(integer, text, date, time, time, uuid, bigint) from public, anon, authenticated;

drop function if exists public.tp_instante_pico(integer, text, date, time, time, uuid);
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
    select t.inicio, t.fim, i.quantidade
    from public.tp_turnos t
    join public.tp_turno_itens i on i.turno_id = t.id and i.tipo = tipo_ferramenta
    where t.congregacao_id = congregacao
      and (excluir is null or t.id <> excluir)
      and ((not t.fixo and t.data = dia_ref)
           or (t.fixo and t.dia_semana = extract(isodow from dia_ref)
               and t.vigencia_desde <= dia_ref and (t.vigencia_ate is null or t.vigencia_ate >= dia_ref)))
      and public.tp_vale_no_dia(t.saida_id, dia_ref)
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

-- Faltas (horários que passam do total de um tipo): ignora os dias em que a saída está anulada.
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
    select x.* from public.tp_turnos x
    where x.congregacao_id = congregacao
      and exists (select 1 from public.tp_turno_itens i where i.turno_id = x.id and i.tipo = tipo_ferramenta)
      and (x.fixo or x.data >= (now() at time zone 'America/Sao_Paulo')::date)
  loop
    for d in select * from public.tp_dias_do_turno(t.fixo, t.data, t.dia_semana, t.vigencia_desde, t.vigencia_ate) loop
      if public.tp_vale_no_dia(t.saida_id, d)
         and public.tp_ocupacao(congregacao, tipo_ferramenta, d, t.inicio, t.fim, null) > total then
        faltas := faltas + 1;
        exit;
      end if;
    end loop;
  end loop;
  return faltas;
end;
$$;

revoke execute on function public.tp_faltas(integer, text, integer) from public, anon, authenticated;

-- Cria ou altera um horário. itens_novos: [{"tipo": "carrinho", "quantidade": 1}, …] (um por tipo).
--   saida + semana_saida: horário daquela semana (como antes);
--   saida sem semana: o horário do modelo da saída (fixa: toda semana; avulsa: na data dela).
drop function if exists public.tp_salvar_turno(uuid, uuid, text, boolean, date, integer, time, time, date, date, bigint, date, integer, uuid[]);
create or replace function public.tp_salvar_turno(
  turno uuid,
  ponto uuid,
  itens_novos jsonb,
  eh_fixo boolean,
  data_turno date,
  dia integer,
  hora_ini time,
  hora_fim time,
  desde date,
  ate date,
  saida bigint,
  semana_saida date,
  ocasiao_nova text,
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
  semana_final date := semana_saida;
  tipos text[];
  qts integer[];
  totais integer[] := '{}';
  k integer;
  tf text;
  ajustes integer := 0;
  d date;
  ocupado integer;
  pico time;
  extra uuid;
  p uuid;
  s_linha public.saidas_campo%rowtype;
  gente uuid[] := array(select distinct x from unnest(coalesce(pessoas, '{}'::uuid[])) x);
begin
  if c is null or not public.pode_designar_territorio(c) then
    raise exception 'Você não pode designar o testemunho público.' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('tp:' || c));

  -- Equipamentos: de 1 a 3 tipos, cada um de 1 a 20 unidades.
  if itens_novos is null or jsonb_typeof(itens_novos) <> 'array' then
    raise exception 'Escolha ao menos um equipamento.';
  end if;
  select coalesce(array_agg(x.tipo order by x.tipo), '{}'), coalesce(array_agg(x.quantidade order by x.tipo), '{}')
  into tipos, qts
  from jsonb_to_recordset(itens_novos) as x(tipo text, quantidade integer)
  where coalesce(x.quantidade, 0) > 0;
  if cardinality(tipos) = 0 then
    raise exception 'Escolha ao menos um equipamento.';
  end if;
  if not (tipos <@ array['carrinho', 'display', 'mesa']::text[])
     or exists (select 1 from unnest(tipos) u group by u having count(*) > 1) then
    raise exception 'Equipamento inválido.';
  end if;
  if exists (select 1 from unnest(qts) u where u > 20) then
    raise exception 'Use de 1 a 20 unidades de cada equipamento.';
  end if;

  if not exists (select 1 from public.tp_pontos x where x.id = ponto and x.congregacao_id = c) then
    raise exception 'Ponto de testemunho público não encontrado.';
  end if;
  if not exists (select 1 from public.tp_pontos x where x.id = ponto and tipos <@ x.ferramentas) then
    raise exception 'Este ponto não aceita todos os equipamentos escolhidos (veja os tipos de trabalho do ponto).';
  end if;
  eh_fixo := coalesce(eh_fixo, false);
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
    select * into s_linha from public.saidas_campo s where s.id = saida and s.congregacao_id = c;
    if not found then
      raise exception 'Saída de campo não encontrada.';
    end if;
    dia_final := s_linha.dia_semana;
    if semana_saida is not null then
      -- Horário de uma semana da saída (como na 053).
      if extract(isodow from semana_saida) <> 1 then
        raise exception 'Saída de campo ou semana inválida.';
      end if;
      if s_linha.data is not null and semana_saida <> s_linha.data - (extract(isodow from s_linha.data)::integer - 1) then
        raise exception 'Saída avulsa: o testemunho público vale só na semana dela.';
      end if;
      data_final := semana_saida + (dia_final - 1);
      eh_fixo := false;
    elsif eh_fixo then
      if s_linha.data is not null then
        raise exception 'Esta saída é avulsa: o testemunho público vale só na data dela.';
      end if;
      data_final := null;
    else
      if s_linha.data is null then
        raise exception 'Numa saída fixa, o testemunho público se repete toda semana.';
      end if;
      data_final := s_linha.data;
      semana_final := s_linha.data - (extract(isodow from s_linha.data)::integer - 1);
    end if;
    -- Dentro da janela da saída, em passos de 15 minutos (no mínimo 15).
    if extract(epoch from hora_ini) < extract(epoch from s_linha.horario)
       or extract(epoch from hora_fim) > extract(epoch from s_linha.horario) + s_linha.duracao_minutos * 60 then
      raise exception 'O testemunho público precisa ficar dentro do horário da saída (das % às %).',
        to_char(s_linha.horario, 'HH24:MI'),
        to_char(s_linha.horario + make_interval(mins => s_linha.duracao_minutos), 'HH24:MI');
    end if;
    if mod(extract(epoch from hora_ini)::integer, 900) <> 0 or mod(extract(epoch from hora_fim - hora_ini)::integer, 900) <> 0 then
      raise exception 'Use horários de início e duração em múltiplos de 15 minutos.';
    end if;
  elsif eh_fixo then
    data_final := null;
    if dia is null or dia not between 1 and 7 then
      raise exception 'Escolha o dia da semana.';
    end if;
    semana_final := null;
  else
    if data_turno is null then
      raise exception 'Informe a data.';
    end if;
    dia_final := extract(isodow from data_turno);
    semana_final := null;
  end if;

  for k in 1 .. cardinality(tipos) loop
    totais[k] := public.tp_disponiveis(c, tipos[k]);
    if totais[k] = 0 then
      raise exception 'Não há % disponível (cadastre ou tire da manutenção).', tipos[k];
    end if;
  end loop;

  -- Cada dia afetado e cada equipamento: cabe? Senão, tira os extras dos outros horários que coincidem; senão, os extras deste.
  foreach d in array array(select * from public.tp_dias_do_turno(eh_fixo, data_final, dia_final, coalesce(desde, (now() at time zone 'America/Sao_Paulo')::date), ate)) loop
    if not public.tp_vale_no_dia(saida, d) then
      continue; -- saída anulada nesse dia
    end if;
    for k in 1 .. cardinality(tipos) loop
      tf := tipos[k];
      -- Só uma unidade livre (fora o TP desta saída): todos os horários de TP da saída usam o mesmo ponto.
      if saida is not null
         and totais[k] - public.tp_ocupacao(c, tf, d, hora_ini, hora_fim, turno, saida) = 1
         and exists (
           select 1 from public.tp_turnos x
           join public.tp_turno_itens xi on xi.turno_id = x.id and xi.tipo = tf
           where x.saida_id = saida and x.ponto_id <> ponto and (turno is null or x.id <> turno)
             and ((not x.fixo and x.data = d)
                  or (x.fixo and x.dia_semana = extract(isodow from d)
                      and x.vigencia_desde <= d and (x.vigencia_ate is null or x.vigencia_ate >= d)))
         ) then
        raise exception 'Só há uma unidade livre de % neste horário: todos os horários de testemunho público da saída usam o mesmo ponto.', tf;
      end if;
      loop
        ocupado := public.tp_ocupacao(c, tf, d, hora_ini, hora_fim, turno);
        exit when ocupado + qts[k] <= totais[k];
        pico := public.tp_instante_pico(c, tf, d, hora_ini, hora_fim, turno);
        select t.id into extra
        from public.tp_turnos t
        join public.tp_turno_itens ti on ti.turno_id = t.id and ti.tipo = tf
        where t.congregacao_id = c and ti.quantidade > 1 and (turno is null or t.id <> turno)
          and ((not t.fixo and t.data = d)
               or (t.fixo and t.dia_semana = extract(isodow from d)
                   and t.vigencia_desde <= d and (t.vigencia_ate is null or t.vigencia_ate >= d)))
          and public.tp_vale_no_dia(t.saida_id, d)
          and t.inicio <= pico and t.fim > pico
        order by ti.quantidade desc, t.criado_em desc
        limit 1;
        if extra is not null then
          update public.tp_turno_itens ti set quantidade = ti.quantidade - 1 where ti.turno_id = extra and ti.tipo = tf;
          ajustes := ajustes + 1;
        elsif qts[k] > 1 then
          qts[k] := qts[k] - 1;
        else
          raise exception 'Faltam unidades de % para esse horário: já estão todas em uso (% disponíveis).', tf, totais[k];
        end if;
      end loop;
    end loop;
  end loop;

  if turno is null then
    insert into public.tp_turnos
      (congregacao_id, ponto_id, fixo, data, dia_semana, inicio, fim, vigencia_desde, vigencia_ate, saida_id, semana, ocasiao, criado_por)
    values
      (c, ponto, eh_fixo, data_final, dia_final, hora_ini, hora_fim, coalesce(desde, (now() at time zone 'America/Sao_Paulo')::date),
       case when eh_fixo then ate end, saida, semana_final,
       case when eh_fixo or saida is not null then null else nullif(left(btrim(coalesce(ocasiao_nova, '')), 80), '') end, auth.uid())
    returning id into id_turno;
  else
    update public.tp_turnos t
    set ponto_id = ponto, fixo = eh_fixo, data = data_final, dia_semana = dia_final,
        inicio = hora_ini, fim = hora_fim, vigencia_desde = coalesce(desde, t.vigencia_desde),
        vigencia_ate = case when eh_fixo then ate end, saida_id = saida,
        semana = semana_final,
        ocasiao = case when eh_fixo or saida is not null then null else nullif(left(btrim(coalesce(ocasiao_nova, '')), 80), '') end
    where t.id = turno and t.congregacao_id = c;
    if not found then
      raise exception 'Horário não encontrado.';
    end if;
  end if;

  delete from public.tp_turno_itens x where x.turno_id = id_turno;
  insert into public.tp_turno_itens (turno_id, tipo, quantidade)
  select id_turno, u.t, u.q from unnest(tipos, qts) as u(t, q);

  delete from public.tp_turno_pessoas x where x.turno_id = id_turno;
  insert into public.tp_turno_pessoas (turno_id, pessoa_id) select id_turno, g from unnest(gente) g;

  return jsonb_build_object(
    'id', id_turno,
    'itens', (select jsonb_agg(jsonb_build_object('tipo', u.t, 'quantidade', u.q) order by u.t) from unnest(tipos, qts) as u(t, q)),
    'ajustes', ajustes
  );
end;
$$;

revoke execute on function public.tp_salvar_turno(uuid, uuid, jsonb, boolean, date, integer, time, time, date, date, bigint, date, text, uuid[]) from public, anon;
grant execute on function public.tp_salvar_turno(uuid, uuid, jsonb, boolean, date, integer, time, time, date, date, bigint, date, text, uuid[]) to authenticated;

-- Horários de um período: sem os de saída anulada.
drop function if exists public.tp_turnos_periodo(date, date);
create or replace function public.tp_turnos_periodo(de date, ate date)
returns table (
  turno_id uuid, ponto_id uuid, ponto_nome text, fixo boolean, data_local date, dia_semana integer,
  inicio time, fim time, saida_id bigint, ocasiao text, itens jsonb, pessoas jsonb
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
  select t.id, t.ponto_id, p.nome, t.fixo, dd::date, extract(isodow from dd)::integer,
         t.inicio, t.fim, t.saida_id, t.ocasiao,
         coalesce((select jsonb_agg(jsonb_build_object('tipo', i.tipo, 'quantidade', i.quantidade) order by i.tipo)
                   from public.tp_turno_itens i where i.turno_id = t.id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome) order by x.nome)
                   from public.tp_turno_pessoas tp join public.pessoas x on x.id = tp.pessoa_id
                   where tp.turno_id = t.id), '[]'::jsonb)
  from generate_series(de, ate, interval '1 day') dd
  join public.tp_turnos t on t.congregacao_id = c
    and ((not t.fixo and t.data = dd::date)
         or (t.fixo and t.dia_semana = extract(isodow from dd)
             and t.vigencia_desde <= dd::date and (t.vigencia_ate is null or t.vigencia_ate >= dd::date)))
    and public.tp_vale_no_dia(t.saida_id, dd::date)
  join public.tp_pontos p on p.id = t.ponto_id
  order by dd, t.inicio, p.nome;
end;
$$;

revoke execute on function public.tp_turnos_periodo(date, date) from public, anon;
grant execute on function public.tp_turnos_periodo(date, date) to authenticated;

-- Todos os horários de TP para a tela de edição: os fixos e os avulsos de hoje em diante.
drop function if exists public.tp_programacao();
create or replace function public.tp_programacao()
returns table (
  turno_id uuid, ponto_id uuid, ponto_nome text, fixo boolean, data_local date, dia_semana integer,
  inicio time, fim time, vigencia_desde date, vigencia_ate date, saida_id bigint, semana date, ocasiao text,
  itens jsonb, pessoas jsonb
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
  select t.id, t.ponto_id, p.nome, t.fixo, t.data, t.dia_semana::integer, t.inicio, t.fim,
         t.vigencia_desde, t.vigencia_ate, t.saida_id, t.semana, t.ocasiao,
         coalesce((select jsonb_agg(jsonb_build_object('tipo', i.tipo, 'quantidade', i.quantidade) order by i.tipo)
                   from public.tp_turno_itens i where i.turno_id = t.id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome) order by x.nome)
                   from public.tp_turno_pessoas tp join public.pessoas x on x.id = tp.pessoa_id
                   where tp.turno_id = t.id), '[]'::jsonb)
  from public.tp_turnos t
  join public.tp_pontos p on p.id = t.ponto_id
  where t.congregacao_id = c
    and (t.fixo or t.data >= (now() at time zone 'America/Sao_Paulo')::date)
    and (t.fixo = false or t.vigencia_ate is null or t.vigencia_ate >= (now() at time zone 'America/Sao_Paulo')::date)
  order by t.fixo desc, t.dia_semana, t.data, t.inicio, p.nome;
end;
$$;

revoke execute on function public.tp_programacao() from public, anon;
grant execute on function public.tp_programacao() to authenticated;

-- Saída alterada: o TP ligado acompanha (ou a mudança é recusada, se o TP ficar fora do horário).
create or replace function public.saidas_campo_acertar_tp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  it record;
  d date;
begin
  perform pg_advisory_xact_lock(hashtext('tp:' || new.congregacao_id));
  if (old.data is null) <> (new.data is null) and exists (select 1 from public.tp_turnos x where x.saida_id = new.id) then
    raise exception 'Há testemunho público marcado nesta saída: mude ou exclua esses horários antes de trocar entre saída fixa e avulsa.';
  end if;
  if (new.dia_semana, new.horario, new.duracao_minutos, new.data) is distinct from (old.dia_semana, old.horario, old.duracao_minutos, old.data)
     and exists (select 1 from public.tp_turnos x where x.saida_id = new.id) then
    -- Só o que ainda vale (de hoje em diante): o histórico fica como foi.
    if exists (
         select 1 from public.tp_turnos x
         where x.saida_id = new.id
           and ((x.fixo and (x.vigencia_ate is null or x.vigencia_ate >= (now() at time zone 'America/Sao_Paulo')::date))
                or (not x.fixo and x.data >= (now() at time zone 'America/Sao_Paulo')::date))
           and (extract(epoch from x.inicio) < extract(epoch from new.horario)
                or extract(epoch from x.fim) > extract(epoch from new.horario) + new.duracao_minutos * 60)
       ) then
      raise exception 'Há testemunho público marcado fora do novo horário da saída: ajuste esses horários antes.';
    end if;
    update public.tp_turnos x
    set dia_semana = new.dia_semana,
        data = case when x.fixo then null
                    when new.data is not null then new.data
                    else x.semana + (new.dia_semana - 1) end,
        semana = case when x.fixo then null
                      when new.data is not null then new.data - (extract(isodow from new.data)::integer - 1)
                      else x.semana end
    where x.saida_id = new.id
      and ((x.fixo and (x.vigencia_ate is null or x.vigencia_ate >= (now() at time zone 'America/Sao_Paulo')::date))
           or (not x.fixo and x.data >= (now() at time zone 'America/Sao_Paulo')::date));
    -- A mudança não pode deixar faltar equipamento (a regra de nunca faltar da 053), tipo por tipo.
    for t in
      select x.* from public.tp_turnos x
      where x.saida_id = new.id
        and ((x.fixo and (x.vigencia_ate is null or x.vigencia_ate >= (now() at time zone 'America/Sao_Paulo')::date))
             or (not x.fixo and x.data >= (now() at time zone 'America/Sao_Paulo')::date))
    loop
      for d in select * from public.tp_dias_do_turno(t.fixo, t.data, t.dia_semana, t.vigencia_desde, t.vigencia_ate) loop
        if public.tp_vale_no_dia(t.saida_id, d) then
          for it in select i.tipo, i.quantidade from public.tp_turno_itens i where i.turno_id = t.id loop
            if public.tp_ocupacao(new.congregacao_id, it.tipo, d, t.inicio, t.fim, t.id) + it.quantidade
               > public.tp_disponiveis(new.congregacao_id, it.tipo) then
              raise exception 'A mudança deixaria faltar % no testemunho público desta saída.', it.tipo;
            end if;
          end loop;
        end if;
      end loop;
    end loop;
  end if;
  return null;
end;
$$;

revoke execute on function public.saidas_campo_acertar_tp() from public, anon, authenticated;
