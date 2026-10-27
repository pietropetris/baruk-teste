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
