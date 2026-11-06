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
