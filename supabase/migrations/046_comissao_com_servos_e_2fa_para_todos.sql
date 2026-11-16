-- =====================================================================
-- 046: Servos ministeriais na comissão de serviço e 2FA opcional para qualquer pessoa
--   * congregacoes.comissao_aceita_servos: o coordenador autoriza servos ministeriais a
--     serem secretário ou superintendente de serviço quando faltam anciãos. O coordenador
--     continua sendo ancião. Desligar só é possível sem servos na comissão.
--   * A regra "toda função exige ancião" (pessoas_funcoes_anciao_check) passa a aceitar
--     servo ministerial com secretário e/ou SS. Quem confere a autorização da congregação
--     é trocar_funcao.
--   * exige_segundo_fator(): além do ancião (e agora de qualquer pessoa na comissão de
--     serviço) numa congregação que exige o 2FA, vale também para quem cadastrou um
--     fator por conta própria (qualquer pessoa pode ativar o 2FA, em Configurações).
-- =====================================================================

alter table public.congregacoes
  add column if not exists comissao_aceita_servos boolean not null default false;

alter table public.pessoas drop constraint if exists pessoas_funcoes_anciao_check;
alter table public.pessoas add constraint pessoas_funcoes_anciao_check
  check (
    cardinality(funcoes) = 0
    or designacao = 'anciao'
    or (designacao = 'servo_ministerial' and funcoes <@ array['secretario', 'superintendente_servico']::text[])
  );

-- Troca interna de uma função única na congregação (a da 020, aceitando servo
-- ministerial em secretário e SS quando o coordenador autorizou).
create or replace function public.trocar_funcao(alvo uuid, funcao text, acumular boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
  rotulos text;
  aceita_servos boolean;
begin
  select id, congregacao_id, nome, designacao, funcoes, ativo into p
  from public.pessoas where id = alvo;

  if p.id is null or not p.ativo then
    raise exception 'Pessoa não encontrada ou com cadastro desativado.';
  end if;
  if p.designacao <> 'anciao' then
    select c.comissao_aceita_servos into aceita_servos from public.congregacoes c where c.id = p.congregacao_id;
    if not (
      p.designacao = 'servo_ministerial'
      and coalesce(aceita_servos, false)
      and funcao in ('secretario', 'superintendente_servico')
    ) then
      raise exception 'Só anciãos podem ter essa função (o coordenador pode autorizar servos ministeriais como secretário ou superintendente de serviço).';
    end if;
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

-- O coordenador autoriza (ou não) servos ministeriais na comissão de serviço.
create or replace function public.definir_comissao_aceita_servos(valor boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao_alvo integer := public.minha_congregacao_id();
begin
  if congregacao_alvo is null or valor is null or not public.coordenador_da(congregacao_alvo) then
    raise exception 'Só o coordenador da congregação autoriza servos ministeriais na comissão de serviço.'
      using errcode = 'insufficient_privilege';
  end if;
  if not valor and exists (
    select 1 from public.pessoas
    where congregacao_id = congregacao_alvo and designacao = 'servo_ministerial' and cardinality(funcoes) > 0
  ) then
    raise exception 'Há servos ministeriais na comissão de serviço. Designe anciãos para essas funções antes de desligar.';
  end if;
  update public.congregacoes set comissao_aceita_servos = valor where id = congregacao_alvo;
end;
$$;

revoke execute on function public.definir_comissao_aceita_servos(boolean) from public, anon;
grant execute on function public.definir_comissao_aceita_servos(boolean) to authenticated;

-- 2FA: exigido do ancião e da comissão de serviço (se a congregação exige) e de quem
-- cadastrou um fator por conta própria.
create or replace function public.exige_segundo_fator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pessoas p
    join public.congregacoes c on c.id = p.congregacao_id
    where p.usuario_id = (select auth.uid())
      and p.ativo
      and c.exigir_2fa
      and (p.designacao = 'anciao'
           or p.funcoes && array['secretario', 'coordenador', 'superintendente_servico']::text[])
  ) or exists (
    select 1 from auth.mfa_factors f
    where f.user_id = (select auth.uid()) and f.status = 'verified'
  );
$$;

-- Ligar a exigência só quando todos os que ela alcança (anciãos e comissão de serviço) já têm o fator.
create or replace function public.definir_exigir_2fa(valor boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao_alvo integer := public.minha_congregacao_id();
begin
  if congregacao_alvo is null or valor is null or not public.coordenador_da(congregacao_alvo) then
    raise exception 'Só o coordenador da congregação define a exigência do segundo fator.'
      using errcode = 'insufficient_privilege';
  end if;
  if valor and coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Confirme o seu próprio segundo fator antes de exigi-lo de todos os anciãos.';
  end if;
  if valor and exists (
    select 1 from public.pessoas p
    where p.congregacao_id = congregacao_alvo and p.ativo and p.usuario_id is not null
      and (p.designacao = 'anciao'
           or p.funcoes && array['secretario', 'coordenador', 'superintendente_servico']::text[])
      and not exists (
        select 1 from auth.mfa_factors f where f.user_id = p.usuario_id and f.status = 'verified'
      )
  ) then
    raise exception 'Ainda há anciãos (ou servos na comissão de serviço) sem o segundo fator cadastrado. Peça que cadastrem antes de exigir.';
  end if;
  update public.congregacoes set exigir_2fa = valor where id = congregacao_alvo;
end;
$$;

-- Servo ministerial com função: só pela Administração (a ficha da pessoa não muda sozinha).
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

  -- Servo ministerial com função (migração 046): só pela Administração (trocar_funcao confere a
  -- autorização do coordenador). Impede o secretário de "rebaixar" o SS direto na ficha.
  if usuario_do_app
    and new.designacao <> 'anciao'
    and cardinality(new.funcoes) > 0
    and (tg_op = 'INSERT'
         or new.designacao is distinct from old.designacao
         or new.funcoes is distinct from old.funcoes)
    and coalesce(current_setting('baruk.definindo_funcoes', true), '') <> 'on' then
    raise exception 'Só anciãos mantêm funções; servo ministerial com função só pela Administração.'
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
