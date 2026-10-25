-- =====================================================================
-- 021: Pedidos de exclusão de dados (Configurações → Privacidade)
-- A pessoa logada pede a exclusão dos seus dados (ou só do acesso ao app);
-- o administrador da instalação vê o pedido em /instalacao, combina com a
-- congregação o que fazer e registra a resposta. Nome, e-mail e congregação
-- são copiados no pedido pelo banco (não vêm do navegador).
-- =====================================================================

create table if not exists public.solicitacoes_exclusao (
  id             bigint generated always as identity primary key,
  usuario_id     uuid references auth.users (id) on delete set null,
  pessoa_id      uuid references public.pessoas (id) on delete set null,
  congregacao_id integer references public.congregacoes (id) on delete set null,
  nome           text not null,
  email          text,
  abrangencia    text not null
                 constraint solicitacoes_exclusao_abrangencia_check
                 check (abrangencia in ('todos', 'acesso')),
  mensagem       text constraint solicitacoes_exclusao_mensagem_check check (length(mensagem) <= 1000),
  situacao       text not null default 'pendente'
                 constraint solicitacoes_exclusao_situacao_check
                 check (situacao in ('pendente', 'concluida', 'recusada')),
  resposta       text constraint solicitacoes_exclusao_resposta_check check (length(resposta) <= 1000),
  criada_em      timestamptz not null default now(),
  respondida_em  timestamptz
);

create index if not exists solicitacoes_exclusao_usuario_idx on public.solicitacoes_exclusao (usuario_id);

-- Um pedido pendente por login.
create unique index if not exists solicitacoes_exclusao_uma_pendente
  on public.solicitacoes_exclusao (usuario_id)
  where situacao = 'pendente';

alter table public.solicitacoes_exclusao enable row level security;

-- Quem pediu vê os seus; o administrador da instalação vê todos. Gravação
-- só pelas funções abaixo.
drop policy if exists "solicitacoes_exclusao_select" on public.solicitacoes_exclusao;
create policy "solicitacoes_exclusao_select" on public.solicitacoes_exclusao
  for select to authenticated
  using (usuario_id = (select auth.uid()) or public.admin_da_instalacao());

create or replace function public.solicitar_exclusao(abrangencia text, mensagem text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
  email_login text;
  novo bigint;
  texto text := nullif(trim(coalesce(mensagem, '')), '');
begin
  if (select auth.uid()) is null then
    raise exception 'Entre no app para pedir a exclusão.' using errcode = 'insufficient_privilege';
  end if;
  if abrangencia not in ('todos', 'acesso') then
    raise exception 'Escolha o que deve ser excluído.';
  end if;
  if length(texto) > 1000 then
    raise exception 'A mensagem pode ter até 1000 caracteres.';
  end if;
  if exists (
    select 1 from public.solicitacoes_exclusao
    where usuario_id = (select auth.uid()) and situacao = 'pendente'
  ) then
    raise exception 'Você já tem um pedido em andamento.';
  end if;

  select id, nome, congregacao_id into p
  from public.pessoas where usuario_id = (select auth.uid());
  select email::text into email_login from auth.users where id = (select auth.uid());

  insert into public.solicitacoes_exclusao
    (usuario_id, pessoa_id, congregacao_id, nome, email, abrangencia, mensagem)
  values
    ((select auth.uid()), p.id, p.congregacao_id, coalesce(p.nome, email_login, 'Sem cadastro'),
     email_login, abrangencia, texto)
  returning id into novo;
  return novo;
end;
$$;

create or replace function public.responder_solicitacao_exclusao(
  solicitacao bigint,
  nova_situacao text,
  texto_resposta text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.admin_da_instalacao() then
    raise exception 'Apenas o administrador da instalação.' using errcode = 'insufficient_privilege';
  end if;
  if nova_situacao not in ('concluida', 'recusada') then
    raise exception 'Situação inválida.';
  end if;
  if length(texto_resposta) > 1000 then
    raise exception 'A resposta pode ter até 1000 caracteres.';
  end if;
  update public.solicitacoes_exclusao
  set situacao = nova_situacao,
      resposta = nullif(trim(coalesce(texto_resposta, '')), ''),
      respondida_em = now()
  where id = solicitacao and situacao = 'pendente';
  if not found then
    raise exception 'Pedido não encontrado ou já respondido.';
  end if;
end;
$$;

revoke execute on function public.solicitar_exclusao(text, text) from public, anon;
revoke execute on function public.responder_solicitacao_exclusao(bigint, text, text) from public, anon;
grant execute on function public.solicitar_exclusao(text, text) to authenticated;
grant execute on function public.responder_solicitacao_exclusao(bigint, text, text) to authenticated;
