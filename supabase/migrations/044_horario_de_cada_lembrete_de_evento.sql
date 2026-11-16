-- =====================================================================
-- 044: Horário próprio em cada lembrete de evento
--   * notificacoes_preferencias.eventos_horas: a hora (7 a 22) de cada lembrete de
--     eventos_lembretes, na mesma ordem e com o mesmo tamanho (a 043 deixou um
--     horário só, em hora_eventos). O horário antigo vira o de todos os lembretes
--     existentes; hora_eventos sai.
-- =====================================================================

alter table public.notificacoes_preferencias
  add column if not exists eventos_horas smallint[] not null default '{18}';

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'notificacoes_preferencias' and column_name = 'hora_eventos'
  ) then
    update public.notificacoes_preferencias
    set eventos_horas = array_fill(hora_eventos, array[cardinality(eventos_lembretes)]);
  end if;
end
$$;

alter table public.notificacoes_preferencias drop constraint if exists notificacoes_preferencias_hora_eventos_check;
alter table public.notificacoes_preferencias drop column if exists hora_eventos;

alter table public.notificacoes_preferencias drop constraint if exists notificacoes_preferencias_eventos_horas_check;
alter table public.notificacoes_preferencias add constraint notificacoes_preferencias_eventos_horas_check
  check (
    cardinality(eventos_horas) = cardinality(eventos_lembretes)
    and 7 <= all (eventos_horas)
    and 22 >= all (eventos_horas)
  );
