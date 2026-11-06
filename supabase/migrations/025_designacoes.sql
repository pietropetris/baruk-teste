-- =====================================================================
-- 025: Designações (reuniões, campo, limpeza, indicadores e som)
--   * Editores de Designações: até 3 por congregação, definidos pelo
--     coordenador ou pelo secretário (definir_editor_designacoes).
--   * Quem edita cada área (pode_editar_designacoes):
--       meio de semana e fim de semana: coordenador e editores;
--       reuniões de campo: SS, coordenador e editores;
--       limpeza do Salão: editores e SS;
--       indicadores e som: editores e coordenador.
--     Todos da congregação veem tudo (os nomes vêm de pessoas_designaveis,
--     que mostra só nome e o necessário para as regras).
--   * Semana = a segunda-feira. semanas_reuniao guarda o que muda a semana
--     inteira: visita do superintendente de circuito, assembleia, congresso
--     ou reunião especial (as três últimas cancelam as duas reuniões).
--   * partes_reuniao: as partes do meio e do fim de semana e o apoio
--     (indicadores, som e microfone volante). Só salvar_reuniao e
--     salvar_apoio gravam, conferindo as regras (quem pode cada parte,
--     minutos, quantidade de partes por seção).
--   * Campo: saidas_campo (dia, horário, urbano/rural/alternado, dirigente
--     fixo) e designacoes_campo (dirigente da semana).
--   * Limpeza: grupos_limpeza e seus membros (uma pessoa em um grupo só),
--     rodízio semanal a partir de limpeza_config.semana_inicio e exceções
--     em limpeza_semanas.
-- =====================================================================

-- Pessoas aptas -----------------------------------------------------------
-- Homem: sexo masculino ou ancião/servo. Batizado: data de batismo, ancião,
-- servo ou pioneiro (regular, especial, missionário).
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

-- (pessoas_designaveis fica depois de minhas_areas_designacoes, que ela usa.)

-- Editores de Designações -----------------------------------------------
create table if not exists public.editores_designacoes (
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  pessoa_id      uuid not null references public.pessoas (id) on delete cascade,
  designado_em   timestamptz not null default now(),
  primary key (congregacao_id, pessoa_id)
);

create index if not exists editores_designacoes_pessoa_idx on public.editores_designacoes (pessoa_id);

alter table public.editores_designacoes enable row level security;

-- Todos da congregação veem quem são. Sem policy de escrita: só
-- definir_editor_designacoes grava.
drop policy if exists "editores_designacoes_select" on public.editores_designacoes;
create policy "editores_designacoes_select" on public.editores_designacoes
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

create or replace function public.editor_designacoes_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.editores_designacoes
    where congregacao_id = congregacao and pessoa_id = (select public.minha_pessoa_id())
  );
$$;

create or replace function public.pode_editar_designacoes(congregacao integer, area text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case area
    when 'meio_semana' then public.coordenador_da(congregacao) or public.editor_designacoes_da(congregacao)
    when 'fim_semana' then public.coordenador_da(congregacao) or public.editor_designacoes_da(congregacao)
    when 'campo' then public.superintendente_servico_da(congregacao) or public.coordenador_da(congregacao)
                      or public.editor_designacoes_da(congregacao)
    when 'limpeza' then public.editor_designacoes_da(congregacao) or public.superintendente_servico_da(congregacao)
    when 'indicadores' then public.editor_designacoes_da(congregacao) or public.coordenador_da(congregacao)
    else false
  end;
$$;

-- Áreas que o login atual edita na própria congregação (para a tela).
create or replace function public.minhas_areas_designacoes()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(a), '{}')
  from unnest(array['meio_semana', 'fim_semana', 'campo', 'limpeza', 'indicadores']) as a
  where public.pode_editar_designacoes((select public.minha_congregacao_id()), a);
$$;

revoke execute on function public.editor_designacoes_da(integer) from public, anon;
grant execute on function public.editor_designacoes_da(integer) to authenticated;
revoke execute on function public.pode_editar_designacoes(integer, text) from public, anon;
grant execute on function public.pode_editar_designacoes(integer, text) to authenticated;
revoke execute on function public.minhas_areas_designacoes() from public, anon;
grant execute on function public.minhas_areas_designacoes() to authenticated;

-- Pessoas da congregação para as designações (todos veem as designações,
-- mas pessoas_select só libera a própria linha a quem não é da comissão).
-- Todos recebem o nome; homem, batizado e designação (para mostrar só quem
-- pode cada parte) só quem edita alguma área — para os demais, nulos.
create or replace function public.pessoas_designaveis()
returns table (id uuid, nome text, homem boolean, batizado boolean, designacao text, ativo boolean)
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
         p.ativo
  from public.pessoas p, editor e
  where p.congregacao_id = (select public.minha_congregacao_id())
  order by p.nome;
$$;

revoke execute on function public.pessoas_designaveis() from public, anon;
grant execute on function public.pessoas_designaveis() to authenticated;

-- Histórico: editores de designações também entram.
alter table public.historico_funcoes drop constraint if exists historico_funcoes_funcao_check;
alter table public.historico_funcoes add constraint historico_funcoes_funcao_check
  check (funcao in ('secretario', 'coordenador', 'superintendente_servico', 'superintendente_grupo',
                    'servo_contas', 'servo_publicacoes', 'admin_conta_bancaria', 'editor_designacoes'));

create or replace function public.registrar_editor_designacoes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, acao, feito_por, feito_por_nome)
    select old.congregacao_id, p.id, p.nome, 'editor_designacoes', 'removido', auth.uid(), public.nome_de_quem_altera()
    from public.pessoas p where p.id = old.pessoa_id;
  else
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, acao, feito_por, feito_por_nome)
    select new.congregacao_id, p.id, p.nome, 'editor_designacoes', 'designado', auth.uid(), public.nome_de_quem_altera()
    from public.pessoas p where p.id = new.pessoa_id;
  end if;
  return null;
end;
$$;

drop trigger if exists editores_designacoes_registrar on public.editores_designacoes;
create trigger editores_designacoes_registrar
  after insert or delete on public.editores_designacoes
  for each row execute function public.registrar_editor_designacoes();

revoke execute on function public.registrar_editor_designacoes() from public, anon, authenticated;

-- Inclui (incluir = true) ou tira um editor. Coordenador ou secretário.
create or replace function public.definir_editor_designacoes(congregacao integer, alvo uuid, incluir boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.coordenador_da(congregacao) or public.secretario_da(congregacao)) then
    raise exception 'Apenas o coordenador ou o secretário define os editores de designações.'
      using errcode = 'insufficient_privilege';
  end if;
  if alvo is null or incluir is null then
    raise exception 'Escolha a pessoa.';
  end if;

  if not incluir then
    delete from public.editores_designacoes where congregacao_id = congregacao and pessoa_id = alvo;
    return;
  end if;

  -- Duas inclusões ao mesmo tempo não passam de 3 editores.
  perform pg_advisory_xact_lock(hashtext('editores_designacoes_' || congregacao));
  if exists (select 1 from public.editores_designacoes where congregacao_id = congregacao and pessoa_id = alvo) then
    return;
  end if;
  if not exists (select 1 from public.pessoas where id = alvo and congregacao_id = congregacao and ativo) then
    raise exception 'Escolha uma pessoa ativa da congregação.';
  end if;
  if (select count(*) from public.editores_designacoes where congregacao_id = congregacao) >= 3 then
    raise exception 'A congregação já tem 3 editores de designações. Tire um antes de incluir outro.';
  end if;

  insert into public.editores_designacoes (congregacao_id, pessoa_id) values (congregacao, alvo);
end;
$$;

revoke execute on function public.definir_editor_designacoes(integer, uuid, boolean) from public, anon;
grant execute on function public.definir_editor_designacoes(integer, uuid, boolean) to authenticated;

-- Semanas ------------------------------------------------------------------
create table if not exists public.semanas_reuniao (
  congregacao_id      integer not null references public.congregacoes (id) on delete cascade,
  semana              date not null,
  evento              text not null default 'normal'
                      constraint semanas_reuniao_evento_check
                      check (evento in ('normal', 'visita_superintendente', 'assembleia', 'congresso', 'reuniao_especial')),
  -- Nome do superintendente de circuito na semana da visita.
  superintendente_nome text constraint semanas_reuniao_superintendente_check check (char_length(superintendente_nome) <= 120),
  atualizado_em       timestamptz not null default now(),
  primary key (congregacao_id, semana),
  constraint semanas_reuniao_segunda_check check (extract(isodow from semana) = 1)
);

alter table public.semanas_reuniao enable row level security;

drop policy if exists "semanas_reuniao_select" on public.semanas_reuniao;
create policy "semanas_reuniao_select" on public.semanas_reuniao
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

-- Partes das reuniões -------------------------------------------------------
create table if not exists public.partes_reuniao (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  semana         date not null,
  reuniao        text not null constraint partes_reuniao_reuniao_check check (reuniao in ('meio_semana', 'fim_semana')),
  secao          text not null
                 constraint partes_reuniao_secao_check
                 check (secao in ('abertura', 'tesouros', 'ministerio', 'vida_crista', 'encerramento',
                                  'publica', 'sentinela', 'apoio')),
  ordem          smallint not null default 0,
  tipo           text not null,
  -- Tema da parte personalizável (meio de semana) e do discurso público.
  tema           text constraint partes_reuniao_tema_check check (char_length(tema) <= 200),
  minutos        smallint constraint partes_reuniao_minutos_check check (minutos between 1 and 60),
  designado_id   uuid references public.pessoas (id) on delete set null,
  -- Ajudante (partes do ministério) ou leitor (Estudo Bíblico de Congregação).
  ajudante_id    uuid references public.pessoas (id) on delete set null,
  -- Orador de fora da congregação.
  nome_externo   text constraint partes_reuniao_externo_check check (char_length(nome_externo) <= 120),
  constraint partes_reuniao_segunda_check check (extract(isodow from semana) = 1)
);

create index if not exists partes_reuniao_semana_idx on public.partes_reuniao (congregacao_id, semana);
create index if not exists partes_reuniao_designado_idx on public.partes_reuniao (designado_id);

alter table public.partes_reuniao enable row level security;

-- Todos da congregação veem. Sem policy de escrita: só salvar_reuniao,
-- salvar_apoio e definir_evento_semana gravam.
drop policy if exists "partes_reuniao_select" on public.partes_reuniao;
create policy "partes_reuniao_select" on public.partes_reuniao
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

create or replace function public.rotulo_parte(tipo_parte text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case tipo_parte
    when 'presidente' then 'Presidente'
    when 'tesouros' then 'Tesouros da Palavra de Deus'
    when 'joias' then 'Joias espirituais'
    when 'leitura' then 'Leitura da Bíblia'
    when 'iniciando_conversas' then 'Iniciando conversas'
    when 'cultivando_interesse' then 'Cultivando o interesse'
    when 'fazendo_discipulos' then 'Fazendo discípulos'
    when 'explicando_crencas' then 'Explicando suas crenças'
    when 'discurso' then 'Discurso'
    when 'consideracao' then 'Consideração'
    when 'necessidades_locais' then 'Necessidades locais'
    when 'boletim_cg' then 'Boletim do Corpo Governante'
    when 'personalizada' then 'Parte personalizada'
    when 'estudo_biblico' then 'Estudo Bíblico de Congregação'
    when 'discurso_superintendente' then 'Discurso do superintendente de circuito'
    when 'oracao_final' then 'Oração final'
    when 'discurso_publico' then 'Discurso público'
    when 'leitor_sentinela' then 'Leitor de A Sentinela'
    when 'indicador' then 'Indicador'
    when 'som' then 'Som'
    when 'microfone' then 'Microfone volante'
    else tipo_parte
  end;
$$;

revoke execute on function public.rotulo_parte(text) from public, anon;

-- Só as funções security definer gravam nestas tabelas (sem policy de
-- escrita); tirar os privilégios padrão é uma defesa a mais.
revoke insert, update, delete on public.partes_reuniao, public.semanas_reuniao, public.editores_designacoes
  from authenticated, anon;

-- Salva a reunião inteira (meio ou fim de semana) da semana, menos o apoio.
-- partes: [{secao, tipo, minutos, designado_id, ajudante_id, tema, nome_externo}]
-- na ordem da tela. Regras do meio de semana: Tesouros (10), Joias (10) e
-- Leitura (4); ministério de 3 a 5 partes de 1 a 5 min (discurso só para
-- homens; as demais com ajudante); Nossa vida cristã de 2 a 4 partes de 3 a
-- 20 min (servos e anciãos; necessidades locais só anciãos) e o Estudo
-- Bíblico de Congregação (30), trocado pelo discurso do superintendente na
-- visita. Presidente, Tesouros e Joias: servos e anciãos.
create or replace function public.salvar_reuniao(congregacao integer, semana_reuniao date, tipo_reuniao text, partes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev text;
  visita boolean;
  item record;
  v_secao text;
  v_tipo text;
  v_min integer;
  v_desig uuid;
  v_ajud uuid;
  v_tema text;
  v_externo text;
  regra text;
  regra_ajud text;
  n_min integer;
  n_vc integer;
  n_estudo integer;
begin
  if tipo_reuniao not in ('meio_semana', 'fim_semana') then
    raise exception 'Reunião inválida.';
  end if;
  if not public.pode_editar_designacoes(congregacao, tipo_reuniao) then
    raise exception 'Você não edita estas designações.' using errcode = 'insufficient_privilege';
  end if;
  if semana_reuniao is null or extract(isodow from semana_reuniao) <> 1
     or semana_reuniao not between current_date - 400 and current_date + 800 then
    raise exception 'Semana inválida.';
  end if;
  if partes is null or jsonb_typeof(partes) <> 'array' or jsonb_array_length(partes) > 40 then
    raise exception 'Partes inválidas.';
  end if;

  select evento into ev from public.semanas_reuniao
  where congregacao_id = congregacao and semana = semana_reuniao;
  ev := coalesce(ev, 'normal');
  if ev in ('assembleia', 'congresso', 'reuniao_especial') then
    raise exception 'Nesta semana não há reunião (assembleia, congresso ou reunião especial).';
  end if;
  visita := ev = 'visita_superintendente';

  delete from public.partes_reuniao
  where congregacao_id = congregacao and semana = semana_reuniao and reuniao = tipo_reuniao and secao <> 'apoio';

  for item in select value as parte, ordinality as n from jsonb_array_elements(partes) with ordinality loop
    v_secao := item.parte ->> 'secao';
    v_tipo := item.parte ->> 'tipo';
    v_min := nullif(item.parte ->> 'minutos', '')::integer;
    v_desig := nullif(item.parte ->> 'designado_id', '')::uuid;
    v_ajud := nullif(item.parte ->> 'ajudante_id', '')::uuid;
    v_tema := nullif(btrim(coalesce(item.parte ->> 'tema', '')), '');
    v_externo := nullif(btrim(coalesce(item.parte ->> 'nome_externo', '')), '');
    regra := null;
    regra_ajud := null;

    if tipo_reuniao = 'meio_semana' then
      if v_secao = 'abertura' and v_tipo = 'presidente' then
        regra := 'servo_anciao'; v_min := null;
      elsif v_secao = 'tesouros' and v_tipo in ('tesouros', 'joias') then
        regra := 'servo_anciao'; v_min := 10;
      elsif v_secao = 'tesouros' and v_tipo = 'leitura' then
        regra := 'homem'; v_min := 4;
      elsif v_secao = 'ministerio' and v_tipo in ('iniciando_conversas', 'cultivando_interesse',
                                                  'fazendo_discipulos', 'explicando_crencas') then
        regra := 'qualquer'; regra_ajud := 'qualquer';
        if v_min is null or v_min not between 1 and 5 then
          raise exception 'As partes do ministério têm de 1 a 5 minutos.';
        end if;
      elsif v_secao = 'ministerio' and v_tipo = 'discurso' then
        regra := 'homem';
        if v_min is null or v_min not between 1 and 5 then
          raise exception 'As partes do ministério têm de 1 a 5 minutos.';
        end if;
      elsif v_secao = 'vida_crista' and v_tipo in ('consideracao', 'boletim_cg', 'personalizada', 'necessidades_locais') then
        regra := case when v_tipo = 'necessidades_locais' then 'anciao' else 'servo_anciao' end;
        if v_min is null or v_min not between 3 and 20 then
          raise exception 'As partes de Nossa vida cristã têm de 3 a 20 minutos.';
        end if;
        if v_tipo = 'personalizada' and v_tema is null then
          raise exception 'Dê um tema à parte personalizada.';
        end if;
      elsif v_secao = 'vida_crista' and v_tipo = 'estudo_biblico' and not visita then
        regra := 'servo_anciao'; regra_ajud := 'homem'; v_min := 30;
      elsif v_secao = 'vida_crista' and v_tipo = 'discurso_superintendente' and visita then
        v_desig := null; v_min := 30;
      elsif v_secao = 'encerramento' and v_tipo = 'oracao_final' then
        regra := 'homem_batizado'; v_min := null;
      else
        raise exception 'Parte inválida para o meio de semana: %.', public.rotulo_parte(v_tipo);
      end if;
    else
      if v_secao = 'abertura' and v_tipo = 'presidente' then
        regra := 'homem_batizado'; v_min := null;
      elsif v_secao = 'publica' and v_tipo = 'discurso_publico' then
        regra := 'homem_batizado'; v_min := 30;
        if v_desig is not null then v_externo := null; end if;
      elsif v_secao = 'sentinela' and v_tipo = 'leitor_sentinela' and not visita then
        regra := 'homem_batizado'; v_min := null;
      elsif v_secao = 'sentinela' and v_tipo = 'discurso_superintendente' and visita then
        v_desig := null; v_min := 30;
      else
        raise exception 'Parte inválida para o fim de semana: %.', public.rotulo_parte(v_tipo);
      end if;
    end if;

    if v_tipo not in ('personalizada', 'discurso_publico') then v_tema := null; end if;
    if v_tipo <> 'discurso_publico' then v_externo := null; end if;
    if regra_ajud is null then v_ajud := null; end if;

    if v_desig is not null and not public.pessoa_apta(congregacao, v_desig, regra) then
      raise exception 'A pessoa escolhida não pode fazer a parte "%".', public.rotulo_parte(v_tipo);
    end if;
    if v_ajud is not null and not public.pessoa_apta(congregacao, v_ajud, regra_ajud) then
      raise exception 'A pessoa escolhida não pode ajudar na parte "%".', public.rotulo_parte(v_tipo);
    end if;

    insert into public.partes_reuniao
      (congregacao_id, semana, reuniao, secao, ordem, tipo, tema, minutos, designado_id, ajudante_id, nome_externo)
    values
      (congregacao, semana_reuniao, tipo_reuniao, v_secao, item.n, v_tipo, v_tema, v_min, v_desig, v_ajud, v_externo);
  end loop;

  if exists (
    select 1 from public.partes_reuniao
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = tipo_reuniao
      and secao <> 'apoio' and secao not in ('ministerio') and tipo not in ('consideracao', 'boletim_cg', 'personalizada', 'necessidades_locais')
    group by tipo having count(*) > 1
  ) then
    raise exception 'Há uma parte repetida na reunião.';
  end if;

  if tipo_reuniao = 'meio_semana' then
    select count(*) filter (where secao = 'ministerio'),
           count(*) filter (where secao = 'vida_crista' and tipo not in ('estudo_biblico', 'discurso_superintendente')),
           count(*) filter (where tipo in ('estudo_biblico', 'discurso_superintendente'))
      into n_min, n_vc, n_estudo
    from public.partes_reuniao
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'meio_semana' and secao <> 'apoio';

    if n_min not between 3 and 5 then
      raise exception 'Faça seu melhor no ministério tem de 3 a 5 partes.';
    end if;
    if n_vc not between 2 and 4 then
      raise exception 'Nossa vida cristã tem de 2 a 4 partes, além do estudo.';
    end if;
    if n_estudo <> 1 then
      raise exception 'Falta o Estudo Bíblico de Congregação (ou o discurso do superintendente).';
    end if;
  end if;

  insert into public.semanas_reuniao (congregacao_id, semana)
  values (congregacao, semana_reuniao)
  on conflict (congregacao_id, semana) do update set atualizado_em = now();
end;
$$;

revoke execute on function public.salvar_reuniao(integer, date, text, jsonb) from public, anon;
grant execute on function public.salvar_reuniao(integer, date, text, jsonb) to authenticated;

-- Indicadores, som e microfone volante das duas reuniões da semana.
-- partes: [{reuniao, tipo, designado_id}]. Dois indicadores (homens
-- batizados), um no som e um no microfone (batizados) por reunião.
create or replace function public.salvar_apoio(congregacao integer, semana_reuniao date, partes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  v_reuniao text;
  v_tipo text;
  v_desig uuid;
begin
  if not public.pode_editar_designacoes(congregacao, 'indicadores') then
    raise exception 'Você não edita os indicadores e o som.' using errcode = 'insufficient_privilege';
  end if;
  if semana_reuniao is null or extract(isodow from semana_reuniao) <> 1
     or semana_reuniao not between current_date - 400 and current_date + 800 then
    raise exception 'Semana inválida.';
  end if;
  if partes is null or jsonb_typeof(partes) <> 'array' or jsonb_array_length(partes) > 20 then
    raise exception 'Designações inválidas.';
  end if;

  delete from public.partes_reuniao
  where congregacao_id = congregacao and semana = semana_reuniao and secao = 'apoio';

  for item in select value as parte, ordinality as n from jsonb_array_elements(partes) with ordinality loop
    v_reuniao := item.parte ->> 'reuniao';
    v_tipo := item.parte ->> 'tipo';
    v_desig := nullif(item.parte ->> 'designado_id', '')::uuid;
    if v_reuniao not in ('meio_semana', 'fim_semana') or v_tipo not in ('indicador', 'som', 'microfone') then
      raise exception 'Designação inválida.';
    end if;
    continue when v_desig is null;
    if not public.pessoa_apta(congregacao, v_desig, case when v_tipo = 'indicador' then 'homem_batizado' else 'batizado' end) then
      raise exception 'A pessoa escolhida não pode ser %.', lower(public.rotulo_parte(v_tipo));
    end if;
    insert into public.partes_reuniao (congregacao_id, semana, reuniao, secao, ordem, tipo, designado_id)
    values (congregacao, semana_reuniao, v_reuniao, 'apoio', item.n, v_tipo, v_desig);
  end loop;

  if exists (
    select 1 from public.partes_reuniao
    where congregacao_id = congregacao and semana = semana_reuniao and secao = 'apoio'
    group by reuniao, tipo
    having count(*) > case when tipo = 'indicador' then 2 else 1 end
  ) then
    raise exception 'Cada reunião tem dois indicadores, um no som e um no microfone.';
  end if;
  if exists (
    select 1 from public.partes_reuniao
    where congregacao_id = congregacao and semana = semana_reuniao and secao = 'apoio'
    group by reuniao, designado_id having count(*) > 1
  ) then
    raise exception 'A mesma pessoa está em duas designações de apoio na mesma reunião.';
  end if;
end;
$$;

revoke execute on function public.salvar_apoio(integer, date, jsonb) from public, anon;
grant execute on function public.salvar_apoio(integer, date, jsonb) to authenticated;

-- Evento da semana. Na visita, o Estudo Bíblico de Congregação vira o
-- discurso do superintendente e o fim de semana perde o leitor e ganha o
-- discurso final; ao voltar ao normal, o contrário (sem designados).
create or replace function public.definir_evento_semana(
  congregacao integer, semana_reuniao date, evento_semana text, nome_superintendente text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  anterior text;
begin
  if not (public.pode_editar_designacoes(congregacao, 'meio_semana')
          or public.pode_editar_designacoes(congregacao, 'fim_semana')) then
    raise exception 'Você não edita as reuniões.' using errcode = 'insufficient_privilege';
  end if;
  if semana_reuniao is null or extract(isodow from semana_reuniao) <> 1
     or semana_reuniao not between current_date - 400 and current_date + 800 then
    raise exception 'Semana inválida.';
  end if;
  if evento_semana not in ('normal', 'visita_superintendente', 'assembleia', 'congresso', 'reuniao_especial') then
    raise exception 'Evento inválido.';
  end if;

  select evento into anterior from public.semanas_reuniao
  where congregacao_id = congregacao and semana = semana_reuniao;
  anterior := coalesce(anterior, 'normal');

  insert into public.semanas_reuniao (congregacao_id, semana, evento, superintendente_nome)
  values (congregacao, semana_reuniao, evento_semana,
          case when evento_semana = 'visita_superintendente' then nullif(btrim(nome_superintendente), '') end)
  on conflict (congregacao_id, semana) do update
    set evento = excluded.evento, superintendente_nome = excluded.superintendente_nome, atualizado_em = now();

  if evento_semana = 'visita_superintendente' and anterior <> 'visita_superintendente' then
    update public.partes_reuniao
      set tipo = 'discurso_superintendente', designado_id = null, ajudante_id = null, minutos = 30
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'meio_semana' and tipo = 'estudo_biblico';
    delete from public.partes_reuniao
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'fim_semana' and tipo = 'leitor_sentinela';
    if exists (select 1 from public.partes_reuniao
               where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'fim_semana' and secao <> 'apoio') then
      insert into public.partes_reuniao (congregacao_id, semana, reuniao, secao, ordem, tipo, minutos)
      values (congregacao, semana_reuniao, 'fim_semana', 'sentinela', 99, 'discurso_superintendente', 30);
    end if;
  elsif evento_semana <> 'visita_superintendente' and anterior = 'visita_superintendente' then
    update public.partes_reuniao
      set tipo = 'estudo_biblico', designado_id = null, ajudante_id = null, minutos = 30
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'meio_semana'
      and tipo = 'discurso_superintendente';
    delete from public.partes_reuniao
    where congregacao_id = congregacao and semana = semana_reuniao and reuniao = 'fim_semana'
      and tipo = 'discurso_superintendente';
  end if;
end;
$$;

revoke execute on function public.definir_evento_semana(integer, date, text, text) from public, anon;
grant execute on function public.definir_evento_semana(integer, date, text, text) to authenticated;

-- Reuniões de campo ---------------------------------------------------------
create table if not exists public.saidas_campo (
  id                 bigint generated always as identity primary key,
  congregacao_id     integer not null references public.congregacoes (id) on delete cascade,
  -- 1 = segunda … 7 = domingo.
  dia_semana         smallint not null constraint saidas_campo_dia_check check (dia_semana between 1 and 7),
  horario            time not null,
  local              text not null constraint saidas_campo_local_check check (local in ('urbano', 'rural', 'alternado')),
  -- Alternada: o local na semana de início; nas seguintes, um e outro.
  alternancia_inicio date,
  alternancia_local  text constraint saidas_campo_alternancia_local_check check (alternancia_local in ('urbano', 'rural')),
  dirigente_fixo_id  uuid references public.pessoas (id) on delete set null,
  criado_em          timestamptz not null default now(),
  constraint saidas_campo_alternancia_check check (
    local <> 'alternado'
    or (alternancia_inicio is not null and alternancia_local is not null
        and extract(isodow from alternancia_inicio) = 1)
  )
);

create index if not exists saidas_campo_congregacao_idx on public.saidas_campo (congregacao_id);

create table if not exists public.designacoes_campo (
  saida_id       bigint not null references public.saidas_campo (id) on delete cascade,
  semana         date not null,
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  dirigente_id   uuid references public.pessoas (id) on delete set null,
  primary key (saida_id, semana),
  constraint designacoes_campo_segunda_check check (extract(isodow from semana) = 1)
);

create index if not exists designacoes_campo_semana_idx on public.designacoes_campo (congregacao_id, semana);

alter table public.saidas_campo enable row level security;
alter table public.designacoes_campo enable row level security;

drop policy if exists "saidas_campo_select" on public.saidas_campo;
create policy "saidas_campo_select" on public.saidas_campo
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "saidas_campo_write" on public.saidas_campo;
create policy "saidas_campo_write" on public.saidas_campo
  for all to authenticated
  using (public.pode_editar_designacoes(congregacao_id, 'campo'))
  with check (public.pode_editar_designacoes(congregacao_id, 'campo'));

drop policy if exists "designacoes_campo_select" on public.designacoes_campo;
create policy "designacoes_campo_select" on public.designacoes_campo
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "designacoes_campo_write" on public.designacoes_campo;
create policy "designacoes_campo_write" on public.designacoes_campo
  for all to authenticated
  using (public.pode_editar_designacoes(congregacao_id, 'campo'))
  with check (public.pode_editar_designacoes(congregacao_id, 'campo'));

-- Dirigentes: homens batizados da congregação.
create or replace function public.validar_saida_campo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.dirigente_fixo_id is not null
     and not public.pessoa_apta(new.congregacao_id, new.dirigente_fixo_id, 'homem_batizado') then
    raise exception 'O dirigente precisa ser um irmão batizado da congregação.';
  end if;
  if new.local <> 'alternado' then
    new.alternancia_inicio := null;
    new.alternancia_local := null;
  end if;
  return new;
end;
$$;

drop trigger if exists saidas_campo_validar on public.saidas_campo;
create trigger saidas_campo_validar
  before insert or update on public.saidas_campo
  for each row execute function public.validar_saida_campo();

create or replace function public.validar_designacao_campo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.saidas_campo where id = new.saida_id and congregacao_id = new.congregacao_id) then
    raise exception 'Saída de campo inválida.';
  end if;
  if new.dirigente_id is not null
     and not public.pessoa_apta(new.congregacao_id, new.dirigente_id, 'homem_batizado') then
    raise exception 'O dirigente precisa ser um irmão batizado da congregação.';
  end if;
  return new;
end;
$$;

drop trigger if exists designacoes_campo_validar on public.designacoes_campo;
create trigger designacoes_campo_validar
  before insert or update on public.designacoes_campo
  for each row execute function public.validar_designacao_campo();

revoke execute on function public.validar_saida_campo() from public, anon, authenticated;
revoke execute on function public.validar_designacao_campo() from public, anon, authenticated;

-- Limpeza do Salão ----------------------------------------------------------
create table if not exists public.grupos_limpeza (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  nome           text not null constraint grupos_limpeza_nome_check check (char_length(btrim(nome)) between 1 and 60),
  -- Posição no rodízio.
  ordem          smallint not null default 0
);

create index if not exists grupos_limpeza_congregacao_idx on public.grupos_limpeza (congregacao_id);

-- Uma pessoa fica em um grupo só (a chave é a pessoa).
create table if not exists public.grupos_limpeza_membros (
  pessoa_id uuid primary key references public.pessoas (id) on delete cascade,
  grupo_id  bigint not null references public.grupos_limpeza (id) on delete cascade
);

create index if not exists grupos_limpeza_membros_grupo_idx on public.grupos_limpeza_membros (grupo_id);

-- Semana em que o primeiro grupo da ordem faz a limpeza (o rodízio segue dela).
create table if not exists public.limpeza_config (
  congregacao_id integer primary key references public.congregacoes (id) on delete cascade,
  semana_inicio  date not null constraint limpeza_config_segunda_check check (extract(isodow from semana_inicio) = 1)
);

-- Exceções do rodízio numa semana.
create table if not exists public.limpeza_semanas (
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  semana         date not null,
  grupo_id       bigint not null references public.grupos_limpeza (id) on delete cascade,
  primary key (congregacao_id, semana),
  constraint limpeza_semanas_segunda_check check (extract(isodow from semana) = 1)
);

alter table public.grupos_limpeza enable row level security;
alter table public.grupos_limpeza_membros enable row level security;
alter table public.limpeza_config enable row level security;
alter table public.limpeza_semanas enable row level security;

drop policy if exists "grupos_limpeza_select" on public.grupos_limpeza;
create policy "grupos_limpeza_select" on public.grupos_limpeza
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "grupos_limpeza_write" on public.grupos_limpeza;
create policy "grupos_limpeza_write" on public.grupos_limpeza
  for all to authenticated
  using (public.pode_editar_designacoes(congregacao_id, 'limpeza'))
  with check (public.pode_editar_designacoes(congregacao_id, 'limpeza'));

drop policy if exists "grupos_limpeza_membros_select" on public.grupos_limpeza_membros;
create policy "grupos_limpeza_membros_select" on public.grupos_limpeza_membros
  for select to authenticated
  using (exists (
    select 1 from public.grupos_limpeza g
    where g.id = grupo_id and g.congregacao_id = (select public.minha_congregacao_id())
  ));

drop policy if exists "grupos_limpeza_membros_write" on public.grupos_limpeza_membros;
create policy "grupos_limpeza_membros_write" on public.grupos_limpeza_membros
  for all to authenticated
  using (exists (
    select 1 from public.grupos_limpeza g
    where g.id = grupo_id and public.pode_editar_designacoes(g.congregacao_id, 'limpeza')
  ))
  with check (exists (
    select 1 from public.grupos_limpeza g
    where g.id = grupo_id and public.pode_editar_designacoes(g.congregacao_id, 'limpeza')
  ));

drop policy if exists "limpeza_config_select" on public.limpeza_config;
create policy "limpeza_config_select" on public.limpeza_config
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "limpeza_config_write" on public.limpeza_config;
create policy "limpeza_config_write" on public.limpeza_config
  for all to authenticated
  using (public.pode_editar_designacoes(congregacao_id, 'limpeza'))
  with check (public.pode_editar_designacoes(congregacao_id, 'limpeza'));

drop policy if exists "limpeza_semanas_select" on public.limpeza_semanas;
create policy "limpeza_semanas_select" on public.limpeza_semanas
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "limpeza_semanas_write" on public.limpeza_semanas;
create policy "limpeza_semanas_write" on public.limpeza_semanas
  for all to authenticated
  using (public.pode_editar_designacoes(congregacao_id, 'limpeza'))
  with check (public.pode_editar_designacoes(congregacao_id, 'limpeza'));

-- Membro: pessoa ativa da congregação do grupo.
create or replace function public.validar_membro_limpeza()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.pessoas p
    join public.grupos_limpeza g on g.congregacao_id = p.congregacao_id
    where p.id = new.pessoa_id and g.id = new.grupo_id and p.ativo
  ) then
    raise exception 'Escolha uma pessoa ativa da congregação.';
  end if;
  return new;
end;
$$;

drop trigger if exists grupos_limpeza_membros_validar on public.grupos_limpeza_membros;
create trigger grupos_limpeza_membros_validar
  before insert or update on public.grupos_limpeza_membros
  for each row execute function public.validar_membro_limpeza();

create or replace function public.validar_limpeza_semana()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.grupos_limpeza where id = new.grupo_id and congregacao_id = new.congregacao_id) then
    raise exception 'Grupo de limpeza inválido.';
  end if;
  return new;
end;
$$;

drop trigger if exists limpeza_semanas_validar on public.limpeza_semanas;
create trigger limpeza_semanas_validar
  before insert or update on public.limpeza_semanas
  for each row execute function public.validar_limpeza_semana();

revoke execute on function public.validar_membro_limpeza() from public, anon, authenticated;
revoke execute on function public.validar_limpeza_semana() from public, anon, authenticated;

-- Cadastro desativado sai dos editores e do grupo de limpeza ---------------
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
  end if;
  return null;
end;
$$;

drop trigger if exists pessoas_liberar_designacoes on public.pessoas;
create trigger pessoas_liberar_designacoes
  after update of ativo on public.pessoas
  for each row execute function public.liberar_designacoes_pessoa();

revoke execute on function public.liberar_designacoes_pessoa() from public, anon, authenticated;
