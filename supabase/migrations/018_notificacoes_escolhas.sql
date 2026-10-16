-- =====================================================================
-- Migração 018: cada pessoa escolhe quais notificações recebe e a que horas.
--
-- • notificacoes_preferencias ganha uma chave por aviso (lembrete do dia 1,
--   último aviso do dia 5, resumo do secretário) e o horário de cada um
--   (hora cheia, 7 a 22, horário de Brasília; padrão 18h). Sem linha de
--   preferências, valem os padrões: tudo ligado, às 18h.
-- • O agendamento passa a rodar de hora em hora (a rota envia a quem escolheu
--   aquela hora ou uma anterior e ainda não recebeu). A tarefa já criada por
--   agendar_notificacoes é ajustada aqui mesmo.
-- =====================================================================

alter table public.notificacoes_preferencias
  add column if not exists lembrete_dia1 boolean not null default true,
  add column if not exists lembrete_dia5 boolean not null default true,
  add column if not exists resumo_secretario boolean not null default true,
  add column if not exists hora_dia1 smallint not null default 18
    constraint notificacoes_preferencias_hora_dia1_check check (hora_dia1 between 7 and 22),
  add column if not exists hora_dia5 smallint not null default 18
    constraint notificacoes_preferencias_hora_dia5_check check (hora_dia5 between 7 and 22),
  add column if not exists hora_resumo smallint not null default 18
    constraint notificacoes_preferencias_hora_resumo_check check (hora_resumo between 7 and 22);

-- Agendamento de hora em hora (minuto 0, UTC; a rota converte para Brasília).
create or replace function public.agendar_notificacoes(url text, segredo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(url, '') = '' or coalesce(segredo, '') = '' then
    raise exception 'Informe a URL da rota de notificações e o segredo.';
  end if;
  perform cron.schedule(
    'baruk-notificacoes',
    '0 * * * *',
    format(
      'select net.http_post(url := %L, headers := %L::jsonb, body := %L::jsonb, timeout_milliseconds := 60000)',
      url,
      jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || segredo)::text,
      '{}'
    )
  );
end;
$$;

revoke execute on function public.agendar_notificacoes(text, text) from public, anon, authenticated;

-- Tarefa que já existia (criada pela versão diária): passa a ser de hora em hora.
do $$
declare
  tarefa bigint;
begin
  if to_regclass('cron.job') is not null then
    select jobid into tarefa from cron.job where jobname = 'baruk-notificacoes';
    if tarefa is not null then
      perform cron.alter_job(tarefa, schedule := '0 * * * *');
    end if;
  end if;
end;
$$;
