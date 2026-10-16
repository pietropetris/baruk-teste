-- =====================================================================
-- Migração 006: remove a coluna legada perfis.grupo_campo.
-- Criada fora das migrações e não usada pelo app (o grupo fica em grupo_id).
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

alter table public.perfis drop column if exists grupo_campo;
