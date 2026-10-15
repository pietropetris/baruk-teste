-- =====================================================================
-- Migração 016: assistência às reuniões (como no S-88).
--
-- • assistencias: uma linha por congregação, mês, reunião (meio de semana
--   ou fim de semana) e semana do mês (1 a 5). Ou tem a assistência, ou uma
--   nota de que não houve reunião (ex.: "Semana do congresso"); semana sem
--   linha = não preenchida.
-- • Só o secretário lê e lança (a aba Reuniões é da área do secretário).
--
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

begin;

create table if not exists public.assistencias (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id),
  mes            date not null check (extract(day from mes) = 1),
  reuniao        text not null
                 constraint assistencias_reuniao_check check (reuniao in ('meio_semana', 'fim_semana')),
  semana         smallint not null constraint assistencias_semana_check check (semana between 1 and 5),
  assistencia    integer constraint assistencias_assistencia_check check (assistencia between 0 and 9999),
  -- Motivo de não ter havido reunião; exclusivo com a assistência.
  nota           text constraint assistencias_nota_check check (length(nota) between 1 and 100),
  atualizado_em  timestamptz not null default now(),
  constraint assistencias_numero_ou_nota_check check ((assistencia is null) <> (nota is null)),
  constraint assistencias_semana_unica unique (congregacao_id, mes, reuniao, semana)
);

create or replace function public.preparar_assistencia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.congregacao_id := old.congregacao_id;
  end if;
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists assistencias_preparar on public.assistencias;
create trigger assistencias_preparar
  before insert or update on public.assistencias
  for each row execute function public.preparar_assistencia();

alter table public.assistencias enable row level security;

drop policy if exists "assistencias_secretario" on public.assistencias;
create policy "assistencias_secretario" on public.assistencias
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

commit;
