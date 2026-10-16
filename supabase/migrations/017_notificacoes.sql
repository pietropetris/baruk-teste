-- =====================================================================
-- Migração 017: notificações (lembretes do relatório e resumo do secretário).
--
-- • push_inscricoes: aparelhos em que a pessoa ativou as notificações
--   (Web Push). Cada pessoa vê e gerencia só as próprias.
-- • notificacoes_preferencias: lembretes por e-mail (opt-in; desligado por
--   padrão). Cada pessoa vê e altera só a sua.
-- • notificacoes_enviadas: registro do que já foi enviado, para nunca
--   repetir o mesmo aviso. Só o servidor (chave secreta) lê e grava.
-- • agendar_notificacoes(url, segredo): cria a tarefa diária do pg_cron que
--   chama a rota de envio do Baruk (18:00 de Brasília). Rodar uma vez no
--   SQL Editor, com as extensões pg_cron e pg_net ativadas; não fica no
--   repositório porque a URL e o segredo são de cada instalação.
-- =====================================================================

create table if not exists public.push_inscricoes (
  id             bigint generated always as identity primary key,
  pessoa_id      uuid not null references public.pessoas (id) on delete cascade,
  congregacao_id integer not null references public.congregacoes (id),
  endpoint       text not null unique constraint push_inscricoes_endpoint_check check (length(endpoint) <= 1000),
  p256dh         text not null constraint push_inscricoes_p256dh_check check (length(p256dh) <= 200),
  auth           text not null constraint push_inscricoes_auth_check check (length(auth) <= 100),
  -- Descrição curta do aparelho, para a pessoa reconhecer (ex.: "Android · Chrome").
  aparelho       text constraint push_inscricoes_aparelho_check check (length(aparelho) <= 100),
  criada_em      timestamptz not null default now()
);

create index if not exists push_inscricoes_pessoa_idx on public.push_inscricoes (pessoa_id);

create table if not exists public.notificacoes_preferencias (
  pessoa_id      uuid primary key references public.pessoas (id) on delete cascade,
  congregacao_id integer not null references public.congregacoes (id),
  email          boolean not null default false,
  atualizado_em  timestamptz not null default now()
);

create table if not exists public.notificacoes_enviadas (
  id          bigint generated always as identity primary key,
  pessoa_id   uuid not null references public.pessoas (id) on delete cascade,
  -- lembrete_dia1 | lembrete_dia5 | resumo_secretario
  tipo        text not null,
  -- Mês do relatório (YYYY-MM).
  referencia  text not null,
  canal       text not null constraint notificacoes_enviadas_canal_check check (canal in ('push', 'email')),
  enviada_em  timestamptz not null default now(),
  constraint notificacoes_enviadas_unica unique (pessoa_id, tipo, referencia, canal)
);

-- Congregação vem da pessoa (e não muda depois).
create or replace function public.preparar_notificacao_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    select p.congregacao_id into new.congregacao_id
    from public.pessoas p where p.id = new.pessoa_id;
  else
    new.pessoa_id := old.pessoa_id;
    new.congregacao_id := old.congregacao_id;
  end if;
  return new;
end;
$$;

drop trigger if exists push_inscricoes_preparar on public.push_inscricoes;
create trigger push_inscricoes_preparar
  before insert or update on public.push_inscricoes
  for each row execute function public.preparar_notificacao_pessoa();

drop trigger if exists notificacoes_preferencias_preparar on public.notificacoes_preferencias;
create trigger notificacoes_preferencias_preparar
  before insert or update on public.notificacoes_preferencias
  for each row execute function public.preparar_notificacao_pessoa();

alter table public.push_inscricoes enable row level security;
alter table public.notificacoes_preferencias enable row level security;
alter table public.notificacoes_enviadas enable row level security;

drop policy if exists "push_inscricoes_proprias" on public.push_inscricoes;
create policy "push_inscricoes_proprias" on public.push_inscricoes
  for all to authenticated
  using (pessoa_id = (select public.minha_pessoa_id()))
  with check (pessoa_id = (select public.minha_pessoa_id()));

drop policy if exists "notificacoes_preferencias_proprias" on public.notificacoes_preferencias;
create policy "notificacoes_preferencias_proprias" on public.notificacoes_preferencias
  for all to authenticated
  using (pessoa_id = (select public.minha_pessoa_id()))
  with check (pessoa_id = (select public.minha_pessoa_id()));

-- notificacoes_enviadas: sem policies (só a chave secreta do servidor).

-- Agendamento diário (18:00 de Brasília = 21:00 UTC). A rota decide o que
-- enviar pelo dia do mês. Rodar de novo troca a URL ou o segredo.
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
    '0 21 * * *',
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
