-- =====================================================================
-- Migração 007: congregações e pessoas separadas de usuários.
--
-- • congregacoes: identificada pelo número oficial (ex.: 78253).
-- • perfis → pessoas: toda pessoa existe sem login; usuario_id (opcional)
--   liga a pessoa a um login em auth.users. Os ids atuais são mantidos,
--   então relatórios e grupos continuam apontando para as mesmas pessoas.
-- • congregacao_id em pessoas, grupos e relatorios; RLS por congregação.
--
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

begin;

-- 0. Remove todas as policies atuais destas tabelas -----------------------
-- (inclusive eventuais policies criadas fora das migrações). São recriadas
-- no fim, já considerando a congregação.
do $$
declare
  p record;
begin
  for p in
    select tablename, policyname from pg_policies
    where schemaname = 'public' and tablename in ('perfis', 'grupos', 'relatorios')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- O cadastro deixa de criar perfis automaticamente: o login passa a ser
-- ligado a uma pessoa já cadastrada (convite feito pelo secretário).
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();

-- Triggers antigos (recriados abaixo com os novos nomes).
drop trigger if exists perfis_proteger_ultimo_secretario on public.perfis;
drop trigger if exists relatorios_validar_tipo_servico on public.relatorios;
drop function if exists public.validar_tipo_servico();
drop function if exists public.is_secretario();

-- 1. Congregações -----------------------------------------------------
create table if not exists public.congregacoes (
  id         integer primary key check (id > 0), -- número oficial da congregação
  nome       text not null,
  created_at timestamptz not null default now()
);

insert into public.congregacoes (id, nome)
values (78253, 'Rio do Campo')
on conflict (id) do nothing;

-- 2. perfis → pessoas -------------------------------------------------
alter table public.perfis rename to pessoas;
alter table public.pessoas rename constraint perfis_designacao_check to pessoas_designacao_check;
alter table public.pessoas rename constraint perfis_funcoes_check to pessoas_funcoes_check;

-- O id deixa de ser o id do login: remove a FK pessoas.id → auth.users.
do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.pessoas'::regclass
      and contype = 'f'
      and confrelid = 'auth.users'::regclass
  loop
    execute format('alter table public.pessoas drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.pessoas alter column id set default gen_random_uuid();

-- Login (opcional) da pessoa. Um login pertence a no máximo uma pessoa.
alter table public.pessoas
  add column if not exists usuario_id uuid unique
    references auth.users (id) on delete set null;

-- Hoje todo perfil era um login com o mesmo id.
update public.pessoas set usuario_id = id
where usuario_id is null and exists (select 1 from auth.users u where u.id = pessoas.id);

alter table public.pessoas
  add column if not exists congregacao_id integer references public.congregacoes (id);
update public.pessoas set congregacao_id = 78253 where congregacao_id is null;
alter table public.pessoas alter column congregacao_id set not null;

create index if not exists pessoas_congregacao_idx on public.pessoas (congregacao_id);

-- 3. Grupos -----------------------------------------------------------
alter table public.grupos
  add column if not exists congregacao_id integer references public.congregacoes (id);
update public.grupos set congregacao_id = 78253 where congregacao_id is null;
alter table public.grupos alter column congregacao_id set not null;

-- O nome do grupo passa a ser único dentro da congregação, não no app todo.
do $$
declare
  c record;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.grupos'::regclass
      and con.contype = 'u'
      and con.conkey = array[(
        select attnum from pg_attribute
        where attrelid = 'public.grupos'::regclass and attname = 'nome'
      )]
  loop
    execute format('alter table public.grupos drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.grupos drop constraint if exists grupos_congregacao_nome_key;
alter table public.grupos
  add constraint grupos_congregacao_nome_key unique (congregacao_id, nome);

-- 4. Relatórios -------------------------------------------------------
-- Guarda a congregação que recebeu o relatório (se a pessoa mudar de
-- congregação, o histórico continua onde foi entregue).
alter table public.relatorios
  add column if not exists congregacao_id integer references public.congregacoes (id);
update public.relatorios r set congregacao_id = p.congregacao_id
from public.pessoas p
where p.id = r.publicador_id and r.congregacao_id is null;
alter table public.relatorios alter column congregacao_id set not null;

create index if not exists relatorios_congregacao_mes_idx
  on public.relatorios (congregacao_id, mes);

-- 5. Funções auxiliares (usadas pelas policies) -------------------------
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

-- 6. Triggers -----------------------------------------------------------
-- pessoas: o vínculo com o login só muda pelo servidor (convite), nunca
-- direto pela API; o grupo precisa ser da mesma congregação.
create or replace function public.validar_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select auth.jwt()) ->> 'role', '') = 'authenticated'
    and new.usuario_id is distinct from
        (case when tg_op = 'UPDATE' then old.usuario_id end) then
    raise exception 'O acesso ao app só pode ser concedido por convite.'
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

-- relatorios: congregação vem da pessoa (e não muda depois);
-- pioneiro regular é definido pelo cadastro, nunca pelo formulário.
create or replace function public.preparar_relatorio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  regular boolean;
  congregacao integer;
begin
  select p.pioneiro_regular, p.congregacao_id into regular, congregacao
  from public.pessoas p where p.id = new.publicador_id;

  if tg_op = 'INSERT' then
    new.congregacao_id := congregacao;
  else
    new.congregacao_id := old.congregacao_id;
  end if;

  if tg_op = 'INSERT' and coalesce(regular, false) then
    new.tipo_servico := 'pioneiro_regular';
  elsif new.tipo_servico = 'pioneiro_regular'
    and not coalesce(regular, false)
    and (tg_op = 'INSERT' or old.tipo_servico <> 'pioneiro_regular') then
    raise exception 'Este publicador não é pioneiro regular.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists relatorios_preparar on public.relatorios;
create trigger relatorios_preparar
  before insert or update on public.relatorios
  for each row execute function public.preparar_relatorio();

-- Cada congregação precisa de pelo menos um secretário ativo.
create or replace function public.proteger_ultimo_secretario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if 'secretario' = any (old.funcoes)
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

-- 7. Policies -----------------------------------------------------------
alter table public.congregacoes enable row level security;
alter table public.pessoas      enable row level security;
alter table public.grupos       enable row level security;
alter table public.relatorios   enable row level security;

-- congregacoes: cada um vê a sua. (Alterações só pelo Dashboard/SQL.)
create policy "congregacoes_select" on public.congregacoes
  for select to authenticated
  using (id = (select public.minha_congregacao_id()));

-- pessoas: cada um lê a sua; superintendente lê o próprio grupo;
-- secretário lê, cadastra e altera as da sua congregação.
create policy "pessoas_select" on public.pessoas
  for select to authenticated
  using (
    usuario_id = (select auth.uid())
    or public.secretario_da(congregacao_id)
    or public.supervisiona(id)
  );

create policy "pessoas_insert" on public.pessoas
  for insert to authenticated
  with check (public.secretario_da(congregacao_id));

create policy "pessoas_update" on public.pessoas
  for update to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

-- grupos: membros da congregação leem; o secretário altera.
create policy "grupos_select" on public.grupos
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

create policy "grupos_write" on public.grupos
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

-- relatorios: o publicador envia/edita os seus no mês atual ou anterior;
-- superintendente lê os do grupo; secretário lê, lança, corrige e exclui
-- os da sua congregação.
create policy "relatorios_select" on public.relatorios
  for select to authenticated
  using (
    publicador_id = (select public.minha_pessoa_id())
    or public.secretario_da(congregacao_id)
    or public.supervisiona(publicador_id)
  );

create policy "relatorios_insert" on public.relatorios
  for insert to authenticated
  with check (
    (publicador_id = (select public.minha_pessoa_id()) and public.mes_aberto(mes))
    or public.secretario_da(congregacao_id)
  );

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

create policy "relatorios_delete" on public.relatorios
  for delete to authenticated
  using (public.secretario_da(congregacao_id));

commit;

-- ---------------------------------------------------------------------
-- Conferência (rode depois, separadamente):
--
-- select p.nome, c.nome as congregacao, u.email as login, p.funcoes, g.nome as grupo
-- from public.pessoas p
-- join public.congregacoes c on c.id = p.congregacao_id
-- left join auth.users u on u.id = p.usuario_id
-- left join public.grupos g on g.id = p.grupo_id
-- order by p.nome;
-- ---------------------------------------------------------------------
