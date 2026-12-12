-- =====================================================================
-- Schema do Baruk: estado completo atual (referência para leitura).
-- As migrações ficam em supabase/migrations/ e são aplicadas pela Supabase CLI
-- (`npx supabase db push`); um banco novo parte de 000_base.sql.
-- =====================================================================

-- Congregações --------------------------------------------------------
create table if not exists public.congregacoes (
  id         integer primary key check (id > 0), -- número oficial da congregação
  nome       text not null,
  created_at timestamptz not null default now()
);

-- Grupos de campo -----------------------------------------------------
create table if not exists public.grupos (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id),
  nome           text not null,
  created_at     timestamptz not null default now(),
  constraint grupos_congregacao_nome_key unique (congregacao_id, nome)
);

-- Pessoas -------------------------------------------------------------
-- Toda pessoa da congregação existe aqui, com ou sem login.
-- usuario_id: login (opcional) em auth.users; ligado por convite do secretário.
-- designacao: publicador / servo ministerial / ancião (fixo por pessoa)
-- pioneiro_regular: condição permanente, definida pelo secretário
-- funcoes: privilégios administrativos no app (secretario, coordenador,
--          superintendente_servico);
--          coordenador: pelo administrador da instalação; secretário e SS:
--          pelo coordenador (Administração, migração 020)
create table if not exists public.pessoas (
  id               uuid primary key default gen_random_uuid(),
  congregacao_id   integer not null references public.congregacoes (id),
  usuario_id       uuid unique references auth.users (id) on delete set null,
  nome             text not null,
  designacao       text not null default 'publicador'
                   constraint pessoas_designacao_check
                   check (designacao in ('publicador', 'servo_ministerial', 'anciao')),
  pioneiro_regular boolean not null default false,
  -- Pioneiro especial e missionário em campo (excludentes com o regular).
  pioneiro_especial boolean not null default false,
  missionario_campo boolean not null default false,
  -- Cabeçalho do S-21 (editado só pelo secretário).
  sexo             text constraint pessoas_sexo_check check (sexo in ('masculino', 'feminino')),
  esperanca        text not null default 'outras_ovelhas'
                   constraint pessoas_esperanca_check check (esperanca in ('outras_ovelhas', 'ungido')),
  data_nascimento  date,
  data_batismo     date,
  funcoes          text[] not null default '{}'
                   constraint pessoas_funcoes_check
                   check (funcoes <@ array['secretario', 'coordenador', 'superintendente_servico']::text[]),
  grupo_id         bigint references public.grupos (id) on delete set null,
  ativo            boolean not null default true,
  created_at       timestamptz not null default now(),
  -- Toda função administrativa exige ancião.
  constraint pessoas_funcoes_anciao_check
    check (cardinality(funcoes) = 0 or designacao = 'anciao'),
  constraint pessoas_um_servico_integral_check
    check (pioneiro_regular::int + pioneiro_especial::int + missionario_campo::int <= 1),
  -- Ancião e servo ministerial são irmãos.
  constraint pessoas_designacao_sexo_check
    check (designacao = 'publicador' or sexo is distinct from 'feminino')
);

create index if not exists pessoas_congregacao_idx on public.pessoas (congregacao_id);

-- No máximo um secretário ativo por congregação.
create unique index if not exists pessoas_um_secretario_por_congregacao
  on public.pessoas (congregacao_id)
  where ativo and 'secretario' = any (funcoes);

-- No máximo um coordenador e um SS ativos por congregação.
create unique index if not exists pessoas_um_coordenador_por_congregacao
  on public.pessoas (congregacao_id)
  where ativo and 'coordenador' = any (funcoes);

create unique index if not exists pessoas_um_ss_por_congregacao
  on public.pessoas (congregacao_id)
  where ativo and 'superintendente_servico' = any (funcoes);

-- Superintendente do grupo (depende de pessoas, por isso vem depois).
alter table public.grupos
  add column if not exists superintendente_id uuid
    references public.pessoas (id) on delete set null;

-- Relatórios mensais --------------------------------------------------
-- "mes" é sempre o primeiro dia do mês (ex.: 2026-10-01).
-- congregacao_id: congregação que recebeu o relatório (preenchida pelo banco).
-- tipo_servico guarda a condição no mês: só pioneiros relatam horas;
-- os demais gravam horas = 0 e marcam participação.
create table if not exists public.relatorios (
  id                    bigint generated always as identity primary key,
  congregacao_id        integer not null references public.congregacoes (id),
  publicador_id         uuid not null references public.pessoas (id) on delete cascade,
  mes                   date not null check (extract(day from mes) = 1),
  tipo_servico          text not null default 'publicador'
                        constraint relatorios_tipo_servico_check
                        check (tipo_servico in (
                          'publicador', 'pioneiro_auxiliar', 'pioneiro_regular',
                          'pioneiro_especial', 'missionario_campo'
                        )),
  horas                 integer not null default 0 check (horas between 0 and 744),
  -- Abono de horas (LDC), só de pioneiros regulares: conta até completar 55 h
  -- no mês nos Registros de Publicador (regra no app, lib/abono.ts).
  horas_abono           integer not null default 0
                        constraint relatorios_horas_abono_check check (horas_abono between 0 and 744),
  estudos               integer not null default 0 check (estudos between 0 and 999),
  participou_ministerio boolean not null default false,
  observacoes           text,
  enviado_em            timestamptz not null default now(),
  unique (publicador_id, mes),
  constraint relatorios_horas_so_pioneiros check (tipo_servico <> 'publicador' or horas = 0),
  constraint relatorios_abono_so_pioneiros check (tipo_servico = 'pioneiro_regular' or horas_abono = 0)
);

create index if not exists relatorios_mes_idx on public.relatorios (mes);
create index if not exists relatorios_congregacao_mes_idx
  on public.relatorios (congregacao_id, mes);

-- Funções auxiliares (usadas pelas policies) ----------------------------
-- SECURITY DEFINER evita recursão infinita nas policies de "pessoas".

-- Pessoa ligada ao login atual (null se o login não tem cadastro ativo).
create or replace function public.minha_pessoa_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.pessoas
  where usuario_id = (select auth.uid()) and ativo;
$$;

create or replace function public.minha_congregacao_id()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select congregacao_id from public.pessoas
  where usuario_id = (select auth.uid()) and ativo;
$$;

create or replace function public.tem_funcao(funcao text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pessoas
    where usuario_id = (select auth.uid()) and ativo and funcao = any (funcoes)
  );
$$;

-- O usuário atual é secretário DESTA congregação?
create or replace function public.secretario_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pessoas
    where usuario_id = (select auth.uid())
      and ativo
      and 'secretario' = any (funcoes)
      and congregacao_id = congregacao
  ) and public.segundo_fator_ok();
$$;

-- Secretário, coordenador ou SS DESTA congregação (leem os registros de todos)?
create or replace function public.ve_registros_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pessoas
    where usuario_id = (select auth.uid())
      and ativo
      and congregacao_id = congregacao
      and funcoes && array['secretario', 'coordenador', 'superintendente_servico']::text[]
  ) and public.segundo_fator_ok();
$$;

-- O usuário atual é superintendente do grupo desta pessoa?
create or replace function public.supervisiona(publicador uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pessoas p
    join public.grupos g on g.id = p.grupo_id
    join public.pessoas s on s.id = g.superintendente_id
    where p.id = publicador and s.usuario_id = (select auth.uid()) and s.ativo
  ) and public.segundo_fator_ok();
$$;

-- Meses que o próprio publicador pode enviar/editar: o atual e o anterior
-- (horário de Brasília).
create or replace function public.mes_aberto(mes date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select mes between
    (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '1 month')::date
    and date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
$$;

-- Triggers --------------------------------------------------------------
-- pessoas: o vínculo com o login só muda pelo servidor (convite) e as funções
-- só pelas funções da Administração (migração 020), nunca direto pela API;
-- o grupo precisa ser da mesma congregação.
create or replace function public.validar_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  usuario_do_app boolean := coalesce((select auth.jwt()) ->> 'role', '') = 'authenticated';
begin
  if usuario_do_app
    and new.usuario_id is distinct from
        (case when tg_op = 'UPDATE' then old.usuario_id end) then
    raise exception 'O acesso ao app só pode ser concedido por convite.'
      using errcode = 'insufficient_privilege';
  end if;

  if usuario_do_app
    and coalesce(current_setting('baruk.definindo_funcoes', true), '') <> 'on'
    and new.funcoes is distinct from
        (case when tg_op = 'UPDATE' then old.funcoes else '{}'::text[] end) then
    raise exception 'As funções são definidas na Administração (coordenador).'
      using errcode = 'insufficient_privilege';
  end if;

  -- Servo ministerial com função (migração 046): só pela Administração (trocar_funcao confere a
  -- autorização do coordenador). Impede o secretário de "rebaixar" o SS direto na ficha.
  if usuario_do_app
    and new.designacao <> 'anciao'
    and cardinality(new.funcoes) > 0
    and (tg_op = 'INSERT'
         or new.designacao is distinct from old.designacao
         or new.funcoes is distinct from old.funcoes)
    and coalesce(current_setting('baruk.definindo_funcoes', true), '') <> 'on' then
    raise exception 'Só anciãos mantêm funções; servo ministerial com função só pela Administração.'
      using errcode = 'insufficient_privilege';
  end if;

  if new.grupo_id is not null and not exists (
    select 1 from public.grupos
    where id = new.grupo_id and congregacao_id = new.congregacao_id
  ) then
    raise exception 'O grupo não pertence à congregação desta pessoa.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists pessoas_validar on public.pessoas;
create trigger pessoas_validar
  before insert or update on public.pessoas
  for each row execute function public.validar_pessoa();

-- grupos: o superintendente precisa ser da mesma congregação.
create or replace function public.validar_grupo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.superintendente_id is not null and not exists (
    select 1 from public.pessoas
    where id = new.superintendente_id and congregacao_id = new.congregacao_id
  ) then
    raise exception 'O superintendente não pertence à congregação do grupo.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists grupos_validar on public.grupos;
create trigger grupos_validar
  before insert or update on public.grupos
  for each row execute function public.validar_grupo();

-- relatorios: congregação vem da pessoa (e não muda depois); pioneiro regular,
-- especial e missionário em campo exigem a condição no cadastro, exceto quando
-- quem grava é o secretário.
create or replace function public.preparar_relatorio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
  permitido boolean;
begin
  select pioneiro_regular, pioneiro_especial, missionario_campo, congregacao_id
  into p
  from public.pessoas where id = new.publicador_id;

  if tg_op = 'INSERT' then
    new.congregacao_id := p.congregacao_id;
  else
    new.congregacao_id := old.congregacao_id;
  end if;

  if new.tipo_servico in ('pioneiro_regular', 'pioneiro_especial', 'missionario_campo') then
    permitido := case new.tipo_servico
      when 'pioneiro_regular' then coalesce(p.pioneiro_regular, false)
      when 'pioneiro_especial' then coalesce(p.pioneiro_especial, false)
      else coalesce(p.missionario_campo, false)
    end;

    if not permitido
      and not (tg_op = 'UPDATE' and old.tipo_servico = new.tipo_servico)
      and not public.secretario_da(new.congregacao_id) then
      raise exception 'Este publicador não tem essa condição de serviço no cadastro.'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists relatorios_preparar on public.relatorios;
create trigger relatorios_preparar
  before insert or update on public.relatorios
  for each row execute function public.preparar_relatorio();

-- Cada congregação precisa de pelo menos um secretário ativo (exceto durante
-- a troca feita por definir_secretario).
create or replace function public.proteger_ultimo_secretario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('baruk.trocando_secretario', true), '') <> 'on'
    and 'secretario' = any (old.funcoes)
    and old.ativo
    and not (
      tg_op = 'UPDATE'
      and 'secretario' = any (new.funcoes)
      and new.ativo
      and new.congregacao_id = old.congregacao_id
    )
    and not exists (
      select 1 from public.pessoas
      where id <> old.id
        and ativo
        and 'secretario' = any (funcoes)
        and congregacao_id = old.congregacao_id
    ) then
    raise exception 'A congregação precisa de pelo menos um secretário ativo.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists pessoas_proteger_ultimo_secretario on public.pessoas;
create trigger pessoas_proteger_ultimo_secretario
  before update or delete on public.pessoas
  for each row execute function public.proteger_ultimo_secretario();

-- Troca o secretário de uma congregação (uso do administrador).
create or replace function public.definir_secretario(nova_pessoa uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer;
begin
  select congregacao_id into congregacao
  from public.pessoas where id = nova_pessoa and ativo;
  if congregacao is null then
    raise exception 'Pessoa não encontrada ou inativa.';
  end if;

  perform set_config('baruk.trocando_secretario', 'on', true);

  update public.pessoas
  set funcoes = array_remove(funcoes, 'secretario')
  where congregacao_id = congregacao
    and 'secretario' = any (funcoes)
    and id <> nova_pessoa;

  update public.pessoas
  set funcoes = array_append(funcoes, 'secretario')
  where id = nova_pessoa and not ('secretario' = any (funcoes));

  perform set_config('baruk.trocando_secretario', 'off', true);
end;
$$;

revoke execute on function public.definir_secretario(uuid) from public, anon, authenticated;

-- Row Level Security --------------------------------------------------
alter table public.congregacoes enable row level security;
alter table public.pessoas      enable row level security;
alter table public.grupos       enable row level security;
alter table public.relatorios   enable row level security;

-- congregacoes: cada um vê a sua. (Alterações só pelo Dashboard/SQL.)
drop policy if exists "congregacoes_select" on public.congregacoes;
create policy "congregacoes_select" on public.congregacoes
  for select to authenticated
  using (id = (select public.minha_congregacao_id()));

-- pessoas: cada um lê a sua; superintendente lê o próprio grupo;
-- secretário, coordenador e SS leem as da congregação; só o secretário
-- cadastra e altera.
drop policy if exists "pessoas_select" on public.pessoas;
create policy "pessoas_select" on public.pessoas
  for select to authenticated
  using (
    usuario_id = (select auth.uid())
    or public.ve_registros_da(congregacao_id)
    or public.supervisiona(id)
  );

drop policy if exists "pessoas_insert" on public.pessoas;
create policy "pessoas_insert" on public.pessoas
  for insert to authenticated
  with check (public.secretario_da(congregacao_id));

drop policy if exists "pessoas_update" on public.pessoas;
create policy "pessoas_update" on public.pessoas
  for update to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

-- grupos: membros da congregação leem; o secretário altera.
drop policy if exists "grupos_select" on public.grupos;
create policy "grupos_select" on public.grupos
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "grupos_write" on public.grupos;
create policy "grupos_write" on public.grupos
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

-- relatorios: o publicador envia/edita os seus no mês atual ou anterior;
-- superintendente lê os do grupo; coordenador e SS leem os da congregação;
-- secretário lê, lança, corrige e exclui os da sua congregação.
drop policy if exists "relatorios_select" on public.relatorios;
create policy "relatorios_select" on public.relatorios
  for select to authenticated
  using (
    publicador_id = (select public.minha_pessoa_id())
    or public.ve_registros_da(congregacao_id)
    or public.supervisiona(publicador_id)
  );

drop policy if exists "relatorios_insert" on public.relatorios;
create policy "relatorios_insert" on public.relatorios
  for insert to authenticated
  with check (
    (publicador_id = (select public.minha_pessoa_id()) and public.mes_aberto(mes))
    or public.secretario_da(congregacao_id)
  );

drop policy if exists "relatorios_update" on public.relatorios;
create policy "relatorios_update" on public.relatorios
  for update to authenticated
  using (
    (publicador_id = (select public.minha_pessoa_id()) and public.mes_aberto(mes))
    or public.secretario_da(congregacao_id)
  )
  with check (
    (publicador_id = (select public.minha_pessoa_id()) and public.mes_aberto(mes))
    or public.secretario_da(congregacao_id)
  );

drop policy if exists "relatorios_delete" on public.relatorios;
create policy "relatorios_delete" on public.relatorios
  for delete to authenticated
  using (public.secretario_da(congregacao_id));

-- Observações do secretário no Registro de Publicador ------------------
-- Diferentes das observações do publicador (relatorios.observacoes): vão no
-- registro oficial. Leem: secretário, coordenador, SS e o superintendente do
-- grupo (não o publicador). Escreve: só o secretário.
create table if not exists public.observacoes_registro (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id),
  publicador_id  uuid not null references public.pessoas (id) on delete cascade,
  mes            date not null check (extract(day from mes) = 1),
  texto          text not null check (length(texto) between 1 and 1000),
  atualizado_em  timestamptz not null default now(),
  unique (publicador_id, mes)
);

create index if not exists observacoes_registro_congregacao_idx
  on public.observacoes_registro (congregacao_id);

-- Congregação vem da pessoa (e não muda depois).
create or replace function public.preparar_observacao_registro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    select p.congregacao_id into new.congregacao_id
    from public.pessoas p where p.id = new.publicador_id;
  else
    new.congregacao_id := old.congregacao_id;
  end if;
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists observacoes_registro_preparar on public.observacoes_registro;
create trigger observacoes_registro_preparar
  before insert or update on public.observacoes_registro
  for each row execute function public.preparar_observacao_registro();

alter table public.observacoes_registro enable row level security;

drop policy if exists "observacoes_registro_select" on public.observacoes_registro;
create policy "observacoes_registro_select" on public.observacoes_registro
  for select to authenticated
  using (
    public.ve_registros_da(congregacao_id)
    or public.supervisiona(publicador_id)
  );

drop policy if exists "observacoes_registro_write" on public.observacoes_registro;
create policy "observacoes_registro_write" on public.observacoes_registro
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

-- Importação de registros (JSON do Baruk e CSV) ----------------------
-- Rastro de cada importação; importar_registros grava tudo numa transação,
-- com as permissões de quem chama (RLS: só o secretário).
create table if not exists public.importacoes (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id),
  feita_por      uuid references public.pessoas (id) on delete set null,
  feita_em       timestamptz not null default now(),
  formato        text not null constraint importacoes_formato_check check (formato in ('json', 'csv')),
  arquivo        text not null constraint importacoes_arquivo_check check (length(arquivo) between 1 and 255),
  -- Congregação de origem informada no arquivo (JSON), para referência.
  origem         text constraint importacoes_origem_check check (length(origem) <= 255)
);

create index if not exists importacoes_congregacao_idx on public.importacoes (congregacao_id);

alter table public.importacoes enable row level security;

drop policy if exists "importacoes_select" on public.importacoes;
create policy "importacoes_select" on public.importacoes
  for select to authenticated
  using (public.ve_registros_da(congregacao_id));

drop policy if exists "importacoes_insert" on public.importacoes;
create policy "importacoes_insert" on public.importacoes
  for insert to authenticated
  with check (
    public.secretario_da(congregacao_id)
    and feita_por = (select public.minha_pessoa_id())
  );

-- 2. Origem dos dados ----------------------------------------------------
alter table public.relatorios
  add column if not exists importacao_id bigint references public.importacoes (id) on delete set null;
alter table public.observacoes_registro
  add column if not exists importacao_id bigint references public.importacoes (id) on delete set null;
alter table public.pessoas
  add column if not exists importacao_id bigint references public.importacoes (id) on delete set null;

-- 3. Importação ------------------------------------------------------------
-- dados = {
--   formato: 'json' | 'csv', arquivo: text, origem: text | null,
--   sobrescrever: boolean,
--   pessoas: [{
--     pessoa_id: uuid | null,          -- null = cadastrar nova pessoa
--     nome: text,                       -- nome da pessoa nova
--     cadastro: {                       -- opcional; na pessoa existente só
--       designacao, sexo, esperanca,    --   completa sexo e datas em branco
--       data_nascimento, data_batismo, servico_integral
--     },
--     relatorios: [{ mes: 'YYYY-MM-01', tipo_servico, horas, horas_abono,
--                    estudos, participou_ministerio, observacoes, enviado_em }],
--     observacoes: [{ mes: 'YYYY-MM-01', texto }]
--   }]
-- }
create or replace function public.importar_registros(dados jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
  sobrescrever boolean := coalesce((dados ->> 'sobrescrever')::boolean, false);
  mes_limite date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
  importacao bigint;
  p jsonb;
  c jsonb;
  r jsonb;
  o jsonb;
  pessoa uuid;
  v_mes date;
  servico text;
  pessoas_novas integer := 0;
  pessoas_existentes integer := 0;
  relatorios_novos integer := 0;
  relatorios_sobrescritos integer := 0;
  relatorios_mantidos integer := 0;
  observacoes_novas integer := 0;
  observacoes_sobrescritas integer := 0;
  observacoes_mantidas integer := 0;
begin
  if congregacao is null or not public.secretario_da(congregacao) then
    raise exception 'Apenas o secretário pode importar registros.'
      using errcode = 'insufficient_privilege';
  end if;

  if jsonb_typeof(dados -> 'pessoas') is distinct from 'array'
    or jsonb_array_length(dados -> 'pessoas') = 0 then
    raise exception 'O arquivo não tem pessoas para importar.';
  end if;

  insert into public.importacoes (congregacao_id, feita_por, formato, arquivo, origem)
  values (
    congregacao,
    public.minha_pessoa_id(),
    dados ->> 'formato',
    left(coalesce(nullif(trim(dados ->> 'arquivo'), ''), 'arquivo'), 255),
    left(nullif(trim(dados ->> 'origem'), ''), 255)
  )
  returning id into importacao;

  for p in select * from jsonb_array_elements(dados -> 'pessoas') loop
    pessoa := nullif(p ->> 'pessoa_id', '')::uuid;
    c := coalesce(p -> 'cadastro', '{}'::jsonb);

    if pessoa is null then
      if coalesce(trim(p ->> 'nome'), '') = '' then
        raise exception 'Pessoa sem nome no arquivo.';
      end if;
      servico := c ->> 'servico_integral';
      insert into public.pessoas (
        congregacao_id, nome, designacao, sexo, esperanca, data_nascimento, data_batismo,
        pioneiro_regular, pioneiro_especial, missionario_campo, importacao_id
      )
      values (
        congregacao,
        trim(p ->> 'nome'),
        coalesce(c ->> 'designacao', 'publicador'),
        c ->> 'sexo',
        coalesce(c ->> 'esperanca', 'outras_ovelhas'),
        (c ->> 'data_nascimento')::date,
        (c ->> 'data_batismo')::date,
        servico is not distinct from 'pioneiro_regular',
        servico is not distinct from 'pioneiro_especial',
        servico is not distinct from 'missionario_campo',
        importacao
      )
      returning id into pessoa;
      pessoas_novas := pessoas_novas + 1;
    else
      if not exists (
        select 1 from public.pessoas where id = pessoa and congregacao_id = congregacao
      ) then
        raise exception 'Pessoa de destino não encontrada na congregação.';
      end if;
      -- Completa só o que está em branco no cadastro.
      if c <> '{}'::jsonb then
        update public.pessoas set
          sexo = coalesce(sexo, c ->> 'sexo'),
          data_nascimento = coalesce(data_nascimento, (c ->> 'data_nascimento')::date),
          data_batismo = coalesce(data_batismo, (c ->> 'data_batismo')::date)
        where id = pessoa
          and (sexo is null or data_nascimento is null or data_batismo is null);
      end if;
      pessoas_existentes := pessoas_existentes + 1;
    end if;

    for r in select * from jsonb_array_elements(coalesce(p -> 'relatorios', '[]'::jsonb)) loop
      v_mes := (r ->> 'mes')::date;
      if v_mes > mes_limite then
        raise exception 'O arquivo tem relatório de mês futuro (%).', to_char(v_mes, 'MM/YYYY');
      end if;

      if exists (select 1 from public.relatorios where publicador_id = pessoa and mes = v_mes) then
        if sobrescrever then
          update public.relatorios set
            tipo_servico = r ->> 'tipo_servico',
            horas = (r ->> 'horas')::integer,
            horas_abono = (r ->> 'horas_abono')::integer,
            estudos = (r ->> 'estudos')::integer,
            participou_ministerio = (r ->> 'participou_ministerio')::boolean,
            observacoes = coalesce(nullif(r ->> 'observacoes', ''), observacoes),
            importacao_id = importacao
          where publicador_id = pessoa and mes = v_mes;
          relatorios_sobrescritos := relatorios_sobrescritos + 1;
        else
          relatorios_mantidos := relatorios_mantidos + 1;
        end if;
      else
        insert into public.relatorios (
          publicador_id, mes, tipo_servico, horas, horas_abono, estudos,
          participou_ministerio, observacoes, enviado_em, importacao_id
        )
        values (
          pessoa,
          v_mes,
          r ->> 'tipo_servico',
          (r ->> 'horas')::integer,
          (r ->> 'horas_abono')::integer,
          (r ->> 'estudos')::integer,
          (r ->> 'participou_ministerio')::boolean,
          nullif(r ->> 'observacoes', ''),
          coalesce((r ->> 'enviado_em')::timestamptz, now()),
          importacao
        );
        relatorios_novos := relatorios_novos + 1;
      end if;
    end loop;

    for o in select * from jsonb_array_elements(coalesce(p -> 'observacoes', '[]'::jsonb)) loop
      v_mes := (o ->> 'mes')::date;
      if v_mes > mes_limite then
        raise exception 'O arquivo tem observação de mês futuro (%).', to_char(v_mes, 'MM/YYYY');
      end if;

      if exists (select 1 from public.observacoes_registro where publicador_id = pessoa and mes = v_mes) then
        if sobrescrever then
          update public.observacoes_registro
          set texto = o ->> 'texto', importacao_id = importacao
          where publicador_id = pessoa and mes = v_mes;
          observacoes_sobrescritas := observacoes_sobrescritas + 1;
        else
          observacoes_mantidas := observacoes_mantidas + 1;
        end if;
      else
        insert into public.observacoes_registro (publicador_id, mes, texto, importacao_id)
        values (pessoa, v_mes, o ->> 'texto', importacao);
        observacoes_novas := observacoes_novas + 1;
      end if;
    end loop;
  end loop;

  return jsonb_build_object(
    'importacao_id', importacao,
    'pessoas_novas', pessoas_novas,
    'pessoas_existentes', pessoas_existentes,
    'relatorios_novos', relatorios_novos,
    'relatorios_sobrescritos', relatorios_sobrescritos,
    'relatorios_mantidos', relatorios_mantidos,
    'observacoes_novas', observacoes_novas,
    'observacoes_sobrescritas', observacoes_sobrescritas,
    'observacoes_mantidas', observacoes_mantidas
  );
end;
$$;

revoke execute on function public.importar_registros(jsonb) from public, anon;
grant execute on function public.importar_registros(jsonb) to authenticated;

-- Contatos (telefone, endereço, emergência) ---------------------------
-- Tabela própria: pessoas é lida por comissão, SG e a própria pessoa;
-- contatos só pelo secretário.
create table if not exists public.contatos (
  pessoa_id              uuid primary key references public.pessoas (id) on delete cascade,
  congregacao_id         integer not null references public.congregacoes (id),
  telefone               text constraint contatos_telefone_check check (length(telefone) <= 30),
  cep                    text constraint contatos_cep_check check (cep ~ '^\d{5}-\d{3}$'),
  logradouro             text constraint contatos_logradouro_check check (length(logradouro) <= 200),
  numero                 text constraint contatos_numero_check check (length(numero) <= 20),
  complemento            text constraint contatos_complemento_check check (length(complemento) <= 100),
  bairro                 text constraint contatos_bairro_check check (length(bairro) <= 100),
  cidade                 text constraint contatos_cidade_check check (length(cidade) <= 100),
  uf                     text constraint contatos_uf_check check (uf ~ '^[A-Z]{2}$'),
  endereco_atualizado_em timestamptz,
  emergencia_nome        text constraint contatos_emergencia_nome_check check (length(emergencia_nome) <= 120),
  emergencia_telefone    text constraint contatos_emergencia_telefone_check check (length(emergencia_telefone) <= 30),
  emergencia_parentesco  text constraint contatos_emergencia_parentesco_check check (length(emergencia_parentesco) <= 50),
  emergencia_testemunha  boolean not null default false,
  atualizado_em          timestamptz not null default now()
);

create index if not exists contatos_congregacao_idx on public.contatos (congregacao_id);

-- Congregação vem da pessoa (e não muda depois); data da última alteração
-- do endereço.
create or replace function public.preparar_contato()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    select p.congregacao_id into new.congregacao_id
    from public.pessoas p where p.id = new.pessoa_id;
    new.endereco_atualizado_em := case
      when num_nonnulls(new.cep, new.logradouro, new.numero, new.complemento,
                        new.bairro, new.cidade, new.uf) > 0 then now()
    end;
  else
    new.pessoa_id := old.pessoa_id;
    new.congregacao_id := old.congregacao_id;
    if (new.cep, new.logradouro, new.numero, new.complemento, new.bairro, new.cidade, new.uf)
       is distinct from
       (old.cep, old.logradouro, old.numero, old.complemento, old.bairro, old.cidade, old.uf) then
      new.endereco_atualizado_em := now();
    else
      new.endereco_atualizado_em := old.endereco_atualizado_em;
    end if;
  end if;
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists contatos_preparar on public.contatos;
create trigger contatos_preparar
  before insert or update on public.contatos
  for each row execute function public.preparar_contato();

alter table public.contatos enable row level security;

drop policy if exists "contatos_secretario" on public.contatos;
create policy "contatos_secretario" on public.contatos
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

-- Assistência às reuniões (S-88) ---------------------------------------
-- Por mês, reunião e semana (1 a 5): assistência ou nota (não houve
-- reunião). Só o secretário lê e lança.
create table if not exists public.assistencias (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id),
  mes            date not null check (extract(day from mes) = 1),
  reuniao        text not null
                 constraint assistencias_reuniao_check check (reuniao in ('meio_semana', 'fim_semana')),
  semana         smallint not null constraint assistencias_semana_check check (semana between 1 and 5),
  assistencia    integer constraint assistencias_assistencia_check check (assistencia between 0 and 9999),
  -- Motivo de não ter havido reunião; exclusivo com a assistência.
  nota           text constraint assistencias_nota_check check (length(nota) between 1 and 100),
  atualizado_em  timestamptz not null default now(),
  constraint assistencias_numero_ou_nota_check check ((assistencia is null) <> (nota is null)),
  constraint assistencias_semana_unica unique (congregacao_id, mes, reuniao, semana)
);

create or replace function public.preparar_assistencia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.congregacao_id := old.congregacao_id;
  end if;
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists assistencias_preparar on public.assistencias;
create trigger assistencias_preparar
  before insert or update on public.assistencias
  for each row execute function public.preparar_assistencia();

alter table public.assistencias enable row level security;

drop policy if exists "assistencias_secretario" on public.assistencias;
create policy "assistencias_secretario" on public.assistencias
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

-- Modelos de formulários oficiais (PDF) ----------------------------------
-- Enviados pelo secretário (o repositório não leva formulários oficiais
-- novos). Começa pelo S-88; migração 019.
create table if not exists public.modelos_formularios (
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  formulario     text not null
                 constraint modelos_formularios_formulario_check check (formulario in ('S-88')),
  arquivo        bytea not null
                 constraint modelos_formularios_tamanho_check check (octet_length(arquivo) <= 2 * 1024 * 1024),
  nome_arquivo   text constraint modelos_formularios_nome_check check (length(nome_arquivo) <= 200),
  enviado_em     timestamptz not null default now(),
  primary key (congregacao_id, formulario)
);

alter table public.modelos_formularios enable row level security;

drop policy if exists "modelos_formularios_secretario" on public.modelos_formularios;
create policy "modelos_formularios_secretario" on public.modelos_formularios
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

-- Notificações (lembretes do relatório) --------------------------------
-- Aparelhos (Web Push) e preferência de e-mail de cada pessoa (só as
-- próprias), registro do que foi enviado (só o servidor) e o agendamento
-- diário pelo pg_cron (agendar_notificacoes, rodar uma vez no SQL Editor).
create table if not exists public.push_inscricoes (
  id             bigint generated always as identity primary key,
  pessoa_id      uuid not null references public.pessoas (id) on delete cascade,
  congregacao_id integer not null references public.congregacoes (id),
  endpoint       text not null unique constraint push_inscricoes_endpoint_check check (length(endpoint) <= 1000),
  p256dh         text not null constraint push_inscricoes_p256dh_check check (length(p256dh) <= 200),
  auth           text not null constraint push_inscricoes_auth_check check (length(auth) <= 100),
  -- Descrição curta do aparelho, para a pessoa reconhecer (ex.: "Android · Chrome").
  aparelho       text constraint push_inscricoes_aparelho_check check (length(aparelho) <= 100),
  criada_em      timestamptz not null default now()
);

create index if not exists push_inscricoes_pessoa_idx on public.push_inscricoes (pessoa_id);

create table if not exists public.notificacoes_preferencias (
  pessoa_id      uuid primary key references public.pessoas (id) on delete cascade,
  congregacao_id integer not null references public.congregacoes (id),
  email          boolean not null default false,
  -- Quais avisos a pessoa quer e a que horas (hora cheia, Brasília; migração 018).
  lembrete_dia1     boolean not null default true,
  lembrete_dia5     boolean not null default true,
  resumo_secretario boolean not null default true,
  hora_dia1   smallint not null default 18
    constraint notificacoes_preferencias_hora_dia1_check check (hora_dia1 between 7 and 22),
  hora_dia5   smallint not null default 18
    constraint notificacoes_preferencias_hora_dia5_check check (hora_dia5 between 7 and 22),
  hora_resumo smallint not null default 18
    constraint notificacoes_preferencias_hora_resumo_check check (hora_resumo between 7 and 22),
  atualizado_em  timestamptz not null default now()
);

create table if not exists public.notificacoes_enviadas (
  id          bigint generated always as identity primary key,
  pessoa_id   uuid not null references public.pessoas (id) on delete cascade,
  -- lembrete_dia1 | lembrete_dia5 | resumo_secretario
  tipo        text not null,
  -- Mês do relatório (YYYY-MM).
  referencia  text not null,
  canal       text not null constraint notificacoes_enviadas_canal_check check (canal in ('push', 'email')),
  enviada_em  timestamptz not null default now(),
  constraint notificacoes_enviadas_unica unique (pessoa_id, tipo, referencia, canal)
);

-- Congregação vem da pessoa (e não muda depois).
create or replace function public.preparar_notificacao_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    select p.congregacao_id into new.congregacao_id
    from public.pessoas p where p.id = new.pessoa_id;
  else
    new.pessoa_id := old.pessoa_id;
    new.congregacao_id := old.congregacao_id;
  end if;
  return new;
end;
$$;

drop trigger if exists push_inscricoes_preparar on public.push_inscricoes;
create trigger push_inscricoes_preparar
  before insert or update on public.push_inscricoes
  for each row execute function public.preparar_notificacao_pessoa();

drop trigger if exists notificacoes_preferencias_preparar on public.notificacoes_preferencias;
create trigger notificacoes_preferencias_preparar
  before insert or update on public.notificacoes_preferencias
  for each row execute function public.preparar_notificacao_pessoa();

alter table public.push_inscricoes enable row level security;
alter table public.notificacoes_preferencias enable row level security;
alter table public.notificacoes_enviadas enable row level security;

drop policy if exists "push_inscricoes_proprias" on public.push_inscricoes;
create policy "push_inscricoes_proprias" on public.push_inscricoes
  for all to authenticated
  using (pessoa_id = (select public.minha_pessoa_id()))
  with check (pessoa_id = (select public.minha_pessoa_id()));

drop policy if exists "notificacoes_preferencias_proprias" on public.notificacoes_preferencias;
create policy "notificacoes_preferencias_proprias" on public.notificacoes_preferencias
  for all to authenticated
  using (pessoa_id = (select public.minha_pessoa_id()))
  with check (pessoa_id = (select public.minha_pessoa_id()));

-- notificacoes_enviadas: sem policies (só a chave secreta do servidor).

-- Agendamento de hora em hora (minuto 0, UTC). A rota decide o que enviar
-- pelo dia do mês e pela hora escolhida por cada pessoa. Rodar de novo troca
-- a URL ou o segredo.
create or replace function public.agendar_notificacoes(url text, segredo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(url, '') = '' or coalesce(segredo, '') = '' then
    raise exception 'Informe a URL da rota de notificações e o segredo.';
  end if;
  perform cron.schedule(
    'baruk-notificacoes',
    '0 * * * *',
    format(
      'select net.http_post(url := %L, headers := %L::jsonb, body := %L::jsonb, timeout_milliseconds := 60000)',
      url,
      jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || segredo)::text,
      '{}'
    )
  );
end;
$$;

revoke execute on function public.agendar_notificacoes(text, text) from public, anon, authenticated;

-- =====================================================================
-- Administração (migração 020): administrador da instalação, coordenador
-- e histórico das funções
-- =====================================================================

-- Administradores da instalação ----------------------------------------
-- O primeiro entra por SQL:
--   insert into public.administradores (usuario_id) values ('<uuid-do-login>');
create table if not exists public.administradores (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  criado_em  timestamptz not null default now()
);

alter table public.administradores enable row level security;

drop policy if exists "administradores_select" on public.administradores;
create policy "administradores_select" on public.administradores
  for select to authenticated
  using (usuario_id = (select auth.uid()));

create or replace function public.admin_da_instalacao()
returns boolean
language sql
stable
security definer
set search_path = ''
as $
  select exists (
    select 1 from public.administradores where usuario_id = (select auth.uid())
  );
$;

-- O usuário atual é coordenador DESTA congregação?
create or replace function public.coordenador_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pessoas
    where usuario_id = (select auth.uid())
      and ativo
      and 'coordenador' = any (funcoes)
      and congregacao_id = congregacao
  ) and public.segundo_fator_ok();
$$;

-- Histórico das funções --------------------------------------------------
-- Preenchido só pelos triggers; nomes guardados como estavam na hora.
create table if not exists public.historico_funcoes (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  pessoa_id      uuid references public.pessoas (id) on delete set null,
  pessoa_nome    text not null,
  funcao         text not null
                 constraint historico_funcoes_funcao_check
                 check (funcao in ('secretario', 'coordenador', 'superintendente_servico', 'superintendente_grupo',
                                   'servo_contas', 'servo_publicacoes', 'admin_conta_bancaria',
                                   'editor_designacoes')),
  grupo_id       bigint references public.grupos (id) on delete set null,
  grupo_nome     text,
  acao           text not null
                 constraint historico_funcoes_acao_check check (acao in ('designado', 'removido')),
  feito_por      uuid references auth.users (id) on delete set null,
  feito_por_nome text,
  feito_em       timestamptz not null default now()
);

create index if not exists historico_funcoes_congregacao_idx
  on public.historico_funcoes (congregacao_id, feito_em desc);

alter table public.historico_funcoes enable row level security;

drop policy if exists "historico_funcoes_select" on public.historico_funcoes;
create policy "historico_funcoes_select" on public.historico_funcoes
  for select to authenticated
  using (public.ve_registros_da(congregacao_id)); -- comissão (desde a 022, também o SS)

-- Nome de quem está fazendo a alteração (null quando é pelo SQL Editor).
create or replace function public.nome_de_quem_altera()
returns text
language sql
stable
security definer
set search_path = ''
as $
  select coalesce(
    (select nome from public.pessoas where usuario_id = (select auth.uid()) and ativo),
    case when public.admin_da_instalacao() then 'Administrador da instalação' end
  );
$;

revoke execute on function public.nome_de_quem_altera() from public, anon, authenticated;

create or replace function public.registrar_funcoes_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
declare
  antigas text[] := case when tg_op = 'UPDATE' then old.funcoes else '{}'::text[] end;
  f text;
begin
  for f in select x from unnest(new.funcoes) x where not (x = any (antigas)) loop
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, acao, feito_por, feito_por_nome)
    values
      (new.congregacao_id, new.id, new.nome, f, 'designado', auth.uid(), public.nome_de_quem_altera());
  end loop;
  for f in select x from unnest(antigas) x where not (x = any (new.funcoes)) loop
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, acao, feito_por, feito_por_nome)
    values
      (new.congregacao_id, new.id, new.nome, f, 'removido', auth.uid(), public.nome_de_quem_altera());
  end loop;
  return null;
end;
$;

drop trigger if exists pessoas_registrar_funcoes on public.pessoas;
create trigger pessoas_registrar_funcoes
  after insert or update of funcoes on public.pessoas
  for each row execute function public.registrar_funcoes_pessoa();

create or replace function public.registrar_superintendente_grupo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  if tg_op = 'UPDATE' and old.superintendente_id is not distinct from new.superintendente_id then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.superintendente_id is not null then
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, grupo_id, grupo_nome, acao, feito_por, feito_por_nome)
    select new.congregacao_id, p.id, p.nome, 'superintendente_grupo', new.id, new.nome, 'removido',
           auth.uid(), public.nome_de_quem_altera()
    from public.pessoas p where p.id = old.superintendente_id;
  end if;
  if new.superintendente_id is not null then
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, grupo_id, grupo_nome, acao, feito_por, feito_por_nome)
    select new.congregacao_id, p.id, p.nome, 'superintendente_grupo', new.id, new.nome, 'designado',
           auth.uid(), public.nome_de_quem_altera()
    from public.pessoas p where p.id = new.superintendente_id;
  end if;
  return null;
end;
$;

drop trigger if exists grupos_registrar_superintendente on public.grupos;
create trigger grupos_registrar_superintendente
  after insert or update of superintendente_id on public.grupos
  for each row execute function public.registrar_superintendente_grupo();


-- Troca interna de uma função única na congregação: tira de quem tem e põe
-- na pessoa. Quem chama confere a permissão.
create or replace function public.trocar_funcao(alvo uuid, funcao text, acumular boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
  rotulos text;
  aceita_servos boolean;
begin
  select id, congregacao_id, nome, designacao, funcoes, ativo into p
  from public.pessoas where id = alvo;

  if p.id is null or not p.ativo then
    raise exception 'Pessoa não encontrada ou com cadastro desativado.';
  end if;
  if p.designacao <> 'anciao' then
    select c.comissao_aceita_servos into aceita_servos from public.congregacoes c where c.id = p.congregacao_id;
    if not (
      p.designacao = 'servo_ministerial'
      and coalesce(aceita_servos, false)
      and funcao in ('secretario', 'superintendente_servico')
    ) then
      raise exception 'Só anciãos podem ter essa função (o coordenador pode autorizar servos ministeriais como secretário ou superintendente de serviço).';
    end if;
  end if;
  if funcao = any (p.funcoes) then
    return;
  end if;
  if cardinality(p.funcoes) > 0 and not coalesce(acumular, false) then
    select string_agg(case f
                        when 'secretario' then 'secretário'
                        when 'coordenador' then 'coordenador'
                        else 'superintendente de serviço'
                      end, ' e ')
    into rotulos from unnest(p.funcoes) f;
    raise exception '% já é %. Em congregações muito pequenas, uma pessoa pode acumular funções.',
      p.nome, rotulos
      using errcode = 'BK001';
  end if;

  perform set_config('baruk.definindo_funcoes', 'on', true);
  perform set_config('baruk.trocando_secretario', 'on', true);

  update public.pessoas
  set funcoes = array_remove(funcoes, funcao)
  where congregacao_id = p.congregacao_id
    and funcao = any (funcoes)
    and id <> p.id;

  update public.pessoas
  set funcoes = array_append(funcoes, funcao)
  where id = p.id;

  perform set_config('baruk.trocando_secretario', 'off', true);
  perform set_config('baruk.definindo_funcoes', 'off', true);
end;
$$;

revoke execute on function public.trocar_funcao(uuid, text, boolean) from public, anon, authenticated;

-- Coordenador: designa o secretário ou o SS (o anterior deixa a função).
create or replace function public.designar_funcao(alvo uuid, funcao text, acumular boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $
declare
  congregacao integer;
begin
  if funcao not in ('secretario', 'superintendente_servico') then
    raise exception 'Função inválida.';
  end if;
  select congregacao_id into congregacao from public.pessoas where id = alvo;
  if congregacao is null or not public.coordenador_da(congregacao) then
    raise exception 'Apenas o coordenador da congregação designa as funções.'
      using errcode = 'insufficient_privilege';
  end if;
  perform public.trocar_funcao(alvo, funcao, acumular);
end;
$;

-- Coordenador: deixa a congregação sem SS (o secretário só é trocado).
create or replace function public.remover_superintendente_servico(congregacao integer)
returns void
language plpgsql
security definer
set search_path = ''
as $
begin
  if not public.coordenador_da(congregacao) then
    raise exception 'Apenas o coordenador da congregação designa as funções.'
      using errcode = 'insufficient_privilege';
  end if;
  perform set_config('baruk.definindo_funcoes', 'on', true);
  update public.pessoas
  set funcoes = array_remove(funcoes, 'superintendente_servico')
  where congregacao_id = congregacao and 'superintendente_servico' = any (funcoes);
  perform set_config('baruk.definindo_funcoes', 'off', true);
end;
$;

-- Coordenador ou secretário: superintendente de um grupo (null = nenhum).
create or replace function public.designar_superintendente_grupo(grupo bigint, superintendente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $
declare
  congregacao integer;
begin
  select congregacao_id into congregacao from public.grupos where id = grupo;
  if congregacao is null
    or not (public.coordenador_da(congregacao) or public.secretario_da(congregacao)) then
    raise exception 'Apenas o coordenador ou o secretário designa os superintendentes de grupo.'
      using errcode = 'insufficient_privilege';
  end if;
  if superintendente is not null and not exists (
    select 1 from public.pessoas
    where id = superintendente
      and congregacao_id = congregacao
      and ativo
      and designacao in ('anciao', 'servo_ministerial')
  ) then
    raise exception 'O superintendente de grupo precisa ser ancião ou servo ministerial ativo da congregação.';
  end if;
  update public.grupos set superintendente_id = superintendente where id = grupo;
end;
$;

-- Administrador da instalação ------------------------------------------
-- congregacoes_da_instalacao: versão atual na seção da migração 029.

create or replace function public.criar_congregacao(numero integer, nome_congregacao text)
returns void
language plpgsql
security definer
set search_path = ''
as $
declare
  nome_limpo text := regexp_replace(trim(coalesce(nome_congregacao, '')), '\s+', ' ', 'g');
begin
  if not public.admin_da_instalacao() then
    raise exception 'Apenas o administrador da instalação.' using errcode = 'insufficient_privilege';
  end if;
  if numero is null or numero <= 0 then
    raise exception 'Informe o número oficial da congregação.';
  end if;
  if length(nome_limpo) not between 1 and 100 then
    raise exception 'Informe o nome da congregação (até 100 caracteres).';
  end if;
  if exists (select 1 from public.congregacoes where id = numero) then
    raise exception 'Já existe uma congregação com esse número.';
  end if;
  insert into public.congregacoes (id, nome) values (numero, nome_limpo);
end;
$;

-- Define o coordenador pelo nome: usa o cadastro ativo com esse nome ou cria
-- um de ancião. Devolve o id da pessoa (o convite é enviado pelo servidor).
create or replace function public.definir_coordenador(
  congregacao integer,
  nome_pessoa text,
  acumular boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  nome_limpo text := regexp_replace(trim(coalesce(nome_pessoa, '')), '\s+', ' ', 'g');
  encontrados uuid[];
  alvo uuid;
  designacao_atual text;
begin
  if not public.admin_da_instalacao() then
    raise exception 'Apenas o administrador da instalação.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.congregacoes where id = congregacao) then
    raise exception 'Congregação não encontrada.';
  end if;
  if length(nome_limpo) not between 2 and 120 then
    raise exception 'Informe o nome completo do coordenador.';
  end if;

  select array_agg(id) into encontrados
  from public.pessoas
  where congregacao_id = congregacao and ativo and lower(nome) = lower(nome_limpo);

  if cardinality(encontrados) > 1 then
    raise exception 'Há mais de um cadastro ativo com esse nome. Peça ao secretário para diferenciá-los.';
  end if;

  if cardinality(encontrados) = 1 then
    alvo := encontrados[1];
    select designacao into designacao_atual from public.pessoas where id = alvo;
    if designacao_atual <> 'anciao' then
      raise exception 'O cadastro de % não está como ancião. Peça ao secretário para corrigir a designação.', nome_limpo;
    end if;
  else
    insert into public.pessoas (congregacao_id, nome, designacao, sexo)
    values (congregacao, nome_limpo, 'anciao', 'masculino')
    returning id into alvo;
  end if;

  perform public.trocar_funcao(alvo, 'coordenador', acumular);
  return alvo;
end;
$;

revoke execute on function public.designar_funcao(uuid, text, boolean) from public, anon;
revoke execute on function public.remover_superintendente_servico(integer) from public, anon;
revoke execute on function public.designar_superintendente_grupo(bigint, uuid) from public, anon;
revoke execute on function public.criar_congregacao(integer, text) from public, anon;
revoke execute on function public.definir_coordenador(integer, text, boolean) from public, anon;
grant execute on function public.designar_funcao(uuid, text, boolean) to authenticated;
grant execute on function public.remover_superintendente_servico(integer) to authenticated;
grant execute on function public.designar_superintendente_grupo(bigint, uuid) to authenticated;
grant execute on function public.criar_congregacao(integer, text) to authenticated;
grant execute on function public.definir_coordenador(integer, text, boolean) to authenticated;

-- =====================================================================
-- Pedidos de exclusão de dados (migração 021)
-- =====================================================================

create table if not exists public.solicitacoes_exclusao (
  id             bigint generated always as identity primary key,
  usuario_id     uuid references auth.users (id) on delete set null,
  pessoa_id      uuid references public.pessoas (id) on delete set null,
  congregacao_id integer references public.congregacoes (id) on delete set null,
  nome           text not null,
  email          text,
  abrangencia    text not null
                 constraint solicitacoes_exclusao_abrangencia_check
                 check (abrangencia in ('todos', 'acesso')),
  mensagem       text constraint solicitacoes_exclusao_mensagem_check check (length(mensagem) <= 1000),
  situacao       text not null default 'pendente'
                 constraint solicitacoes_exclusao_situacao_check
                 check (situacao in ('pendente', 'concluida', 'recusada')),
  resposta       text constraint solicitacoes_exclusao_resposta_check check (length(resposta) <= 1000),
  criada_em      timestamptz not null default now(),
  respondida_em  timestamptz
);

create index if not exists solicitacoes_exclusao_usuario_idx on public.solicitacoes_exclusao (usuario_id);

-- Um pedido pendente por login.
create unique index if not exists solicitacoes_exclusao_uma_pendente
  on public.solicitacoes_exclusao (usuario_id)
  where situacao = 'pendente';

alter table public.solicitacoes_exclusao enable row level security;

-- Quem pediu vê os seus; o administrador da instalação vê todos. Gravação
-- só pelas funções abaixo.
drop policy if exists "solicitacoes_exclusao_select" on public.solicitacoes_exclusao;
create policy "solicitacoes_exclusao_select" on public.solicitacoes_exclusao
  for select to authenticated
  using (usuario_id = (select auth.uid()) or public.admin_da_instalacao());

create or replace function public.solicitar_exclusao(abrangencia text, mensagem text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $
declare
  p record;
  email_login text;
  novo bigint;
  texto text := nullif(trim(coalesce(mensagem, '')), '');
begin
  if (select auth.uid()) is null then
    raise exception 'Entre no app para pedir a exclusão.' using errcode = 'insufficient_privilege';
  end if;
  if abrangencia not in ('todos', 'acesso') then
    raise exception 'Escolha o que deve ser excluído.';
  end if;
  if length(texto) > 1000 then
    raise exception 'A mensagem pode ter até 1000 caracteres.';
  end if;
  if exists (
    select 1 from public.solicitacoes_exclusao
    where usuario_id = (select auth.uid()) and situacao = 'pendente'
  ) then
    raise exception 'Você já tem um pedido em andamento.';
  end if;

  select id, nome, congregacao_id into p
  from public.pessoas where usuario_id = (select auth.uid());
  select email::text into email_login from auth.users where id = (select auth.uid());

  insert into public.solicitacoes_exclusao
    (usuario_id, pessoa_id, congregacao_id, nome, email, abrangencia, mensagem)
  values
    ((select auth.uid()), p.id, p.congregacao_id, coalesce(p.nome, email_login, 'Sem cadastro'),
     email_login, abrangencia, texto)
  returning id into novo;
  return novo;
end;
$;

create or replace function public.responder_solicitacao_exclusao(
  solicitacao bigint,
  nova_situacao text,
  texto_resposta text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $
begin
  if not public.admin_da_instalacao() then
    raise exception 'Apenas o administrador da instalação.' using errcode = 'insufficient_privilege';
  end if;
  if nova_situacao not in ('concluida', 'recusada') then
    raise exception 'Situação inválida.';
  end if;
  if length(texto_resposta) > 1000 then
    raise exception 'A resposta pode ter até 1000 caracteres.';
  end if;
  update public.solicitacoes_exclusao
  set situacao = nova_situacao,
      resposta = nullif(trim(coalesce(texto_resposta, '')), ''),
      respondida_em = now()
  where id = solicitacao and situacao = 'pendente';
  if not found then
    raise exception 'Pedido não encontrado ou já respondido.';
  end if;
end;
$;

revoke execute on function public.solicitar_exclusao(text, text) from public, anon;
revoke execute on function public.responder_solicitacao_exclusao(bigint, text, text) from public, anon;
grant execute on function public.solicitar_exclusao(text, text) to authenticated;
grant execute on function public.responder_solicitacao_exclusao(bigint, text, text) to authenticated;

-- =====================================================================
-- 022: Servo de contas, servo de publicações e administrador da conta
--      bancária, com os lembretes das contas
--   * servos_designados: um de cada por congregação (ancião ou servo
--     ministerial ativo). Ficam fora de pessoas.funcoes, que continua só com
--     as funções administrativas do app (anciãos). Quem designa:
--       servo de contas                  → secretário
--       servo de publicações             → superintendente de serviço
--       administrador da conta bancária  → coordenador
--     Cada troca vai para historico_funcoes (que o SS passa a ler também).
--   * lembretes_funcao: escolhas de cada pessoa para os lembretes das contas
--     (depósito semanal, fechamento mensal, auditoria trimestral): dia e
--     hora, até 10 repetições e "continuar me lembrando" com insistência.
--     O banco confere quem pode ter cada lembrete (papel_lembrete).
--   * lembretes_ciclos: a cada semana/mês/trimestre, quando o último aviso
--     saiu e se a pessoa respondeu "Já fiz" ou "Me lembre de novo". O envio
--     (servidor) grava; a pessoa responde por responder_lembrete.
-- =====================================================================

-- O usuário atual é superintendente de serviço DESTA congregação?
create or replace function public.superintendente_servico_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pessoas
    where usuario_id = (select auth.uid())
      and ativo
      and 'superintendente_servico' = any (funcoes)
      and congregacao_id = congregacao
  ) and public.segundo_fator_ok();
$$;

-- Servos designados ------------------------------------------------------
create table if not exists public.servos_designados (
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  funcao         text not null
                 constraint servos_designados_funcao_check
                 check (funcao in ('servo_contas', 'servo_publicacoes', 'admin_conta_bancaria', 'servo_territorios')),
  pessoa_id      uuid not null references public.pessoas (id) on delete cascade,
  designado_em   timestamptz not null default now(),
  primary key (congregacao_id, funcao)
);

create index if not exists servos_designados_pessoa_idx on public.servos_designados (pessoa_id);

alter table public.servos_designados enable row level security;

-- Comissão de serviço (secretário, coordenador, SS) e a própria pessoa.
-- Sem policy de escrita: só designar_servo grava.
drop policy if exists "servos_designados_select" on public.servos_designados;
create policy "servos_designados_select" on public.servos_designados
  for select to authenticated
  using (
    public.ve_registros_da(congregacao_id)
    or pessoa_id = (select public.minha_pessoa_id())
  );

-- (historico_funcoes: as funções novas e a leitura pelo SS estão na definição da tabela, acima.)

create or replace function public.registrar_servo_designado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.pessoa_id = new.pessoa_id then
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, acao, feito_por, feito_por_nome)
    select old.congregacao_id, p.id, p.nome, old.funcao, 'removido', auth.uid(), public.nome_de_quem_altera()
    from public.pessoas p where p.id = old.pessoa_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, acao, feito_por, feito_por_nome)
    select new.congregacao_id, p.id, p.nome, new.funcao, 'designado', auth.uid(), public.nome_de_quem_altera()
    from public.pessoas p where p.id = new.pessoa_id;
  end if;
  return null;
end;
$$;

drop trigger if exists servos_designados_registrar on public.servos_designados;
create trigger servos_designados_registrar
  after insert or update or delete on public.servos_designados
  for each row execute function public.registrar_servo_designado();

-- Cadastro desativado ou que volta a ser publicador deixa a função.
create or replace function public.liberar_servo_designado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.ativo or new.designacao = 'publicador' then
    delete from public.servos_designados where pessoa_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists pessoas_liberar_servo on public.pessoas;
create trigger pessoas_liberar_servo
  after update of ativo, designacao on public.pessoas
  for each row execute function public.liberar_servo_designado();

revoke execute on function public.registrar_servo_designado() from public, anon, authenticated;
revoke execute on function public.liberar_servo_designado() from public, anon, authenticated;

-- Designa (ou, com alvo nulo, deixa sem ninguém) uma das funções acima.
create or replace function public.designar_servo(congregacao integer, funcao_servo text, alvo uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if funcao_servo = 'servo_contas' then
    if not public.secretario_da(congregacao) then
      raise exception 'Apenas o secretário designa o servo de contas.' using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'servo_publicacoes' then
    if not public.superintendente_servico_da(congregacao) then
      raise exception 'Apenas o superintendente de serviço designa o servo de publicações.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'servo_territorios' then
    if not public.superintendente_servico_da(congregacao) then
      raise exception 'Apenas o superintendente de serviço designa o servo de territórios.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'admin_conta_bancaria' then
    if not public.coordenador_da(congregacao) then
      raise exception 'Apenas o coordenador designa o administrador da conta bancária.'
        using errcode = 'insufficient_privilege';
    end if;
  else
    raise exception 'Função inválida.';
  end if;

  if alvo is null then
    delete from public.servos_designados where congregacao_id = congregacao and funcao = funcao_servo;
    return;
  end if;

  if not exists (
    select 1 from public.pessoas
    where id = alvo
      and congregacao_id = congregacao
      and ativo
      and designacao in ('anciao', 'servo_ministerial')
  ) then
    raise exception 'Escolha um ancião ou servo ministerial ativo da congregação.';
  end if;

  insert into public.servos_designados (congregacao_id, funcao, pessoa_id)
  values (congregacao, funcao_servo, alvo)
  on conflict (congregacao_id, funcao)
  do update set pessoa_id = excluded.pessoa_id, designado_em = now()
  where public.servos_designados.pessoa_id <> excluded.pessoa_id;
end;
$$;

revoke execute on function public.designar_servo(integer, text, uuid) from public, anon;
grant execute on function public.designar_servo(integer, text, uuid) to authenticated;

-- Lembretes das contas -----------------------------------------------------
-- Quem pode ter cada lembrete: 'completo' (com repetições e insistência),
-- 'simples' (um aviso só: o coordenador no fechamento) ou null.
create or replace function public.papel_lembrete(alvo uuid, tipo_lembrete text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  funcoes_app text[];
  servos text[];
begin
  select p.funcoes,
         coalesce((select array_agg(s.funcao) from public.servos_designados s
                   where s.pessoa_id = p.id and s.congregacao_id = p.congregacao_id), '{}')
  into funcoes_app, servos
  from public.pessoas p where p.id = alvo and p.ativo;

  if funcoes_app is null then
    return null;
  end if;
  if tipo_lembrete = 'deposito' then
    return case when 'servo_contas' = any (servos) then 'completo' end;
  elsif tipo_lembrete = 'fechamento' then
    return case
      when servos && array['servo_contas', 'admin_conta_bancaria'] or 'secretario' = any (funcoes_app) then 'completo'
      when 'coordenador' = any (funcoes_app) then 'simples'
    end;
  elsif tipo_lembrete = 'auditoria' then
    return case
      when 'servo_contas' = any (servos) or funcoes_app && array['secretario', 'coordenador'] then 'completo'
    end;
  elsif tipo_lembrete = 'inventario' then
    return case when 'servo_publicacoes' = any (servos) then 'completo' end;
  end if;
  return null;
end;
$$;

revoke execute on function public.papel_lembrete(uuid, text) from public, anon, authenticated;

-- (023: tipo 'inventario', do servo de publicações, com os dias do fechamento.)
-- dia: depósito = dia da semana (0 = domingo … 6 = sábado); fechamento =
-- dia em relação ao dia 1 do mês seguinte ao que fecha (-5 … -1 = últimos
-- dias do mês, 1 … 10); auditoria = sempre 5 (as repetições, 1 … 15), no
-- mês da auditoria (setembro, dezembro, março e junho). Hora cheia, 7 a 22,
-- horário de Brasília. extras: [{"dia": n, "hora": n}], até 10.
create table if not exists public.lembretes_funcao (
  pessoa_id      uuid not null references public.pessoas (id) on delete cascade,
  congregacao_id integer not null references public.congregacoes (id),
  tipo           text not null
                 constraint lembretes_funcao_tipo_check check (tipo in ('deposito', 'fechamento', 'auditoria', 'inventario')),
  ativo          boolean not null default true,
  dia            smallint not null,
  hora           smallint not null constraint lembretes_funcao_hora_check check (hora between 7 and 22),
  extras         jsonb not null default '[]'::jsonb,
  insistir       boolean not null default false,
  insistencia    text not null default 'media'
                 constraint lembretes_funcao_insistencia_check check (insistencia in ('baixa', 'media', 'alta')),
  -- Desde quando valem os horários (ao ligar ou mudar): horários anteriores
  -- não são enviados atrasados.
  ativado_em     timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  primary key (pessoa_id, tipo)
);

create or replace function public.lembrete_dia_valido(tipo_lembrete text, valor integer, principal boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case tipo_lembrete
    when 'deposito' then valor between 0 and 6
    when 'fechamento' then valor between -5 and 10 and valor <> 0
    when 'inventario' then valor between -5 and 10 and valor <> 0
    when 'auditoria' then case when principal then valor = 5 else valor between 1 and 15 end
    else false
  end;
$$;

create or replace function public.validar_lembrete_funcao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  papel text;
  x jsonb;
begin
  if tg_op = 'INSERT' then
    select p.congregacao_id into new.congregacao_id from public.pessoas p where p.id = new.pessoa_id;
    new.ativado_em := now();
  else
    new.pessoa_id := old.pessoa_id;
    new.tipo := old.tipo;
    new.congregacao_id := old.congregacao_id;
    new.ativado_em := case
      when new.ativo and (not old.ativo or new.dia <> old.dia or new.hora <> old.hora or new.extras <> old.extras)
        then now()
      else old.ativado_em
    end;
  end if;
  new.atualizado_em := now();

  if not public.lembrete_dia_valido(new.tipo, new.dia, true) then
    raise exception 'Dia inválido para este lembrete.' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(new.extras) is distinct from 'array' or jsonb_array_length(new.extras) > 10 then
    raise exception 'Escolha até 10 repetições.' using errcode = 'check_violation';
  end if;
  -- Cada repetição: exatamente {"dia": inteiro válido, "hora": 7 a 22}. Em
  -- passos (e com coalesce), para nenhum NULL deixar passar e o cast só rodar
  -- depois de conferido o tipo.
  for x in select * from jsonb_array_elements(new.extras) loop
    if jsonb_typeof(x) is distinct from 'object' then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
    if (select count(*) from jsonb_object_keys(x)) <> 2
      or jsonb_typeof(x -> 'dia') is distinct from 'number'
      or jsonb_typeof(x -> 'hora') is distinct from 'number' then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
    if (x ->> 'dia')::numeric <> trunc((x ->> 'dia')::numeric)
      or (x ->> 'hora')::numeric <> trunc((x ->> 'hora')::numeric)
      or abs((x ->> 'dia')::numeric) > 100 or abs((x ->> 'hora')::numeric) > 100 then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
    if not coalesce(public.lembrete_dia_valido(new.tipo, (x ->> 'dia')::integer, false), false)
      or (x ->> 'hora')::integer not between 7 and 22 then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
  end loop;

  papel := public.papel_lembrete(new.pessoa_id, new.tipo);
  if papel is null then
    raise exception 'Este lembrete não faz parte da sua função.' using errcode = 'insufficient_privilege';
  end if;
  if papel = 'simples' and (jsonb_array_length(new.extras) > 0 or new.insistir) then
    raise exception 'Para o coordenador, o lembrete do fechamento é um aviso só, sem repetições.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_lembrete_funcao() from public, anon, authenticated;

drop trigger if exists lembretes_funcao_validar on public.lembretes_funcao;
create trigger lembretes_funcao_validar
  before insert or update on public.lembretes_funcao
  for each row execute function public.validar_lembrete_funcao();

alter table public.lembretes_funcao enable row level security;

drop policy if exists "lembretes_funcao_proprios" on public.lembretes_funcao;
create policy "lembretes_funcao_proprios" on public.lembretes_funcao
  for all to authenticated
  using (pessoa_id = (select public.minha_pessoa_id()))
  with check (pessoa_id = (select public.minha_pessoa_id()));

-- referencia: depósito = data do horário principal da semana (AAAA-MM-DD);
-- fechamento = mês que fecha (AAAA-MM); auditoria = mês da auditoria (AAAA-MM).
create table if not exists public.lembretes_ciclos (
  pessoa_id    uuid not null references public.pessoas (id) on delete cascade,
  tipo         text not null
               constraint lembretes_ciclos_tipo_check check (tipo in ('deposito', 'fechamento', 'auditoria', 'inventario')),
  referencia   text not null constraint lembretes_ciclos_referencia_check check (length(referencia) <= 20),
  ultimo_envio timestamptz,
  adiado_em    timestamptz,
  concluido_em timestamptz,
  primary key (pessoa_id, tipo, referencia)
);

alter table public.lembretes_ciclos enable row level security;

-- Só leitura dos próprios; a resposta passa por responder_lembrete e o
-- envio grava com a chave secreta.
drop policy if exists "lembretes_ciclos_select" on public.lembretes_ciclos;
create policy "lembretes_ciclos_select" on public.lembretes_ciclos
  for select to authenticated
  using (pessoa_id = (select public.minha_pessoa_id()));

-- "Já fiz" (feito) zera o lembrete até o próximo ciclo; "Me lembre de novo"
-- (adiar) conta a insistência a partir de agora.
create or replace function public.responder_lembrete(tipo_lembrete text, ciclo text, resposta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := public.minha_pessoa_id();
begin
  if eu is null then
    raise exception 'Seu cadastro não está ativo.' using errcode = 'insufficient_privilege';
  end if;
  -- Depósito: data; os outros: mês. Só ciclos recentes (o envio lê os dos
  -- últimos ~7 meses).
  if tipo_lembrete is null or tipo_lembrete not in ('deposito', 'fechamento', 'auditoria', 'inventario')
    or resposta is null or resposta not in ('feito', 'adiar')
    or ciclo is null
    or (tipo_lembrete = 'deposito' and ciclo !~ '^\d{4}-\d{2}-\d{2}$')
    or (tipo_lembrete <> 'deposito' and ciclo !~ '^\d{4}-\d{2}$')
    or left(ciclo, 7) not between to_char(now() - interval '8 months', 'YYYY-MM')
                              and to_char(now() + interval '1 month', 'YYYY-MM') then
    raise exception 'Resposta inválida.';
  end if;
  if public.papel_lembrete(eu, tipo_lembrete) is null then
    raise exception 'Este lembrete não faz parte da sua função.' using errcode = 'insufficient_privilege';
  end if;

  insert into public.lembretes_ciclos (pessoa_id, tipo, referencia, concluido_em, adiado_em)
  values (eu, tipo_lembrete, ciclo,
          case when resposta = 'feito' then now() end,
          case when resposta = 'adiar' then now() end)
  on conflict (pessoa_id, tipo, referencia) do update
  set concluido_em = case when resposta = 'feito' then now() else public.lembretes_ciclos.concluido_em end,
      adiado_em = case when resposta = 'adiar' then now() else public.lembretes_ciclos.adiado_em end;
end;
$$;

revoke execute on function public.responder_lembrete(text, text, text) from public, anon;
grant execute on function public.responder_lembrete(text, text, text) to authenticated;

-- Auxiliares: sem anon (a policy de servos_designados roda como authenticated).
revoke execute on function public.superintendente_servico_da(integer) from public, anon;
grant execute on function public.superintendente_servico_da(integer) to authenticated;
revoke execute on function public.lembrete_dia_valido(text, integer, boolean) from public, anon;
grant execute on function public.lembrete_dia_valido(text, integer, boolean) to authenticated;

-- =====================================================================
-- 024: Área própria para os lembretes dos servos
--   * O servo de contas e o servo de publicações escolhem, em Configurações,
--     se os lembretes da função ficam lá ou numa área própria do menu
--     ("Contas" / "Publicações"; para o secretário, uma aba da Visão
--     Congregacional). A escolha vale em todos os aparelhos da pessoa e diz
--     também para onde a notificação leva.
--   * Guardada em notificacoes_preferencias (RLS: cada pessoa só a sua).
--     Só decide onde os lembretes aparecem; quem tem cada função continua
--     vindo de servos_designados.
-- =====================================================================

alter table public.notificacoes_preferencias
  add column if not exists lembretes_area_propria text[] not null default '{}';

alter table public.notificacoes_preferencias
  drop constraint if exists notificacoes_preferencias_lembretes_area_propria_check;
alter table public.notificacoes_preferencias
  add constraint notificacoes_preferencias_lembretes_area_propria_check
  check (lembretes_area_propria <@ array['servo_contas', 'servo_publicacoes']::text[]);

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
  ) and public.segundo_fator_ok();
$$;

create or replace function public.pode_editar_designacoes(congregacao integer, area text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $
  select case area
    when 'meio_semana' then public.coordenador_da(congregacao) or public.editor_designacoes_da(congregacao)
    when 'fim_semana' then public.coordenador_da(congregacao) or public.editor_designacoes_da(congregacao)
    when 'campo' then public.superintendente_servico_da(congregacao) or public.coordenador_da(congregacao)
                      or public.editor_designacoes_da(congregacao)
    when 'limpeza' then public.editor_designacoes_da(congregacao) or public.superintendente_servico_da(congregacao)
    when 'indicadores' then public.editor_designacoes_da(congregacao) or public.coordenador_da(congregacao)
    else false
  end;
$;

-- Áreas que o login atual edita na própria congregação (para a tela).
create or replace function public.minhas_areas_designacoes()
returns text[]
language sql
stable
security definer
set search_path = ''
as $
  select coalesce(array_agg(a), '{}')
  from unnest(array['meio_semana', 'fim_semana', 'campo', 'limpeza', 'indicadores']) as a
  where public.pode_editar_designacoes((select public.minha_congregacao_id()), a);
$;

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
as $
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
$;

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
as $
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
$;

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
as $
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
$;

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
as $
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
$;

revoke execute on function public.salvar_apoio(integer, date, jsonb) from public, anon;
grant execute on function public.salvar_apoio(integer, date, jsonb) to authenticated;

-- Evento da semana. Na visita, o Estudo Bíblico de Congregação vira o
-- discurso do superintendente e o fim de semana perde o leitor e ganha o
-- discurso final; ao voltar ao normal, o contrário (sem designados).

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

drop trigger if exists saidas_campo_validar on public.saidas_campo;
create trigger saidas_campo_validar
  before insert or update on public.saidas_campo
  for each row execute function public.validar_saida_campo();


drop trigger if exists designacoes_campo_validar on public.designacoes_campo;
create trigger designacoes_campo_validar
  before insert or update on public.designacoes_campo
  for each row execute function public.validar_designacao_campo();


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
as $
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
$;

drop trigger if exists grupos_limpeza_membros_validar on public.grupos_limpeza_membros;
create trigger grupos_limpeza_membros_validar
  before insert or update on public.grupos_limpeza_membros
  for each row execute function public.validar_membro_limpeza();

create or replace function public.validar_limpeza_semana()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  if not exists (select 1 from public.grupos_limpeza where id = new.grupo_id and congregacao_id = new.congregacao_id) then
    raise exception 'Grupo de limpeza inválido.';
  end if;
  return new;
end;
$;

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
as $
begin
  if not new.ativo then
    delete from public.editores_designacoes where pessoa_id = new.id;
    delete from public.grupos_limpeza_membros where pessoa_id = new.id;
  end if;
  return null;
end;
$;

drop trigger if exists pessoas_liberar_designacoes on public.pessoas;
create trigger pessoas_liberar_designacoes
  after update of ativo on public.pessoas
  for each row execute function public.liberar_designacoes_pessoa();

revoke execute on function public.liberar_designacoes_pessoa() from public, anon, authenticated;

-- =====================================================================
-- 026: Chave própria em editores_designacoes
--   * Com a chave primária (congregacao_id, pessoa_id), a API do Supabase
--     (PostgREST) tratava editores_designacoes como tabela de ligação entre
--     pessoas e congregacoes. A consulta do cadastro (pessoas com
--     congregacao:congregacoes(...)) passou a ter duas ligações possíveis e
--     falhava ("more than one relationship was found"), derrubando o app.
--   * A chave vira um id próprio; a unicidade (congregação, pessoa) continua
--     por um índice único, usado por definir_editor_designacoes.
-- =====================================================================

alter table public.editores_designacoes add column if not exists id bigint generated always as identity;

alter table public.editores_designacoes drop constraint if exists editores_designacoes_pkey;
alter table public.editores_designacoes add constraint editores_designacoes_pkey primary key (id);

create unique index if not exists editores_designacoes_unico
  on public.editores_designacoes (congregacao_id, pessoa_id);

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
as $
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
$;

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


-- Quem pode cada designação: agora também sem repreensão nem "não habilitado".


-- Par de uma parte do ministério: mesmo sexo (conhecido) ou mesma família.
create or replace function public.podem_fazer_par(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $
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
$;

revoke execute on function public.podem_fazer_par(uuid, uuid) from public, anon, authenticated;

create or replace function public.validar_par_parte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  if new.tipo in ('iniciando_conversas', 'cultivando_interesse', 'fazendo_discipulos', 'explicando_crencas')
     and new.designado_id is not null and new.ajudante_id is not null
     and not public.podem_fazer_par(new.designado_id, new.ajudante_id) then
    raise exception 'Na parte "%", designado e ajudante precisam ser do mesmo sexo ou da mesma família.',
      public.rotulo_parte(new.tipo);
  end if;
  return new;
end;
$;

drop trigger if exists partes_reuniao_validar_par on public.partes_reuniao;
create trigger partes_reuniao_validar_par
  before insert or update on public.partes_reuniao
  for each row execute function public.validar_par_parte();

revoke execute on function public.validar_par_parte() from public, anon, authenticated;

-- Pessoas para as designações: agora com sexo, família, se pode receber
-- partes e se é limitado (só para quem edita alguma área; o motivo de não
-- poder nunca vai). O tipo de retorno mudou: recriar.


-- Cadastro desativado sai da família.
create or replace function public.liberar_designacoes_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  if not new.ativo then
    delete from public.editores_designacoes where pessoa_id = new.id;
    delete from public.grupos_limpeza_membros where pessoa_id = new.id;
    delete from public.familias_membros where pessoa_id = new.id;
  end if;
  return null;
end;
$;

revoke execute on function public.liberar_designacoes_pessoa() from public, anon, authenticated;

-- =====================================================================
-- 028: Territórios (etapa 1: limites no mapa) e servo de territórios
--   * PostGIS: geometria no banco (sobreposição, área, e mais tarde "casas
--     dentro do território"). Fica no schema extensions; as funções usam
--     nomes qualificados (search_path vazio).
--   * servo_territorios: nova função de servo (servos_designados),
--     designada pelo superintendente de serviço.
--   * territorios: número, nome, tipo, observações e o limite (MultiPolygon,
--     SRID 4326). Leem a comissão de serviço e o servo de territórios
--     (cuida_territorios_da). Sem policy de escrita: grava-se só por
--     salvar_territorio / excluir_territorio, que convertem e validam o
--     GeoJSON. Mais tarde: dirigente da saída de campo e capitães.
--   Decisões em docs/territorios.md.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

-- Servo de territórios --------------------------------------------------------
alter table public.servos_designados drop constraint if exists servos_designados_funcao_check;
alter table public.servos_designados add constraint servos_designados_funcao_check
  check (funcao in ('servo_contas', 'servo_publicacoes', 'admin_conta_bancaria', 'servo_territorios'));

alter table public.historico_funcoes drop constraint if exists historico_funcoes_funcao_check;
alter table public.historico_funcoes add constraint historico_funcoes_funcao_check
  check (funcao in ('secretario', 'coordenador', 'superintendente_servico', 'superintendente_grupo',
                    'servo_contas', 'servo_publicacoes', 'admin_conta_bancaria', 'editor_designacoes',
                    'servo_territorios'));

-- Mesma função da 022, com o servo de territórios (designado pelo SS).
-- O usuário atual cuida dos territórios desta congregação?
-- (comissão de serviço ou servo de territórios)
create or replace function public.cuida_territorios_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.ve_registros_da(congregacao)
    or exists (
      select 1
      from public.servos_designados s
      join public.pessoas p on p.id = s.pessoa_id
      where s.congregacao_id = congregacao
        and s.funcao = 'servo_territorios'
        and p.usuario_id = (select auth.uid())
        and p.ativo
    );
$$;

revoke execute on function public.cuida_territorios_da(integer) from public, anon;
grant execute on function public.cuida_territorios_da(integer) to authenticated;

-- Territórios ---------------------------------------------------------------
create table if not exists public.territorios (
  id             uuid primary key default gen_random_uuid(),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  numero         text not null
                 constraint territorios_numero_check check (length(btrim(numero)) between 1 and 20),
  nome           text
                 constraint territorios_nome_check check (nome is null or length(nome) <= 120),
  tipo           text not null default 'urbano'
                 constraint territorios_tipo_check check (tipo in ('urbano', 'rural')),
  observacoes    text
                 constraint territorios_observacoes_check check (observacoes is null or length(observacoes) <= 2000),
  limite         extensions.geometry(MultiPolygon, 4326) not null,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid,
  constraint territorios_numero_unico unique (congregacao_id, numero)
);

create index if not exists territorios_limite_idx on public.territorios using gist (limite);

alter table public.territorios enable row level security;

drop policy if exists "territorios_select" on public.territorios;
create policy "territorios_select" on public.territorios
  for select to authenticated
  using (public.cuida_territorios_da(congregacao_id));

-- Lista para o mapa: limite em GeoJSON e área em m².


-- Cria (territorio nulo) ou altera um território. O limite vem em GeoJSON
-- (Polygon ou MultiPolygon, lon/lat); o banco corrige pequenas falhas do
-- desenho. Devolve o id e os números dos territórios que se sobrepõem.
create or replace function public.salvar_territorio(
  territorio uuid,
  numero_territorio text,
  nome_territorio text,
  tipo_territorio text,
  observacoes_territorio text,
  limite_geojson jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
  geometria extensions.geometry;
  area double precision;
  salvo uuid;
  sobrepostos text[];
begin
  if congregacao is null or not public.cuida_territorios_da(congregacao) then
    raise exception 'Você não pode editar os territórios.' using errcode = 'insufficient_privilege';
  end if;

  if territorio is not null and not exists (
    select 1 from public.territorios where id = territorio and congregacao_id = congregacao
  ) then
    raise exception 'Território não encontrado.';
  end if;

  if numero_territorio is null or btrim(numero_territorio) = '' then
    raise exception 'Informe o número do território.';
  end if;

  if coalesce(limite_geojson ->> 'type', '') not in ('Polygon', 'MultiPolygon') then
    raise exception 'Desenhe o limite do território no mapa.';
  end if;
  if length(limite_geojson::text) > 1000000 then
    raise exception 'O desenho do limite é grande demais.';
  end if;
  if coalesce(tipo_territorio, 'urbano') not in ('urbano', 'rural') then
    raise exception 'Tipo de território inválido.';
  end if;
  if length(btrim(numero_territorio)) > 20 then
    raise exception 'O número do território pode ter até 20 caracteres.';
  end if;
  if length(coalesce(nome_territorio, '')) > 120 then
    raise exception 'O nome do território pode ter até 120 caracteres.';
  end if;
  if length(coalesce(observacoes_territorio, '')) > 2000 then
    raise exception 'As observações podem ter até 2000 caracteres.';
  end if;

  begin
    geometria := extensions.st_setsrid(extensions.st_geomfromgeojson(limite_geojson::text), 4326);
  exception when others then
    raise exception 'O desenho do limite é inválido.';
  end;

  geometria := extensions.st_multi(
    extensions.st_collectionextract(extensions.st_makevalid(geometria), 3)
  );
  if extensions.st_isempty(geometria) then
    raise exception 'O desenho do limite é inválido.';
  end if;
  geometria := extensions.st_force2d(geometria);
  if extensions.st_xmin(geometria) < -180 or extensions.st_xmax(geometria) > 180
     or extensions.st_ymin(geometria) < -90 or extensions.st_ymax(geometria) > 90 then
    raise exception 'O desenho do limite é inválido.';
  end if;
  if extensions.st_npoints(geometria) > 50000 then
    raise exception 'O desenho do limite tem pontos demais.';
  end if;

  area := extensions.st_area(geometria::extensions.geography);
  if area < 100 then
    raise exception 'O território está pequeno demais (menos de 100 m²).';
  end if;
  if area > 2000000000 then
    raise exception 'O território está grande demais.';
  end if;

  if exists (
    select 1 from public.territorios
    where congregacao_id = congregacao
      and numero = btrim(numero_territorio)
      and id is distinct from territorio
  ) then
    raise exception 'Já existe um território com o número %.', btrim(numero_territorio);
  end if;

  if territorio is null then
    insert into public.territorios
      (congregacao_id, numero, nome, tipo, observacoes, limite, atualizado_por)
    values
      (congregacao, btrim(numero_territorio), nullif(btrim(nome_territorio), ''),
       coalesce(tipo_territorio, 'urbano'), nullif(btrim(observacoes_territorio), ''),
       geometria, auth.uid())
    returning id into salvo;
  else
    update public.territorios
    set numero = btrim(numero_territorio),
        nome = nullif(btrim(nome_territorio), ''),
        tipo = coalesce(tipo_territorio, 'urbano'),
        observacoes = nullif(btrim(observacoes_territorio), ''),
        limite = geometria,
        atualizado_em = now(),
        atualizado_por = auth.uid()
    where id = territorio
    returning id into salvo;
  end if;

  -- Sobreposição real (mais de 1 m²): bordas que só se tocam não contam.
  -- Uma falha rara de topologia não impede o salvamento.
  begin
  select coalesce(array_agg(t.numero order by length(t.numero), t.numero), '{}')
  into sobrepostos
  from public.territorios t
  where t.congregacao_id = congregacao
    and t.id <> salvo
    and extensions.st_intersects(t.limite, geometria)
    and extensions.st_area(extensions.st_intersection(t.limite, geometria)::extensions.geography) > 1;

  exception when others then
    sobrepostos := '{}';
  end;

  return jsonb_build_object('id', salvo, 'sobrepostos', to_jsonb(sobrepostos));
end;
$$;

revoke execute on function public.salvar_territorio(uuid, text, text, text, text, jsonb) from public, anon;
grant execute on function public.salvar_territorio(uuid, text, text, text, text, jsonb) to authenticated;

create or replace function public.excluir_territorio(territorio uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
begin
  if congregacao is null or not public.cuida_territorios_da(congregacao) then
    raise exception 'Você não pode editar os territórios.' using errcode = 'insufficient_privilege';
  end if;

  delete from public.territorios where id = territorio and congregacao_id = congregacao;
  if not found then
    raise exception 'Território não encontrado.';
  end if;
end;
$$;

revoke execute on function public.excluir_territorio(uuid) from public, anon;
grant execute on function public.excluir_territorio(uuid) to authenticated;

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

-- =====================================================================
-- 030: Casas e construções dos territórios (etapa 2)
--   * territorio_imoveis: contorno (Polygon, SRID 4326) de cada casa ou
--     construção de um território, com a origem (VIDA — Google, Microsoft
--     ou OSM —, OpenStreetMap ou manual), número, observações e
--     "não visitar". Mesmo acesso dos territórios (cuida_territorios_da).
--   * Grava-se só pelas funções: imoveis_do_territorio (leitura em
--     GeoJSON), salvar_imovel, excluir_imoveis e importar_imoveis (em
--     lotes; ignora o que já existe no mesmo lugar e o que cai fora do
--     território).
--   Decisões em docs/territorios.md.
-- =====================================================================

create table if not exists public.territorio_imoveis (
  id             uuid primary key default gen_random_uuid(),
  territorio_id  uuid not null references public.territorios (id) on delete cascade,
  contorno       extensions.geometry(Polygon, 4326) not null,
  origem         text not null default 'manual'
                 constraint territorio_imoveis_origem_check
                 check (origem in ('manual', 'osm', 'vida_google', 'vida_microsoft', 'vida_osm')),
  numero         text
                 constraint territorio_imoveis_numero_check check (numero is null or length(numero) <= 30),
  observacoes    text
                 constraint territorio_imoveis_observacoes_check check (observacoes is null or length(observacoes) <= 1000),
  nao_visitar    boolean not null default false,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid
);

create index if not exists territorio_imoveis_territorio_idx on public.territorio_imoveis (territorio_id);
create index if not exists territorio_imoveis_contorno_idx on public.territorio_imoveis using gist (contorno);

alter table public.territorio_imoveis enable row level security;
revoke all on public.territorio_imoveis from anon;
revoke insert, update, delete on public.territorio_imoveis from authenticated;

drop policy if exists "territorio_imoveis_select" on public.territorio_imoveis;
create policy "territorio_imoveis_select" on public.territorio_imoveis
  for select to authenticated
  using (
    exists (
      select 1 from public.territorios t
      where t.id = territorio_id and public.cuida_territorios_da(t.congregacao_id)
    )
  );

-- O território é desta congregação e o usuário cuida dos territórios?
create or replace function public.pode_editar_territorio(territorio uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.territorios t
    where t.id = territorio
      and t.congregacao_id = public.minha_congregacao_id()
      and public.cuida_territorios_da(t.congregacao_id)
  );
$$;

revoke execute on function public.pode_editar_territorio(uuid) from public, anon, authenticated;

-- Contorno de uma casa a partir do GeoJSON (Polygon ou MultiPolygon de uma
-- parte só); null se inválido.
revoke execute on function public.contorno_imovel(jsonb) from public, anon, authenticated;

-- Casas de um território (GeoJSON), para o mapa.
-- Cria (imovel nulo, com contorno) ou altera uma casa. Sem contorno na
-- alteração, mantém o desenho e muda só os dados.
-- Importa um lote (até 500) de casas: [{ "contorno": GeoJSON, "origem": … }].
-- Ignora as inválidas, as com o centro fora do território e as que cobrem
-- mais da metade de uma casa já cadastrada (ou vice-versa).
create or replace function public.importar_imoveis(territorio uuid, imoveis jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  limite_territorio extensions.geometry;
  item jsonb;
  g extensions.geometry;
  origem_item text;
  inseridos integer := 0;
  repetidos integer := 0;
  fora integer := 0;
  invalidos integer := 0;
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(imoveis) <> 'array' or jsonb_array_length(imoveis) > 500
     or pg_column_size(imoveis) > 5000000 then
    raise exception 'Envie no máximo 500 casas por vez.';
  end if;

  -- Uma importação por vez em cada território (evita duplicar) e teto de casas.
  perform 1 from public.territorios t where t.id = territorio for update;
  if (select count(*) from public.territorio_imoveis i where i.territorio_id = territorio)
     + jsonb_array_length(imoveis) > 20000 then
    raise exception 'Este território já tem casas demais.';
  end if;

  select t.limite into limite_territorio from public.territorios t where t.id = territorio;

  for item in select value from jsonb_array_elements(imoveis) loop
    origem_item := coalesce(item ->> 'origem', '');
    g := public.contorno_imovel(item -> 'contorno');
    if g is null or origem_item not in ('osm', 'vida_google', 'vida_microsoft', 'vida_osm') then
      invalidos := invalidos + 1;
    elsif not extensions.st_intersects(limite_territorio, extensions.st_pointonsurface(g)) then
      fora := fora + 1;
    elsif exists (
      select 1 from public.territorio_imoveis i
      where i.territorio_id = territorio and i.tipo <> 'condominio'
        and extensions.st_intersects(i.contorno, g)
        and extensions.st_area(extensions.st_intersection(i.contorno, g))
            > 0.5 * least(extensions.st_area(i.contorno), extensions.st_area(g))
    ) then
      repetidos := repetidos + 1;
    else
      insert into public.territorio_imoveis (territorio_id, contorno, origem, atualizado_por)
      values (territorio, g, origem_item, auth.uid());
      inseridos := inseridos + 1;
    end if;
  end loop;

  if inseridos > 0 then
    perform public.reatribuir_condominios(territorio);
  end if;

  return jsonb_build_object('inseridos', inseridos, 'repetidos', repetidos, 'fora', fora, 'invalidos', invalidos);
end;
$$;

revoke execute on function public.importar_imoveis(uuid, jsonb) from public, anon;
grant execute on function public.importar_imoveis(uuid, jsonb) to authenticated;

-- Quantas casas cada território tem (para a lista).


-- =====================================================================
-- 031: Quadras e partes internas dos territórios
--   * territorio_divisoes: divisões desenhadas dentro de um território.
--     No urbano são as quadras; no rural, partes internas (a quadra é
--     opcional nos dois). `ordem` é a sequência em que as designações
--     passam por elas (etapa seguinte). O contorno é recortado pelo limite
--     do território.
--   * territorio_imoveis.divisao_id: a casa pertence à divisão que contém o
--     seu ponto interno. Calculado pelo banco ao gravar a casa (trigger) e
--     de novo ao salvar ou excluir uma divisão; a UI não escolhe.
--   * Grava-se só pelas funções salvar_divisao, reordenar_divisoes e
--     excluir_divisao (mesmo acesso dos territórios: cuida_territorios_da).
--   * "Não visitar": só o superintendente de serviço, o servo de territórios
--     e os superintendentes de grupo criam, alteram, movem ou excluem a
--     casa marcada (salvar_imovel, excluir_imoveis). Os SGs só chegam a essas
--     funções quando tiverem acesso ao território (etapa seguinte).
--   Decisões em docs/territorios.md.
-- =====================================================================

create table if not exists public.territorio_divisoes (
  id             uuid primary key default gen_random_uuid(),
  territorio_id  uuid not null references public.territorios (id) on delete cascade,
  nome           text not null
                 constraint territorio_divisoes_nome_check check (length(btrim(nome)) between 1 and 60),
  ordem          integer not null default 0,
  contorno       extensions.geometry(MultiPolygon, 4326) not null,
  observacoes    text
                 constraint territorio_divisoes_observacoes_check check (observacoes is null or length(observacoes) <= 1000),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid,
  constraint territorio_divisoes_nome_unico unique (territorio_id, nome)
);

create index if not exists territorio_divisoes_territorio_idx on public.territorio_divisoes (territorio_id, ordem);
create index if not exists territorio_divisoes_contorno_idx on public.territorio_divisoes using gist (contorno);

alter table public.territorio_divisoes enable row level security;
revoke all on public.territorio_divisoes from anon;
revoke all on public.territorio_divisoes from authenticated;
grant select on public.territorio_divisoes to authenticated;
revoke truncate, references, trigger on public.territorio_imoveis, public.territorios from authenticated;

drop policy if exists "territorio_divisoes_select" on public.territorio_divisoes;
create policy "territorio_divisoes_select" on public.territorio_divisoes
  for select to authenticated
  using (
    exists (
      select 1 from public.territorios t
      where t.id = territorio_id and public.cuida_territorios_da(t.congregacao_id)
    )
  );

alter table public.territorio_imoveis
  add column if not exists divisao_id uuid references public.territorio_divisoes (id) on delete set null;

create index if not exists territorio_imoveis_divisao_idx on public.territorio_imoveis (divisao_id);

-- A divisão (a primeira na ordem) que contém o ponto interno de uma casa.
create or replace function public.divisao_da_casa(territorio uuid, casa extensions.geometry)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
  from public.territorio_divisoes d
  where d.territorio_id = territorio
    and extensions.st_intersects(d.contorno, extensions.st_pointonsurface(casa))
  order by d.ordem, d.id
  limit 1;
$$;

revoke execute on function public.divisao_da_casa(uuid, extensions.geometry) from public, anon, authenticated;

create or replace function public.atribuir_divisao_casa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.divisao_id := public.divisao_da_casa(new.territorio_id, new.contorno);
  return new;
end;
$$;

revoke execute on function public.atribuir_divisao_casa() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_divisao on public.territorio_imoveis;
create trigger territorio_imoveis_divisao
  before insert or update of contorno, territorio_id on public.territorio_imoveis
  for each row execute function public.atribuir_divisao_casa();

-- Recalcula a divisão de todas as casas de um território.
create or replace function public.reatribuir_casas(territorio uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  with novo as (
    select i.id, public.divisao_da_casa(i.territorio_id, i.contorno) as divisao
    from public.territorio_imoveis i
    where i.territorio_id = territorio
  )
  update public.territorio_imoveis i
  set divisao_id = n.divisao
  from novo n
  where n.id = i.id and i.divisao_id is distinct from n.divisao;
$$;

revoke execute on function public.reatribuir_casas(uuid) from public, anon, authenticated;

-- Contorno de uma divisão a partir do GeoJSON, recortado pelo território;
-- null se inválido ou fora dele.
create or replace function public.contorno_divisao(contorno_geojson jsonb, territorio uuid)
returns extensions.geometry
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  g extensions.geometry;
  limite_territorio extensions.geometry;
begin
  if coalesce(contorno_geojson ->> 'type', '') not in ('Polygon', 'MultiPolygon')
     or length(contorno_geojson::text) > 200000 then
    return null;
  end if;
  begin
    g := extensions.st_setsrid(extensions.st_geomfromgeojson(contorno_geojson::text), 4326);
  exception when others then
    return null;
  end;
  g := extensions.st_force2d(extensions.st_collectionextract(extensions.st_makevalid(g), 3));
  if extensions.st_isempty(g) or extensions.st_npoints(g) > 5000
     or extensions.st_xmin(g) < -180 or extensions.st_xmax(g) > 180
     or extensions.st_ymin(g) < -90 or extensions.st_ymax(g) > 90 then
    return null;
  end if;

  select t.limite into limite_territorio from public.territorios t where t.id = territorio;
  if limite_territorio is null then
    return null;
  end if;
  begin
    g := extensions.st_collectionextract(
      extensions.st_makevalid(extensions.st_intersection(g, limite_territorio)), 3);
  exception when others then
    return null;
  end;
  if extensions.st_isempty(g) or extensions.st_area(g::extensions.geography) < 10 then
    return null;
  end if;
  return extensions.st_multi(g);
end;
$$;

revoke execute on function public.contorno_divisao(jsonb, uuid) from public, anon, authenticated;

-- Divisões de um território (GeoJSON) com a contagem de casas.


-- Cria (divisao nula, com contorno) ou altera uma divisão. Sem contorno na
-- alteração, mantém o desenho e muda só os dados.
create or replace function public.salvar_divisao(
  divisao uuid,
  territorio uuid,
  nome_divisao text,
  contorno_geojson jsonb,
  observacoes_divisao text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  g extensions.geometry;
  salvo uuid;
  nome_limpo text := btrim(coalesce(nome_divisao, ''));
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  if nome_limpo = '' or length(nome_limpo) > 60 then
    raise exception 'Informe o nome (até 60 caracteres).';
  end if;
  if length(coalesce(observacoes_divisao, '')) > 1000 then
    raise exception 'As observações podem ter até 1000 caracteres.';
  end if;

  -- Uma gravação por vez em cada território (ordem e limite de divisões).
  perform 1 from public.territorios t where t.id = territorio for update;

  if contorno_geojson is not null then
    g := public.contorno_divisao(contorno_geojson, territorio);
    if g is null then
      raise exception 'O desenho é inválido ou está fora do território.';
    end if;
  end if;

  if exists (
    select 1 from public.territorio_divisoes d
    where d.territorio_id = territorio and d.nome = nome_limpo and d.id is distinct from divisao
  ) then
    raise exception 'Já existe uma divisão chamada "%" neste território.', nome_limpo;
  end if;

  if divisao is null then
    if g is null then
      raise exception 'Desenhe a divisão no mapa.';
    end if;
    if (select count(*) from public.territorio_divisoes d where d.territorio_id = territorio) >= 300 then
      raise exception 'Este território já tem divisões demais.';
    end if;
    insert into public.territorio_divisoes (territorio_id, nome, ordem, contorno, observacoes, atualizado_por)
    values (
      territorio, nome_limpo,
      coalesce((select max(d.ordem) from public.territorio_divisoes d where d.territorio_id = territorio), 0) + 1,
      g, nullif(btrim(observacoes_divisao), ''), auth.uid()
    )
    returning id into salvo;
  else
    update public.territorio_divisoes
    set nome = nome_limpo,
        contorno = coalesce(g, contorno),
        observacoes = nullif(btrim(observacoes_divisao), ''),
        atualizado_em = now(),
        atualizado_por = auth.uid()
    where id = divisao and territorio_id = territorio
    returning id into salvo;
    if salvo is null then
      raise exception 'Divisão não encontrada.';
    end if;
  end if;

  perform public.reatribuir_casas(territorio);
  return salvo;
end;
$$;

revoke execute on function public.salvar_divisao(uuid, uuid, text, jsonb, text) from public, anon;
grant execute on function public.salvar_divisao(uuid, uuid, text, jsonb, text) to authenticated;

-- Define a sequência das divisões: a lista traz todas, na nova ordem.
create or replace function public.reordenar_divisoes(territorio uuid, divisoes uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.territorios t where t.id = territorio for update;

  if coalesce(array_length(divisoes, 1), 0) <> (
       select count(*) from public.territorio_divisoes d where d.territorio_id = territorio
     )
     or exists (
       select 1 from unnest(divisoes) as x(id)
       where not exists (
         select 1 from public.territorio_divisoes d where d.id = x.id and d.territorio_id = territorio
       )
     )
     or (select count(distinct x) from unnest(divisoes) as x) <> array_length(divisoes, 1) then
    raise exception 'A lista de divisões não confere. Atualize a tela e tente de novo.';
  end if;

  update public.territorio_divisoes d
  set ordem = o.posicao, atualizado_em = now(), atualizado_por = auth.uid()
  from unnest(divisoes) with ordinality as o(id, posicao)
  where d.id = o.id and d.ordem <> o.posicao;

  perform public.reatribuir_casas(territorio);
end;
$$;

revoke execute on function public.reordenar_divisoes(uuid, uuid[]) from public, anon;
grant execute on function public.reordenar_divisoes(uuid, uuid[]) to authenticated;

-- Exclui a divisão; as casas dela passam para outra que as contenha ou ficam sem.
create or replace function public.excluir_divisao(territorio uuid, divisao uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.territorios t where t.id = territorio for update;
  delete from public.territorio_divisoes where id = divisao and territorio_id = territorio;
  if not found then
    raise exception 'Divisão não encontrada.';
  end if;
  perform public.reatribuir_casas(territorio);
end;
$$;

revoke execute on function public.excluir_divisao(uuid, uuid) from public, anon;
grant execute on function public.excluir_divisao(uuid, uuid) to authenticated;

-- "Não visitar" -----------------------------------------------------------------
-- Quem cria ou altera: superintendente de serviço, servo de territórios e
-- superintendentes de grupo da congregação.
create or replace function public.pode_marcar_nao_visitar(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.superintendente_servico_da(congregacao)
    or exists (
      select 1
      from public.servos_designados s
      join public.pessoas p on p.id = s.pessoa_id
      where s.congregacao_id = congregacao
        and s.funcao = 'servo_territorios'
        and p.usuario_id = (select auth.uid())
        and p.ativo
    )
    or exists (
      select 1
      from public.grupos g
      join public.pessoas p on p.id = g.superintendente_id
      where g.congregacao_id = congregacao
        and p.usuario_id = (select auth.uid())
        and p.ativo
    );
$$;

revoke execute on function public.pode_marcar_nao_visitar(integer) from public, anon, authenticated;

-- Para a tela: o usuário atual pode marcar "não visitar"?
create or replace function public.posso_marcar_nao_visitar()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.pode_marcar_nao_visitar(public.minha_congregacao_id()), false);
$$;

revoke execute on function public.posso_marcar_nao_visitar() from public, anon;
grant execute on function public.posso_marcar_nao_visitar() to authenticated;

-- Casas de um território (GeoJSON), agora com a divisão.
-- Mesma função da 030, mas "não visitar" só muda para quem pode_marcar_nao_visitar
-- (nao_visitar_imovel nulo mantém o valor atual).
-- Mesma função da 030, mas apagar uma casa marcada "não visitar" também só vale
-- para quem pode_marcar_nao_visitar (senão excluir e recriar burlaria a regra).
create or replace function public.excluir_imoveis(territorio uuid, imoveis uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  if not public.pode_editar_territorio(territorio) then
    raise exception 'Você não pode editar este território.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(array_length(imoveis, 1), 0) > 10000 then
    raise exception 'Casas demais de uma vez.';
  end if;
  if not public.pode_marcar_nao_visitar(public.minha_congregacao_id()) and exists (
    select 1 from public.territorio_imoveis i
    where i.territorio_id = territorio and i.id = any (imoveis) and i.nao_visitar
  ) then
    raise exception 'Casa marcada como "não visitar" só é excluída pelo superintendente de serviço, pelo servo de territórios ou por um superintendente de grupo.'
      using errcode = 'insufficient_privilege';
  end if;
  delete from public.territorio_imoveis
  where territorio_id = territorio and id = any (imoveis);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.excluir_imoveis(uuid, uuid[]) from public, anon;
grant execute on function public.excluir_imoveis(uuid, uuid[]) to authenticated;

-- Casas já cadastradas passam a ter a divisão (a tabela de divisões está vazia
-- numa instalação nova; o recálculo é barato e idempotente).
update public.territorio_imoveis i
set divisao_id = public.divisao_da_casa(i.territorio_id, i.contorno)
where exists (select 1 from public.territorio_divisoes d where d.territorio_id = i.territorio_id);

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


-- Mesma função da 031, com o tipo (a assinatura muda: a antiga sai).
drop function if exists public.salvar_imovel(uuid, uuid, jsonb, text, text, boolean);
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
        and i.marcavel
        and (divisao_trabalhada is null or i.divisao_id = divisao_trabalhada)
    ) then
      raise exception 'Uma das casas não pertence ao território ou à quadra escolhida (em prédio, marque as unidades; em condomínio, as casas).';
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

-- =====================================================================
-- 034: Dirigente de campo, visualização dos territórios e histórico
--   * "Dirigente de campo" por pessoa (dirigentes_campo_opcoes): por padrão
--     todo irmão batizado, menos quem é "idoso ou limitado"; repreendido e
--     não habilitado nunca. A tabela guarda só a exceção (sem linha = segue o
--     padrão), então mudar sexo, batismo ou situação muda o resultado sozinho.
--     Só o secretário define (definir_dirigente_campo); pessoa_apta ganha a
--     regra 'dirigente_campo', usada pelas triggers de dirigente da saída.
--     Quem deixa de ser dirigente sai das saídas desta semana em diante.
--   * Visualização dos territórios (ve_territorios_da): comissão e servo de
--     territórios (editam), dirigentes de campo e superintendentes de grupo
--     (só veem: mapa, quadras, casas e histórico). As funções de leitura
--     passam a aceitá-los; observações das casas e quadras só vão para quem
--     cuida dos territórios. Gravar continua só para quem edita.
--   * "Não visitar" pelos superintendentes de grupo (e SS e servo de
--     territórios) sem editar a casa: definir_nao_visitar.
--   * Histórico (historico_territorio): quem vê só recebe o que foi concluído,
--     com a data e a unidade, sem nome; quem edita recebe o registro completo
--     (dirigente, saída, motivo, contagens). O filtro é feito no banco.
--   Decisões em docs/territorios.md.
-- =====================================================================

-- Exceção do dirigente de campo ----------------------------------------------------
create table if not exists public.dirigentes_campo_opcoes (
  pessoa_id uuid primary key references public.pessoas (id) on delete cascade,
  ativo     boolean not null
);

alter table public.dirigentes_campo_opcoes enable row level security;
revoke all on public.dirigentes_campo_opcoes from anon, authenticated;

-- Quem pode cada designação: nova regra 'dirigente_campo' (a 027 mais um caso).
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
        when 'dirigente_campo' then
          (p.sexo = 'masculino' or p.designacao <> 'publicador')
          and (p.data_batismo is not null or p.designacao <> 'publicador'
               or p.pioneiro_regular or p.pioneiro_especial or p.missionario_campo)
          and coalesce(
                (select o.ativo from public.dirigentes_campo_opcoes o where o.pessoa_id = p.id),
                not exists (
                  select 1 from public.situacoes_partes s
                  where s.pessoa_id = p.id and s.situacao = 'limitado'
                ))
        when 'servo_anciao' then p.designacao in ('servo_ministerial', 'anciao')
        when 'anciao' then p.designacao = 'anciao'
        else false
      end
  );
$$;

revoke execute on function public.pessoa_apta(integer, uuid, text) from public, anon, authenticated;

-- A pessoa é dirigente de campo (já com o padrão e as exceções)?
create or replace function public.dirigente_campo_efetivo(alvo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select public.pessoa_apta(p.congregacao_id, p.id, 'dirigente_campo') from public.pessoas p where p.id = alvo),
    false);
$$;

revoke execute on function public.dirigente_campo_efetivo(uuid) from public, anon, authenticated;

-- Tira a pessoa das saídas desta semana em diante (dirigente da semana e fixo).
create or replace function public.limpar_dirigencias_campo(alvo uuid, congregacao integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.designacoes_campo
  set dirigente_id = null
  where congregacao_id = congregacao and dirigente_id = alvo and semana >= public.segunda_br();
  update public.saidas_campo
  set dirigente_fixo_id = null
  where congregacao_id = congregacao and dirigente_fixo_id = alvo;
$$;

revoke execute on function public.limpar_dirigencias_campo(uuid, integer) from public, anon, authenticated;

-- Para a ficha: valor atual, se o secretário pode mudar e o porquê de não poder.
create or replace function public.situacao_dirigente_campo(alvo uuid)
returns table (efetivo boolean, editavel boolean, motivo text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.pessoas%rowtype;
  base boolean;
begin
  select * into p from public.pessoas x where x.id = alvo;
  if not found or not public.secretario_da(p.congregacao_id) then
    raise exception 'Apenas o secretário vê esta configuração.' using errcode = 'insufficient_privilege';
  end if;
  base := public.pessoa_apta(p.congregacao_id, p.id, 'homem_batizado');
  return query select
    public.dirigente_campo_efetivo(alvo),
    base,
    case
      when base then null
      when not p.ativo then 'Cadastro desativado.'
      when exists (
        select 1 from public.situacoes_partes s
        where s.pessoa_id = p.id and s.situacao in ('nao_habilitado', 'repreendido')
      ) then 'Pela situação para partes (não habilitado ou repreendido).'
      else 'Só irmãos batizados.'
    end;
end;
$$;

revoke execute on function public.situacao_dirigente_campo(uuid) from public, anon;
grant execute on function public.situacao_dirigente_campo(uuid) to authenticated;

-- Liga ou desliga o dirigente de campo. Só o secretário. O padrão não grava linha.
create or replace function public.definir_dirigente_campo(alvo uuid, novo boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.pessoas%rowtype;
  padrao boolean;
begin
  select * into p from public.pessoas x where x.id = alvo;
  if not found or not public.secretario_da(p.congregacao_id) then
    raise exception 'Apenas o secretário define o dirigente de campo.' using errcode = 'insufficient_privilege';
  end if;
  if novo is null then
    raise exception 'Valor inválido.';
  end if;
  if novo and not public.pessoa_apta(p.congregacao_id, p.id, 'homem_batizado') then
    raise exception 'Esta pessoa não pode ser dirigente de campo (precisa ser irmão batizado, habilitado para partes).';
  end if;

  padrao := not exists (
    select 1 from public.situacoes_partes s where s.pessoa_id = p.id and s.situacao = 'limitado'
  );
  if novo = padrao then
    delete from public.dirigentes_campo_opcoes where pessoa_id = alvo;
  else
    insert into public.dirigentes_campo_opcoes (pessoa_id, ativo) values (alvo, novo)
    on conflict (pessoa_id) do update set ativo = excluded.ativo;
  end if;

  if not public.dirigente_campo_efetivo(alvo) then
    perform public.limpar_dirigencias_campo(alvo, p.congregacao_id);
  end if;
end;
$$;

revoke execute on function public.definir_dirigente_campo(uuid, boolean) from public, anon;
grant execute on function public.definir_dirigente_campo(uuid, boolean) to authenticated;

-- A 027 mais a limpeza: "limitado" pode tirar a pessoa de dirigente de campo.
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
        and semana >= public.segunda_br();
      update public.partes_reuniao set designado_id = null
      where congregacao_id = congregacao and designado_id = alvo
        and semana >= public.segunda_br();
      update public.partes_reuniao set ajudante_id = null
      where congregacao_id = congregacao and ajudante_id = alvo
        and semana >= public.segunda_br();
    end if;
  else
    raise exception 'Situação inválida.';
  end if;

  -- Deixou de ser dirigente de campo (não habilitado, repreendido ou limitado
  -- sem exceção): sai das saídas desta semana em diante.
  if not public.dirigente_campo_efetivo(alvo) then
    perform public.limpar_dirigencias_campo(alvo, congregacao);
  end if;
end;
$$;

revoke execute on function public.definir_situacao_partes(uuid, text) from public, anon;
grant execute on function public.definir_situacao_partes(uuid, text) to authenticated;

-- Dirigentes das saídas: agora "dirigente de campo" (a 025 com a nova regra).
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
  if new.local <> 'alternado' then
    new.alternancia_inicio := null;
    new.alternancia_local := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_saida_campo() from public, anon, authenticated;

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
  -- Só valida quando o dirigente muda: salvar a semana inteira (upsert) não pode
  -- travar por alguém que deixou de ser dirigente depois de designado.
  if new.dirigente_id is not null
     and (
       (tg_op = 'INSERT' and not exists (
          select 1 from public.designacoes_campo d where d.saida_id = new.saida_id and d.semana = new.semana))
       or (tg_op = 'UPDATE'
           and (new.dirigente_id, new.congregacao_id, new.saida_id)
               is distinct from (old.dirigente_id, old.congregacao_id, old.saida_id))
     )
     and not public.pessoa_apta(new.congregacao_id, new.dirigente_id, 'dirigente_campo') then
    raise exception 'O dirigente precisa ser um irmão batizado habilitado como dirigente de campo.';
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_designacao_campo() from public, anon, authenticated;

-- Limpeza única: quem hoje é dirigente designado mas não é mais dirigente de
-- campo (ex.: idoso ou limitado) sai das saídas desta semana em diante; do
-- contrário a semana inteira deixaria de salvar.
update public.designacoes_campo d
set dirigente_id = null
where d.dirigente_id is not null and d.semana >= public.segunda_br()
  and not public.dirigente_campo_efetivo(d.dirigente_id);

update public.saidas_campo s
set dirigente_fixo_id = null
where s.dirigente_fixo_id is not null
  and not public.dirigente_campo_efetivo(s.dirigente_fixo_id);

-- Pessoas para as designações: a 027 mais dirigente_campo (só para quem edita).
drop function if exists public.pessoas_designaveis();
create function public.pessoas_designaveis()
returns table (
  id uuid, nome text, homem boolean, batizado boolean, designacao text, ativo boolean,
  sexo text, familia_id bigint, pode_partes boolean, limitado boolean, dirigente_campo boolean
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
         case when e.pode then coalesce(s.situacao = 'limitado', false) end,
         case when e.pode then public.dirigente_campo_efetivo(p.id) end
  from public.pessoas p
  cross join editor e
  left join public.familias_membros fm on fm.pessoa_id = p.id
  left join public.situacoes_partes s on s.pessoa_id = p.id
  where p.congregacao_id = (select public.minha_congregacao_id())
  order by p.nome;
$$;

revoke execute on function public.pessoas_designaveis() from public, anon;
grant execute on function public.pessoas_designaveis() to authenticated;

-- Visualização dos territórios -----------------------------------------------------

-- O usuário atual é superintendente de algum grupo desta congregação?
create or replace function public.sou_sg_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.grupos g
    join public.pessoas p on p.id = g.superintendente_id
    where g.congregacao_id = congregacao
      and p.usuario_id = (select auth.uid())
      and p.ativo
  );
$$;

revoke execute on function public.sou_sg_da(integer) from public, anon, authenticated;

-- Vê os territórios: quem cuida deles (edita), dirigentes de campo e SGs (só veem).
create or replace function public.ve_territorios_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.cuida_territorios_da(congregacao)
    or (
      congregacao = public.minha_congregacao_id()
      and (
        public.sou_sg_da(congregacao)
        or public.dirigente_campo_efetivo(public.minha_pessoa_id())
      )
    );
$$;

revoke execute on function public.ve_territorios_da(integer) from public, anon, authenticated;

-- O território é desta congregação e o usuário pode vê-lo?
create or replace function public.pode_ver_territorio(territorio uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.territorios t
    where t.id = territorio
      and t.congregacao_id = public.minha_congregacao_id()
      and public.ve_territorios_da(t.congregacao_id)
  );
$$;

revoke execute on function public.pode_ver_territorio(uuid) from public, anon, authenticated;

-- Para a tela (menu e página): o usuário atual vê os territórios?
create or replace function public.posso_ver_territorios()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.ve_territorios_da(public.minha_congregacao_id()), false);
$$;

revoke execute on function public.posso_ver_territorios() from public, anon;
grant execute on function public.posso_ver_territorios() to authenticated;

-- Territórios no mapa (a 028; quem só vê não recebe as observações).
create or replace function public.territorios_mapa()
returns table (
  id uuid,
  numero text,
  nome text,
  tipo text,
  observacoes text,
  limite jsonb,
  area_m2 double precision,
  atualizado_em timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
begin
  if congregacao is null or not public.ve_territorios_da(congregacao) then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;

  return query
  select t.id, t.numero, t.nome, t.tipo,
         case when public.cuida_territorios_da(congregacao) then t.observacoes end,
         extensions.st_asgeojson(t.limite, 7)::jsonb,
         extensions.st_area(t.limite::extensions.geography),
         t.atualizado_em
  from public.territorios t
  where t.congregacao_id = congregacao
  order by length(t.numero), t.numero;
end;
$$;

revoke execute on function public.territorios_mapa() from public, anon;
grant execute on function public.territorios_mapa() to authenticated;

-- Casas (a 032; leitura para quem vê, observações só para quem cuida).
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

-- Quadras e partes (a 031; leitura para quem vê, observações só para quem cuida).
create or replace function public.divisoes_do_territorio(territorio uuid)
returns table (
  id uuid,
  nome text,
  ordem integer,
  contorno jsonb,
  observacoes text,
  casas integer,
  area_m2 double precision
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
  select d.id, d.nome, d.ordem, extensions.st_asgeojson(d.contorno, 7)::jsonb,
         case when public.cuida_territorios_da(public.minha_congregacao_id()) then d.observacoes end,
         (select count(*)::integer from public.territorio_imoveis i where i.divisao_id = d.id and i.tipo not in ('unidade', 'condominio')),
         extensions.st_area(d.contorno::extensions.geography)
  from public.territorio_divisoes d
  where d.territorio_id = territorio
  order by d.ordem, d.id;
end;
$$;

revoke execute on function public.divisoes_do_territorio(uuid) from public, anon;
grant execute on function public.divisoes_do_territorio(uuid) to authenticated;

-- Contagem de casas por território (a 030, para quem vê).
create or replace function public.contagem_imoveis()
returns table (territorio_id uuid, casas integer, nao_visitar integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
begin
  if congregacao is null or not public.ve_territorios_da(congregacao) then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select i.territorio_id, count(*)::integer, count(*) filter (where i.nao_visitar)::integer
  from public.territorio_imoveis i
  join public.territorios t on t.id = i.territorio_id
  where t.congregacao_id = congregacao and i.tipo not in ('unidade', 'condominio')
  group by i.territorio_id;
end;
$$;

revoke execute on function public.contagem_imoveis() from public, anon;
grant execute on function public.contagem_imoveis() to authenticated;

-- "Não visitar" sem editar a casa: superintendente de serviço, servo de
-- territórios e superintendentes de grupo.
create or replace function public.definir_nao_visitar(imovel uuid, valor boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
begin
  if congregacao is null or valor is null or not public.pode_marcar_nao_visitar(congregacao) then
    raise exception 'Só o superintendente de serviço, o servo de territórios e os superintendentes de grupo marcam "não visitar".'
      using errcode = 'insufficient_privilege';
  end if;
  update public.territorio_imoveis i
  set nao_visitar = valor, atualizado_em = now(), atualizado_por = auth.uid()
  from public.territorios t
  where i.id = imovel and t.id = i.territorio_id and t.congregacao_id = congregacao;
  if not found then
    raise exception 'Casa não encontrada.';
  end if;
end;
$$;

revoke execute on function public.definir_nao_visitar(uuid, boolean) from public, anon;
grant execute on function public.definir_nao_visitar(uuid, boolean) to authenticated;

-- Histórico do território. Quem só vê recebe os trabalhos concluídos (data e
-- unidade); os demais campos vêm nulos. Quem cuida dos territórios recebe tudo.
create or replace function public.historico_territorio(territorio uuid)
returns table (
  data date,
  unidade text,
  concluida boolean,
  diferente boolean,
  dirigente text,
  motivo text,
  feitas integer,
  nao_encontradas integer,
  saida_dia smallint,
  saida_horario time
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  completo boolean;
begin
  if not public.pode_ver_territorio(territorio) then
    raise exception 'Você não tem acesso a este território.' using errcode = 'insufficient_privilege';
  end if;
  completo := public.cuida_territorios_da(public.minha_congregacao_id());

  return query
  select w.semana + (coalesce(s.dia_semana, 1) - 1),
         case when w.territorio_inteiro then 'Território inteiro' else coalesce(v.nome, '(quadra excluída)') end,
         w.concluida,
         case when completo then w.diferente end,
         case when completo then p.nome end,
         case when completo then w.motivo end,
         case when completo then (select count(*)::integer from public.territorio_trabalho_casas k
                                  where k.trabalho_id = w.id and k.estado = 'feito') end,
         case when completo then (select count(*)::integer from public.territorio_trabalho_casas k
                                  where k.trabalho_id = w.id and k.estado = 'nao_encontrado') end,
         case when completo then s.dia_semana end,
         case when completo then s.horario end
  from public.territorio_trabalhos w
  left join public.saidas_campo s on s.id = w.saida_id
  left join public.territorio_divisoes v on v.id = w.divisao_id
  left join public.pessoas p on p.id = w.dirigente_id
  where w.territorio_id = territorio
    and (completo or w.concluida)
  order by w.semana desc, w.criado_em desc
  limit 300;
end;
$$;

revoke execute on function public.historico_territorio(uuid) from public, anon;
grant execute on function public.historico_territorio(uuid) to authenticated;

-- =====================================================================
-- 035: Semana especial com horário personalizado
--   * A reunião especial deixa de cancelar as reuniões: a semana segue como
--     uma semana normal (partes, apoio), com o rótulo "Semana Especial" para
--     todos e, se quiserem, o horário da reunião do meio e/ou do fim de semana
--     (semanas_reuniao.horario_meio / horario_fim). Assembleia e congresso
--     continuam cancelando as reuniões.
--   * salvar_reuniao e definir_evento_semana: as da 025 com essas mudanças
--     (a segunda limpa os horários quando a semana deixa de ser especial).
--   * definir_horario_semana: quem edita aquela reunião define o horário
--     (nulo limpa); só na semana de reunião especial.
--   Decisões em docs/designacoes.md.
-- =====================================================================

alter table public.semanas_reuniao
  add column if not exists horario_meio time,
  add column if not exists horario_fim time;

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
  if ev in ('assembleia', 'congresso') then
    raise exception 'Nesta semana não há reunião (assembleia ou congresso).';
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
    set evento = excluded.evento, superintendente_nome = excluded.superintendente_nome, atualizado_em = now(),
        -- O horário personalizado só vale na semana de reunião especial.
        horario_meio = case when excluded.evento = 'reuniao_especial' then semanas_reuniao.horario_meio end,
        horario_fim = case when excluded.evento = 'reuniao_especial' then semanas_reuniao.horario_fim end;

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

create or replace function public.definir_horario_semana(
  congregacao integer, semana_reuniao date, tipo_reuniao text, horario_novo time
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev text;
begin
  if tipo_reuniao not in ('meio_semana', 'fim_semana') then
    raise exception 'Reunião inválida.';
  end if;
  if not public.pode_editar_designacoes(congregacao, tipo_reuniao) then
    raise exception 'Você não edita estas designações.' using errcode = 'insufficient_privilege';
  end if;
  if semana_reuniao is null or extract(isodow from semana_reuniao) <> 1 then
    raise exception 'Semana inválida.';
  end if;

  select s.evento into ev from public.semanas_reuniao s
  where s.congregacao_id = congregacao and s.semana = semana_reuniao;
  if ev is distinct from 'reuniao_especial' then
    raise exception 'O horário personalizado vale só na semana de reunião especial.';
  end if;

  update public.semanas_reuniao s
  set horario_meio = case when tipo_reuniao = 'meio_semana' then horario_novo else s.horario_meio end,
      horario_fim = case when tipo_reuniao = 'fim_semana' then horario_novo else s.horario_fim end,
      atualizado_em = now()
  where s.congregacao_id = congregacao and s.semana = semana_reuniao;
end;
$$;

revoke execute on function public.definir_horario_semana(integer, date, text, time) from public, anon;
grant execute on function public.definir_horario_semana(integer, date, text, time) to authenticated;

-- =============================================================================
-- 036: Área Lembretes — eventos da congregação, silêncio e avisos de designações
--
--  1. eventos_congregacao: eventos que o secretário cadastra (tipo, data, hora)
--     e que toda a congregação vê; cada pessoa escolhe como ser avisada.
--  2. notificacoes_preferencias: escolhas de eventos e de designações, e o
--     silêncio (horário de não perturbar e pausa até uma data).
--  3. notificacoes_enviadas: a própria pessoa passa a ler as suas linhas
--     (aba Histórico). Continua sem escrita.
-- =============================================================================

-- 1. Eventos ------------------------------------------------------------------
create table if not exists public.eventos_congregacao (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  tipo           text not null
                 constraint eventos_congregacao_tipo_check
                 check (tipo in ('reuniao_especial', 'assembleia', 'congresso', 'visita_superintendente',
                                 'memorial', 'saida_especial', 'mutirao', 'outro')),
  -- Nome do evento; obrigatório só no tipo "outro".
  titulo         text constraint eventos_congregacao_titulo_check check (char_length(btrim(titulo)) between 1 and 120),
  data           date not null,
  hora           time not null,
  observacao     text constraint eventos_congregacao_observacao_check check (char_length(observacao) <= 300),
  criado_por     uuid references public.pessoas (id) on delete set null,
  criado_em      timestamptz not null default now(),
  constraint eventos_congregacao_outro_check check (tipo <> 'outro' or titulo is not null)
);

create index if not exists eventos_congregacao_data_idx on public.eventos_congregacao (congregacao_id, data);

alter table public.eventos_congregacao enable row level security;

-- Todos da congregação veem; só o secretário escreve.
drop policy if exists "eventos_congregacao_select" on public.eventos_congregacao;
create policy "eventos_congregacao_select" on public.eventos_congregacao
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "eventos_congregacao_insert" on public.eventos_congregacao;
create policy "eventos_congregacao_insert" on public.eventos_congregacao
  for insert to authenticated
  with check (
    public.secretario_da(congregacao_id)
    and (criado_por is null or criado_por = (select public.minha_pessoa_id()))
  );

drop policy if exists "eventos_congregacao_update" on public.eventos_congregacao;
create policy "eventos_congregacao_update" on public.eventos_congregacao
  for update to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

drop policy if exists "eventos_congregacao_delete" on public.eventos_congregacao;
create policy "eventos_congregacao_delete" on public.eventos_congregacao
  for delete to authenticated
  using (public.secretario_da(congregacao_id));

-- 2. Preferências -------------------------------------------------------------
alter table public.notificacoes_preferencias
  -- Avisos de eventos: quantos dias antes (0 = no dia) e a que horas.
  add column if not exists eventos_ativo boolean not null default true,
  add column if not exists eventos_dias_antes smallint not null default 1,
  add column if not exists hora_eventos smallint not null default 18,
  -- Resumo semanal das designações: 0 = domingo (semana seguinte), 1 = segunda (semana atual).
  add column if not exists designacoes_ativo boolean not null default true,
  add column if not exists designacoes_dia smallint not null default 0,
  add column if not exists hora_designacoes smallint not null default 18,
  -- Silêncio: nenhum aviso sai entre as horas (hora cheia, Brasília) nem até a data da pausa (inclusive).
  add column if not exists silencio_ativo boolean not null default false,
  add column if not exists silencio_inicio smallint not null default 22,
  add column if not exists silencio_fim smallint not null default 7,
  add column if not exists pausa_ate date;

alter table public.notificacoes_preferencias
  drop constraint if exists notificacoes_preferencias_eventos_dias_check,
  drop constraint if exists notificacoes_preferencias_hora_eventos_check,
  drop constraint if exists notificacoes_preferencias_designacoes_dia_check,
  drop constraint if exists notificacoes_preferencias_hora_designacoes_check,
  drop constraint if exists notificacoes_preferencias_silencio_horas_check;

alter table public.notificacoes_preferencias
  add constraint notificacoes_preferencias_eventos_dias_check check (eventos_dias_antes in (0, 1, 2, 7)),
  add constraint notificacoes_preferencias_hora_eventos_check check (hora_eventos between 7 and 22),
  add constraint notificacoes_preferencias_designacoes_dia_check check (designacoes_dia in (0, 1)),
  add constraint notificacoes_preferencias_hora_designacoes_check check (hora_designacoes between 7 and 22),
  add constraint notificacoes_preferencias_silencio_horas_check
    check (silencio_inicio between 0 and 23 and silencio_fim between 0 and 23);

-- 3. Histórico próprio --------------------------------------------------------
drop policy if exists "notificacoes_enviadas_proprias" on public.notificacoes_enviadas;
create policy "notificacoes_enviadas_proprias" on public.notificacoes_enviadas
  for select to authenticated
  using (pessoa_id = (select public.minha_pessoa_id()));

-- =============================================================================
-- 037: Avisos de designações (mudança, véspera, semana sem montar)
-- =============================================================================

-- 1. Foto das designações avisadas -------------------------------------------
create table if not exists public.designacoes_avisadas (
  pessoa_id     uuid not null references public.pessoas (id) on delete cascade,
  -- Segunda-feira da semana.
  semana        date not null,
  itens         text[] not null default '{}',
  atualizado_em timestamptz not null default now(),
  primary key (pessoa_id, semana),
  constraint designacoes_avisadas_segunda_check check (extract(isodow from semana) = 1),
  constraint designacoes_avisadas_itens_check check (cardinality(itens) <= 50)
);

alter table public.designacoes_avisadas enable row level security;
revoke all on public.designacoes_avisadas from anon, authenticated;
-- Sem policies: nem leitura nem escrita pela API pública; só a chave secreta.

-- 2. Preferências -------------------------------------------------------------
alter table public.notificacoes_preferencias
  add column if not exists vespera_ativo boolean not null default true,
  add column if not exists hora_vespera smallint not null default 18,
  add column if not exists editor_ativo boolean not null default true,
  add column if not exists hora_editor smallint not null default 18;

alter table public.notificacoes_preferencias
  drop constraint if exists notificacoes_preferencias_hora_vespera_check,
  drop constraint if exists notificacoes_preferencias_hora_editor_check;

alter table public.notificacoes_preferencias
  add constraint notificacoes_preferencias_hora_vespera_check check (hora_vespera between 7 and 22),
  add constraint notificacoes_preferencias_hora_editor_check check (hora_editor between 7 and 22);

-- =====================================================================
-- 038: Capitães de território (a territorio_para_campo daqui substitui a da 033)
-- =====================================================================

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
        where i.id = x.id and i.territorio_id = des.territorio_id and not i.nao_visitar and i.marcavel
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
              then (select count(*)::integer from public.territorio_imoveis i where i.divisao_id = s.divisao_id and not i.nao_visitar and i.marcavel)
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
              then (select count(*)::integer from public.territorio_imoveis i where i.divisao_id = s.divisao_id and not i.nao_visitar and i.marcavel)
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
    if not exists (select 1 from public.territorio_imoveis i where i.id = (item ->> 'imovel')::uuid and i.marcavel) then
      raise exception 'Em prédio, marque as unidades; em condomínio, as casas.';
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

revoke execute on function public.territorio_para_campo(uuid, bigint, date) from public, anon;
grant execute on function public.territorio_para_campo(uuid, bigint, date) to authenticated;

-- =====================================================================
-- 039: Pedidos de publicações, arquivo e Contato de Manutenção (redefine lembrete_dia_valido, papel_lembrete, validar_lembrete_funcao, responder_lembrete e designar_servo)
-- =====================================================================

-- 1. Lembretes das funções ------------------------------------------------------
alter table public.lembretes_funcao drop constraint if exists lembretes_funcao_tipo_check;
alter table public.lembretes_funcao add constraint lembretes_funcao_tipo_check
  check (tipo in ('deposito', 'fechamento', 'auditoria', 'inventario', 'pedido_mensal', 'pedido_anual', 'arquivo'));

alter table public.lembretes_ciclos drop constraint if exists lembretes_ciclos_tipo_check;
alter table public.lembretes_ciclos add constraint lembretes_ciclos_tipo_check
  check (tipo in ('deposito', 'fechamento', 'auditoria', 'inventario', 'pedido_mensal', 'pedido_anual', 'arquivo'));

-- Mês dos lembretes anuais (pedido anual; o arquivo é sempre janeiro).
alter table public.lembretes_funcao add column if not exists mes smallint;
alter table public.lembretes_funcao drop constraint if exists lembretes_funcao_mes_check;
alter table public.lembretes_funcao add constraint lembretes_funcao_mes_check
  check (mes is null or mes between 1 and 12);

create or replace function public.lembrete_dia_valido(tipo_lembrete text, valor integer, principal boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case tipo_lembrete
    when 'deposito' then valor between 0 and 6
    when 'fechamento' then valor between -5 and 10 and valor <> 0
    when 'inventario' then valor between -5 and 10 and valor <> 0
    when 'auditoria' then case when principal then valor = 5 else valor between 1 and 15 end
    -- Pedidos e arquivo: dias do próprio mês.
    when 'pedido_mensal' then valor between 1 and 28
    when 'pedido_anual' then valor between 1 and 28
    when 'arquivo' then valor between 1 and 28
    else false
  end;
$$;

create or replace function public.papel_lembrete(alvo uuid, tipo_lembrete text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  funcoes_app text[];
  servos text[];
begin
  select p.funcoes,
         coalesce((select array_agg(s.funcao) from public.servos_designados s
                   where s.pessoa_id = p.id and s.congregacao_id = p.congregacao_id), '{}')
  into funcoes_app, servos
  from public.pessoas p where p.id = alvo and p.ativo;

  if funcoes_app is null then
    return null;
  end if;
  if tipo_lembrete = 'deposito' then
    return case when 'servo_contas' = any (servos) then 'completo' end;
  elsif tipo_lembrete = 'fechamento' then
    return case
      when servos && array['servo_contas', 'admin_conta_bancaria'] or 'secretario' = any (funcoes_app) then 'completo'
      when 'coordenador' = any (funcoes_app) then 'simples'
    end;
  elsif tipo_lembrete = 'auditoria' then
    return case
      when 'servo_contas' = any (servos) or funcoes_app && array['secretario', 'coordenador'] then 'completo'
    end;
  elsif tipo_lembrete = 'inventario' then
    return case when 'servo_publicacoes' = any (servos) then 'completo' end;
  elsif tipo_lembrete in ('pedido_mensal', 'pedido_anual') then
    return case
      when 'servo_publicacoes' = any (servos) or 'superintendente_servico' = any (funcoes_app) then 'completo'
    end;
  elsif tipo_lembrete = 'arquivo' then
    return case when 'secretario' = any (funcoes_app) then 'completo' end;
  end if;
  return null;
end;
$$;

revoke execute on function public.papel_lembrete(uuid, text) from public, anon, authenticated;

create or replace function public.validar_lembrete_funcao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  papel text;
  x jsonb;
begin
  if tg_op = 'INSERT' then
    select p.congregacao_id into new.congregacao_id from public.pessoas p where p.id = new.pessoa_id;
    new.ativado_em := now();
  else
    new.pessoa_id := old.pessoa_id;
    new.tipo := old.tipo;
    new.congregacao_id := old.congregacao_id;
    new.ativado_em := case
      when new.ativo and (not old.ativo or new.dia <> old.dia or new.hora <> old.hora or new.extras <> old.extras
                          or new.mes is distinct from old.mes)
        then now()
      else old.ativado_em
    end;
  end if;
  new.atualizado_em := now();

  -- Mês: só os anuais têm; o arquivo é sempre janeiro.
  if new.tipo = 'arquivo' then
    new.mes := 1;
  elsif new.tipo = 'pedido_anual' then
    if new.mes is null then
      raise exception 'Escolha o mês do pedido anual.' using errcode = 'check_violation';
    end if;
  else
    new.mes := null;
  end if;

  if not public.lembrete_dia_valido(new.tipo, new.dia, true) then
    raise exception 'Dia inválido para este lembrete.' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(new.extras) is distinct from 'array' or jsonb_array_length(new.extras) > 10 then
    raise exception 'Escolha até 10 repetições.' using errcode = 'check_violation';
  end if;
  -- Cada repetição: exatamente {"dia": inteiro válido, "hora": 7 a 22}. Em
  -- passos (e com coalesce), para nenhum NULL deixar passar e o cast só rodar
  -- depois de conferido o tipo.
  for x in select * from jsonb_array_elements(new.extras) loop
    if jsonb_typeof(x) is distinct from 'object' then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
    if (select count(*) from jsonb_object_keys(x)) <> 2
      or jsonb_typeof(x -> 'dia') is distinct from 'number'
      or jsonb_typeof(x -> 'hora') is distinct from 'number' then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
    if (x ->> 'dia')::numeric <> trunc((x ->> 'dia')::numeric)
      or (x ->> 'hora')::numeric <> trunc((x ->> 'hora')::numeric)
      or abs((x ->> 'dia')::numeric) > 100 or abs((x ->> 'hora')::numeric) > 100 then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
    if not coalesce(public.lembrete_dia_valido(new.tipo, (x ->> 'dia')::integer, false), false)
      or (x ->> 'hora')::integer not between 7 and 22 then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
  end loop;

  papel := public.papel_lembrete(new.pessoa_id, new.tipo);
  if papel is null then
    raise exception 'Este lembrete não faz parte da sua função.' using errcode = 'insufficient_privilege';
  end if;
  if papel = 'simples' and (jsonb_array_length(new.extras) > 0 or new.insistir) then
    raise exception 'Para o coordenador, o lembrete do fechamento é um aviso só, sem repetições.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_lembrete_funcao() from public, anon, authenticated;

-- Os lembretes anuais têm ciclo de até 12 meses: a resposta aceita ciclos mais antigos.
create or replace function public.responder_lembrete(tipo_lembrete text, ciclo text, resposta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := public.minha_pessoa_id();
begin
  if eu is null then
    raise exception 'Seu cadastro não está ativo.' using errcode = 'insufficient_privilege';
  end if;
  -- Depósito: data; os outros: mês. Só ciclos recentes (o envio lê os dos
  -- últimos meses: 8 nos mensais e trimestrais, 14 nos anuais).
  if tipo_lembrete is null
    or tipo_lembrete not in ('deposito', 'fechamento', 'auditoria', 'inventario', 'pedido_mensal', 'pedido_anual', 'arquivo')
    or resposta is null or resposta not in ('feito', 'adiar')
    or ciclo is null
    or (tipo_lembrete = 'deposito' and ciclo !~ '^\d{4}-\d{2}-\d{2}$')
    or (tipo_lembrete <> 'deposito' and ciclo !~ '^\d{4}-(0[1-9]|1[0-2])$')
    or (tipo_lembrete = 'arquivo' and ciclo not like '%-01')
    or left(ciclo, 7) not between
         to_char(now() - (case when tipo_lembrete in ('pedido_anual', 'arquivo') then interval '14 months' else interval '8 months' end), 'YYYY-MM')
         and to_char(now() + interval '1 month', 'YYYY-MM') then
    raise exception 'Resposta inválida.';
  end if;
  if public.papel_lembrete(eu, tipo_lembrete) is null then
    raise exception 'Este lembrete não faz parte da sua função.' using errcode = 'insufficient_privilege';
  end if;

  insert into public.lembretes_ciclos (pessoa_id, tipo, referencia, concluido_em, adiado_em)
  values (eu, tipo_lembrete, ciclo,
          case when resposta = 'feito' then now() end,
          case when resposta = 'adiar' then now() end)
  on conflict (pessoa_id, tipo, referencia) do update
  set concluido_em = case when resposta = 'feito' then now() else public.lembretes_ciclos.concluido_em end,
      adiado_em = case when resposta = 'adiar' then now() else public.lembretes_ciclos.adiado_em end;
end;
$$;

revoke execute on function public.responder_lembrete(text, text, text) from public, anon;
grant execute on function public.responder_lembrete(text, text, text) to authenticated;

-- 2. Contato de Manutenção --------------------------------------------------------
alter table public.servos_designados drop constraint if exists servos_designados_funcao_check;
alter table public.servos_designados add constraint servos_designados_funcao_check
  check (funcao in ('servo_contas', 'servo_publicacoes', 'admin_conta_bancaria', 'servo_territorios',
                    'contato_manutencao'));

alter table public.historico_funcoes drop constraint if exists historico_funcoes_funcao_check;
alter table public.historico_funcoes add constraint historico_funcoes_funcao_check
  check (funcao in ('secretario', 'coordenador', 'superintendente_servico', 'superintendente_grupo',
                    'servo_contas', 'servo_publicacoes', 'admin_conta_bancaria', 'editor_designacoes',
                    'servo_territorios', 'contato_manutencao'));

create or replace function public.designar_servo(congregacao integer, funcao_servo text, alvo uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if funcao_servo = 'servo_contas' then
    if not public.secretario_da(congregacao) then
      raise exception 'Apenas o secretário designa o servo de contas.' using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'servo_publicacoes' then
    if not public.superintendente_servico_da(congregacao) then
      raise exception 'Apenas o superintendente de serviço designa o servo de publicações.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'servo_territorios' then
    if not public.superintendente_servico_da(congregacao) then
      raise exception 'Apenas o superintendente de serviço designa o servo de territórios.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'admin_conta_bancaria' then
    if not public.coordenador_da(congregacao) then
      raise exception 'Apenas o coordenador designa o administrador da conta bancária.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'contato_manutencao' then
    if not public.coordenador_da(congregacao) then
      raise exception 'Apenas o coordenador designa o contato de manutenção.'
        using errcode = 'insufficient_privilege';
    end if;
  else
    raise exception 'Função inválida.';
  end if;

  if alvo is null then
    delete from public.servos_designados where congregacao_id = congregacao and funcao = funcao_servo;
    return;
  end if;

  if not exists (
    select 1 from public.pessoas
    where id = alvo
      and congregacao_id = congregacao
      and ativo
      and designacao in ('anciao', 'servo_ministerial')
  ) then
    raise exception 'Escolha um ancião ou servo ministerial ativo da congregação.';
  end if;

  insert into public.servos_designados (congregacao_id, funcao, pessoa_id)
  values (congregacao, funcao_servo, alvo)
  on conflict (congregacao_id, funcao)
  do update set pessoa_id = excluded.pessoa_id, designado_em = now()
  where public.servos_designados.pessoa_id <> excluded.pessoa_id;
end;
$$;

revoke execute on function public.designar_servo(integer, text, uuid) from public, anon;
grant execute on function public.designar_servo(integer, text, uuid) to authenticated;

-- O usuário atual é o Contato de Manutenção desta congregação?
create or replace function public.contato_manutencao_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.servos_designados s
    join public.pessoas p on p.id = s.pessoa_id
    where s.congregacao_id = congregacao
      and s.funcao = 'contato_manutencao'
      and p.usuario_id = (select auth.uid())
      and p.ativo
  );
$$;

revoke execute on function public.contato_manutencao_da(integer) from public, anon;
grant execute on function public.contato_manutencao_da(integer) to authenticated;

-- 3. Lembretes de manutenção --------------------------------------------------------
create table if not exists public.manutencao_lembretes (
  id             uuid primary key default gen_random_uuid(),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  -- 'congresso': gerado a partir de um congresso (eventos_congregacao);
  -- 'personalizado': criado pelo contato.
  origem         text not null default 'personalizado'
                 constraint manutencao_lembretes_origem_check check (origem in ('congresso', 'personalizado')),
  evento_id      bigint references public.eventos_congregacao (id) on delete cascade,
  fase           text constraint manutencao_lembretes_fase_check check (fase in ('pos_congresso', 'seis_meses')),
  -- Objeto/alvo (ex.: "Ar-condicionado do Salão") e o serviço a fazer.
  objeto         text not null constraint manutencao_lembretes_objeto_check check (char_length(btrim(objeto)) between 1 and 120),
  servico        text not null constraint manutencao_lembretes_servico_check check (char_length(btrim(servico)) between 1 and 200),
  vencimento     date not null,
  lembrar_em     date not null,
  concluido_em   timestamptz,
  criado_por     uuid references public.pessoas (id) on delete set null,
  criado_em      timestamptz not null default now(),
  constraint manutencao_lembretes_datas_check check (lembrar_em <= vencimento),
  constraint manutencao_lembretes_origem_evento_check
    check ((origem = 'congresso') = (evento_id is not null and fase is not null)),
  constraint manutencao_lembretes_evento_fase_unico unique (evento_id, fase)
);

create index if not exists manutencao_lembretes_congregacao_idx
  on public.manutencao_lembretes (congregacao_id, vencimento);

alter table public.manutencao_lembretes enable row level security;

-- Só o contato da congregação lê e mexe; os gerados por congresso não se criam
-- nem se apagam à mão (apagar o congresso os remove).
drop policy if exists "manutencao_lembretes_select" on public.manutencao_lembretes;
create policy "manutencao_lembretes_select" on public.manutencao_lembretes
  for select to authenticated
  using (public.contato_manutencao_da(congregacao_id));

drop policy if exists "manutencao_lembretes_insert" on public.manutencao_lembretes;
create policy "manutencao_lembretes_insert" on public.manutencao_lembretes
  for insert to authenticated
  with check (
    public.contato_manutencao_da(congregacao_id)
    and origem = 'personalizado'
    and evento_id is null
    and fase is null
    and (criado_por is null or criado_por = (select public.minha_pessoa_id()))
  );

drop policy if exists "manutencao_lembretes_update" on public.manutencao_lembretes;
create policy "manutencao_lembretes_update" on public.manutencao_lembretes
  for update to authenticated
  using (public.contato_manutencao_da(congregacao_id))
  with check (public.contato_manutencao_da(congregacao_id));

drop policy if exists "manutencao_lembretes_delete" on public.manutencao_lembretes;
create policy "manutencao_lembretes_delete" on public.manutencao_lembretes
  for delete to authenticated
  using (public.contato_manutencao_da(congregacao_id) and origem = 'personalizado');

-- Os imutáveis de cada linha não mudam por update (congregação, origem, congresso).
create or replace function public.travar_manutencao_lembrete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.congregacao_id := old.congregacao_id;
  new.origem := old.origem;
  new.evento_id := old.evento_id;
  new.fase := old.fase;
  new.criado_por := old.criado_por;
  new.criado_em := old.criado_em;
  return new;
end;
$$;

revoke execute on function public.travar_manutencao_lembrete() from public, anon, authenticated;

drop trigger if exists manutencao_lembretes_travar on public.manutencao_lembretes;
create trigger manutencao_lembretes_travar
  before update on public.manutencao_lembretes
  for each row execute function public.travar_manutencao_lembrete();

-- Congresso → manutenções: pós-congresso (aviso no dia seguinte, vence em 1 mês) e
-- 6 meses depois (aviso 14 dias antes). Só congressos de até 1 mês atrás em diante.
create or replace function public.gerar_manutencao_congresso(congregacao integer)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.manutencao_lembretes
    (congregacao_id, origem, evento_id, fase, objeto, servico, vencimento, lembrar_em)
  select e.congregacao_id, 'congresso', e.id, f.fase, 'Salão do Reino',
         case f.fase
           when 'pos_congresso' then 'Manutenção pós-congresso de ' || to_char(e.data, 'DD/MM/YYYY')
           else 'Manutenção semestral (6 meses após o congresso de ' || to_char(e.data, 'DD/MM/YYYY') || ')'
         end,
         case f.fase
           when 'pos_congresso' then (e.data + interval '1 month')::date
           else (e.data + interval '6 months')::date
         end,
         case f.fase
           when 'pos_congresso' then e.data + 1
           else (e.data + interval '6 months')::date - 14
         end
  from public.eventos_congregacao e
  cross join (values ('pos_congresso'), ('seis_meses')) as f(fase)
  where e.congregacao_id = congregacao
    and e.tipo = 'congresso'
    and e.data >= current_date - 30
  on conflict (evento_id, fase) do nothing;
$$;

revoke execute on function public.gerar_manutencao_congresso(integer) from public, anon, authenticated;

-- A tela do contato pede a sincronização ao abrir (só da própria congregação).
create or replace function public.sincronizar_manutencao()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.contato_manutencao_da(c) then
    raise exception 'Apenas o contato de manutenção.' using errcode = 'insufficient_privilege';
  end if;
  perform public.gerar_manutencao_congresso(c);
end;
$$;

revoke execute on function public.sincronizar_manutencao() from public, anon;
grant execute on function public.sincronizar_manutencao() to authenticated;

-- =====================================================================
-- 040: Sem observações nas casas e não houve campo (redefine unidade_reservada e meu_territorio_campo)
-- =====================================================================

-- 1. Casas sem observações ---------------------------------------------------------
update public.territorio_imoveis set observacoes = null where observacoes is not null;

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_sem_observacao_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_sem_observacao_check
  check (observacoes is null);

-- 2. Não houve campo --------------------------------------------------------------
create table if not exists public.territorio_sem_campo (
  saida_id       bigint not null references public.saidas_campo (id) on delete cascade,
  semana         date not null
                 constraint territorio_sem_campo_segunda_check check (extract(isodow from semana) = 1),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  -- Motivo opcional ("chuva", "ninguém compareceu"…).
  motivo         text constraint territorio_sem_campo_motivo_check check (motivo is null or char_length(motivo) <= 200),
  registrado_por uuid references public.pessoas (id) on delete set null,
  registrado_em  timestamptz not null default now(),
  primary key (saida_id, semana)
);

alter table public.territorio_sem_campo enable row level security;
revoke all on public.territorio_sem_campo from anon, authenticated;

-- Registrar o trabalho depois desfaz o "não houve campo".
create or replace function public.limpar_sem_campo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.territorio_sem_campo s where s.saida_id = new.saida_id and s.semana = new.semana;
  return null;
end;
$$;

revoke execute on function public.limpar_sem_campo() from public, anon, authenticated;

drop trigger if exists limpar_sem_campo on public.territorio_trabalhos;
create trigger limpar_sem_campo
  after insert on public.territorio_trabalhos
  for each row execute function public.limpar_sem_campo();

-- A unidade de uma saída marcada "não houve campo" deixa de estar reservada.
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
      and not exists (
        select 1 from public.territorio_sem_campo n where n.saida_id = h.saida_id and n.semana = h.semana
      )
  );
$$;

revoke execute on function public.unidade_reservada(uuid, uuid, bigint, date) from public, anon, authenticated;

-- As saídas que o usuário dirige (semana atual e anterior), com ou sem território.
create or replace function public.minhas_saidas_campo()
returns table (
  saida_id bigint,
  semana date,
  dia_semana smallint,
  horario time,
  sem_campo boolean,
  motivo text,
  com_trabalho boolean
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
  select s.id, w.semana, s.dia_semana, s.horario,
         exists (select 1 from public.territorio_sem_campo x where x.saida_id = s.id and x.semana = w.semana),
         (select x.motivo from public.territorio_sem_campo x where x.saida_id = s.id and x.semana = w.semana),
         exists (select 1 from public.territorio_trabalhos t where t.saida_id = s.id and t.semana = w.semana)
  from public.saidas_campo s
  cross join (values (public.segunda_br()), (public.segunda_br() - 7)) as w(semana)
  where s.congregacao_id = c and public.sou_dirigente(s.id, w.semana)
  order by w.semana desc, s.dia_semana, s.horario;
end;
$$;

revoke execute on function public.minhas_saidas_campo() from public, anon;
grant execute on function public.minhas_saidas_campo() to authenticated;

-- O dirigente (ou quem cuida dos territórios) informa que não houve campo.
create or replace function public.registrar_sem_campo(saida bigint, semana_ref date, motivo_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  if not (public.sou_dirigente(saida, semana_ref)
          or (public.cuida_territorios_da(c) and semana_ref in (public.segunda_br(), public.segunda_br() - 7))) then
    raise exception 'Você não é o dirigente desta saída.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.saidas_campo s where s.id = saida and s.congregacao_id = c) then
    raise exception 'Saída não encontrada.';
  end if;
  -- Trava a saída para a conferência abaixo e o insert não correrem com um registro de trabalho.
  perform 1 from public.saidas_campo s where s.id = saida for update;
  if length(coalesce(motivo_texto, '')) > 200 then
    raise exception 'O motivo pode ter até 200 caracteres.';
  end if;
  if exists (select 1 from public.territorio_trabalhos t where t.saida_id = saida and t.semana = semana_ref) then
    raise exception 'Esta saída já tem trabalho registrado.';
  end if;

  insert into public.territorio_sem_campo (saida_id, semana, congregacao_id, motivo, registrado_por)
  values (saida, semana_ref, c, nullif(btrim(motivo_texto), ''), public.minha_pessoa_id())
  on conflict (saida_id, semana) do update
    set motivo = excluded.motivo, registrado_por = excluded.registrado_por, registrado_em = now();
end;
$$;

revoke execute on function public.registrar_sem_campo(bigint, date, text) from public, anon;
grant execute on function public.registrar_sem_campo(bigint, date, text) to authenticated;

create or replace function public.desfazer_sem_campo(saida bigint, semana_ref date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  if not (public.sou_dirigente(saida, semana_ref)
          or (public.cuida_territorios_da(c) and semana_ref in (public.segunda_br(), public.segunda_br() - 7))) then
    raise exception 'Você não é o dirigente desta saída.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.territorio_sem_campo s
  where s.saida_id = saida and s.semana = semana_ref and s.congregacao_id = c;
end;
$$;

revoke execute on function public.desfazer_sem_campo(bigint, date) from public, anon;
grant execute on function public.desfazer_sem_campo(bigint, date) to authenticated;

-- A lista do dirigente passa a dizer se a saída ficou "sem campo".
drop function if exists public.meu_territorio_campo();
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
  trabalho jsonb,
  sem_campo boolean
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
          from public.territorio_trabalhos w where w.saida_id = s.id and w.semana = d.semana),
         exists (select 1 from public.territorio_sem_campo n where n.saida_id = s.id and n.semana = d.semana)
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

-- =====================================================================
-- 041: Prédios (unidades) e condomínios horizontais nos territórios
--   * Prédio (tipo 'predio'): um retângulo no mapa, com unidades (apartamentos)
--     dentro. As unidades são linhas de territorio_imoveis (tipo 'unidade',
--     predio_id), com o mesmo contorno do prédio; o registro do trabalho, o
--     "não visitar", os capitães e a fila offline continuam usando imovel_id.
--     Quem é marcado em campo são as unidades; o prédio com unidades não é
--     marcável (marcavel = false). Prédio sem unidades funciona como uma casa.
--   * Condomínio horizontal (tipo 'condominio'): só o perímetro; as casas dentro
--     dele ficam ligadas por condominio_id (calculado pelo ponto interno da casa,
--     como a quadra). O condomínio nunca é marcado nem contado como casa.
--     "Não visitar" no prédio ou no condomínio vale para tudo o que há dentro.
--   * Unidades por salvar_unidades (lista completa; o gerador de rótulos fica
--     no app). Sem observações nem nomes de moradores, como nas casas (040).
--   * Unidade que já tem registro de trabalho não pode ser excluída (nem pelo prédio).
--   * Cobertura do território continua vindo só de territorio_trabalhos.concluida.
--   * imoveis_do_territorio e salvar_imovel mudam de assinatura/regras;
--     territorio_para_campo e compartilhamento_para_capitao devolvem pai_id e
--     marcavel; as contagens de casas ignoram unidades e condomínios.
-- =====================================================================

alter table public.territorio_imoveis
  add column if not exists predio_id uuid references public.territorio_imoveis (id) on delete cascade,
  add column if not exists condominio_id uuid references public.territorio_imoveis (id) on delete set null,
  add column if not exists marcavel boolean not null default true;

create index if not exists territorio_imoveis_predio_idx on public.territorio_imoveis (predio_id) where predio_id is not null;
create index if not exists territorio_imoveis_condominio_idx on public.territorio_imoveis (condominio_id) where condominio_id is not null;

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_tipo_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_tipo_check
  check (tipo in ('casa', 'moradia_irmao', 'salao', 'predio', 'condominio', 'unidade'));

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_unidade_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_unidade_check
  check ((tipo = 'unidade') = (predio_id is not null));

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_condominio_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_condominio_check
  check (condominio_id is null or tipo in ('casa', 'moradia_irmao', 'salao', 'predio'));

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_marcavel_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_marcavel_check
  check (tipo <> 'condominio' or not marcavel);

-- Contorno com área máxima à escolha (condomínio é maior que uma casa).
create or replace function public.contorno_imovel(contorno_geojson jsonb, area_maxima double precision)
returns extensions.geometry
language plpgsql
immutable
set search_path = ''
as $$
declare
  g extensions.geometry;
begin
  if coalesce(contorno_geojson ->> 'type', '') not in ('Polygon', 'MultiPolygon')
     or length(contorno_geojson::text) > 20000 then
    return null;
  end if;
  begin
    g := extensions.st_setsrid(extensions.st_geomfromgeojson(contorno_geojson::text), 4326);
  exception when others then
    return null;
  end;
  g := extensions.st_force2d(extensions.st_collectionextract(extensions.st_makevalid(g), 3));
  if extensions.st_isempty(g) or extensions.st_numgeometries(g) <> 1 then
    return null;
  end if;
  g := extensions.st_geometryn(g, 1);
  if extensions.st_npoints(g) > 500
     or extensions.st_xmin(g) < -180 or extensions.st_xmax(g) > 180
     or extensions.st_ymin(g) < -90 or extensions.st_ymax(g) > 90 then
    return null;
  end if;
  -- De 2 m² até a área máxima (galpões grandes cabem; erro de desenho não).
  if extensions.st_area(g::extensions.geography) not between 2 and area_maxima then
    return null;
  end if;
  return g;
end;
$$;

revoke execute on function public.contorno_imovel(jsonb, double precision) from public, anon, authenticated;

-- A versão de sempre: de 2 m² a 20.000 m².
create or replace function public.contorno_imovel(contorno_geojson jsonb)
returns extensions.geometry
language sql
immutable
set search_path = ''
as $$
  select public.contorno_imovel(contorno_geojson, 20000);
$$;

-- ---------------------------------------------------------------------
-- Regras e gatilhos
-- ---------------------------------------------------------------------

-- Confere o prédio/condomínio da linha; a unidade copia o contorno do prédio.
-- (Nome com "a_" para rodar antes do gatilho que atribui a quadra.)
create or replace function public.validar_pai_imovel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  pai public.territorio_imoveis%rowtype;
begin
  -- Condomínio nunca é marcável; prédio só enquanto não tem unidades.
  new.marcavel := new.tipo <> 'condominio'
    and not exists (select 1 from public.territorio_imoveis u where u.predio_id = new.id);
  if new.predio_id is not null then
    select * into pai from public.territorio_imoveis p where p.id = new.predio_id;
    if not found or pai.tipo <> 'predio' or pai.territorio_id <> new.territorio_id then
      raise exception 'Prédio inválido para esta unidade.';
    end if;
    new.contorno := pai.contorno;
    new.tipo := 'unidade';
  end if;
  if new.condominio_id is not null then
    select * into pai from public.territorio_imoveis p where p.id = new.condominio_id;
    if not found or pai.tipo <> 'condominio' or pai.territorio_id <> new.territorio_id then
      raise exception 'Condomínio inválido para esta casa.';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_pai_imovel() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_a_pai on public.territorio_imoveis;
create trigger territorio_imoveis_a_pai
  before insert or update of predio_id, condominio_id, tipo, territorio_id on public.territorio_imoveis
  for each row execute function public.validar_pai_imovel();

-- O prédio só é marcável enquanto não tem unidades.
create or replace function public.sincronizar_predio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  alvo uuid;
begin
  for alvo in
    select distinct x from unnest(array[
      case when tg_op in ('UPDATE', 'DELETE') then old.predio_id end,
      case when tg_op in ('UPDATE', 'INSERT') then new.predio_id end
    ]) as x
    where x is not null
  loop
    update public.territorio_imoveis p
    set marcavel = not exists (select 1 from public.territorio_imoveis u where u.predio_id = p.id)
    where p.id = alvo and p.tipo = 'predio';
  end loop;
  return null;
end;
$$;

revoke execute on function public.sincronizar_predio() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_sincroniza_predio on public.territorio_imoveis;
create trigger territorio_imoveis_sincroniza_predio
  after insert or delete or update of predio_id on public.territorio_imoveis
  for each row execute function public.sincronizar_predio();

-- Unidade com registro de trabalho não se exclui (o histórico do campo fica).
create or replace function public.bloquear_exclusao_unidade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.territorio_trabalho_casas k where k.imovel_id = old.id)
     or exists (select 1 from public.territorio_compartilhamento_casas k where k.imovel_id = old.id) then
    raise exception 'A unidade % já tem registro de trabalho e não pode ser excluída.', coalesce(old.numero, '');
  end if;
  return old;
end;
$$;

revoke execute on function public.bloquear_exclusao_unidade() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_bloqueia_exclusao_unidade on public.territorio_imoveis;
create trigger territorio_imoveis_bloqueia_exclusao_unidade
  before delete on public.territorio_imoveis
  for each row when (old.tipo = 'unidade')
  execute function public.bloquear_exclusao_unidade();

-- Mexeu no desenho do prédio: as unidades acompanham.
create or replace function public.acompanhar_contorno_predio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.territorio_imoveis u set contorno = new.contorno where u.predio_id = new.id;
  return null;
end;
$$;

revoke execute on function public.acompanhar_contorno_predio() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_contorno_predio on public.territorio_imoveis;
create trigger territorio_imoveis_contorno_predio
  after update of contorno on public.territorio_imoveis
  for each row when (new.tipo = 'predio')
  execute function public.acompanhar_contorno_predio();

-- "Não visitar" no prédio ou condomínio vale para tudo o que há dentro.
create or replace function public.propagar_nao_visitar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.territorio_imoveis f
  set nao_visitar = new.nao_visitar, atualizado_em = now(), atualizado_por = new.atualizado_por
  where (f.predio_id = new.id or f.condominio_id = new.id) and f.nao_visitar is distinct from new.nao_visitar;
  return null;
end;
$$;

revoke execute on function public.propagar_nao_visitar() from public, anon, authenticated;

drop trigger if exists territorio_imoveis_propaga_nao_visitar on public.territorio_imoveis;
create trigger territorio_imoveis_propaga_nao_visitar
  after update of nao_visitar on public.territorio_imoveis
  for each row when (new.tipo in ('predio', 'condominio') and old.nao_visitar is distinct from new.nao_visitar)
  execute function public.propagar_nao_visitar();

-- Liga cada casa ao condomínio que contém o seu ponto interno (e desliga a que
-- saiu). Casa nova num condomínio "não visitar" já nasce "não visitar".
create or replace function public.reatribuir_condominios(territorio uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.territorio_imoveis c where c.territorio_id = territorio and c.tipo = 'condominio'
  ) and not exists (
    select 1 from public.territorio_imoveis i where i.territorio_id = territorio and i.condominio_id is not null
  ) then
    return;
  end if;
  with novo as (
    select i.id,
           c.id as condominio,
           coalesce(c.nao_visitar, false) as bloqueado
    from public.territorio_imoveis i
    left join lateral (
      select k.id, k.nao_visitar
      from public.territorio_imoveis k
      where k.territorio_id = i.territorio_id and k.tipo = 'condominio'
        and extensions.st_intersects(k.contorno, extensions.st_pointonsurface(i.contorno))
      order by k.criado_em, k.id
      limit 1
    ) c on true
    where i.territorio_id = territorio and i.tipo in ('casa', 'moradia_irmao', 'salao', 'predio')
  )
  update public.territorio_imoveis i
  set condominio_id = n.condominio,
      nao_visitar = i.nao_visitar or (n.bloqueado and i.condominio_id is distinct from n.condominio)
  from novo n
  where n.id = i.id and i.condominio_id is distinct from n.condominio;
end;
$$;

revoke execute on function public.reatribuir_condominios(uuid) from public, anon, authenticated;

-- Unidades de um prédio: recebe a lista completa [{ "id": uuid|null, "numero": "101" }].
-- Quem tem id é renomeado; sem id, é criada; a que ficou de fora é excluída
-- (junto com o que foi registrado nela). Lista vazia tira todas as unidades.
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

revoke execute on function public.salvar_unidades(uuid, jsonb) from public, anon;
grant execute on function public.salvar_unidades(uuid, jsonb) to authenticated;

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

-- =====================================================================
-- 043: Eventos com término e horas opcionais; até 3 lembretes de evento
--   * eventos_congregacao.hora passa a ser opcional (evento sem hora marcada) e
--     ganha data_fim e hora_fim (término, para eventos de vários dias; ambos
--     opcionais; a hora de término sem data de término vale para o mesmo dia).
--   * Tipos: "mutirao" vira "manutencao_salao" (Manutenção do Salão do Reino) e
--     entra "recreacao" (Recreação da Congregação). Eventos "mutirao" já
--     cadastrados passam para "manutencao_salao".
--   * notificacoes_preferencias.eventos_lembretes: até 3 lembretes por pessoa, cada um
--     com a antecedência em dias (0 = no dia do evento, até 180 = cerca de 6 meses);
--     substitui eventos_dias_antes (o valor antigo vira o primeiro lembrete).
-- =====================================================================

-- 1. Eventos ------------------------------------------------------------------
alter table public.eventos_congregacao drop constraint if exists eventos_congregacao_tipo_check;

update public.eventos_congregacao set tipo = 'manutencao_salao' where tipo = 'mutirao';

alter table public.eventos_congregacao add constraint eventos_congregacao_tipo_check
  check (tipo in ('reuniao_especial', 'assembleia', 'congresso', 'visita_superintendente',
                  'memorial', 'saida_especial', 'manutencao_salao', 'recreacao', 'outro'));

alter table public.eventos_congregacao
  alter column hora drop not null,
  add column if not exists data_fim date,
  add column if not exists hora_fim time;

alter table public.eventos_congregacao drop constraint if exists eventos_congregacao_data_fim_check;
alter table public.eventos_congregacao add constraint eventos_congregacao_data_fim_check
  check (data_fim is null or data_fim >= data);

-- No mesmo dia, o término vem depois do início (quando as duas horas existem).
alter table public.eventos_congregacao drop constraint if exists eventos_congregacao_hora_fim_check;
alter table public.eventos_congregacao add constraint eventos_congregacao_hora_fim_check
  check (hora_fim is null or hora is null or (data_fim is not null and data_fim > data) or hora_fim > hora);

-- 2. Lembretes de evento: até 3, de 0 a 180 dias antes ---------------------------
alter table public.notificacoes_preferencias
  add column if not exists eventos_lembretes smallint[] not null default '{1}';

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'notificacoes_preferencias' and column_name = 'eventos_dias_antes'
  ) then
    update public.notificacoes_preferencias set eventos_lembretes = array[eventos_dias_antes];
  end if;
end
$$;

alter table public.notificacoes_preferencias drop constraint if exists notificacoes_preferencias_eventos_dias_check;
alter table public.notificacoes_preferencias drop column if exists eventos_dias_antes;

alter table public.notificacoes_preferencias drop constraint if exists notificacoes_preferencias_eventos_lembretes_check;
alter table public.notificacoes_preferencias add constraint notificacoes_preferencias_eventos_lembretes_check
  check (
    cardinality(eventos_lembretes) between 1 and 3
    and 0 <= all (eventos_lembretes)
    and 180 >= all (eventos_lembretes)
  );

-- =====================================================================
-- 044: Horário próprio em cada lembrete de evento
--   * notificacoes_preferencias.eventos_horas: a hora (7 a 22) de cada lembrete de
--     eventos_lembretes, na mesma ordem e com o mesmo tamanho (a 043 deixou um
--     horário só, em hora_eventos). O horário antigo vira o de todos os lembretes
--     existentes; hora_eventos sai.
-- =====================================================================

alter table public.notificacoes_preferencias
  add column if not exists eventos_horas smallint[] not null default '{18}';

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'notificacoes_preferencias' and column_name = 'hora_eventos'
  ) then
    update public.notificacoes_preferencias
    set eventos_horas = array_fill(hora_eventos, array[cardinality(eventos_lembretes)]);
  end if;
end
$$;

alter table public.notificacoes_preferencias drop constraint if exists notificacoes_preferencias_hora_eventos_check;
alter table public.notificacoes_preferencias drop column if exists hora_eventos;

alter table public.notificacoes_preferencias drop constraint if exists notificacoes_preferencias_eventos_horas_check;
alter table public.notificacoes_preferencias add constraint notificacoes_preferencias_eventos_horas_check
  check (
    cardinality(eventos_horas) = cardinality(eventos_lembretes)
    and 7 <= all (eventos_horas)
    and 22 >= all (eventos_horas)
  );

-- =====================================================================
-- 045: Segundo fator de autenticação (2FA) para anciãos
--   * congregacoes.exigir_2fa: o coordenador liga quando os anciãos já cadastraram o app
--     autenticador. Desligado (padrão), nada muda: dá tempo de cadastrar antes.
--   * exige_segundo_fator(): o login atual é de um ancião de uma congregação com a
--     exigência ligada. segundo_fator_ok(): não exige, ou a sessão passou pelo segundo
--     fator (claim aal2 do login, que o Supabase só dá depois do código do app).
--   * As funções de papel que abrem dados sensíveis (secretario_da, ve_registros_da,
--     supervisiona, coordenador_da, superintendente_servico_da, editor_designacoes_da) passam a exigir segundo_fator_ok(): um ancião sem o
--     segundo fator vira, para o banco, um publicador comum (vê só o que é dele). O
--     cuida_territorios_da herda de ve_registros_da. A própria linha em pessoas e a
--     minha_congregacao_id não mudam, para a tela de cadastro do 2FA funcionar.
--   * codigos_recuperacao_2fa: códigos de uso único (só o hash), para quem perder o
--     celular. Sem policies: só a chave secreta (servidor) lê e grava.
--   * definir_exigir_2fa(): só o coordenador liga, e só com a própria sessão já no 2FA.
-- O 2FA em si (TOTP) é do Supabase Auth (MFA); o app o cadastra em /2fa.
-- =====================================================================

alter table public.congregacoes
  add column if not exists exigir_2fa boolean not null default false;

-- O login atual precisa do segundo fator? (ancião numa congregação com a exigência ligada)
create or replace function public.exige_segundo_fator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pessoas p
    join public.congregacoes c on c.id = p.congregacao_id
    where p.usuario_id = (select auth.uid())
      and p.ativo
      and c.exigir_2fa
      and (p.designacao = 'anciao'
           or p.funcoes && array['secretario', 'coordenador', 'superintendente_servico']::text[])
  ) or exists (
    select 1 from auth.mfa_factors f
    where f.user_id = (select auth.uid()) and f.status = 'verified'
  );
$$;

-- A sessão atende ao que o login exige (nível aal2 quando exigido).
create or replace function public.segundo_fator_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2' then true
    else not public.exige_segundo_fator()
  end;
$$;

revoke execute on function public.exige_segundo_fator() from public, anon;
grant execute on function public.exige_segundo_fator() to authenticated;
revoke execute on function public.segundo_fator_ok() from public, anon;
grant execute on function public.segundo_fator_ok() to authenticated;

-- Funções de papel com o segundo fator (as demais regras ficam iguais). -----------

-- Códigos de recuperação -------------------------------------------------------
create table if not exists public.codigos_recuperacao_2fa (
  id         bigint generated always as identity primary key,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  -- SHA-256 do código (12 letras e números aleatórios), nunca o código.
  hash       text not null constraint codigos_recuperacao_2fa_hash_unico unique,
  criado_em  timestamptz not null default now(),
  usado_em   timestamptz
);

create index if not exists codigos_recuperacao_2fa_usuario_idx on public.codigos_recuperacao_2fa (usuario_id);

alter table public.codigos_recuperacao_2fa enable row level security;
-- Sem policies: só a chave secreta do servidor (lib/doisfatores.ts) lê e grava.
revoke all on public.codigos_recuperacao_2fa from public, anon, authenticated;

-- O coordenador liga ou desliga a exigência (só com a própria sessão já no 2FA) --------
create or replace function public.definir_exigir_2fa(valor boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao_alvo integer := public.minha_congregacao_id();
begin
  if congregacao_alvo is null or valor is null or not public.coordenador_da(congregacao_alvo) then
    raise exception 'Só o coordenador da congregação define a exigência do segundo fator.'
      using errcode = 'insufficient_privilege';
  end if;
  if valor and coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Confirme o seu próprio segundo fator antes de exigi-lo de todos os anciãos.';
  end if;
  if valor and exists (
    select 1 from public.pessoas p
    where p.congregacao_id = congregacao_alvo and p.ativo and p.usuario_id is not null
      and (p.designacao = 'anciao'
           or p.funcoes && array['secretario', 'coordenador', 'superintendente_servico']::text[])
      and not exists (
        select 1 from auth.mfa_factors f where f.user_id = p.usuario_id and f.status = 'verified'
      )
  ) then
    raise exception 'Ainda há anciãos (ou servos na comissão de serviço) sem o segundo fator cadastrado. Peça que cadastrem antes de exigir.';
  end if;
  update public.congregacoes set exigir_2fa = valor where id = congregacao_alvo;
end;
$$;

revoke execute on function public.definir_exigir_2fa(boolean) from public, anon;
grant execute on function public.definir_exigir_2fa(boolean) to authenticated;

-- Saída de emergência: o administrador da instalação desliga a exigência de uma congregação
-- (ex.: o coordenador perdeu o celular e os códigos). Só desliga; ligar é do coordenador.
create or replace function public.desligar_exigir_2fa(congregacao integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.admin_da_instalacao() then
    raise exception 'Só o administrador da instalação usa esta opção.'
      using errcode = 'insufficient_privilege';
  end if;
  update public.congregacoes set exigir_2fa = false where id = congregacao;
end;
$$;

revoke execute on function public.desligar_exigir_2fa(integer) from public, anon;
grant execute on function public.desligar_exigir_2fa(integer) to authenticated;

-- O administrador da instalação vê só se cada congregação exige o 2FA (nenhum dado dela).
create or replace function public.congregacoes_2fa()
returns table (congregacao_id integer, exige boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.admin_da_instalacao() then
    raise exception 'Apenas o administrador da instalação.' using errcode = 'insufficient_privilege';
  end if;
  return query select c.id, c.exigir_2fa from public.congregacoes c;
end;
$$;

revoke execute on function public.congregacoes_2fa() from public, anon;
grant execute on function public.congregacoes_2fa() to authenticated;

-- =====================================================================
-- 046: Servos ministeriais na comissão de serviço e 2FA opcional para qualquer pessoa
--   * congregacoes.comissao_aceita_servos: o coordenador autoriza servos ministeriais a
--     serem secretário ou superintendente de serviço quando faltam anciãos. O coordenador
--     continua sendo ancião. Desligar só é possível sem servos na comissão.
--   * A regra "toda função exige ancião" (pessoas_funcoes_anciao_check) passa a aceitar
--     servo ministerial com secretário e/ou SS. Quem confere a autorização da congregação
--     é trocar_funcao.
--   * exige_segundo_fator(): além do ancião (e agora de qualquer pessoa na comissão de
--     serviço) numa congregação que exige o 2FA, vale também para quem cadastrou um
--     fator por conta própria (qualquer pessoa pode ativar o 2FA, em Configurações).
-- =====================================================================

alter table public.congregacoes
  add column if not exists comissao_aceita_servos boolean not null default false;

alter table public.pessoas drop constraint if exists pessoas_funcoes_anciao_check;
alter table public.pessoas add constraint pessoas_funcoes_anciao_check
  check (
    cardinality(funcoes) = 0
    or designacao = 'anciao'
    or (designacao = 'servo_ministerial' and funcoes <@ array['secretario', 'superintendente_servico']::text[])
  );

-- Troca interna de uma função única na congregação (a da 020, aceitando servo
-- ministerial em secretário e SS quando o coordenador autorizou).

revoke execute on function public.trocar_funcao(uuid, text, boolean) from public, anon, authenticated;

-- O coordenador autoriza (ou não) servos ministeriais na comissão de serviço.
create or replace function public.definir_comissao_aceita_servos(valor boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao_alvo integer := public.minha_congregacao_id();
begin
  if congregacao_alvo is null or valor is null or not public.coordenador_da(congregacao_alvo) then
    raise exception 'Só o coordenador da congregação autoriza servos ministeriais na comissão de serviço.'
      using errcode = 'insufficient_privilege';
  end if;
  if not valor and exists (
    select 1 from public.pessoas
    where congregacao_id = congregacao_alvo and designacao = 'servo_ministerial' and cardinality(funcoes) > 0
  ) then
    raise exception 'Há servos ministeriais na comissão de serviço. Designe anciãos para essas funções antes de desligar.';
  end if;
  update public.congregacoes set comissao_aceita_servos = valor where id = congregacao_alvo;
end;
$$;

revoke execute on function public.definir_comissao_aceita_servos(boolean) from public, anon;
grant execute on function public.definir_comissao_aceita_servos(boolean) to authenticated;

-- 2FA: exigido do ancião e da comissão de serviço (se a congregação exige) e de quem
-- cadastrou um fator por conta própria.

-- Ligar a exigência só quando todos os que ela alcança (anciãos e comissão de serviço) já têm o fator.

-- Servo ministerial com função: só pela Administração (a ficha da pessoa não muda sozinha).

-- =====================================================================
-- 047: Log das aprovações do Sorteio das designações
--   * aprovacoes_sorteio: cada vez que alguém decide sobre a prévia de um sorteio
--     (aprovou dizendo que conferiu, ou disse que precisa editar), com as semanas,
--     as áreas, as opções, se a prévia foi editada, o resultado e o resumo.
--     Serve para auditar e melhorar o sorteio. Não guarda nomes das designações.
--   * registrar_aprovacao_sorteio(): único jeito de gravar (a tabela não tem policy
--     de escrita); só quem edita alguma área das designações registra, e o nome de
--     quem decidiu é guardado como estava na hora.
--   * Leitura: comissão de serviço (ve_registros_da), editores das designações e a
--     própria pessoa.
-- =====================================================================

create table if not exists public.aprovacoes_sorteio (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  pessoa_id      uuid references public.pessoas (id) on delete set null,
  pessoa_nome    text not null,
  decidido_em    timestamptz not null default now(),
  semanas        date[] not null,
  areas          text[] not null,
  opcoes         jsonb not null default '{}'::jsonb,
  -- true: "Sim, conferi"; false: "Não, preciso editar".
  conferiu       boolean not null,
  -- A pessoa mexeu na prévia antes de decidir.
  editado        boolean not null default false,
  resultado      text not null
                 constraint aprovacoes_sorteio_resultado_check
                 check (resultado in ('aplicado', 'parcial', 'nao_aplicado')),
  -- Contagens (semanas aplicadas, designações trocadas pela pessoa, falhas); sem nomes.
  resumo         jsonb not null default '{}'::jsonb,
  constraint aprovacoes_sorteio_semanas_check check (cardinality(semanas) between 1 and 12),
  constraint aprovacoes_sorteio_areas_check
    check (cardinality(areas) between 1 and 4
           and areas <@ array['meio_semana', 'fim_semana', 'indicadores', 'campo']::text[])
);

create index if not exists aprovacoes_sorteio_congregacao_idx
  on public.aprovacoes_sorteio (congregacao_id, decidido_em desc);

alter table public.aprovacoes_sorteio enable row level security;

drop policy if exists "aprovacoes_sorteio_select" on public.aprovacoes_sorteio;
create policy "aprovacoes_sorteio_select" on public.aprovacoes_sorteio
  for select to authenticated
  using (
    public.ve_registros_da(congregacao_id)
    or public.editor_designacoes_da(congregacao_id)
    or pessoa_id = (select public.minha_pessoa_id())
  );

create or replace function public.registrar_aprovacao_sorteio(
  semanas_sorteadas date[],
  areas_sorteadas text[],
  opcoes_usadas jsonb,
  conferiu_previa boolean,
  previa_editada boolean,
  resultado_final text,
  resumo_final jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer := (select public.minha_congregacao_id());
  quem uuid := (select public.minha_pessoa_id());
  nome_quem text;
begin
  if congregacao is null or quem is null
     or coalesce(cardinality((select public.minhas_areas_designacoes())), 0) = 0 then
    raise exception 'Só quem monta as designações registra a aprovação do sorteio.'
      using errcode = 'insufficient_privilege';
  end if;

  select p.nome into nome_quem from public.pessoas p where p.id = quem;

  insert into public.aprovacoes_sorteio
    (congregacao_id, pessoa_id, pessoa_nome, semanas, areas, opcoes, conferiu, editado, resultado, resumo)
  values
    (congregacao, quem, coalesce(nome_quem, 'Sem nome'), semanas_sorteadas, areas_sorteadas,
     coalesce(opcoes_usadas, '{}'::jsonb), conferiu_previa, coalesce(previa_editada, false),
     resultado_final, coalesce(resumo_final, '{}'::jsonb));
end;
$$;

revoke execute on function public.registrar_aprovacao_sorteio(date[], text[], jsonb, boolean, boolean, text, jsonb)
  from public, anon;
grant execute on function public.registrar_aprovacao_sorteio(date[], text[], jsonb, boolean, boolean, text, jsonb)
  to authenticated;

-- =====================================================================
-- 048: Atividade dos territórios (quadras concluídas) e Análise de territórios
--   * territorio_atividades: uma linha para cada unidade (quadra/parte ou território
--     inteiro) dada como feita num registro de trabalho, com a quantidade de casas
--     feitas, não encontradas e pendentes NAQUELA hora (calculada no banco, não muda
--     depois), o dirigente e o dia e a hora da saída (`ocorreu_em`, fuso de Brasília).
--     Um mesmo registro pode concluir várias quadras ("Marcar quadra como feita").
--   * registrar_trabalho ganha `quadras_concluidas` (opcional): as quadras do mesmo
--     território que o dirigente deu como feitas. As casas podem ser de qualquer quadra
--     do território; as pendentes continuam pendentes. Quadra concluída a mais não exige
--     motivo (só trocar de território ou a quadra designada sem concluí-la, como antes).
--   * A cobertura do ciclo (unidade_coberta, proxima_unidade, fechar_ciclos_completos)
--     passa a vir das atividades; as já concluídas são copiadas de territorio_trabalhos.
--   * Análise de territórios: analise_atividades e analise_mapa, só para quem a
--     autorização confere (analisa_territorios_da: comissão, servo de territórios e SGs).
--     As tabelas continuam fechadas.
-- =====================================================================

create table if not exists public.territorio_atividades (
  id                    uuid primary key default gen_random_uuid(),
  congregacao_id        integer not null references public.congregacoes (id) on delete cascade,
  trabalho_id           uuid not null references public.territorio_trabalhos (id) on delete cascade,
  territorio_id         uuid not null references public.territorios (id) on delete cascade,
  -- Nulo com territorio_inteiro = o território todo (ou a quadra foi excluída depois).
  divisao_id            uuid references public.territorio_divisoes (id) on delete set null,
  territorio_inteiro    boolean not null default false,
  dirigente_id          uuid references public.pessoas (id) on delete set null,
  -- Dia e hora da saída de campo (ou do registro, se a saída foi excluída).
  ocorreu_em            timestamptz not null,
  registrado_em         timestamptz not null default now(),
  casas_total           integer not null default 0,
  casas_feitas          integer not null default 0,
  casas_nao_encontradas integer not null default 0,
  casas_pendentes       integer not null default 0,
  constraint territorio_atividades_casas_check
    check (casas_total >= 0 and casas_feitas >= 0 and casas_nao_encontradas >= 0 and casas_pendentes >= 0)
);

create unique index if not exists territorio_atividades_quadra_unico
  on public.territorio_atividades (trabalho_id, divisao_id) where divisao_id is not null;
create unique index if not exists territorio_atividades_inteiro_unico
  on public.territorio_atividades (trabalho_id) where territorio_inteiro;
create index if not exists territorio_atividades_territorio_idx
  on public.territorio_atividades (territorio_id, registrado_em);
create index if not exists territorio_atividades_congregacao_idx
  on public.territorio_atividades (congregacao_id, ocorreu_em desc);

alter table public.territorio_atividades enable row level security;
revoke all on public.territorio_atividades from anon, authenticated;

-- Casas contadas numa unidade ---------------------------------------------------
-- Total = casas marcáveis (sem "não visitar") da quadra (ou do território, se divisao for nulo);
-- feitas e não encontradas = o que o registro marcou; pendentes = o resto.
create or replace function public.contar_casas_atividade(trabalho uuid, territorio uuid, divisao uuid)
returns table (total integer, feitas integer, nao_encontradas integer, pendentes integer)
language sql
stable
security definer
set search_path = ''
as $$
  with casas as (
    select i.id, k.estado
    from public.territorio_imoveis i
    left join public.territorio_trabalho_casas k on k.trabalho_id = trabalho and k.imovel_id = i.id
    where i.territorio_id = territorio
      and i.marcavel
      and not i.nao_visitar
      and (divisao is null or i.divisao_id = divisao)
  )
  select count(*)::integer,
         (count(*) filter (where estado = 'feito'))::integer,
         (count(*) filter (where estado = 'nao_encontrado'))::integer,
         (count(*) filter (where estado is null))::integer
  from casas;
$$;

revoke execute on function public.contar_casas_atividade(uuid, uuid, uuid) from public, anon, authenticated;

-- Cobertura do ciclo (agora pelas atividades) -------------------------------------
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
    join public.territorio_atividades a on a.territorio_id = t.id
    where t.id = territorio
      and a.registrado_em > t.ciclo_inicio
      and (a.territorio_inteiro or a.divisao_id = divisao)
  );
$$;

revoke execute on function public.unidade_coberta(uuid, uuid) from public, anon, authenticated;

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
             select 1 from public.territorio_atividades a
             where a.territorio_id = te.id and a.registrado_em > te.ciclo_inicio
           ) as em_andamento,
           (
             select min(a.registrado_em) from public.territorio_atividades a
             where a.territorio_id = te.id and a.registrado_em > te.ciclo_inicio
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
      select 1 from public.territorio_atividades a
      where a.territorio_id = t.id and a.registrado_em > t.ciclo_inicio
    )
    and public.territorio_completo(t.id);
$$;

revoke execute on function public.fechar_ciclos_completos(integer) from public, anon, authenticated;

-- Registro do trabalho -------------------------------------------------------------
-- casas: [{ "imovel": uuid, "estado": "feito" | "nao_encontrado" }]. quadras_concluidas:
-- quadras do território que o dirigente deu como feitas (além da designada, se concluída).
drop function if exists public.registrar_trabalho(bigint, date, uuid, uuid, boolean, text, jsonb);

create or replace function public.registrar_trabalho(
  saida bigint,
  semana_ref date,
  territorio_trabalhado uuid,
  divisao_trabalhada uuid,
  trabalho_concluido boolean,
  motivo_mudanca text,
  casas jsonb,
  quadras_concluidas uuid[] default '{}'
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
  ocorreu timestamptz;
  quadras uuid[];
  inteiro boolean := coalesce(trabalho_concluido, false) and divisao_trabalhada is null;
  dirigente uuid;
  q uuid;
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

  quadras := coalesce(quadras_concluidas, '{}'::uuid[]);
  if cardinality(quadras) > 200 then
    raise exception 'Quadras concluídas inválidas.';
  end if;
  foreach q in array quadras loop
    if not exists (
      select 1 from public.territorio_divisoes v where v.id = q and v.territorio_id = territorio_trabalhado
    ) then
      raise exception 'Uma das quadras concluídas não pertence a este território.';
    end if;
  end loop;
  if coalesce(trabalho_concluido, false) and divisao_trabalhada is not null then
    quadras := array(select distinct x from unnest(quadras || divisao_trabalhada) x);
  else
    quadras := array(select distinct x from unnest(quadras) x);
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
    -- As casas são do território; com várias quadras num mesmo registro, de qualquer uma delas.
    if not exists (
      select 1 from public.territorio_imoveis i
      where i.id = (item ->> 'imovel')::uuid and i.territorio_id = territorio_trabalhado
        and i.marcavel
    ) then
      raise exception 'Uma das casas não pertence ao território (em prédio, marque as unidades; em condomínio, as casas).';
    end if;
    if exists (
      select 1 from public.territorio_imoveis i
      where i.id = (item ->> 'imovel')::uuid and i.nao_visitar
    ) then
      raise exception 'Casa marcada "não visitar" não entra no registro.';
    end if;
  end loop;

  dirigente := public.dirigente_efetivo(saida, semana_ref);

  insert into public.territorio_trabalhos
    (congregacao_id, saida_id, semana, territorio_id, divisao_id, territorio_inteiro, dirigente_id, concluida, diferente, motivo, registrado_por)
  values
    (c, saida, semana_ref, territorio_trabalhado, divisao_trabalhada, divisao_trabalhada is null,
     dirigente, coalesce(trabalho_concluido, false), mudou,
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

  -- Atividades: as unidades dadas como feitas neste registro (as que deixaram de estar saem).
  ocorreu := coalesce(
    (select ((semana_ref + (sc.dia_semana - 1)) + sc.horario) at time zone 'America/Sao_Paulo'
     from public.saidas_campo sc where sc.id = saida),
    now()
  );

  delete from public.territorio_atividades a
  where a.trabalho_id = id_trabalho
    and (a.territorio_id <> territorio_trabalhado
         or (a.divisao_id is not null and not (a.divisao_id = any (quadras)))
         or (a.territorio_inteiro and not inteiro)
         or (a.divisao_id is null and not a.territorio_inteiro));

  insert into public.territorio_atividades
    (congregacao_id, trabalho_id, territorio_id, divisao_id, territorio_inteiro, dirigente_id, ocorreu_em,
     casas_total, casas_feitas, casas_nao_encontradas, casas_pendentes)
  select c, id_trabalho, territorio_trabalhado, v, false, dirigente, ocorreu,
         n.total, n.feitas, n.nao_encontradas, n.pendentes
  from unnest(quadras) v
  cross join lateral public.contar_casas_atividade(id_trabalho, territorio_trabalhado, v) n
  on conflict (trabalho_id, divisao_id) where divisao_id is not null do update
    set casas_total = excluded.casas_total,
        casas_feitas = excluded.casas_feitas,
        casas_nao_encontradas = excluded.casas_nao_encontradas,
        casas_pendentes = excluded.casas_pendentes,
        dirigente_id = excluded.dirigente_id,
        ocorreu_em = excluded.ocorreu_em;

  if inteiro then
    insert into public.territorio_atividades
      (congregacao_id, trabalho_id, territorio_id, divisao_id, territorio_inteiro, dirigente_id, ocorreu_em,
       casas_total, casas_feitas, casas_nao_encontradas, casas_pendentes)
    select c, id_trabalho, territorio_trabalhado, null, true, dirigente, ocorreu,
           n.total, n.feitas, n.nao_encontradas, n.pendentes
    from public.contar_casas_atividade(id_trabalho, territorio_trabalhado, null) n
    on conflict (trabalho_id) where territorio_inteiro do update
      set casas_total = excluded.casas_total,
          casas_feitas = excluded.casas_feitas,
          casas_nao_encontradas = excluded.casas_nao_encontradas,
          casas_pendentes = excluded.casas_pendentes,
          dirigente_id = excluded.dirigente_id,
          ocorreu_em = excluded.ocorreu_em;
  end if;

  -- Todas as unidades cobertas: fecha o ciclo e o território recomeça.
  if (inteiro or cardinality(quadras) > 0) and public.territorio_completo(territorio_trabalhado) then
    update public.territorios
    set ciclo_inicio = now(), ciclo_concluido_em = now()
    where id = territorio_trabalhado;
    ciclo_fechou := true;
  end if;

  return jsonb_build_object('diferente', mudou, 'ciclo_concluido', ciclo_fechou);
end;
$$;

revoke execute on function public.registrar_trabalho(bigint, date, uuid, uuid, boolean, text, jsonb, uuid[]) from public, anon;
grant execute on function public.registrar_trabalho(bigint, date, uuid, uuid, boolean, text, jsonb, uuid[]) to authenticated;

-- Atividades que já estavam concluídas (cópia, uma vez) -----------------------------------
insert into public.territorio_atividades
  (congregacao_id, trabalho_id, territorio_id, divisao_id, territorio_inteiro, dirigente_id, ocorreu_em,
   registrado_em, casas_total, casas_feitas, casas_nao_encontradas, casas_pendentes)
select w.congregacao_id, w.id, w.territorio_id, w.divisao_id, w.territorio_inteiro, w.dirigente_id,
       coalesce(((w.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo', w.criado_em),
       w.criado_em, n.total, n.feitas, n.nao_encontradas, n.pendentes
from public.territorio_trabalhos w
left join public.saidas_campo s on s.id = w.saida_id
cross join lateral public.contar_casas_atividade(w.id, w.territorio_id, w.divisao_id) n
where w.concluida
  and not exists (select 1 from public.territorio_atividades a where a.trabalho_id = w.id);

-- Análise de territórios -----------------------------------------------------------------
-- Comissão de serviço, servo de territórios (cuida_territorios_da) e superintendentes de grupo.
create or replace function public.analisa_territorios_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.cuida_territorios_da(congregacao) or public.sou_sg_da(congregacao);
$$;

revoke execute on function public.analisa_territorios_da(integer) from public, anon, authenticated;

-- Atividades por data (desde/ate, dia local de Brasília) ou só a última de cada unidade.
create or replace function public.analise_atividades(desde date, ate date, so_ultimas boolean default false)
returns table (
  atividade_id uuid,
  territorio_id uuid,
  territorio_numero text,
  territorio_nome text,
  divisao_id uuid,
  divisao_nome text,
  divisao_ordem integer,
  territorio_inteiro boolean,
  dirigente_nome text,
  data_local date,
  hora_local time,
  dia_semana integer,
  casas_total integer,
  casas_feitas integer,
  casas_nao_encontradas integer,
  casas_pendentes integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.analisa_territorios_da(c) then
    raise exception 'Você não tem acesso à análise dos territórios.' using errcode = 'insufficient_privilege';
  end if;

  return query
  with base as (
    select a.id as aid, a.territorio_id as tid, a.divisao_id as did, a.territorio_inteiro as inteiro,
           a.dirigente_id as pid, a.ocorreu_em, a.casas_total as ct, a.casas_feitas as cf,
           a.casas_nao_encontradas as cn, a.casas_pendentes as cp,
           (a.ocorreu_em at time zone 'America/Sao_Paulo') as quando
    from public.territorio_atividades a
    where a.congregacao_id = c
  ),
  escolhidas as (
    select * from base b
    where (not so_ultimas and b.quando::date between desde and ate)
    union all
    select u.* from (
      select distinct on (b.tid, coalesce(b.did, '00000000-0000-0000-0000-000000000000'::uuid)) b.*
      from base b
      order by b.tid, coalesce(b.did, '00000000-0000-0000-0000-000000000000'::uuid), b.ocorreu_em desc
    ) u
    where so_ultimas
  )
  select e.aid, e.tid, t.numero, t.nome, e.did, d.nome, d.ordem, e.inteiro, p.nome,
         e.quando::date, e.quando::time, extract(isodow from e.quando)::integer,
         e.ct, e.cf, e.cn, e.cp
  from escolhidas e
  join public.territorios t on t.id = e.tid
  left join public.territorio_divisoes d on d.id = e.did
  left join public.pessoas p on p.id = e.pid and p.congregacao_id = c
  order by e.ocorreu_em desc
  limit 3000;
end;
$$;

revoke execute on function public.analise_atividades(date, date, boolean) from public, anon;
grant execute on function public.analise_atividades(date, date, boolean) to authenticated;

-- Mapa das atividades: contornos dos territórios/quadras e o estado de cada casa na atividade
-- (feito, nao_encontrado, pendente ou nao_visitar). Prédio: feito se todas as unidades estão
-- feitas, pendente se alguma falta, nao_encontrado nos demais casos.
create or replace function public.analise_mapa(atividades uuid[])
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
  if c is null or not public.analisa_territorios_da(c) then
    raise exception 'Você não tem acesso à análise dos territórios.' using errcode = 'insufficient_privilege';
  end if;
  if atividades is null or cardinality(atividades) = 0 then
    return jsonb_build_object('territorios', '[]'::jsonb, 'casas', '[]'::jsonb);
  end if;
  if cardinality(atividades) > 400 then
    raise exception 'Atividades demais para o mapa.';
  end if;

  with ativ as (
    select a.id, a.trabalho_id, a.territorio_id, a.divisao_id, a.territorio_inteiro
    from public.territorio_atividades a
    where a.id = any (atividades) and a.congregacao_id = c
  ),
  casas as (
    select av.id as atividade_id, i.id as imovel_id, i.tipo, i.contorno, i.nao_visitar,
           case
             when i.nao_visitar then 'nao_visitar'
             when i.tipo = 'predio' and exists (select 1 from public.territorio_imoveis u where u.predio_id = i.id) then (
               select case
                        when count(*) = 0 then 'nao_visitar'
                        when bool_or(k.estado is null) then 'pendente'
                        when bool_and(k.estado = 'feito') then 'feito'
                        else 'nao_encontrado'
                      end
               from public.territorio_imoveis u
               left join public.territorio_trabalho_casas k on k.trabalho_id = av.trabalho_id and k.imovel_id = u.id
               where u.predio_id = i.id and not u.nao_visitar)
             else coalesce(k2.estado, 'pendente')
           end as estado
    from ativ av
    join public.territorio_imoveis i on i.territorio_id = av.territorio_id
      and (av.divisao_id is null or i.divisao_id = av.divisao_id)
    left join public.territorio_trabalho_casas k2 on k2.trabalho_id = av.trabalho_id and k2.imovel_id = i.id
    where i.tipo in ('casa', 'moradia_irmao', 'salao', 'predio')
  )
  select jsonb_build_object(
    'territorios', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'numero', t.numero, 'nome', t.nome,
        'limite', extensions.st_asgeojson(t.limite, 6)::jsonb,
        'divisoes', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', d.id, 'nome', d.nome, 'ordem', d.ordem,
            'contorno', extensions.st_asgeojson(d.contorno, 6)::jsonb) order by d.ordem, d.id)
          from public.territorio_divisoes d where d.territorio_id = t.id), '[]'::jsonb)))
      from public.territorios t
      where t.id in (select territorio_id from ativ)), '[]'::jsonb),
    'casas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'atividade', ca.atividade_id, 'id', ca.imovel_id, 'tipo', ca.tipo, 'estado', ca.estado,
        'contorno', extensions.st_asgeojson(ca.contorno, 6)::jsonb))
      from casas ca), '[]'::jsonb)
  ) into resultado;
  return resultado;
end;
$$;

revoke execute on function public.analise_mapa(uuid[]) from public, anon;
grant execute on function public.analise_mapa(uuid[]) to authenticated;

-- Território para o campo: agora com as quadras já dadas como feitas neste registro.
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
    'quadras_feitas', coalesce((
      select jsonb_agg(a.divisao_id)
      from public.territorio_atividades a
      join public.territorio_trabalhos w on w.id = a.trabalho_id
      where w.saida_id = saida and w.semana = semana_ref and w.territorio_id = t.id
        and a.divisao_id is not null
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

revoke execute on function public.territorio_para_campo(uuid, bigint, date) from public, anon;
grant execute on function public.territorio_para_campo(uuid, bigint, date) to authenticated;

-- =====================================================================
-- 049: Territórios visíveis a todos e cobertura editada pelo SS e pelo servo de territórios
--   * Todo publicador ativo vê os territórios (mapa, quadras e casas) em "Usar em campo",
--     só para ler: territorios_leitura e territorio_leitura. Sem observações, sem o estado
--     de nenhum registro e, para quem não vê os "não visitar" (dirigentes de campo, SGs e
--     quem cuida), sem essa marca. Marcar como feito continua só com o dirigente da saída
--     e os capitães.
--   * Cobertura manual: o superintendente de serviço e o servo de territórios (edita_cobertura_da)
--     informam, a qualquer hora, que uma quadra (ou o território) foi feita, SEMPRE com data e
--     hora (registrar_cobertura), e desfazem uma cobertura (desfazer_cobertura). A cobertura
--     manual cria um registro sem saída (saida_id nulo), com as casas da unidade como feitas,
--     e conta no ciclo só se a data for do ciclo atual.
--   * analise_atividades passa a informar se o registro foi manual e quem o informou.
-- =====================================================================

-- Leitura dos territórios por qualquer publicador ------------------------------------
create or replace function public.pode_ver_territorios_leitura()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.minha_pessoa_id() is not null and public.minha_congregacao_id() is not null;
$$;

revoke execute on function public.pode_ver_territorios_leitura() from public, anon, authenticated;

create or replace function public.territorios_leitura()
returns table (id uuid, numero text, nome text, tipo text, divisoes jsonb, casas integer)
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
         (select count(*)::integer from public.territorio_imoveis i where i.territorio_id = t.id and i.marcavel and not i.nao_visitar)
  from public.territorios t
  where t.congregacao_id = c
  order by length(t.numero), t.numero;
end;
$$;

revoke execute on function public.territorios_leitura() from public, anon;
grant execute on function public.territorios_leitura() to authenticated;

create or replace function public.territorio_leitura(territorio uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  ve_nao_visitar boolean;
  resultado jsonb;
begin
  if not public.pode_ver_territorios_leitura() then
    raise exception 'Você não tem acesso aos territórios.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.territorios t where t.id = territorio and t.congregacao_id = c) then
    raise exception 'Território não encontrado.';
  end if;
  ve_nao_visitar := coalesce(public.ve_territorios_da(c), false);

  select jsonb_build_object(
    'id', t.id, 'numero', t.numero, 'nome', t.nome, 'tipo', t.tipo,
    'limite', extensions.st_asgeojson(t.limite, 7)::jsonb,
    'divisoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'nome', d.nome, 'ordem', d.ordem,
        'contorno', extensions.st_asgeojson(d.contorno, 7)::jsonb) order by d.ordem, d.id)
      from public.territorio_divisoes d where d.territorio_id = t.id
    ), '[]'::jsonb),
    'quadras_feitas', '[]'::jsonb,
    'casas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'contorno', extensions.st_asgeojson(i.contorno, 7)::jsonb, 'numero', i.numero,
        'observacoes', null,
        'nao_visitar', i.nao_visitar and ve_nao_visitar, 'tipo', i.tipo,
        'divisao_id', i.divisao_id, 'pai_id', coalesce(i.predio_id, i.condominio_id), 'nome', i.nome,
        'bloco', i.bloco, 'andar', i.andar, 'marcavel', i.marcavel, 'estado', null
      ) order by i.criado_em, i.id)
      from public.territorio_imoveis i
      where i.territorio_id = t.id
    ), '[]'::jsonb)
  )
  into resultado
  from public.territorios t
  where t.id = territorio;
  return resultado;
end;
$$;

revoke execute on function public.territorio_leitura(uuid) from public, anon;
grant execute on function public.territorio_leitura(uuid) to authenticated;

-- Cobertura manual ------------------------------------------------------------------------
-- Superintendente de serviço e servo de territórios.
create or replace function public.edita_cobertura_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.superintendente_servico_da(congregacao)
    or exists (
      select 1
      from public.servos_designados s
      join public.pessoas p on p.id = s.pessoa_id
      where s.congregacao_id = congregacao
        and s.funcao = 'servo_territorios'
        and p.usuario_id = (select auth.uid())
        and p.ativo
    );
$$;

revoke execute on function public.edita_cobertura_da(integer) from public, anon, authenticated;

-- Para a tela: o login atual edita a cobertura?
create or replace function public.posso_editar_cobertura()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.edita_cobertura_da(public.minha_congregacao_id()), false);
$$;

revoke execute on function public.posso_editar_cobertura() from public, anon;
grant execute on function public.posso_editar_cobertura() to authenticated;

-- A última cobertura de cada unidade (quadra, ou o território sem quadras) de um território.
create or replace function public.cobertura_territorio(territorio uuid)
returns table (
  divisao_id uuid,
  divisao_nome text,
  divisao_ordem integer,
  atividade_id uuid,
  data_local date,
  hora_local time,
  manual boolean,
  no_ciclo boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.edita_cobertura_da(c) then
    raise exception 'Só o superintendente de serviço e o servo de territórios editam a cobertura.'
      using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.territorios t where t.id = territorio and t.congregacao_id = c) then
    raise exception 'Território não encontrado.';
  end if;
  return query
  with unidades as (
    select d.id as did, d.nome as dnome, d.ordem as dordem
    from public.territorio_divisoes d where d.territorio_id = territorio
    union all
    select null::uuid, null::text, 0
    where not exists (select 1 from public.territorio_divisoes d where d.territorio_id = territorio)
  )
  select u.did, u.dnome, u.dordem, a.id,
         (a.ocorreu_em at time zone 'America/Sao_Paulo')::date,
         (a.ocorreu_em at time zone 'America/Sao_Paulo')::time,
         (w.saida_id is null),
         (a.registrado_em > te.ciclo_inicio)
  from unidades u
  join public.territorios te on te.id = territorio
  left join lateral (
    select x.id, x.ocorreu_em, x.registrado_em, x.trabalho_id
    from public.territorio_atividades x
    where x.territorio_id = territorio
      and (x.territorio_inteiro or (u.did is not null and x.divisao_id = u.did))
    order by x.ocorreu_em desc
    limit 1
  ) a on true
  left join public.territorio_trabalhos w on w.id = a.trabalho_id
  order by u.dordem, u.did;
end;
$$;

revoke execute on function public.cobertura_territorio(uuid) from public, anon;
grant execute on function public.cobertura_territorio(uuid) to authenticated;

-- Marca uma quadra (ou o território inteiro, com divisao nulo) como feita numa data e hora.
create or replace function public.registrar_cobertura(
  territorio_coberto uuid,
  divisao_coberta uuid,
  data_cobertura date,
  hora_cobertura time
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  ocorreu timestamptz;
  id_trabalho uuid;
  ciclo_fechou boolean := false;
begin
  if c is null or not public.edita_cobertura_da(c) then
    raise exception 'Só o superintendente de serviço e o servo de territórios editam a cobertura.'
      using errcode = 'insufficient_privilege';
  end if;
  if data_cobertura is null then
    raise exception 'Informe a data da cobertura.';
  end if;
  if data_cobertura > hoje then
    raise exception 'A data da cobertura não pode ser futura.';
  end if;
  if data_cobertura < date '2000-01-01' then
    raise exception 'Data da cobertura inválida.';
  end if;
  ocorreu := ((data_cobertura + coalesce(hora_cobertura, time '09:00')) at time zone 'America/Sao_Paulo');
  if ocorreu > now() then
    raise exception 'A hora da cobertura ainda não chegou.';
  end if;

  -- Um registro por vez em cada território (o fechamento do ciclo vê tudo).
  perform 1 from public.territorios t where t.id = territorio_coberto and t.congregacao_id = c for update;
  if not found then
    raise exception 'Território não encontrado.';
  end if;
  if divisao_coberta is not null and not exists (
    select 1 from public.territorio_divisoes v where v.id = divisao_coberta and v.territorio_id = territorio_coberto
  ) then
    raise exception 'A quadra não pertence a este território.';
  end if;

  insert into public.territorio_trabalhos
    (congregacao_id, saida_id, semana, territorio_id, divisao_id, territorio_inteiro, dirigente_id,
     concluida, diferente, motivo, registrado_por, criado_em, atualizado_em)
  values
    (c, null, date_trunc('week', data_cobertura::timestamp)::date, territorio_coberto, divisao_coberta, divisao_coberta is null,
     null, true, false, 'Cobertura informada pela administração dos territórios.', auth.uid(), ocorreu, now())
  returning id into id_trabalho;

  insert into public.territorio_trabalho_casas (trabalho_id, imovel_id, estado)
  select id_trabalho, i.id, 'feito'
  from public.territorio_imoveis i
  where i.territorio_id = territorio_coberto
    and i.marcavel
    and not i.nao_visitar
    and (divisao_coberta is null or i.divisao_id = divisao_coberta);

  insert into public.territorio_atividades
    (congregacao_id, trabalho_id, territorio_id, divisao_id, territorio_inteiro, dirigente_id, ocorreu_em,
     registrado_em, casas_total, casas_feitas, casas_nao_encontradas, casas_pendentes)
  select c, id_trabalho, territorio_coberto, divisao_coberta, divisao_coberta is null, null, ocorreu,
         least(ocorreu, now()), n.total, n.feitas, n.nao_encontradas, n.pendentes
  from public.contar_casas_atividade(id_trabalho, territorio_coberto, divisao_coberta) n;

  if public.territorio_completo(territorio_coberto) then
    update public.territorios
    set ciclo_inicio = now(), ciclo_concluido_em = now()
    where id = territorio_coberto;
    ciclo_fechou := true;
  end if;

  return jsonb_build_object('ciclo_concluido', ciclo_fechou);
end;
$$;

revoke execute on function public.registrar_cobertura(uuid, uuid, date, time) from public, anon;
grant execute on function public.registrar_cobertura(uuid, uuid, date, time) to authenticated;

-- Desfaz uma cobertura (a quadra volta a ficar pendente no ciclo; um ciclo já fechado não reabre).
create or replace function public.desfazer_cobertura(atividade uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  a public.territorio_atividades%rowtype;
  w public.territorio_trabalhos%rowtype;
begin
  if c is null or not public.edita_cobertura_da(c) then
    raise exception 'Só o superintendente de serviço e o servo de territórios editam a cobertura.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.territorio_atividades x where x.id = atividade and x.congregacao_id = c;
  if not found then
    raise exception 'Cobertura não encontrada.';
  end if;
  select * into w from public.territorio_trabalhos t where t.id = a.trabalho_id;

  delete from public.territorio_atividades x where x.id = a.id;
  if w.saida_id is null then
    -- Cobertura manual: o registro some junto.
    delete from public.territorio_trabalhos t where t.id = w.id;
  elsif w.divisao_id is not distinct from a.divisao_id then
    update public.territorio_trabalhos t set concluida = false, atualizado_em = now() where t.id = w.id;
  end if;
end;
$$;

revoke execute on function public.desfazer_cobertura(uuid) from public, anon;
grant execute on function public.desfazer_cobertura(uuid) to authenticated;

-- Análise: agora com "manual" e quem informou -------------------------------------------------
drop function if exists public.analise_atividades(date, date, boolean);

create or replace function public.analise_atividades(desde date, ate date, so_ultimas boolean default false)
returns table (
  atividade_id uuid,
  territorio_id uuid,
  territorio_numero text,
  territorio_nome text,
  divisao_id uuid,
  divisao_nome text,
  divisao_ordem integer,
  territorio_inteiro boolean,
  dirigente_nome text,
  data_local date,
  hora_local time,
  dia_semana integer,
  casas_total integer,
  casas_feitas integer,
  casas_nao_encontradas integer,
  casas_pendentes integer,
  manual boolean,
  informado_por text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.analisa_territorios_da(c) then
    raise exception 'Você não tem acesso à análise dos territórios.' using errcode = 'insufficient_privilege';
  end if;

  return query
  with base as (
    select a.id as aid, a.trabalho_id as wid, a.territorio_id as tid, a.divisao_id as did,
           a.territorio_inteiro as inteiro, a.dirigente_id as pid, a.ocorreu_em,
           a.casas_total as ct, a.casas_feitas as cf, a.casas_nao_encontradas as cn, a.casas_pendentes as cp,
           (a.ocorreu_em at time zone 'America/Sao_Paulo') as quando
    from public.territorio_atividades a
    where a.congregacao_id = c
  ),
  escolhidas as (
    select * from base b
    where (not so_ultimas and b.quando::date between desde and ate)
    union all
    select u.* from (
      select distinct on (b.tid, coalesce(b.did, '00000000-0000-0000-0000-000000000000'::uuid)) b.*
      from base b
      order by b.tid, coalesce(b.did, '00000000-0000-0000-0000-000000000000'::uuid), b.ocorreu_em desc
    ) u
    where so_ultimas
  )
  select e.aid, e.tid, t.numero, t.nome, e.did, d.nome, d.ordem, e.inteiro, p.nome,
         e.quando::date, e.quando::time, extract(isodow from e.quando)::integer,
         e.ct, e.cf, e.cn, e.cp,
         (w.saida_id is null),
         case when w.saida_id is null then q.nome end
  from escolhidas e
  join public.territorios t on t.id = e.tid
  left join public.territorio_divisoes d on d.id = e.did
  left join public.pessoas p on p.id = e.pid and p.congregacao_id = c
  left join public.territorio_trabalhos w on w.id = e.wid
  left join public.pessoas q on q.usuario_id = w.registrado_por and q.congregacao_id = c
  order by e.ocorreu_em desc
  limit 3000;
end;
$$;

revoke execute on function public.analise_atividades(date, date, boolean) from public, anon;
grant execute on function public.analise_atividades(date, date, boolean) to authenticated;

-- =====================================================================
-- 050: Saída em curso e mapa geral dos territórios
--   * saidas_campo.duracao_minutos: quanto dura a saída (padrão 120 min; de 15 a 480). Com ela o
--     app sabe se uma saída está em curso (de 15 min antes do horário até o fim).
--   * saida_em_curso(): saídas da congregação com território designado nesta semana que estão em
--     curso agora (horário de Brasília). Qualquer publicador com cadastro lê (só o que já é aberto
--     a todos: qual território foi designado a cada saída).
--   * territorios_leitura_limites(): o contorno de todos os territórios, para o mapa geral de
--     "Usar em campo" (só leitura, qualquer publicador com cadastro).
-- =====================================================================

alter table public.saidas_campo
  add column if not exists duracao_minutos smallint not null default 120;

alter table public.saidas_campo drop constraint if exists saidas_campo_duracao_check;
alter table public.saidas_campo add constraint saidas_campo_duracao_check
  check (duracao_minutos between 15 and 480);

create or replace function public.saida_em_curso()
returns table (saida_id bigint, semana date, territorio_id uuid, divisao_id uuid)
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
  select s.id, d.semana, d.territorio_id, d.divisao_id
  from public.territorio_designacoes d
  join public.saidas_campo s on s.id = d.saida_id
  where d.congregacao_id = c
    and d.semana = public.segunda_br()
    and now() between
          (((d.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo') - interval '15 minutes'
      and (((d.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo')
          + make_interval(mins => s.duracao_minutos)
  order by s.dia_semana, s.horario;
end;
$$;

revoke execute on function public.saida_em_curso() from public, anon;
grant execute on function public.saida_em_curso() to authenticated;

create or replace function public.territorios_leitura_limites()
returns table (id uuid, numero text, nome text, tipo text, limite jsonb)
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
  select t.id, t.numero, t.nome, t.tipo, extensions.st_asgeojson(t.limite, 6)::jsonb
  from public.territorios t
  where t.congregacao_id = c
  order by length(t.numero), t.numero;
end;
$$;

revoke execute on function public.territorios_leitura_limites() from public, anon;
grant execute on function public.territorios_leitura_limites() to authenticated;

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

-- =====================================================================
-- 052: Ajustes da revisão das migrações 049 a 051
--   * territorio_trabalhos.manual: a cobertura informada pela administração dos territórios agora
--     tem marca própria (antes se deduzia de saida_id nulo, que também acontece quando a saída é
--     excluída). cobertura_territorio, analise_atividades e desfazer_cobertura usam a marca.
--   * desfazer_cobertura só desfaz cobertura manual: o registro de uma saída de campo não é apagado.
--   * dirigente_efetivo confere a congregação do dirigente do encontro.
--   * encontros_dirigentes: revoke de anon (como as demais tabelas).
--   * designar_territorio: designar à mão um território de outro grupo de campo à saída de um grupo
--     é recusado (a sequência automática já respeitava o grupo).
-- =====================================================================

alter table public.territorio_trabalhos add column if not exists manual boolean not null default false;

update public.territorio_trabalhos
set manual = true
where saida_id is null and not manual and motivo = 'Cobertura informada pela administração dos territórios.';

revoke all on public.encontros_dirigentes from anon;

create or replace function public.registrar_cobertura(
  territorio_coberto uuid,
  divisao_coberta uuid,
  data_cobertura date,
  hora_cobertura time
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  ocorreu timestamptz;
  id_trabalho uuid;
  ciclo_fechou boolean := false;
begin
  if c is null or not public.edita_cobertura_da(c) then
    raise exception 'Só o superintendente de serviço e o servo de territórios editam a cobertura.'
      using errcode = 'insufficient_privilege';
  end if;
  if data_cobertura is null then
    raise exception 'Informe a data da cobertura.';
  end if;
  if data_cobertura > hoje then
    raise exception 'A data da cobertura não pode ser futura.';
  end if;
  if data_cobertura < date '2000-01-01' then
    raise exception 'Data da cobertura inválida.';
  end if;
  ocorreu := ((data_cobertura + coalesce(hora_cobertura, time '09:00')) at time zone 'America/Sao_Paulo');
  if ocorreu > now() then
    raise exception 'A hora da cobertura ainda não chegou.';
  end if;

  -- Um registro por vez em cada território (o fechamento do ciclo vê tudo).
  perform 1 from public.territorios t where t.id = territorio_coberto and t.congregacao_id = c for update;
  if not found then
    raise exception 'Território não encontrado.';
  end if;
  if divisao_coberta is not null and not exists (
    select 1 from public.territorio_divisoes v where v.id = divisao_coberta and v.territorio_id = territorio_coberto
  ) then
    raise exception 'A quadra não pertence a este território.';
  end if;

  insert into public.territorio_trabalhos
    (congregacao_id, saida_id, semana, territorio_id, divisao_id, territorio_inteiro, dirigente_id,
     concluida, diferente, motivo, registrado_por, criado_em, atualizado_em, manual)
  values
    (c, null, date_trunc('week', data_cobertura::timestamp)::date, territorio_coberto, divisao_coberta, divisao_coberta is null,
     null, true, false, 'Cobertura informada pela administração dos territórios.', auth.uid(), ocorreu, now(), true)
  returning id into id_trabalho;

  insert into public.territorio_trabalho_casas (trabalho_id, imovel_id, estado)
  select id_trabalho, i.id, 'feito'
  from public.territorio_imoveis i
  where i.territorio_id = territorio_coberto
    and i.marcavel
    and not i.nao_visitar
    and (divisao_coberta is null or i.divisao_id = divisao_coberta);

  insert into public.territorio_atividades
    (congregacao_id, trabalho_id, territorio_id, divisao_id, territorio_inteiro, dirigente_id, ocorreu_em,
     registrado_em, casas_total, casas_feitas, casas_nao_encontradas, casas_pendentes)
  select c, id_trabalho, territorio_coberto, divisao_coberta, divisao_coberta is null, null, ocorreu,
         least(ocorreu, now()), n.total, n.feitas, n.nao_encontradas, n.pendentes
  from public.contar_casas_atividade(id_trabalho, territorio_coberto, divisao_coberta) n;

  if public.territorio_completo(territorio_coberto) then
    update public.territorios
    set ciclo_inicio = now(), ciclo_concluido_em = now()
    where id = territorio_coberto;
    ciclo_fechou := true;
  end if;

  return jsonb_build_object('ciclo_concluido', ciclo_fechou);
end;
$$;
revoke execute on function public.registrar_cobertura(uuid, uuid, date, time) from public, anon;
grant execute on function public.registrar_cobertura(uuid, uuid, date, time) to authenticated;

create or replace function public.cobertura_territorio(territorio uuid)
returns table (
  divisao_id uuid,
  divisao_nome text,
  divisao_ordem integer,
  atividade_id uuid,
  data_local date,
  hora_local time,
  manual boolean,
  no_ciclo boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.edita_cobertura_da(c) then
    raise exception 'Só o superintendente de serviço e o servo de territórios editam a cobertura.'
      using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.territorios t where t.id = territorio and t.congregacao_id = c) then
    raise exception 'Território não encontrado.';
  end if;
  return query
  with unidades as (
    select d.id as did, d.nome as dnome, d.ordem as dordem
    from public.territorio_divisoes d where d.territorio_id = territorio
    union all
    select null::uuid, null::text, 0
    where not exists (select 1 from public.territorio_divisoes d where d.territorio_id = territorio)
  )
  select u.did, u.dnome, u.dordem, a.id,
         (a.ocorreu_em at time zone 'America/Sao_Paulo')::date,
         (a.ocorreu_em at time zone 'America/Sao_Paulo')::time,
         w.manual,
         (a.registrado_em > te.ciclo_inicio)
  from unidades u
  join public.territorios te on te.id = territorio
  left join lateral (
    select x.id, x.ocorreu_em, x.registrado_em, x.trabalho_id
    from public.territorio_atividades x
    where x.territorio_id = territorio
      and (x.territorio_inteiro or (u.did is not null and x.divisao_id = u.did))
    order by x.ocorreu_em desc
    limit 1
  ) a on true
  left join public.territorio_trabalhos w on w.id = a.trabalho_id
  order by u.dordem, u.did;
end;
$$;
revoke execute on function public.cobertura_territorio(uuid) from public, anon;
grant execute on function public.cobertura_territorio(uuid) to authenticated;

create or replace function public.desfazer_cobertura(atividade uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
  a public.territorio_atividades%rowtype;
  w public.territorio_trabalhos%rowtype;
begin
  if c is null or not public.edita_cobertura_da(c) then
    raise exception 'Só o superintendente de serviço e o servo de territórios editam a cobertura.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.territorio_atividades x where x.id = atividade and x.congregacao_id = c;
  if not found then
    raise exception 'Cobertura não encontrada.';
  end if;
  select * into w from public.territorio_trabalhos t where t.id = a.trabalho_id;
  if not w.manual then
    raise exception 'Cobertura de saída de campo não se desfaz pela administração dos territórios.';
  end if;

  delete from public.territorio_atividades x where x.id = a.id;
  if w.saida_id is null then
    -- Cobertura manual: o registro some junto.
    delete from public.territorio_trabalhos t where t.id = w.id;
  elsif w.divisao_id is not distinct from a.divisao_id then
    update public.territorio_trabalhos t set concluida = false, atualizado_em = now() where t.id = w.id;
  end if;
end;
$$;
revoke execute on function public.desfazer_cobertura(uuid) from public, anon;
grant execute on function public.desfazer_cobertura(uuid) to authenticated;

create or replace function public.analise_atividades(desde date, ate date, so_ultimas boolean default false)
returns table (
  atividade_id uuid,
  territorio_id uuid,
  territorio_numero text,
  territorio_nome text,
  divisao_id uuid,
  divisao_nome text,
  divisao_ordem integer,
  territorio_inteiro boolean,
  dirigente_nome text,
  data_local date,
  hora_local time,
  dia_semana integer,
  casas_total integer,
  casas_feitas integer,
  casas_nao_encontradas integer,
  casas_pendentes integer,
  manual boolean,
  informado_por text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.analisa_territorios_da(c) then
    raise exception 'Você não tem acesso à análise dos territórios.' using errcode = 'insufficient_privilege';
  end if;

  return query
  with base as (
    select a.id as aid, a.trabalho_id as wid, a.territorio_id as tid, a.divisao_id as did,
           a.territorio_inteiro as inteiro, a.dirigente_id as pid, a.ocorreu_em,
           a.casas_total as ct, a.casas_feitas as cf, a.casas_nao_encontradas as cn, a.casas_pendentes as cp,
           (a.ocorreu_em at time zone 'America/Sao_Paulo') as quando
    from public.territorio_atividades a
    where a.congregacao_id = c
  ),
  escolhidas as (
    select * from base b
    where (not so_ultimas and b.quando::date between desde and ate)
    union all
    select u.* from (
      select distinct on (b.tid, coalesce(b.did, '00000000-0000-0000-0000-000000000000'::uuid)) b.*
      from base b
      order by b.tid, coalesce(b.did, '00000000-0000-0000-0000-000000000000'::uuid), b.ocorreu_em desc
    ) u
    where so_ultimas
  )
  select e.aid, e.tid, t.numero, t.nome, e.did, d.nome, d.ordem, e.inteiro, p.nome,
         e.quando::date, e.quando::time, extract(isodow from e.quando)::integer,
         e.ct, e.cf, e.cn, e.cp,
         w.manual,
         case when w.manual then q.nome end
  from escolhidas e
  join public.territorios t on t.id = e.tid
  left join public.territorio_divisoes d on d.id = e.did
  left join public.pessoas p on p.id = e.pid and p.congregacao_id = c
  left join public.territorio_trabalhos w on w.id = e.wid
  left join public.pessoas q on q.usuario_id = w.registrado_por and q.congregacao_id = c
  order by e.ocorreu_em desc
  limit 3000;
end;
$$;
revoke execute on function public.analise_atividades(date, date, boolean) from public, anon;
grant execute on function public.analise_atividades(date, date, boolean) to authenticated;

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
      where e.encontro_id = s.encontro_id and e.semana = semana_ref
        and e.congregacao_id = s.congregacao_id),
    s.encontro_dirigente_fixo_id
  )
  from public.saidas_campo s
  left join public.designacoes_campo d on d.saida_id = s.id and d.semana = semana_ref
  where s.id = saida;
$$;
revoke execute on function public.dirigente_efetivo(bigint, date) from public, anon, authenticated;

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
    if grupo_da_saida is not null and exists (
      select 1 from public.territorios t
      where t.id = alvo_territorio and t.grupo_id is not null and t.grupo_id <> grupo_da_saida
    ) then
      raise exception 'Este território é de outro grupo de campo.';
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

-- ---------------------------------------------------------------------
-- =====================================================================
-- 054: Saídas de campo avulsas e anulação de saídas por evento
--   * saidas_campo.data: saída avulsa (feriado, visita do superintendente, outra ocasião).
--     Só existe na semana da data; o dia da semana vem da data (e não alterna local).
--     saidas_campo.descricao: o motivo ("Feriado", "Saída com o superintendente"…).
--   * semanas_reuniao.assembleia_data: o dia da assembleia (dentro da semana do evento).
--   * saida_vale_na_semana(saida, semana): a regra única de quais saídas valem numa semana:
--       - avulsa: só na semana da data;
--       - visita do superintendente: as saídas normais da semana são anuladas (valem as avulsas);
--       - congresso: sexta, sábado e domingo são anulados (todas as saídas);
--       - assembleia: as saídas do dia da assembleia são anuladas.
--     É usada por sou_dirigente, designar_territorios_semana e saida_em_curso.
--   * definir_assembleia_data(): grava o dia da assembleia (quem edita as reuniões).
-- =====================================================================

alter table public.saidas_campo
  add column if not exists data date,
  add column if not exists descricao text;

alter table public.saidas_campo drop constraint if exists saidas_campo_descricao_check;
alter table public.saidas_campo add constraint saidas_campo_descricao_check
  check (descricao is null or char_length(descricao) <= 80);

alter table public.saidas_campo drop constraint if exists saidas_campo_data_check;
alter table public.saidas_campo add constraint saidas_campo_data_check
  check (data is null or (extract(isodow from data) = dia_semana and local <> 'alternado'));

create index if not exists saidas_campo_data_idx on public.saidas_campo (congregacao_id, data) where data is not null;

alter table public.semanas_reuniao
  add column if not exists assembleia_data date;

alter table public.semanas_reuniao drop constraint if exists semanas_reuniao_assembleia_data_check;
alter table public.semanas_reuniao add constraint semanas_reuniao_assembleia_data_check
  check (assembleia_data is null or (assembleia_data between semana and semana + 6));

-- A data da assembleia só vale com o evento "assembleia".
create or replace function public.limpar_data_assembleia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.evento <> 'assembleia' then
    new.assembleia_data := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.limpar_data_assembleia() from public, anon, authenticated;

drop trigger if exists semanas_reuniao_data_assembleia on public.semanas_reuniao;
create trigger semanas_reuniao_data_assembleia
  before insert or update on public.semanas_reuniao
  for each row execute function public.limpar_data_assembleia();

-- Saída avulsa: o dia da semana acompanha a data; avulsa não alterna.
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
  end if;
  if new.local <> 'alternado' then
    new.alternancia_inicio := null;
    new.alternancia_local := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_saida_campo() from public, anon, authenticated;

-- A saída vale nesta semana? (a semana é a segunda-feira)
create or replace function public.saida_vale_na_semana(saida bigint, semana_ref date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (s.data is null or s.data = semana_ref + (s.dia_semana - 1))
    and not (s.data is null and coalesce(w.evento, 'normal') = 'visita_superintendente')
    and not (coalesce(w.evento, 'normal') = 'congresso' and s.dia_semana >= 5)
    and not (coalesce(w.evento, 'normal') = 'assembleia'
             and w.assembleia_data is not null
             and w.assembleia_data = semana_ref + (s.dia_semana - 1))
  from public.saidas_campo s
  left join public.semanas_reuniao w on w.congregacao_id = s.congregacao_id and w.semana = semana_ref
  where s.id = saida;
$$;

revoke execute on function public.saida_vale_na_semana(bigint, date) from public, anon, authenticated;

-- Dirigente só de saída que vale na semana.
create or replace function public.sou_dirigente(saida bigint, semana_ref date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select semana_ref in (public.segunda_br(), public.segunda_br() - 7)
    and public.dirigente_efetivo(saida, semana_ref) is not distinct from public.minha_pessoa_id()
    and public.minha_pessoa_id() is not null
    and coalesce(public.saida_vale_na_semana(saida, semana_ref), false);
$$;

revoke execute on function public.sou_dirigente(bigint, date) from public, anon, authenticated;

-- Designar territórios da semana: pula saídas anuladas.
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
      and public.saida_vale_na_semana(sc.id, semana_ref)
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

-- Saída em curso: só as que valem na semana.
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
  return query
  select s.id, d.semana, d.territorio_id, d.divisao_id
  from public.territorio_designacoes d
  join public.saidas_campo s on s.id = d.saida_id
  where d.congregacao_id = c
    and d.semana = public.segunda_br()
    and (s.grupo_id is null or s.grupo_id = meu_grupo)
    and public.saida_vale_na_semana(s.id, d.semana)
    and now() between
          (((d.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo') - interval '15 minutes'
      and (((d.semana + (s.dia_semana - 1)) + s.horario) at time zone 'America/Sao_Paulo')
          + make_interval(mins => s.duracao_minutos)
  order by (s.grupo_id is null), s.dia_semana, s.horario;
end;
$$;

revoke execute on function public.saida_em_curso() from public, anon;
grant execute on function public.saida_em_curso() to authenticated;

-- Dia da assembleia (dentro da semana do evento).
create or replace function public.definir_assembleia_data(
  congregacao integer, semana_reuniao date, data_nova date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.pode_editar_designacoes(congregacao, 'meio_semana')
          or public.pode_editar_designacoes(congregacao, 'fim_semana')) then
    raise exception 'Você não edita as reuniões.' using errcode = 'insufficient_privilege';
  end if;
  if data_nova is not null and (data_nova < semana_reuniao or data_nova > semana_reuniao + 6) then
    raise exception 'A data da assembleia precisa estar dentro da semana.';
  end if;
  update public.semanas_reuniao
  set assembleia_data = data_nova, atualizado_em = now()
  where congregacao_id = congregacao and semana = semana_reuniao and evento = 'assembleia';
  if not found then
    raise exception 'Marque a semana como Assembleia antes de informar a data.';
  end if;
end;
$$;

revoke execute on function public.definir_assembleia_data(integer, date, date) from public, anon;
grant execute on function public.definir_assembleia_data(integer, date, date) to authenticated;

-- =====================================================================
-- 055: Ajustes da revisão da 054
--   * designar_territorio recusa saída anulada na semana (visita, congresso, assembleia) ou avulsa
--     de outra data: sem isso nascia designação fantasma que reserva quadra.
--   * saidas_campo.data limitada a 2000-01-01…2100-12-31.
--   * Efeito retroativo (a documentar): se a semana virar visita ou congresso depois de registros
--     feitos, sou_dirigente deixa de valer para a saída anulada dessa semana (só restringe acesso).
-- =====================================================================

alter table public.saidas_campo drop constraint if exists saidas_campo_data_check;
alter table public.saidas_campo add constraint saidas_campo_data_check
  check (data is null or (data between date '2000-01-01' and date '2100-12-31'
         and extract(isodow from data) = dia_semana and local <> 'alternado'));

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
  if not coalesce(public.saida_vale_na_semana(saida, semana_ref), false) then
    raise exception 'Esta saída não acontece nesta semana (anulada por evento ou avulsa de outra data).';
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
    if grupo_da_saida is not null and exists (
      select 1 from public.territorios t
      where t.id = alvo_territorio and t.grupo_id is not null and t.grupo_id <> grupo_da_saida
    ) then
      raise exception 'Este território é de outro grupo de campo.';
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

-- =====================================================================
-- 056: Testemunho público dentro da saída de campo
--   * Horário de TP ligado ao modelo da saída (tp_turnos.saida_id):
--       - saída fixa: o TP se repete toda semana (fixo = true, saida_id, semana nula);
--       - saída avulsa: o TP vale na data da saída (fixo = false, data = saidas_campo.data);
--       - os horários por semana de antes (saida_id + semana) continuam valendo.
--   * O período de TP fica dentro da janela da saída (horário até horário + duração), em múltiplos
--     de 15 minutos e com no mínimo 15 minutos.
--   * Vários equipamentos/locais na mesma saída só se houver unidades livres; com só uma unidade
--     livre, todos os horários de TP da saída usam o mesmo ponto.
--   * Saída anulada (visita, congresso, assembleia, avulsa de outra data) não ocupa equipamento e não
--     aparece: tp_vale_no_dia() entra na ocupação, nas faltas e na lista de horários.
--   * Excluir a saída exclui o TP dela (on delete cascade); ao excluir uma linha de um encontro de
--     vários grupos, o TP passa para outra linha do mesmo encontro.
--   * Mudar dia, horário, duração ou data da saída acerta o TP ligado (ou recusa, se ficar fora).
--   * tp_programacao(): todos os horários de TP para a tela de edição (fixos e avulsos de hoje em diante).
--   * tp_pontos.ferramentas: que tipos de trabalho cada ponto aceita (carrinho, display, mesa de publicações);
--     tp_salvar_turno recusa uma ferramenta que o ponto não aceita.
-- =====================================================================

-- Pontos: que ferramentas cada um aceita (os que já existem aceitam as três).
alter table public.tp_pontos
  add column if not exists ferramentas text[] not null default array['carrinho', 'display', 'mesa']::text[];
alter table public.tp_pontos drop constraint if exists tp_pontos_ferramentas_check;
alter table public.tp_pontos add constraint tp_pontos_ferramentas_check
  check (ferramentas <@ array['carrinho', 'display', 'mesa']::text[] and cardinality(ferramentas) >= 1);

drop function if exists public.tp_pontos_lista();
create or replace function public.tp_pontos_lista()
returns table (id uuid, nome text, lon double precision, lat double precision, observacoes text, ferramentas text[])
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
  select p.id, p.nome, extensions.st_x(p.local), extensions.st_y(p.local), p.observacoes, p.ferramentas
  from public.tp_pontos p where p.congregacao_id = c order by p.nome;
end;
$$;

revoke execute on function public.tp_pontos_lista() from public, anon;
grant execute on function public.tp_pontos_lista() to authenticated;

drop function if exists public.tp_salvar_ponto(uuid, text, double precision, double precision, text);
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
    -- Tirar um tipo do ponto não pode deixar horários marcados com ele.
    if exists (
      select 1 from public.tp_turnos t
      where t.ponto_id = ponto and t.congregacao_id = c and not (t.tipo = any (tipos))
        and ((t.fixo and (t.vigencia_ate is null or t.vigencia_ate >= (now() at time zone 'America/Sao_Paulo')::date)) or (not t.fixo and t.data >= (now() at time zone 'America/Sao_Paulo')::date))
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

-- A exclusão da saída leva o TP dela (antes, o TP virava um horário solto).
alter table public.tp_turnos drop constraint if exists tp_turnos_saida_id_fkey;
alter table public.tp_turnos add constraint tp_turnos_saida_id_fkey
  foreign key (saida_id) references public.saidas_campo (id) on delete cascade;

create index if not exists tp_turnos_saida_idx on public.tp_turnos (saida_id) where saida_id is not null;

-- O horário (de uma saída) vale neste dia? Sem saída, sempre.
create or replace function public.tp_vale_no_dia(saida bigint, dia date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select saida is null
    or coalesce(public.saida_vale_na_semana(saida, dia - (extract(isodow from dia)::integer - 1)), false);
$$;

revoke execute on function public.tp_vale_no_dia(bigint, date) from public, anon, authenticated;

-- Ocupação: agora ignora saída anulada e pode deixar de fora o TP de uma saída (para a regra da unidade única).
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
    select t.inicio, t.fim, t.quantidade
    from public.tp_turnos t
    where t.congregacao_id = congregacao and t.tipo = tipo_ferramenta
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
    select t.inicio, t.fim, t.quantidade
    from public.tp_turnos t
    where t.congregacao_id = congregacao and t.tipo = tipo_ferramenta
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

-- Faltas (horários que passam do total): ignora os dias em que a saída está anulada.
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

-- Cria ou altera um horário (a assinatura é a mesma da 053).
--   saida + semana_saida: horário daquela semana (como antes);
--   saida sem semana: o horário do modelo da saída (fixa: toda semana; avulsa: na data dela).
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
  semana_final date := semana_saida;
  q integer := greatest(coalesce(qtd, 1), 1);
  total integer;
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
  if tipo_ferramenta not in ('carrinho', 'display', 'mesa') then
    raise exception 'Ferramenta inválida.';
  end if;
  perform pg_advisory_xact_lock(hashtext('tp:' || c));
  if not exists (select 1 from public.tp_pontos x where x.id = ponto and x.congregacao_id = c) then
    raise exception 'Ponto de testemunho público não encontrado.';
  end if;
  if not exists (select 1 from public.tp_pontos x where x.id = ponto and tipo_ferramenta = any (x.ferramentas)) then
    raise exception 'Este ponto não foi marcado para % (veja os tipos de trabalho do ponto).', tipo_ferramenta;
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

  perform pg_advisory_xact_lock(hashtext('tp:' || c));
  total := public.tp_disponiveis(c, tipo_ferramenta);
  if total = 0 then
    raise exception 'Não há % disponível (cadastre ou tire da manutenção).', tipo_ferramenta;
  end if;

  -- Cada dia afetado: cabe? Senão, tira os extras dos outros horários que coincidem; senão, os extras deste.
  foreach d in array array(select * from public.tp_dias_do_turno(eh_fixo, data_final, dia_final, coalesce(desde, (now() at time zone 'America/Sao_Paulo')::date), ate)) loop
    if not public.tp_vale_no_dia(saida, d) then
      continue; -- saída anulada nesse dia
    end if;
    -- Só uma unidade livre (fora o TP desta saída): todos os horários de TP da saída usam o mesmo ponto.
    if saida is not null
       and total - public.tp_ocupacao(c, tipo_ferramenta, d, hora_ini, hora_fim, turno, saida) = 1
       and exists (
         select 1 from public.tp_turnos x
         where x.saida_id = saida and x.tipo = tipo_ferramenta and x.ponto_id <> ponto and (turno is null or x.id <> turno)
           and ((not x.fixo and x.data = d)
                or (x.fixo and x.dia_semana = extract(isodow from d)
                    and x.vigencia_desde <= d and (x.vigencia_ate is null or x.vigencia_ate >= d)))
       ) then
      raise exception 'Só há uma unidade livre de % neste horário: todos os horários de testemunho público da saída usam o mesmo ponto.', tipo_ferramenta;
    end if;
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
        and public.tp_vale_no_dia(t.saida_id, d)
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
       case when eh_fixo then ate end, saida, semana_final, q, auth.uid())
    returning id into id_turno;
  else
    update public.tp_turnos t
    set ponto_id = ponto, tipo = tipo_ferramenta, fixo = eh_fixo, data = data_final, dia_semana = dia_final,
        inicio = hora_ini, fim = hora_fim, vigencia_desde = coalesce(desde, t.vigencia_desde),
        vigencia_ate = case when eh_fixo then ate end, saida_id = saida,
        semana = semana_final, quantidade = q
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

-- Horários de um período: sem os de saída anulada.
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
    and public.tp_vale_no_dia(t.saida_id, dd::date)
  join public.tp_pontos p on p.id = t.ponto_id
  order by dd, t.inicio, p.nome;
end;
$$;

revoke execute on function public.tp_turnos_periodo(date, date) from public, anon;
grant execute on function public.tp_turnos_periodo(date, date) to authenticated;

-- Todos os horários de TP para a tela de edição: os fixos e os avulsos de hoje em diante.
create or replace function public.tp_programacao()
returns table (
  turno_id uuid, ponto_id uuid, ponto_nome text, tipo text, fixo boolean, data_local date, dia_semana integer,
  inicio time, fim time, quantidade integer, vigencia_desde date, vigencia_ate date, saida_id bigint, semana date,
  pessoas jsonb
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
  select t.id, t.ponto_id, p.nome, t.tipo, t.fixo, t.data, t.dia_semana::integer, t.inicio, t.fim, t.quantidade::integer,
         t.vigencia_desde, t.vigencia_ate, t.saida_id, t.semana,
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
         where x.saida_id = new.id and ((x.fixo and (x.vigencia_ate is null or x.vigencia_ate >= (now() at time zone 'America/Sao_Paulo')::date)) or (not x.fixo and x.data >= (now() at time zone 'America/Sao_Paulo')::date))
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
    where x.saida_id = new.id and ((x.fixo and (x.vigencia_ate is null or x.vigencia_ate >= (now() at time zone 'America/Sao_Paulo')::date)) or (not x.fixo and x.data >= (now() at time zone 'America/Sao_Paulo')::date));
    -- A mudança não pode deixar faltar equipamento (a regra de nunca faltar da 053).
    for t in select * from public.tp_turnos x where x.saida_id = new.id and ((x.fixo and (x.vigencia_ate is null or x.vigencia_ate >= (now() at time zone 'America/Sao_Paulo')::date)) or (not x.fixo and x.data >= (now() at time zone 'America/Sao_Paulo')::date)) loop
      for d in select * from public.tp_dias_do_turno(t.fixo, t.data, t.dia_semana, t.vigencia_desde, t.vigencia_ate) loop
        if public.tp_vale_no_dia(t.saida_id, d)
           and public.tp_ocupacao(new.congregacao_id, t.tipo, d, t.inicio, t.fim, t.id) + t.quantidade
               > public.tp_disponiveis(new.congregacao_id, t.tipo) then
          raise exception 'A mudança deixaria faltar % no testemunho público desta saída.', t.tipo;
        end if;
      end loop;
    end loop;
  end if;
  return null;
end;
$$;

revoke execute on function public.saidas_campo_acertar_tp() from public, anon, authenticated;

drop trigger if exists saidas_campo_acertar_tp on public.saidas_campo;
create trigger saidas_campo_acertar_tp
  after update on public.saidas_campo
  for each row execute function public.saidas_campo_acertar_tp();

-- Excluir uma linha de um encontro (vários grupos): o TP passa para outra linha do mesmo encontro.
create or replace function public.saidas_campo_guardar_tp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  irma bigint;
begin
  if old.encontro_id is not null then
    select min(s.id) into irma
    from public.saidas_campo s
    where s.encontro_id = old.encontro_id and s.congregacao_id = old.congregacao_id and s.id <> old.id;
    if irma is not null then
      update public.tp_turnos t set saida_id = irma where t.saida_id = old.id;
    end if;
  end if;
  return old;
end;
$$;

revoke execute on function public.saidas_campo_guardar_tp() from public, anon, authenticated;

drop trigger if exists saidas_campo_guardar_tp on public.saidas_campo;
create trigger saidas_campo_guardar_tp
  before delete on public.saidas_campo
  for each row execute function public.saidas_campo_guardar_tp();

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


-- =====================================================================
-- 058: Configuração das integrações guardada no banco (cofre)
--   * integracoes_config: uma linha por integração (hoje só "email": o SMTP que o administrador
--     informa em /instalar ou /instalacao/integracoes). O valor é cifrado pelo servidor (AES-256-GCM,
--     chave derivada de INSTALACAO_SEGREDO) antes de chegar aqui: o banco só vê texto cifrado.
--   * Ninguém lê nem grava pela API pública: RLS ligada, sem policy e sem grant para anon e authenticated.
--     Só a chave secreta (servidor) acessa.
-- =====================================================================

create table if not exists public.integracoes_config (
  chave          text primary key,
  valor_cifrado  text not null constraint integracoes_config_valor_check check (length(valor_cifrado) < 8192),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) on delete set null
);

alter table public.integracoes_config enable row level security;
revoke all on public.integracoes_config from public, anon, authenticated;

-- =====================================================================
-- Dados iniciais (exemplo)
-- =====================================================================
-- insert into public.congregacoes (id, nome) values (78253, 'Rio do Campo');
-- insert into public.grupos (congregacao_id, nome) values (78253, 'Grupo 1');
--
-- Primeiro secretário: crie o login em Authentication → Users e então:
-- insert into public.pessoas (congregacao_id, usuario_id, nome, designacao, funcoes)
-- values (78253, '<uuid-do-login>', 'Nome do Irmão', 'anciao', array['secretario']);
--
-- Trocar o secretário depois:
-- select public.definir_secretario('<uuid-da-pessoa>');
--
-- Administrador da instalação (cria congregações e define o coordenador pelo app):
-- insert into public.administradores (usuario_id) values ('<uuid-do-login>');
