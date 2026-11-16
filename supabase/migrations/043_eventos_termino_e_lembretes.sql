-- =====================================================================
-- 043: Eventos com término e horas opcionais; até 3 lembretes de evento
--   * eventos_congregacao.hora passa a ser opcional (evento sem hora marcada) e
--     ganha data_fim e hora_fim (término, para eventos de vários dias; ambos
--     opcionais; a hora de término sem data de término vale para o mesmo dia).
--   * Tipos: "mutirao" vira "manutencao_salao" (Manutenção do Salão do Reino) e
--     entra "recreacao" (Recreação da Congregação). Eventos "mutirao" já
--     cadastrados passam para "manutencao_salao".
--   * notificacoes_preferencias.eventos_lembretes: até 3 lembretes por pessoa, cada um
--     com a antecedência em dias (0 = no dia do evento, até 180 = cerca de 6 meses);
--     substitui eventos_dias_antes (o valor antigo vira o primeiro lembrete).
-- =====================================================================

-- 1. Eventos ------------------------------------------------------------------
alter table public.eventos_congregacao drop constraint if exists eventos_congregacao_tipo_check;

update public.eventos_congregacao set tipo = 'manutencao_salao' where tipo = 'mutirao';

alter table public.eventos_congregacao add constraint eventos_congregacao_tipo_check
  check (tipo in ('reuniao_especial', 'assembleia', 'congresso', 'visita_superintendente',
                  'memorial', 'saida_especial', 'manutencao_salao', 'recreacao', 'outro'));

alter table public.eventos_congregacao
  alter column hora drop not null,
  add column if not exists data_fim date,
  add column if not exists hora_fim time;

alter table public.eventos_congregacao drop constraint if exists eventos_congregacao_data_fim_check;
alter table public.eventos_congregacao add constraint eventos_congregacao_data_fim_check
  check (data_fim is null or data_fim >= data);

-- No mesmo dia, o término vem depois do início (quando as duas horas existem).
alter table public.eventos_congregacao drop constraint if exists eventos_congregacao_hora_fim_check;
alter table public.eventos_congregacao add constraint eventos_congregacao_hora_fim_check
  check (hora_fim is null or hora is null or (data_fim is not null and data_fim > data) or hora_fim > hora);

-- 2. Lembretes de evento: até 3, de 0 a 180 dias antes ---------------------------
alter table public.notificacoes_preferencias
  add column if not exists eventos_lembretes smallint[] not null default '{1}';

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'notificacoes_preferencias' and column_name = 'eventos_dias_antes'
  ) then
    update public.notificacoes_preferencias set eventos_lembretes = array[eventos_dias_antes];
  end if;
end
$$;

alter table public.notificacoes_preferencias drop constraint if exists notificacoes_preferencias_eventos_dias_check;
alter table public.notificacoes_preferencias drop column if exists eventos_dias_antes;

alter table public.notificacoes_preferencias drop constraint if exists notificacoes_preferencias_eventos_lembretes_check;
alter table public.notificacoes_preferencias add constraint notificacoes_preferencias_eventos_lembretes_check
  check (
    cardinality(eventos_lembretes) between 1 and 3
    and 0 <= all (eventos_lembretes)
    and 180 >= all (eventos_lembretes)
  );
