-- =============================================================================
-- 037: Avisos de designações — mudança, véspera e semana sem montar
--
--  1. designacoes_avisadas: a "foto" das designações de cada pessoa numa semana
--     no último aviso enviado; quando as designações atuais diferem dela, a
--     pessoa recebe o aviso de mudança. Só a chave secreta (rota de
--     notificações) lê e grava: RLS ligado e nenhuma policy.
--  2. notificacoes_preferencias: escolhas do aviso de véspera (para quem tem
--     saída de campo no dia seguinte) e do aviso aos Editores de Designações
--     (semana seguinte ainda sem montar).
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
