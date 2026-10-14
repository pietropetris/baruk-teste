-- =====================================================================
-- Migração 003: garante que cada usuário consiga ler o próprio perfil.
-- Execute no Supabase Dashboard → SQL Editor.
--
-- Obs.: o PostgreSQL não aceita "CREATE POLICY IF NOT EXISTS";
-- o padrão idempotente é DROP POLICY IF EXISTS + CREATE POLICY.
-- =====================================================================

alter table public.perfis enable row level security;

drop policy if exists "Permitir leitura do próprio perfil" on public.perfis;
create policy "Permitir leitura do próprio perfil" on public.perfis
  for select to authenticated
  using ((select auth.uid()) = id);

-- Garante que a policy do secretário (ler todos) continue existindo.
drop policy if exists "perfis_select" on public.perfis;
create policy "perfis_select" on public.perfis
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_secretario()));

-- ---------------------------------------------------------------------
-- Diagnóstico (rode separadamente, se o painel ainda não liberar):
--
-- 1) O id do perfil bate com o id do usuário em auth.users?
--    Se "perfil_id" vier NULL, o perfil foi criado com outro id.
--
-- select u.id as auth_id, u.email, p.id as perfil_id, p.nome, p.papel
-- from auth.users u
-- left join public.perfis p on p.id = u.id
-- where u.email = 'secretario@teste.com';
--
-- 2) O papel está gravado exatamente como 'secretario' (sem espaço/acento/maiúscula)?
--
-- select id, papel, length(papel), papel = 'secretario' as ok
-- from public.perfis where nome ilike '%secret%';
--
-- 3) Policies ativas na tabela:
--
-- select policyname, cmd, roles, qual from pg_policies where tablename = 'perfis';
-- ---------------------------------------------------------------------
