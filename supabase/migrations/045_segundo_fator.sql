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
      and p.designacao = 'anciao'
      and c.exigir_2fa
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
  congregacao integer := public.minha_congregacao_id();
begin
  if congregacao is null or valor is null or not public.coordenador_da(congregacao) then
    raise exception 'Só o coordenador da congregação define a exigência do segundo fator.'
      using errcode = 'insufficient_privilege';
  end if;
  if valor and coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Confirme o seu próprio segundo fator antes de exigi-lo de todos os anciãos.';
  end if;
  if valor and exists (
    select 1 from public.pessoas p
    where p.congregacao_id = congregacao and p.ativo and p.designacao = 'anciao' and p.usuario_id is not null
      and not exists (
        select 1 from auth.mfa_factors f where f.user_id = p.usuario_id and f.status = 'verified'
      )
  ) then
    raise exception 'Ainda há anciãos sem o app autenticador cadastrado. Peça que cadastrem antes de exigir.';
  end if;
  update public.congregacoes set exigir_2fa = valor where id = congregacao;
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
