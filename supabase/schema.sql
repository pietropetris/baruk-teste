-- =====================================================================
-- Schema do Baruk (estado atual, equivalente às migrações 002–013)
-- Para um banco NOVO: execute este arquivo no Supabase Dashboard → SQL Editor.
-- Para um banco existente: rode apenas as migrações que ainda faltam.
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
--          definidos só pelo administrador (SQL / futuro painel de admin)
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
  );
$$;

-- Secretário, coordenador ou SS DESTA congregação (leem os registros de todos)?
create or replace function public.ve_registros_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $
  select exists (
    select 1 from public.pessoas
    where usuario_id = (select auth.uid())
      and ativo
      and congregacao_id = congregacao
      and funcoes && array['secretario', 'coordenador', 'superintendente_servico']::text[]
  );
$;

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
  );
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
-- só pelo administrador, nunca direto pela API; o grupo precisa ser da mesma
-- congregação.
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
    and new.funcoes is distinct from
        (case when tg_op = 'UPDATE' then old.funcoes else '{}'::text[] end) then
    raise exception 'Funções administrativas só podem ser definidas pelo administrador.'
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
as $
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
$;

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
as $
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
$;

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
