-- =====================================================================
-- 051: Territórios e saídas de campo por Grupo de Campo
--   * territorios.grupo_id (opcional): território do grupo; sem grupo = da congregação toda.
--     definir_grupo_territorio() (quem cuida dos territórios) e grupos_dos_territorios() (leitura).
--   * saidas_campo.grupo_id: a saída é de um grupo (nulo = a congregação toda, como sempre foi).
--     Uma saída que reúne vários grupos são várias linhas de saidas_campo com o mesmo encontro_id
--     (uma por grupo), cada uma com o seu dirigente, o seu território, os seus capitães e o seu
--     registro: tudo o que já existia por saída continua valendo por grupo.
--   * Dirigente da saída (do encontro): saidas_campo.encontro_dirigente_fixo_id (fixo) e
--     encontros_dirigentes (da semana). Cada grupo pode ter o seu (dirigente fixo ou da semana
--     da própria linha); sem ele, vale o dirigente da saída. dirigente_efetivo() conta isso.
--   * proxima_unidade(): a sequência automática de uma saída de grupo usa os territórios do grupo
--     e os sem grupo; saída sem grupo usa qualquer um. Um território já reservado por outra saída
--     (mesmo horário ou não) não é repetido: a regra de reserva já existente vale entre grupos.
--   * saida_em_curso(): só as saídas do grupo de campo da pessoa (e as sem grupo).
--   * territorios_leitura / territorios_leitura_limites ganham o grupo do território.
-- =====================================================================

-- Territórios ---------------------------------------------------------------------------------
alter table public.territorios
  add column if not exists grupo_id bigint references public.grupos (id) on delete set null;

create index if not exists territorios_grupo_idx on public.territorios (grupo_id);

create or replace function public.definir_grupo_territorio(territorio_alvo uuid, grupo_alvo bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.cuida_territorios_da(c) then
    raise exception 'Só quem cuida dos territórios define o grupo de um território.'
      using errcode = 'insufficient_privilege';
  end if;
  if grupo_alvo is not null and not exists (
    select 1 from public.grupos g where g.id = grupo_alvo and g.congregacao_id = c
  ) then
    raise exception 'Grupo não encontrado.';
  end if;
  update public.territorios t set grupo_id = grupo_alvo
  where t.id = territorio_alvo and t.congregacao_id = c;
  if not found then
    raise exception 'Território não encontrado.';
  end if;
end;
$$;

revoke execute on function public.definir_grupo_territorio(uuid, bigint) from public, anon;
grant execute on function public.definir_grupo_territorio(uuid, bigint) to authenticated;

-- Grupo de cada território (para quem vê os territórios: editor, dirigentes e SGs).
create or replace function public.grupos_dos_territorios()
returns table (territorio_id uuid, grupo_id bigint, grupo_nome text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if not public.pode_ver_territorios_leitura() then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select t.id, t.grupo_id, g.nome
  from public.territorios t
  left join public.grupos g on g.id = t.grupo_id
  where t.congregacao_id = c and t.grupo_id is not null;
end;
$$;

revoke execute on function public.grupos_dos_territorios() from public, anon;
grant execute on function public.grupos_dos_territorios() to authenticated;

-- Saídas -------------------------------------------------------------------------------------
alter table public.saidas_campo
  add column if not exists grupo_id bigint references public.grupos (id) on delete set null,
  add column if not exists encontro_id uuid,
  add column if not exists encontro_dirigente_fixo_id uuid references public.pessoas (id) on delete set null;

create index if not exists saidas_campo_encontro_idx on public.saidas_campo (encontro_id);

-- Dirigente da saída (do encontro) numa semana, quando há mais de um grupo.
create table if not exists public.encontros_dirigentes (
  encontro_id    uuid not null,
  semana         date not null
                 constraint encontros_dirigentes_segunda_check check (extract(isodow from semana) = 1),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  dirigente_id   uuid references public.pessoas (id) on delete set null,
  primary key (encontro_id, semana)
);

create index if not exists encontros_dirigentes_semana_idx on public.encontros_dirigentes (congregacao_id, semana);

alter table public.encontros_dirigentes enable row level security;

drop policy if exists "encontros_dirigentes_select" on public.encontros_dirigentes;
create policy "encontros_dirigentes_select" on public.encontros_dirigentes
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "encontros_dirigentes_write" on public.encontros_dirigentes;
create policy "encontros_dirigentes_write" on public.encontros_dirigentes
  for all to authenticated
  using (public.pode_editar_designacoes(congregacao_id, 'campo'))
  with check (public.pode_editar_designacoes(congregacao_id, 'campo'));

create or replace function public.validar_encontro_dirigente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.saidas_campo s where s.encontro_id = new.encontro_id and s.congregacao_id = new.congregacao_id
  ) then
    raise exception 'Saída de campo inválida.';
  end if;
  if new.dirigente_id is not null
     and (tg_op = 'INSERT' or new.dirigente_id is distinct from old.dirigente_id)
     and not public.pessoa_apta(new.congregacao_id, new.dirigente_id, 'dirigente_campo') then
    raise exception 'O dirigente precisa ser um irmão batizado habilitado como dirigente de campo.';
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_encontro_dirigente() from public, anon, authenticated;

drop trigger if exists encontros_dirigentes_validar on public.encontros_dirigentes;
create trigger encontros_dirigentes_validar
  before insert or update on public.encontros_dirigentes
  for each row execute function public.validar_encontro_dirigente();

-- O grupo da saída é da mesma congregação.
create or replace function public.validar_grupo_da_saida()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.grupo_id is not null and not exists (
    select 1 from public.grupos g where g.id = new.grupo_id and g.congregacao_id = new.congregacao_id
  ) then
    raise exception 'Grupo de campo inválido.';
  end if;
  if new.encontro_dirigente_fixo_id is not null
     and (tg_op = 'INSERT' or new.encontro_dirigente_fixo_id is distinct from old.encontro_dirigente_fixo_id)
     and not public.pessoa_apta(new.congregacao_id, new.encontro_dirigente_fixo_id, 'dirigente_campo') then
    raise exception 'O dirigente precisa ser um irmão batizado habilitado como dirigente de campo.';
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_grupo_da_saida() from public, anon, authenticated;

drop trigger if exists saidas_campo_validar_grupo on public.saidas_campo;
create trigger saidas_campo_validar_grupo
  before insert or update on public.saidas_campo
  for each row execute function public.validar_grupo_da_saida();

-- Dirigente da saída na semana: o fixo da própria linha, o da semana (da linha ou do encontro) e,
-- por fim, o fixo do encontro (o dirigente da saída vale como o do grupo, se ninguém mudou).
create or replace function public.dirigente_efetivo(saida bigint, semana_ref date)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    s.dirigente_fixo_id,
    d.dirigente_id,
    (select e.dirigente_id from public.encontros_dirigentes e
      where e.encontro_id = s.encontro_id and e.semana = semana_ref),
    s.encontro_dirigente_fixo_id
  )
  from public.saidas_campo s
  left join public.designacoes_campo d on d.saida_id = s.id and d.semana = semana_ref
  where s.id = saida;
$$;

revoke execute on function public.dirigente_efetivo(bigint, date) from public, anon, authenticated;

-- Sequência de territórios por grupo -------------------------------------------------------------
drop function if exists public.proxima_unidade(integer, text, bigint, date);

create or replace function public.proxima_unidade(
  congregacao integer, tipo_local text, saida_excluida bigint, semana_excluida date, grupo bigint default null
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
             select 1 from public.territorio_atividades a
             where a.territorio_id = te.id and a.registrado_em > te.ciclo_inicio
           ) as em_andamento,
           (
             select min(a.registrado_em) from public.territorio_atividades a
             where a.territorio_id = te.id and a.registrado_em > te.ciclo_inicio
           ) as primeiro
    from public.territorios te
    where te.congregacao_id = congregacao and te.tipo = tipo_local
      and (grupo is null or te.grupo_id is null or te.grupo_id = grupo)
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

revoke execute on function public.proxima_unidade(integer, text, bigint, date, bigint) from public, anon, authenticated;

-- Designa a unidade de uma saída numa semana (agora a automática respeita o grupo da saída).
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
  grupo_da_saida bigint;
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
  select s.grupo_id into grupo_da_saida from public.saidas_campo s where s.id = saida and s.congregacao_id = c;
  if not found then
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
    from public.proxima_unidade(c, tipo_local, saida, semana_ref, grupo_da_saida) p;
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
    select sc.id, sc.grupo_id from public.saidas_campo sc
    where sc.congregacao_id = c
      and not exists (
        select 1 from public.territorio_designacoes d where d.saida_id = sc.id and d.semana = semana_ref
      )
    order by sc.dia_semana, sc.horario, sc.id
  loop
    select p.territorio_id, p.divisao_id into alvo
    from public.proxima_unidade(c, public.local_da_saida(s.id, semana_ref), null, null, s.grupo_id) p;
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

-- Leitura: o grupo do território; a saída em curso respeita o grupo de campo da pessoa ----------------
drop function if exists public.territorios_leitura_limites();

create or replace function public.territorios_leitura_limites()
returns table (id uuid, numero text, nome text, tipo text, limite jsonb, grupo_id bigint, grupo_nome text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if not public.pode_ver_territorios_leitura() then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select t.id, t.numero, t.nome, t.tipo, extensions.st_asgeojson(t.limite, 6)::jsonb, t.grupo_id, g.nome
  from public.territorios t
  left join public.grupos g on g.id = t.grupo_id
  where t.congregacao_id = c
  order by length(t.numero), t.numero;
end;
$$;

revoke execute on function public.territorios_leitura_limites() from public, anon;
grant execute on function public.territorios_leitura_limites() to authenticated;

drop function if exists public.territorios_leitura();

create or replace function public.territorios_leitura()
returns table (id uuid, numero text, nome text, tipo text, divisoes jsonb, casas integer, grupo_id bigint, grupo_nome text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if not public.pode_ver_territorios_leitura() then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select t.id, t.numero, t.nome, t.tipo,
         coalesce((
           select jsonb_agg(jsonb_build_object('id', d.id, 'nome', d.nome) order by d.ordem, d.id)
           from public.territorio_divisoes d where d.territorio_id = t.id
         ), '[]'::jsonb),
         (select count(*)::integer from public.territorio_imoveis i where i.territorio_id = t.id and i.marcavel and not i.nao_visitar),
         t.grupo_id, g.nome
  from public.territorios t
  left join public.grupos g on g.id = t.grupo_id
  where t.congregacao_id = c
  order by length(t.numero), t.numero;
end;
$$;

revoke execute on function public.territorios_leitura() from public, anon;
grant execute on function public.territorios_leitura() to authenticated;

create or replace function public.saida_em_curso()
returns table (saida_id bigint, semana date, territorio_id uuid, divisao_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  meu_grupo bigint := (select p.grupo_id from public.pessoas p where p.id = public.minha_pessoa_id());
begin
  if not public.pode_ver_territorios_leitura() then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  -- Saídas sem grupo (da congregação toda) e as do grupo de campo da pessoa; saídas de outro grupo ficam de fora.
  return query
  select s.id, d.semana, d.territorio_id, d.divisao_id
  from public.territorio_designacoes d
  join public.saidas_campo s on s.id = d.saida_id
  where d.congregacao_id = c
    and d.semana = public.segunda_br()
    and (s.grupo_id is null or s.grupo_id = meu_grupo)
    and now() between
          (((d.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo') - interval '15 minutes'
      and (((d.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo')
          + make_interval(mins => s.duracao_minutos)
  order by (s.grupo_id is null), s.dia_semana, s.horario;
end;
$$;

revoke execute on function public.saida_em_curso() from public, anon;
grant execute on function public.saida_em_curso() to authenticated;
