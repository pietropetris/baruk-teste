-- =====================================================================
-- Migração 009: funções de coordenador e superintendente de serviço (SS)
-- e leitura dos Registros de Publicador.
--
-- • funcoes passa a aceitar 'coordenador' e 'superintendente_servico'
--   (definidas só pelo administrador, como o secretário — migração 008).
-- • No máximo um de cada por congregação; todas as funções exigem ancião.
-- • Coordenador e SS leem pessoas e relatórios de toda a congregação
--   (somente leitura; editar continua exclusivo do secretário).
--
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

begin;

-- 1. Novas funções ------------------------------------------------------
alter table public.pessoas drop constraint if exists pessoas_funcoes_check;
alter table public.pessoas add constraint pessoas_funcoes_check
  check (funcoes <@ array['secretario', 'coordenador', 'superintendente_servico']::text[]);

-- Toda função administrativa exige ancião (substitui a regra só do secretário).
alter table public.pessoas drop constraint if exists pessoas_secretario_anciao_check;
alter table public.pessoas drop constraint if exists pessoas_funcoes_anciao_check;
alter table public.pessoas add constraint pessoas_funcoes_anciao_check
  check (cardinality(funcoes) = 0 or designacao = 'anciao');

create unique index if not exists pessoas_um_coordenador_por_congregacao
  on public.pessoas (congregacao_id)
  where ativo and 'coordenador' = any (funcoes);

create unique index if not exists pessoas_um_ss_por_congregacao
  on public.pessoas (congregacao_id)
  where ativo and 'superintendente_servico' = any (funcoes);

-- 2. Quem lê os registros de toda a congregação --------------------------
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
  );
$$;

-- 3. Policies de leitura -------------------------------------------------
drop policy if exists "pessoas_select" on public.pessoas;
create policy "pessoas_select" on public.pessoas
  for select to authenticated
  using (
    usuario_id = (select auth.uid())
    or public.ve_registros_da(congregacao_id)
    or public.supervisiona(id)
  );

drop policy if exists "relatorios_select" on public.relatorios;
create policy "relatorios_select" on public.relatorios
  for select to authenticated
  using (
    publicador_id = (select public.minha_pessoa_id())
    or public.ve_registros_da(congregacao_id)
    or public.supervisiona(publicador_id)
  );

commit;

-- ---------------------------------------------------------------------
-- Definir coordenador / SS (administrador, no SQL Editor). Exemplo:
--
-- update public.pessoas set funcoes = array_append(funcoes, 'coordenador')
-- where id = '<uuid-da-pessoa>' and not ('coordenador' = any (funcoes));
--
-- update public.pessoas set funcoes = array_append(funcoes, 'superintendente_servico')
-- where id = '<uuid-da-pessoa>' and not ('superintendente_servico' = any (funcoes));
-- ---------------------------------------------------------------------
