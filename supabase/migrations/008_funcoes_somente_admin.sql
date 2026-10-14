-- =====================================================================
-- Migração 008: funções administrativas (ex.: secretário) só pelo admin.
--
-- • Usuários do app (inclusive o secretário) não alteram mais "funcoes";
--   por enquanto isso é feito pelo Dashboard/SQL (futuro painel de admin).
-- • No máximo um secretário ativo por congregação.
-- • O secretário precisa ser ancião.
-- • definir_secretario(): troca o secretário de uma congregação de uma vez.
--
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

begin;

-- 1. Secretário precisa ser ancião ------------------------------------
alter table public.pessoas drop constraint if exists pessoas_secretario_anciao_check;
alter table public.pessoas add constraint pessoas_secretario_anciao_check
  check (not ('secretario' = any (funcoes)) or designacao = 'anciao');

-- 2. Um secretário ativo por congregação ------------------------------
create unique index if not exists pessoas_um_secretario_por_congregacao
  on public.pessoas (congregacao_id)
  where ativo and 'secretario' = any (funcoes);

-- 3. Usuários do app não alteram funções ------------------------------
-- (mesma função da migração 007, acrescida da regra de "funcoes")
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

-- 4. Proteção do último secretário, com exceção para a troca -----------
-- definir_secretario() liga uma flag local à transação para poder tirar a
-- função do secretário atual antes de passá-la ao novo.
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

-- 5. Troca de secretário (uso do administrador) ------------------------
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

-- Só o administrador (SQL Editor / chave de serviço) pode trocar o secretário.
revoke execute on function public.definir_secretario(uuid) from public, anon, authenticated;

commit;

-- ---------------------------------------------------------------------
-- Uso (administrador, no SQL Editor):
--
-- select public.definir_secretario(
--   (select p.id from public.pessoas p
--    join auth.users u on u.id = p.usuario_id
--    where u.email = 'secretario@teste.com')
-- );
-- ---------------------------------------------------------------------
