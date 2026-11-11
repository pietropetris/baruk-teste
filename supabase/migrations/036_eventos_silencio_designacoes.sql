-- =============================================================================
-- 036: Área Lembretes — eventos da congregação, silêncio e avisos de designações
--
--  1. eventos_congregacao: eventos que o secretário cadastra (tipo, data, hora)
--     e que toda a congregação vê; cada pessoa escolhe como ser avisada.
--  2. notificacoes_preferencias: escolhas de eventos e de designações, e o
--     silêncio (horário de não perturbar e pausa até uma data).
--  3. notificacoes_enviadas: a própria pessoa passa a ler as suas linhas
--     (aba Histórico). Continua sem escrita.
-- =============================================================================

-- 1. Eventos ------------------------------------------------------------------
create table if not exists public.eventos_congregacao (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  tipo           text not null
                 constraint eventos_congregacao_tipo_check
                 check (tipo in ('reuniao_especial', 'assembleia', 'congresso', 'visita_superintendente',
                                 'memorial', 'saida_especial', 'mutirao', 'outro')),
  -- Nome do evento; obrigatório só no tipo "outro".
  titulo         text constraint eventos_congregacao_titulo_check check (char_length(btrim(titulo)) between 1 and 120),
  data           date not null,
  hora           time not null,
  observacao     text constraint eventos_congregacao_observacao_check check (char_length(observacao) <= 300),
  criado_por     uuid references public.pessoas (id) on delete set null,
  criado_em      timestamptz not null default now(),
  constraint eventos_congregacao_outro_check check (tipo <> 'outro' or titulo is not null)
);

create index if not exists eventos_congregacao_data_idx on public.eventos_congregacao (congregacao_id, data);

alter table public.eventos_congregacao enable row level security;

-- Todos da congregação veem; só o secretário escreve.
drop policy if exists "eventos_congregacao_select" on public.eventos_congregacao;
create policy "eventos_congregacao_select" on public.eventos_congregacao
  for select to authenticated
  using (congregacao_id = (select public.minha_congregacao_id()));

drop policy if exists "eventos_congregacao_insert" on public.eventos_congregacao;
create policy "eventos_congregacao_insert" on public.eventos_congregacao
  for insert to authenticated
  with check (
    public.secretario_da(congregacao_id)
    and (criado_por is null or criado_por = (select public.minha_pessoa_id()))
  );

drop policy if exists "eventos_congregacao_update" on public.eventos_congregacao;
create policy "eventos_congregacao_update" on public.eventos_congregacao
  for update to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

drop policy if exists "eventos_congregacao_delete" on public.eventos_congregacao;
create policy "eventos_congregacao_delete" on public.eventos_congregacao
  for delete to authenticated
  using (public.secretario_da(congregacao_id));

-- 2. Preferências -------------------------------------------------------------
alter table public.notificacoes_preferencias
  -- Avisos de eventos: quantos dias antes (0 = no dia) e a que horas.
  add column if not exists eventos_ativo boolean not null default true,
  add column if not exists eventos_dias_antes smallint not null default 1,
  add column if not exists hora_eventos smallint not null default 18,
  -- Resumo semanal das designações: 0 = domingo (semana seguinte), 1 = segunda (semana atual).
  add column if not exists designacoes_ativo boolean not null default true,
  add column if not exists designacoes_dia smallint not null default 0,
  add column if not exists hora_designacoes smallint not null default 18,
  -- Silêncio: nenhum aviso sai entre as horas (hora cheia, Brasília) nem até a data da pausa (inclusive).
  add column if not exists silencio_ativo boolean not null default false,
  add column if not exists silencio_inicio smallint not null default 22,
  add column if not exists silencio_fim smallint not null default 7,
  add column if not exists pausa_ate date;

alter table public.notificacoes_preferencias
  drop constraint if exists notificacoes_preferencias_eventos_dias_check,
  drop constraint if exists notificacoes_preferencias_hora_eventos_check,
  drop constraint if exists notificacoes_preferencias_designacoes_dia_check,
  drop constraint if exists notificacoes_preferencias_hora_designacoes_check,
  drop constraint if exists notificacoes_preferencias_silencio_horas_check;

alter table public.notificacoes_preferencias
  add constraint notificacoes_preferencias_eventos_dias_check check (eventos_dias_antes in (0, 1, 2, 7)),
  add constraint notificacoes_preferencias_hora_eventos_check check (hora_eventos between 7 and 22),
  add constraint notificacoes_preferencias_designacoes_dia_check check (designacoes_dia in (0, 1)),
  add constraint notificacoes_preferencias_hora_designacoes_check check (hora_designacoes between 7 and 22),
  add constraint notificacoes_preferencias_silencio_horas_check
    check (silencio_inicio between 0 and 23 and silencio_fim between 0 and 23);

-- 3. Histórico próprio --------------------------------------------------------
drop policy if exists "notificacoes_enviadas_proprias" on public.notificacoes_enviadas;
create policy "notificacoes_enviadas_proprias" on public.notificacoes_enviadas
  for select to authenticated
  using (pessoa_id = (select public.minha_pessoa_id()));
