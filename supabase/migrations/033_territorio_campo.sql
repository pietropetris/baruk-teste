-- =====================================================================
-- 033: Designação de território por saída de campo, e o que foi trabalhado
--   * territorio_designacoes: a unidade (território inteiro ou uma quadra/
--     parte) de cada saída de campo numa semana. Automática e sequencial
--     (proxima_unidade) ou escolhida à mão.
--   * territorio_trabalhos (+ territorio_trabalho_casas): o que o dirigente
--     de fato trabalhou — pode ser outro território (então `diferente` e
--     o motivo é obrigatório) — e o estado de cada casa (feito / não
--     encontrado). A cobertura do ciclo vem SÓ dos trabalhos concluídos,
--     nunca das designações.
--   * territorios.ciclo_inicio / ciclo_concluido_em: quando todas as
--     unidades de um território foram cobertas, o ciclo fecha e recomeça.
--   * Sequência: o território em andamento (o que começou antes no ciclo)
--     segue pela ordem das quadras;
--     ao cobrir tudo, o próximo território do mesmo tipo (urbano/rural,
--     conforme o local da saída naquela semana): os nunca trabalhados
--     primeiro (por número), depois o de ciclo concluído há mais tempo.
--   * Acesso do dirigente SÓ por funções security definer (nada de abrir
--     as tabelas): meu_territorio_campo, territorios_para_campo,
--     territorio_para_campo e registrar_trabalho. Vale na semana da saída
--     e na seguinte (para relatar atrasado). Comissão e servo de
--     territórios também podem registrar pelo dirigente.
--   * Todos veem "Território 12 · Quadra 3" de cada saída
--     (territorios_da_semana), sem ler as tabelas.
--   Decisões em docs/territorios.md.
-- =====================================================================

alter table public.territorios
  add column if not exists ciclo_inicio timestamptz not null default now(),
  add column if not exists ciclo_concluido_em timestamptz;

-- Designações ---------------------------------------------------------------
create table if not exists public.territorio_designacoes (
  saida_id       bigint not null references public.saidas_campo (id) on delete cascade,
  semana         date not null
                 constraint territorio_designacoes_segunda_check check (extract(isodow from semana) = 1),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  territorio_id  uuid not null references public.territorios (id) on delete cascade,
  -- Nulo = o território inteiro.
  divisao_id     uuid references public.territorio_divisoes (id) on delete cascade,
  automatica     boolean not null default false,
  designado_por  uuid,
  criado_em      timestamptz not null default now(),
  primary key (saida_id, semana)
);

create index if not exists territorio_designacoes_territorio_idx on public.territorio_designacoes (territorio_id);
create index if not exists territorio_designacoes_semana_idx on public.territorio_designacoes (congregacao_id, semana);

-- Trabalhos -----------------------------------------------------------------
create table if not exists public.territorio_trabalhos (
  id             uuid primary key default gen_random_uuid(),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  saida_id       bigint references public.saidas_campo (id) on delete set null,
  semana         date not null
                 constraint territorio_trabalhos_segunda_check check (extract(isodow from semana) = 1),
  territorio_id  uuid not null references public.territorios (id) on delete cascade,
  divisao_id     uuid references public.territorio_divisoes (id) on delete set null,
  -- Cobriu o território inteiro (divisao_id nulo sozinho não diz isso: a
  -- quadra pode ter sido excluída depois).
  territorio_inteiro boolean not null default false,
  dirigente_id   uuid references public.pessoas (id) on delete set null,
  -- A unidade foi toda coberta? Senão ela volta na próxima designação.
  concluida      boolean not null default false,
  -- Território ou quadra diferente do designado.
  diferente      boolean not null default false,
  motivo         text
                 constraint territorio_trabalhos_motivo_check check (motivo is null or length(motivo) <= 1000),
  registrado_por uuid,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  constraint territorio_trabalhos_saida_semana_unico unique (saida_id, semana),
  constraint territorio_trabalhos_motivo_diferente_check
    check (not diferente or length(btrim(coalesce(motivo, ''))) >= 3)
);

create index if not exists territorio_trabalhos_territorio_idx on public.territorio_trabalhos (territorio_id, criado_em);

create table if not exists public.territorio_trabalho_casas (
  trabalho_id uuid not null references public.territorio_trabalhos (id) on delete cascade,
  imovel_id   uuid not null references public.territorio_imoveis (id) on delete cascade,
  estado      text not null
              constraint territorio_trabalho_casas_estado_check check (estado in ('feito', 'nao_encontrado')),
  primary key (trabalho_id, imovel_id)
);

revoke insert, update, delete, truncate on public.territorios from authenticated;

alter table public.territorio_designacoes enable row level security;
alter table public.territorio_trabalhos enable row level security;
alter table public.territorio_trabalho_casas enable row level security;

revoke all on public.territorio_designacoes, public.territorio_trabalhos, public.territorio_trabalho_casas from anon;
revoke all on public.territorio_designacoes, public.territorio_trabalhos, public.territorio_trabalho_casas from authenticated;
grant select on public.territorio_designacoes, public.territorio_trabalhos, public.territorio_trabalho_casas to authenticated;

-- Leitura direta só para quem cuida dos territórios (os demais, pelas funções).
drop policy if exists "territorio_designacoes_select" on public.territorio_designacoes;
create policy "territorio_designacoes_select" on public.territorio_designacoes
  for select to authenticated
  using (public.cuida_territorios_da(congregacao_id));

drop policy if exists "territorio_trabalhos_select" on public.territorio_trabalhos;
create policy "territorio_trabalhos_select" on public.territorio_trabalhos
  for select to authenticated
  using (public.cuida_territorios_da(congregacao_id));

drop policy if exists "territorio_trabalho_casas_select" on public.territorio_trabalho_casas;
create policy "territorio_trabalho_casas_select" on public.territorio_trabalho_casas
  for select to authenticated
  using (
    exists (
      select 1 from public.territorio_trabalhos w
      where w.id = trabalho_id and public.cuida_territorios_da(w.congregacao_id)
    )
  );

-- Auxiliares (só outras funções chamam) -----------------------------------------

-- Segunda-feira da semana de hoje (horário de Brasília).
create or replace function public.segunda_br()
returns date
language sql
stable
set search_path = ''
as $$
  select date_trunc('week', now() at time zone 'America/Sao_Paulo')::date;
$$;

revoke execute on function public.segunda_br() from public, anon, authenticated;

-- Local (urbano/rural) da saída numa semana; a mesma conta de lib/designacoes/campo.ts.
create or replace function public.local_da_saida(saida bigint, semana_ref date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when s.local <> 'alternado' then s.local
    when ((((semana_ref - s.alternancia_inicio) / 7) % 2) + 2) % 2 = 0 then s.alternancia_local
    when s.alternancia_local = 'urbano' then 'rural'
    else 'urbano'
  end
  from public.saidas_campo s
  where s.id = saida;
$$;

revoke execute on function public.local_da_saida(bigint, date) from public, anon, authenticated;

-- Dirigente da saída na semana: o fixo (se houver) ou o da semana, como na tela de Campo.
create or replace function public.dirigente_efetivo(saida bigint, semana_ref date)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(s.dirigente_fixo_id, d.dirigente_id)
  from public.saidas_campo s
  left join public.designacoes_campo d on d.saida_id = s.id and d.semana = semana_ref
  where s.id = saida;
$$;

revoke execute on function public.dirigente_efetivo(bigint, date) from public, anon, authenticated;

-- O usuário atual é o dirigente da saída nesta semana, e a semana ainda
-- vale (a atual ou a anterior, para relatar atrasado)?
create or replace function public.sou_dirigente(saida bigint, semana_ref date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select semana_ref in (public.segunda_br(), public.segunda_br() - 7)
    and public.dirigente_efetivo(saida, semana_ref) is not distinct from public.minha_pessoa_id()
    and public.minha_pessoa_id() is not null;
$$;

revoke execute on function public.sou_dirigente(bigint, date) from public, anon, authenticated;

-- O usuário atual é dirigente de alguma saída com território designado agora?
create or replace function public.sou_dirigente_agora()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.territorio_designacoes d
    where d.congregacao_id = public.minha_congregacao_id()
      and public.sou_dirigente(d.saida_id, d.semana)
  );
$$;

revoke execute on function public.sou_dirigente_agora() from public, anon, authenticated;

-- Pode ver o conteúdo dos territórios para o campo (comissão, servo de
-- territórios ou dirigente com território designado agora).
create or replace function public.pode_ver_territorio_campo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.minha_congregacao_id() is not null
    and (public.cuida_territorios_da(public.minha_congregacao_id()) or public.sou_dirigente_agora());
$$;

revoke execute on function public.pode_ver_territorio_campo() from public, anon, authenticated;

-- A divisão (ou o território inteiro, se divisao for nulo) está coberta no ciclo atual?
create or replace function public.unidade_coberta(territorio uuid, divisao uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.territorios t
    join public.territorio_trabalhos w on w.territorio_id = t.id
    where t.id = territorio
      and w.concluida
      and w.criado_em > t.ciclo_inicio
      and (w.territorio_inteiro or w.divisao_id = divisao)
  );
$$;

revoke execute on function public.unidade_coberta(uuid, uuid) from public, anon, authenticated;

-- Todas as unidades do território estão cobertas no ciclo atual?
create or replace function public.territorio_completo(territorio uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.territorio_divisoes d where d.territorio_id = territorio) then
      not exists (
        select 1 from public.territorio_divisoes d
        where d.territorio_id = territorio and not public.unidade_coberta(territorio, d.id)
      )
    else public.unidade_coberta(territorio, null)
  end;
$$;

revoke execute on function public.territorio_completo(uuid) from public, anon, authenticated;

-- A unidade está reservada por outra designação ainda sem trabalho (das
-- últimas semanas em diante)?
create or replace function public.unidade_reservada(
  territorio uuid, divisao uuid, saida_excluida bigint, semana_excluida date
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.territorio_designacoes h
    where h.territorio_id = territorio
      and (h.divisao_id is null or h.divisao_id = divisao)
      and (h.saida_id is distinct from saida_excluida or h.semana is distinct from semana_excluida)
      and h.semana >= public.segunda_br() - 21
      and not exists (
        select 1 from public.territorio_trabalhos w where w.saida_id = h.saida_id and w.semana = h.semana
      )
  );
$$;

revoke execute on function public.unidade_reservada(uuid, uuid, bigint, date) from public, anon, authenticated;

-- Próxima unidade da sequência para um tipo de local (urbano/rural).
-- Devolve nada se tudo estiver coberto ou reservado.
create or replace function public.proxima_unidade(
  congregacao integer, tipo_local text, saida_excluida bigint, semana_excluida date
)
returns table (territorio_id uuid, divisao_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t record;
  achada uuid;
begin
  for t in
    select te.id,
           exists (
             select 1 from public.territorio_trabalhos w
             where w.territorio_id = te.id and w.concluida and w.criado_em > te.ciclo_inicio
           ) as em_andamento,
           (
             select min(w.criado_em) from public.territorio_trabalhos w
             where w.territorio_id = te.id and w.concluida and w.criado_em > te.ciclo_inicio
           ) as primeiro
    from public.territorios te
    where te.congregacao_id = congregacao and te.tipo = tipo_local
    order by em_andamento desc, primeiro asc nulls last, te.ciclo_concluido_em asc nulls first,
             length(te.numero), te.numero
  loop
    if exists (select 1 from public.territorio_divisoes d where d.territorio_id = t.id) then
      select d.id into achada
      from public.territorio_divisoes d
      where d.territorio_id = t.id
        and not public.unidade_coberta(t.id, d.id)
        and not public.unidade_reservada(t.id, d.id, saida_excluida, semana_excluida)
      order by d.ordem, d.id
      limit 1;
      if achada is not null then
        return query select t.id, achada;
        return;
      end if;
    elsif not public.unidade_coberta(t.id, null)
          and not public.unidade_reservada(t.id, null, saida_excluida, semana_excluida) then
      return query select t.id, null::uuid;
      return;
    end if;
  end loop;
end;
$$;

revoke execute on function public.proxima_unidade(integer, text, bigint, date) from public, anon, authenticated;

-- Fecha os ciclos já completos (por trabalho simultâneo ou por quadra excluída,
-- que não passam por registrar_trabalho). Chamada antes de designar.
create or replace function public.fechar_ciclos_completos(congregacao integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.territorios t
  set ciclo_inicio = now(), ciclo_concluido_em = now()
  where t.congregacao_id = congregacao
    and exists (
      select 1 from public.territorio_trabalhos w
      where w.territorio_id = t.id and w.concluida and w.criado_em > t.ciclo_inicio
    )
    and public.territorio_completo(t.id);
$$;

revoke execute on function public.fechar_ciclos_completos(integer) from public, anon, authenticated;

-- Designação (editor da área Campo ou quem cuida dos territórios) ------------------

create or replace function public.pode_designar_territorio(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.pode_editar_designacoes(congregacao, 'campo') or public.cuida_territorios_da(congregacao);
$$;

revoke execute on function public.pode_designar_territorio(integer) from public, anon, authenticated;

-- Para a tela: o usuário atual designa territórios?
create or replace function public.posso_designar_territorio()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.pode_designar_territorio(public.minha_congregacao_id()), false);
$$;

revoke execute on function public.posso_designar_territorio() from public, anon;
grant execute on function public.posso_designar_territorio() to authenticated;

-- Designa a unidade de uma saída numa semana. Território nulo = automático
-- (a próxima da sequência). Devolve o que ficou designado.
create or replace function public.designar_territorio(
  saida bigint, semana_ref date, territorio uuid, divisao uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  tipo_local text;
  alvo_territorio uuid := territorio;
  alvo_divisao uuid := divisao;
  foi_automatica boolean := false;
begin
  if c is null or not public.pode_designar_territorio(c) then
    raise exception 'Você não pode designar territórios.' using errcode = 'insufficient_privilege';
  end if;
  if extract(isodow from semana_ref) <> 1 then
    raise exception 'Semana inválida.';
  end if;
  if not exists (select 1 from public.saidas_campo s where s.id = saida and s.congregacao_id = c) then
    raise exception 'Saída de campo não encontrada.';
  end if;

  -- Uma designação por vez em cada congregação (evita duas saídas na mesma quadra).
  perform 1 from public.congregacoes g where g.id = c for update;
  perform public.fechar_ciclos_completos(c);

  if exists (select 1 from public.territorio_trabalhos w where w.saida_id = saida and w.semana = semana_ref) then
    raise exception 'Esta saída já tem trabalho registrado nesta semana; não dá para mudar o território.';
  end if;
  if territorio is null and divisao is not null then
    raise exception 'Escolha o território da quadra.';
  end if;

  if alvo_territorio is null then
    tipo_local := public.local_da_saida(saida, semana_ref);
    select p.territorio_id, p.divisao_id into alvo_territorio, alvo_divisao
    from public.proxima_unidade(c, tipo_local, saida, semana_ref) p;
    if alvo_territorio is null then
      raise exception 'Não há % disponível: cadastre territórios % ou aguarde os trabalhos registrados.',
        'território', case tipo_local when 'rural' then 'rurais' else 'urbanos' end;
    end if;
    foi_automatica := true;
  else
    if not exists (select 1 from public.territorios t where t.id = alvo_territorio and t.congregacao_id = c) then
      raise exception 'Território não encontrado.';
    end if;
    if alvo_divisao is not null and not exists (
      select 1 from public.territorio_divisoes d where d.id = alvo_divisao and d.territorio_id = alvo_territorio
    ) then
      raise exception 'A quadra não pertence a este território.';
    end if;
  end if;

  insert into public.territorio_designacoes
    (saida_id, semana, congregacao_id, territorio_id, divisao_id, automatica, designado_por)
  values (saida, semana_ref, c, alvo_territorio, alvo_divisao, foi_automatica, auth.uid())
  on conflict (saida_id, semana) do update
    set territorio_id = excluded.territorio_id,
        divisao_id = excluded.divisao_id,
        automatica = excluded.automatica,
        designado_por = excluded.designado_por,
        criado_em = now();

  return jsonb_build_object('territorio_id', alvo_territorio, 'divisao_id', alvo_divisao, 'automatica', foi_automatica);
end;
$$;

revoke execute on function public.designar_territorio(bigint, date, uuid, uuid) from public, anon;
grant execute on function public.designar_territorio(bigint, date, uuid, uuid) to authenticated;

-- Designa automaticamente todas as saídas da semana que ainda não têm território.
create or replace function public.designar_territorios_semana(semana_ref date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  s record;
  alvo record;
  feitas integer := 0;
  sem_unidade integer := 0;
begin
  if c is null or not public.pode_designar_territorio(c) then
    raise exception 'Você não pode designar territórios.' using errcode = 'insufficient_privilege';
  end if;
  if extract(isodow from semana_ref) <> 1 then
    raise exception 'Semana inválida.';
  end if;

  perform 1 from public.congregacoes g where g.id = c for update;
  perform public.fechar_ciclos_completos(c);

  for s in
    select sc.id from public.saidas_campo sc
    where sc.congregacao_id = c
      and not exists (
        select 1 from public.territorio_designacoes d where d.saida_id = sc.id and d.semana = semana_ref
      )
    order by sc.dia_semana, sc.horario, sc.id
  loop
    select p.territorio_id, p.divisao_id into alvo
    from public.proxima_unidade(c, public.local_da_saida(s.id, semana_ref), null, null) p;
    if alvo.territorio_id is null then
      sem_unidade := sem_unidade + 1;
    else
      insert into public.territorio_designacoes
        (saida_id, semana, congregacao_id, territorio_id, divisao_id, automatica, designado_por)
      values (s.id, semana_ref, c, alvo.territorio_id, alvo.divisao_id, true, auth.uid());
      feitas := feitas + 1;
    end if;
  end loop;

  return jsonb_build_object('designadas', feitas, 'sem_unidade', sem_unidade);
end;
$$;

revoke execute on function public.designar_territorios_semana(date) from public, anon;
grant execute on function public.designar_territorios_semana(date) to authenticated;

create or replace function public.remover_designacao_territorio(saida bigint, semana_ref date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.pode_designar_territorio(c) then
    raise exception 'Você não pode designar territórios.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.territorio_designacoes d
  where d.saida_id = saida and d.semana = semana_ref and d.congregacao_id = c;
end;
$$;

revoke execute on function public.remover_designacao_territorio(bigint, date) from public, anon;
grant execute on function public.remover_designacao_territorio(bigint, date) to authenticated;

-- Quadro da semana: todos da congregação veem o território de cada saída. ---------
create or replace function public.territorios_da_semana(semana_ref date)
returns table (
  saida_id bigint,
  territorio_numero text,
  territorio_nome text,
  territorio_tipo text,
  divisao_nome text,
  trabalhado boolean,
  diferente boolean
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
  select d.saida_id, t.numero, t.nome, t.tipo, v.nome,
         w.id is not null, coalesce(w.diferente, false)
  from public.territorio_designacoes d
  join public.territorios t on t.id = d.territorio_id
  left join public.territorio_divisoes v on v.id = d.divisao_id
  left join public.territorio_trabalhos w on w.saida_id = d.saida_id and w.semana = d.semana
  where d.congregacao_id = c and d.semana = semana_ref;
end;
$$;

revoke execute on function public.territorios_da_semana(date) from public, anon;
grant execute on function public.territorios_da_semana(date) to authenticated;

-- Lista para o território a escolher (outro território): sem desenhos. -------------
create or replace function public.territorios_para_campo()
returns table (id uuid, numero text, nome text, tipo text, divisoes jsonb, casas integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  -- Também quem designa (editores de designações) precisa da lista, sem ver o mapa.
  if c is null or not (public.pode_ver_territorio_campo() or public.pode_designar_territorio(c)) then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select t.id, t.numero, t.nome, t.tipo,
         coalesce((
           select jsonb_agg(jsonb_build_object('id', d.id, 'nome', d.nome) order by d.ordem, d.id)
           from public.territorio_divisoes d where d.territorio_id = t.id
         ), '[]'::jsonb),
         (select count(*)::integer from public.territorio_imoveis i where i.territorio_id = t.id)
  from public.territorios t
  where t.congregacao_id = c
  order by length(t.numero), t.numero;
end;
$$;

revoke execute on function public.territorios_para_campo() from public, anon;
grant execute on function public.territorios_para_campo() to authenticated;

-- Conteúdo de um território para trabalhar: limite, quadras, casas e (se já
-- houver trabalho desta saída/semana nele) o estado marcado em cada casa.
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
        'divisao_id', i.divisao_id, 'estado', k.estado) order by i.criado_em, i.id)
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

-- As saídas do dirigente atual com território designado (semana atual e anterior)
-- e o trabalho já registrado, se houver. ------------------------------------------
create or replace function public.meu_territorio_campo()
returns table (
  saida_id bigint,
  semana date,
  dia_semana smallint,
  horario time,
  local text,
  territorio_id uuid,
  territorio_numero text,
  territorio_nome text,
  divisao_id uuid,
  divisao_nome text,
  trabalho jsonb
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
  select s.id, d.semana, s.dia_semana, s.horario, public.local_da_saida(s.id, d.semana),
         t.id, t.numero, t.nome, v.id, v.nome,
         (select jsonb_build_object(
            'territorio_id', w.territorio_id, 'divisao_id', w.divisao_id, 'concluida', w.concluida,
            'diferente', w.diferente, 'motivo', w.motivo)
          from public.territorio_trabalhos w where w.saida_id = s.id and w.semana = d.semana)
  from public.territorio_designacoes d
  join public.saidas_campo s on s.id = d.saida_id
  join public.territorios t on t.id = d.territorio_id
  left join public.territorio_divisoes v on v.id = d.divisao_id
  where d.congregacao_id = c and public.sou_dirigente(d.saida_id, d.semana)
  order by d.semana desc, s.dia_semana, s.horario;
end;
$$;

revoke execute on function public.meu_territorio_campo() from public, anon;
grant execute on function public.meu_territorio_campo() to authenticated;

-- Registro do trabalho -------------------------------------------------------------
-- casas: [{ "imovel": uuid, "estado": "feito" | "nao_encontrado" }]. Quem
-- registra: o dirigente da saída (semana atual ou anterior) ou quem cuida dos
-- territórios. Território ou quadra diferente do designado exige o motivo.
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
        and (divisao_trabalhada is null or i.divisao_id = divisao_trabalhada)
    ) then
      raise exception 'Uma das casas não pertence ao território ou à quadra escolhida.';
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

revoke execute on function public.registrar_trabalho(bigint, date, uuid, uuid, boolean, text, jsonb) from public, anon;
grant execute on function public.registrar_trabalho(bigint, date, uuid, uuid, boolean, text, jsonb) to authenticated;
