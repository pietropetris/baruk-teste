-- =====================================================================
-- 020: Administração em dois níveis
--   * Administrador da instalação (tabela administradores): cria
--     congregações e define o coordenador de cada uma. Não lê os dados das
--     congregações (só nome, número, coordenador e quantas pessoas ativas).
--   * Coordenador: designa o secretário, o superintendente de serviço e os
--     superintendentes de grupo (o secretário continua designando os SGs na
--     aba Grupos).
-- As funções continuam fora da edição direta (validar_pessoa): só mudam pelas
-- funções abaixo, e cada troca fica em historico_funcoes. Acumular funções
-- (congregação muito pequena) exige confirmação: sem ela, o erro BK001 volta
-- com a pergunta.
-- =====================================================================

-- Administradores da instalação ----------------------------------------
-- O primeiro entra por SQL:
--   insert into public.administradores (usuario_id) values ('<uuid-do-login>');
create table if not exists public.administradores (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  criado_em  timestamptz not null default now()
);

alter table public.administradores enable row level security;

drop policy if exists "administradores_select" on public.administradores;
create policy "administradores_select" on public.administradores
  for select to authenticated
  using (usuario_id = (select auth.uid()));

create or replace function public.admin_da_instalacao()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.administradores where usuario_id = (select auth.uid())
  );
$$;

-- O usuário atual é coordenador DESTA congregação?
create or replace function public.coordenador_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pessoas
    where usuario_id = (select auth.uid())
      and ativo
      and 'coordenador' = any (funcoes)
      and congregacao_id = congregacao
  );
$$;

-- Histórico das funções --------------------------------------------------
-- Preenchido só pelos triggers; nomes guardados como estavam na hora.
create table if not exists public.historico_funcoes (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  pessoa_id      uuid references public.pessoas (id) on delete set null,
  pessoa_nome    text not null,
  funcao         text not null
                 constraint historico_funcoes_funcao_check
                 check (funcao in ('secretario', 'coordenador', 'superintendente_servico', 'superintendente_grupo')),
  grupo_id       bigint references public.grupos (id) on delete set null,
  grupo_nome     text,
  acao           text not null
                 constraint historico_funcoes_acao_check check (acao in ('designado', 'removido')),
  feito_por      uuid references auth.users (id) on delete set null,
  feito_por_nome text,
  feito_em       timestamptz not null default now()
);

create index if not exists historico_funcoes_congregacao_idx
  on public.historico_funcoes (congregacao_id, feito_em desc);

alter table public.historico_funcoes enable row level security;

drop policy if exists "historico_funcoes_select" on public.historico_funcoes;
create policy "historico_funcoes_select" on public.historico_funcoes
  for select to authenticated
  using (public.coordenador_da(congregacao_id) or public.secretario_da(congregacao_id));

-- Nome de quem está fazendo a alteração (null quando é pelo SQL Editor).
create or replace function public.nome_de_quem_altera()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select nome from public.pessoas where usuario_id = (select auth.uid()) and ativo),
    case when public.admin_da_instalacao() then 'Administrador da instalação' end
  );
$$;

revoke execute on function public.nome_de_quem_altera() from public, anon, authenticated;

create or replace function public.registrar_funcoes_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  antigas text[] := case when tg_op = 'UPDATE' then old.funcoes else '{}'::text[] end;
  f text;
begin
  for f in select x from unnest(new.funcoes) x where not (x = any (antigas)) loop
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, acao, feito_por, feito_por_nome)
    values
      (new.congregacao_id, new.id, new.nome, f, 'designado', auth.uid(), public.nome_de_quem_altera());
  end loop;
  for f in select x from unnest(antigas) x where not (x = any (new.funcoes)) loop
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, acao, feito_por, feito_por_nome)
    values
      (new.congregacao_id, new.id, new.nome, f, 'removido', auth.uid(), public.nome_de_quem_altera());
  end loop;
  return null;
end;
$$;

drop trigger if exists pessoas_registrar_funcoes on public.pessoas;
create trigger pessoas_registrar_funcoes
  after insert or update of funcoes on public.pessoas
  for each row execute function public.registrar_funcoes_pessoa();

create or replace function public.registrar_superintendente_grupo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.superintendente_id is not distinct from new.superintendente_id then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.superintendente_id is not null then
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, grupo_id, grupo_nome, acao, feito_por, feito_por_nome)
    select new.congregacao_id, p.id, p.nome, 'superintendente_grupo', new.id, new.nome, 'removido',
           auth.uid(), public.nome_de_quem_altera()
    from public.pessoas p where p.id = old.superintendente_id;
  end if;
  if new.superintendente_id is not null then
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, grupo_id, grupo_nome, acao, feito_por, feito_por_nome)
    select new.congregacao_id, p.id, p.nome, 'superintendente_grupo', new.id, new.nome, 'designado',
           auth.uid(), public.nome_de_quem_altera()
    from public.pessoas p where p.id = new.superintendente_id;
  end if;
  return null;
end;
$$;

drop trigger if exists grupos_registrar_superintendente on public.grupos;
create trigger grupos_registrar_superintendente
  after insert or update of superintendente_id on public.grupos
  for each row execute function public.registrar_superintendente_grupo();

-- pessoas: as funções só mudam pelas funções desta migração (que ligam
-- baruk.definindo_funcoes); o resto continua como na base.
create or replace function public.validar_pessoa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  usuario_do_app boolean := coalesce((select auth.jwt()) ->> 'role', '') = 'authenticated';
begin
  if usuario_do_app
    and new.usuario_id is distinct from
        (case when tg_op = 'UPDATE' then old.usuario_id end) then
    raise exception 'O acesso ao app só pode ser concedido por convite.'
      using errcode = 'insufficient_privilege';
  end if;

  if usuario_do_app
    and coalesce(current_setting('baruk.definindo_funcoes', true), '') <> 'on'
    and new.funcoes is distinct from
        (case when tg_op = 'UPDATE' then old.funcoes else '{}'::text[] end) then
    raise exception 'As funções são definidas na Administração (coordenador).'
      using errcode = 'insufficient_privilege';
  end if;

  if new.grupo_id is not null and not exists (
    select 1 from public.grupos
    where id = new.grupo_id and congregacao_id = new.congregacao_id
  ) then
    raise exception 'O grupo não pertence à congregação desta pessoa.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- Troca interna de uma função única na congregação: tira de quem tem e põe
-- na pessoa. Quem chama confere a permissão.
create or replace function public.trocar_funcao(alvo uuid, funcao text, acumular boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
  rotulos text;
begin
  select id, congregacao_id, nome, designacao, funcoes, ativo into p
  from public.pessoas where id = alvo;

  if p.id is null or not p.ativo then
    raise exception 'Pessoa não encontrada ou com cadastro desativado.';
  end if;
  if p.designacao <> 'anciao' then
    raise exception 'Só anciãos podem ter essa função.';
  end if;
  if funcao = any (p.funcoes) then
    return;
  end if;
  if cardinality(p.funcoes) > 0 and not coalesce(acumular, false) then
    select string_agg(case f
                        when 'secretario' then 'secretário'
                        when 'coordenador' then 'coordenador'
                        else 'superintendente de serviço'
                      end, ' e ')
    into rotulos from unnest(p.funcoes) f;
    raise exception '% já é %. Em congregações muito pequenas, uma pessoa pode acumular funções.',
      p.nome, rotulos
      using errcode = 'BK001';
  end if;

  perform set_config('baruk.definindo_funcoes', 'on', true);
  perform set_config('baruk.trocando_secretario', 'on', true);

  update public.pessoas
  set funcoes = array_remove(funcoes, funcao)
  where congregacao_id = p.congregacao_id
    and funcao = any (funcoes)
    and id <> p.id;

  update public.pessoas
  set funcoes = array_append(funcoes, funcao)
  where id = p.id;

  perform set_config('baruk.trocando_secretario', 'off', true);
  perform set_config('baruk.definindo_funcoes', 'off', true);
end;
$$;

revoke execute on function public.trocar_funcao(uuid, text, boolean) from public, anon, authenticated;

-- Coordenador: designa o secretário ou o SS (o anterior deixa a função).
create or replace function public.designar_funcao(alvo uuid, funcao text, acumular boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer;
begin
  if funcao not in ('secretario', 'superintendente_servico') then
    raise exception 'Função inválida.';
  end if;
  select congregacao_id into congregacao from public.pessoas where id = alvo;
  if congregacao is null or not public.coordenador_da(congregacao) then
    raise exception 'Apenas o coordenador da congregação designa as funções.'
      using errcode = 'insufficient_privilege';
  end if;
  perform public.trocar_funcao(alvo, funcao, acumular);
end;
$$;

-- Coordenador: deixa a congregação sem SS (o secretário só é trocado).
create or replace function public.remover_superintendente_servico(congregacao integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.coordenador_da(congregacao) then
    raise exception 'Apenas o coordenador da congregação designa as funções.'
      using errcode = 'insufficient_privilege';
  end if;
  perform set_config('baruk.definindo_funcoes', 'on', true);
  update public.pessoas
  set funcoes = array_remove(funcoes, 'superintendente_servico')
  where congregacao_id = congregacao and 'superintendente_servico' = any (funcoes);
  perform set_config('baruk.definindo_funcoes', 'off', true);
end;
$$;

-- Coordenador ou secretário: superintendente de um grupo (null = nenhum).
create or replace function public.designar_superintendente_grupo(grupo bigint, superintendente uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer;
begin
  select congregacao_id into congregacao from public.grupos where id = grupo;
  if congregacao is null
    or not (public.coordenador_da(congregacao) or public.secretario_da(congregacao)) then
    raise exception 'Apenas o coordenador ou o secretário designa os superintendentes de grupo.'
      using errcode = 'insufficient_privilege';
  end if;
  if superintendente is not null and not exists (
    select 1 from public.pessoas
    where id = superintendente
      and congregacao_id = congregacao
      and ativo
      and designacao in ('anciao', 'servo_ministerial')
  ) then
    raise exception 'O superintendente de grupo precisa ser ancião ou servo ministerial ativo da congregação.';
  end if;
  update public.grupos set superintendente_id = superintendente where id = grupo;
end;
$$;

-- Administrador da instalação ------------------------------------------
create or replace function public.congregacoes_da_instalacao()
returns table (
  id                  integer,
  nome                text,
  coordenador_id      uuid,
  coordenador_nome    text,
  coordenador_email   text,
  coordenador_entrou  boolean,
  pessoas_ativas      integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.admin_da_instalacao() then
    raise exception 'Apenas o administrador da instalação.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select c.id, c.nome, co.id, co.nome, u.email::text, u.last_sign_in_at is not null,
           (select count(*)::integer from public.pessoas p where p.congregacao_id = c.id and p.ativo)
    from public.congregacoes c
    left join public.pessoas co
      on co.congregacao_id = c.id and co.ativo and 'coordenador' = any (co.funcoes)
    left join auth.users u on u.id = co.usuario_id
    order by c.nome;
end;
$$;

create or replace function public.criar_congregacao(numero integer, nome_congregacao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  nome_limpo text := regexp_replace(trim(coalesce(nome_congregacao, '')), '\s+', ' ', 'g');
begin
  if not public.admin_da_instalacao() then
    raise exception 'Apenas o administrador da instalação.' using errcode = 'insufficient_privilege';
  end if;
  if numero is null or numero <= 0 then
    raise exception 'Informe o número oficial da congregação.';
  end if;
  if length(nome_limpo) not between 1 and 100 then
    raise exception 'Informe o nome da congregação (até 100 caracteres).';
  end if;
  if exists (select 1 from public.congregacoes where id = numero) then
    raise exception 'Já existe uma congregação com esse número.';
  end if;
  insert into public.congregacoes (id, nome) values (numero, nome_limpo);
end;
$$;

-- Define o coordenador pelo nome: usa o cadastro ativo com esse nome ou cria
-- um de ancião. Devolve o id da pessoa (o convite é enviado pelo servidor).
create or replace function public.definir_coordenador(
  congregacao integer,
  nome_pessoa text,
  acumular boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  nome_limpo text := regexp_replace(trim(coalesce(nome_pessoa, '')), '\s+', ' ', 'g');
  encontrados uuid[];
  alvo uuid;
  designacao_atual text;
begin
  if not public.admin_da_instalacao() then
    raise exception 'Apenas o administrador da instalação.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.congregacoes where id = congregacao) then
    raise exception 'Congregação não encontrada.';
  end if;
  if length(nome_limpo) not between 2 and 120 then
    raise exception 'Informe o nome completo do coordenador.';
  end if;

  select array_agg(id) into encontrados
  from public.pessoas
  where congregacao_id = congregacao and ativo and lower(nome) = lower(nome_limpo);

  if cardinality(encontrados) > 1 then
    raise exception 'Há mais de um cadastro ativo com esse nome. Peça ao secretário para diferenciá-los.';
  end if;

  if cardinality(encontrados) = 1 then
    alvo := encontrados[1];
    select designacao into designacao_atual from public.pessoas where id = alvo;
    if designacao_atual <> 'anciao' then
      raise exception 'O cadastro de % não está como ancião. Peça ao secretário para corrigir a designação.', nome_limpo;
    end if;
  else
    insert into public.pessoas (congregacao_id, nome, designacao, sexo)
    values (congregacao, nome_limpo, 'anciao', 'masculino')
    returning id into alvo;
  end if;

  perform public.trocar_funcao(alvo, 'coordenador', acumular);
  return alvo;
end;
$$;

revoke execute on function public.designar_funcao(uuid, text, boolean) from public, anon;
revoke execute on function public.remover_superintendente_servico(integer) from public, anon;
revoke execute on function public.designar_superintendente_grupo(bigint, uuid) from public, anon;
revoke execute on function public.congregacoes_da_instalacao() from public, anon;
revoke execute on function public.criar_congregacao(integer, text) from public, anon;
revoke execute on function public.definir_coordenador(integer, text, boolean) from public, anon;
grant execute on function public.designar_funcao(uuid, text, boolean) to authenticated;
grant execute on function public.remover_superintendente_servico(integer) to authenticated;
grant execute on function public.designar_superintendente_grupo(bigint, uuid) to authenticated;
grant execute on function public.congregacoes_da_instalacao() to authenticated;
grant execute on function public.criar_congregacao(integer, text) to authenticated;
grant execute on function public.definir_coordenador(integer, text, boolean) to authenticated;
