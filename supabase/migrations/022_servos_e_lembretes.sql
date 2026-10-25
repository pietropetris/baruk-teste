-- =====================================================================
-- 022: Servo de contas, servo de publicações e administrador da conta
--      bancária, com os lembretes das contas
--   * servos_designados: um de cada por congregação (ancião ou servo
--     ministerial ativo). Ficam fora de pessoas.funcoes, que continua só com
--     as funções administrativas do app (anciãos). Quem designa:
--       servo de contas                  → secretário
--       servo de publicações             → superintendente de serviço
--       administrador da conta bancária  → coordenador
--     Cada troca vai para historico_funcoes (que o SS passa a ler também).
--   * lembretes_funcao: escolhas de cada pessoa para os lembretes das contas
--     (depósito semanal, fechamento mensal, auditoria trimestral): dia e
--     hora, até 10 repetições e "continuar me lembrando" com insistência.
--     O banco confere quem pode ter cada lembrete (papel_lembrete).
--   * lembretes_ciclos: a cada semana/mês/trimestre, quando o último aviso
--     saiu e se a pessoa respondeu "Já fiz" ou "Me lembre de novo". O envio
--     (servidor) grava; a pessoa responde por responder_lembrete.
-- =====================================================================

-- O usuário atual é superintendente de serviço DESTA congregação?
create or replace function public.superintendente_servico_da(congregacao integer)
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
      and 'superintendente_servico' = any (funcoes)
      and congregacao_id = congregacao
  );
$$;

-- Servos designados ------------------------------------------------------
create table if not exists public.servos_designados (
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  funcao         text not null
                 constraint servos_designados_funcao_check
                 check (funcao in ('servo_contas', 'servo_publicacoes', 'admin_conta_bancaria')),
  pessoa_id      uuid not null references public.pessoas (id) on delete cascade,
  designado_em   timestamptz not null default now(),
  primary key (congregacao_id, funcao)
);

create index if not exists servos_designados_pessoa_idx on public.servos_designados (pessoa_id);

alter table public.servos_designados enable row level security;

-- Comissão de serviço (secretário, coordenador, SS) e a própria pessoa.
-- Sem policy de escrita: só designar_servo grava.
drop policy if exists "servos_designados_select" on public.servos_designados;
create policy "servos_designados_select" on public.servos_designados
  for select to authenticated
  using (
    public.ve_registros_da(congregacao_id)
    or pessoa_id = (select public.minha_pessoa_id())
  );

-- Histórico: as funções novas e leitura também pelo SS.
alter table public.historico_funcoes drop constraint if exists historico_funcoes_funcao_check;
alter table public.historico_funcoes add constraint historico_funcoes_funcao_check
  check (funcao in ('secretario', 'coordenador', 'superintendente_servico', 'superintendente_grupo',
                    'servo_contas', 'servo_publicacoes', 'admin_conta_bancaria'));

drop policy if exists "historico_funcoes_select" on public.historico_funcoes;
create policy "historico_funcoes_select" on public.historico_funcoes
  for select to authenticated
  using (public.ve_registros_da(congregacao_id));

create or replace function public.registrar_servo_designado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.pessoa_id = new.pessoa_id then
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, acao, feito_por, feito_por_nome)
    select old.congregacao_id, p.id, p.nome, old.funcao, 'removido', auth.uid(), public.nome_de_quem_altera()
    from public.pessoas p where p.id = old.pessoa_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    insert into public.historico_funcoes
      (congregacao_id, pessoa_id, pessoa_nome, funcao, acao, feito_por, feito_por_nome)
    select new.congregacao_id, p.id, p.nome, new.funcao, 'designado', auth.uid(), public.nome_de_quem_altera()
    from public.pessoas p where p.id = new.pessoa_id;
  end if;
  return null;
end;
$$;

drop trigger if exists servos_designados_registrar on public.servos_designados;
create trigger servos_designados_registrar
  after insert or update or delete on public.servos_designados
  for each row execute function public.registrar_servo_designado();

-- Cadastro desativado ou que volta a ser publicador deixa a função.
create or replace function public.liberar_servo_designado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.ativo or new.designacao = 'publicador' then
    delete from public.servos_designados where pessoa_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists pessoas_liberar_servo on public.pessoas;
create trigger pessoas_liberar_servo
  after update of ativo, designacao on public.pessoas
  for each row execute function public.liberar_servo_designado();

revoke execute on function public.registrar_servo_designado() from public, anon, authenticated;
revoke execute on function public.liberar_servo_designado() from public, anon, authenticated;

-- Designa (ou, com alvo nulo, deixa sem ninguém) uma das funções acima.
create or replace function public.designar_servo(congregacao integer, funcao_servo text, alvo uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if funcao_servo = 'servo_contas' then
    if not public.secretario_da(congregacao) then
      raise exception 'Apenas o secretário designa o servo de contas.' using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'servo_publicacoes' then
    if not public.superintendente_servico_da(congregacao) then
      raise exception 'Apenas o superintendente de serviço designa o servo de publicações.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'admin_conta_bancaria' then
    if not public.coordenador_da(congregacao) then
      raise exception 'Apenas o coordenador designa o administrador da conta bancária.'
        using errcode = 'insufficient_privilege';
    end if;
  else
    raise exception 'Função inválida.';
  end if;

  if alvo is null then
    delete from public.servos_designados where congregacao_id = congregacao and funcao = funcao_servo;
    return;
  end if;

  if not exists (
    select 1 from public.pessoas
    where id = alvo
      and congregacao_id = congregacao
      and ativo
      and designacao in ('anciao', 'servo_ministerial')
  ) then
    raise exception 'Escolha um ancião ou servo ministerial ativo da congregação.';
  end if;

  insert into public.servos_designados (congregacao_id, funcao, pessoa_id)
  values (congregacao, funcao_servo, alvo)
  on conflict (congregacao_id, funcao)
  do update set pessoa_id = excluded.pessoa_id, designado_em = now()
  where public.servos_designados.pessoa_id <> excluded.pessoa_id;
end;
$$;

revoke execute on function public.designar_servo(integer, text, uuid) from public, anon;
grant execute on function public.designar_servo(integer, text, uuid) to authenticated;

-- Lembretes das contas -----------------------------------------------------
-- Quem pode ter cada lembrete: 'completo' (com repetições e insistência),
-- 'simples' (um aviso só: o coordenador no fechamento) ou null.
create or replace function public.papel_lembrete(alvo uuid, tipo_lembrete text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  funcoes_app text[];
  servos text[];
begin
  select p.funcoes,
         coalesce((select array_agg(s.funcao) from public.servos_designados s
                   where s.pessoa_id = p.id and s.congregacao_id = p.congregacao_id), '{}')
  into funcoes_app, servos
  from public.pessoas p where p.id = alvo and p.ativo;

  if funcoes_app is null then
    return null;
  end if;
  if tipo_lembrete = 'deposito' then
    return case when 'servo_contas' = any (servos) then 'completo' end;
  elsif tipo_lembrete = 'fechamento' then
    return case
      when servos && array['servo_contas', 'admin_conta_bancaria'] or 'secretario' = any (funcoes_app) then 'completo'
      when 'coordenador' = any (funcoes_app) then 'simples'
    end;
  elsif tipo_lembrete = 'auditoria' then
    return case
      when 'servo_contas' = any (servos) or funcoes_app && array['secretario', 'coordenador'] then 'completo'
    end;
  end if;
  return null;
end;
$$;

revoke execute on function public.papel_lembrete(uuid, text) from public, anon, authenticated;

-- dia: depósito = dia da semana (0 = domingo … 6 = sábado); fechamento =
-- dia em relação ao dia 1 do mês seguinte ao que fecha (-5 … -1 = últimos
-- dias do mês, 1 … 10); auditoria = sempre 5 (as repetições, 1 … 15), no
-- mês da auditoria (setembro, dezembro, março e junho). Hora cheia, 7 a 22,
-- horário de Brasília. extras: [{"dia": n, "hora": n}], até 10.
create table if not exists public.lembretes_funcao (
  pessoa_id      uuid not null references public.pessoas (id) on delete cascade,
  congregacao_id integer not null references public.congregacoes (id),
  tipo           text not null
                 constraint lembretes_funcao_tipo_check check (tipo in ('deposito', 'fechamento', 'auditoria')),
  ativo          boolean not null default true,
  dia            smallint not null,
  hora           smallint not null constraint lembretes_funcao_hora_check check (hora between 7 and 22),
  extras         jsonb not null default '[]'::jsonb,
  insistir       boolean not null default false,
  insistencia    text not null default 'media'
                 constraint lembretes_funcao_insistencia_check check (insistencia in ('baixa', 'media', 'alta')),
  -- Desde quando valem os horários (ao ligar ou mudar): horários anteriores
  -- não são enviados atrasados.
  ativado_em     timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  primary key (pessoa_id, tipo)
);

create or replace function public.lembrete_dia_valido(tipo_lembrete text, valor integer, principal boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case tipo_lembrete
    when 'deposito' then valor between 0 and 6
    when 'fechamento' then valor between -5 and 10 and valor <> 0
    when 'auditoria' then case when principal then valor = 5 else valor between 1 and 15 end
    else false
  end;
$$;

create or replace function public.validar_lembrete_funcao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  papel text;
  x jsonb;
begin
  if tg_op = 'INSERT' then
    select p.congregacao_id into new.congregacao_id from public.pessoas p where p.id = new.pessoa_id;
    new.ativado_em := now();
  else
    new.pessoa_id := old.pessoa_id;
    new.tipo := old.tipo;
    new.congregacao_id := old.congregacao_id;
    new.ativado_em := case
      when new.ativo and (not old.ativo or new.dia <> old.dia or new.hora <> old.hora or new.extras <> old.extras)
        then now()
      else old.ativado_em
    end;
  end if;
  new.atualizado_em := now();

  if not public.lembrete_dia_valido(new.tipo, new.dia, true) then
    raise exception 'Dia inválido para este lembrete.' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(new.extras) is distinct from 'array' or jsonb_array_length(new.extras) > 10 then
    raise exception 'Escolha até 10 repetições.' using errcode = 'check_violation';
  end if;
  -- Cada repetição: exatamente {"dia": inteiro válido, "hora": 7 a 22}. Em
  -- passos (e com coalesce), para nenhum NULL deixar passar e o cast só rodar
  -- depois de conferido o tipo.
  for x in select * from jsonb_array_elements(new.extras) loop
    if jsonb_typeof(x) is distinct from 'object' then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
    if (select count(*) from jsonb_object_keys(x)) <> 2
      or jsonb_typeof(x -> 'dia') is distinct from 'number'
      or jsonb_typeof(x -> 'hora') is distinct from 'number' then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
    if (x ->> 'dia')::numeric <> trunc((x ->> 'dia')::numeric)
      or (x ->> 'hora')::numeric <> trunc((x ->> 'hora')::numeric)
      or abs((x ->> 'dia')::numeric) > 100 or abs((x ->> 'hora')::numeric) > 100 then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
    if not coalesce(public.lembrete_dia_valido(new.tipo, (x ->> 'dia')::integer, false), false)
      or (x ->> 'hora')::integer not between 7 and 22 then
      raise exception 'Horário de repetição inválido.' using errcode = 'check_violation';
    end if;
  end loop;

  papel := public.papel_lembrete(new.pessoa_id, new.tipo);
  if papel is null then
    raise exception 'Este lembrete não faz parte da sua função.' using errcode = 'insufficient_privilege';
  end if;
  if papel = 'simples' and (jsonb_array_length(new.extras) > 0 or new.insistir) then
    raise exception 'Para o coordenador, o lembrete do fechamento é um aviso só, sem repetições.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function public.validar_lembrete_funcao() from public, anon, authenticated;

drop trigger if exists lembretes_funcao_validar on public.lembretes_funcao;
create trigger lembretes_funcao_validar
  before insert or update on public.lembretes_funcao
  for each row execute function public.validar_lembrete_funcao();

alter table public.lembretes_funcao enable row level security;

drop policy if exists "lembretes_funcao_proprios" on public.lembretes_funcao;
create policy "lembretes_funcao_proprios" on public.lembretes_funcao
  for all to authenticated
  using (pessoa_id = (select public.minha_pessoa_id()))
  with check (pessoa_id = (select public.minha_pessoa_id()));

-- referencia: depósito = data do horário principal da semana (AAAA-MM-DD);
-- fechamento = mês que fecha (AAAA-MM); auditoria = mês da auditoria (AAAA-MM).
create table if not exists public.lembretes_ciclos (
  pessoa_id    uuid not null references public.pessoas (id) on delete cascade,
  tipo         text not null
               constraint lembretes_ciclos_tipo_check check (tipo in ('deposito', 'fechamento', 'auditoria')),
  referencia   text not null constraint lembretes_ciclos_referencia_check check (length(referencia) <= 20),
  ultimo_envio timestamptz,
  adiado_em    timestamptz,
  concluido_em timestamptz,
  primary key (pessoa_id, tipo, referencia)
);

alter table public.lembretes_ciclos enable row level security;

-- Só leitura dos próprios; a resposta passa por responder_lembrete e o
-- envio grava com a chave secreta.
drop policy if exists "lembretes_ciclos_select" on public.lembretes_ciclos;
create policy "lembretes_ciclos_select" on public.lembretes_ciclos
  for select to authenticated
  using (pessoa_id = (select public.minha_pessoa_id()));

-- "Já fiz" (feito) zera o lembrete até o próximo ciclo; "Me lembre de novo"
-- (adiar) conta a insistência a partir de agora.
create or replace function public.responder_lembrete(tipo_lembrete text, ciclo text, resposta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  eu uuid := public.minha_pessoa_id();
begin
  if eu is null then
    raise exception 'Seu cadastro não está ativo.' using errcode = 'insufficient_privilege';
  end if;
  -- Depósito: data; fechamento e auditoria: mês. Só ciclos recentes (o envio
  -- lê os dos últimos ~7 meses).
  if tipo_lembrete is null or tipo_lembrete not in ('deposito', 'fechamento', 'auditoria')
    or resposta is null or resposta not in ('feito', 'adiar')
    or ciclo is null
    or (tipo_lembrete = 'deposito' and ciclo !~ '^\d{4}-\d{2}-\d{2}$')
    or (tipo_lembrete <> 'deposito' and ciclo !~ '^\d{4}-\d{2}$')
    or left(ciclo, 7) not between to_char(now() - interval '8 months', 'YYYY-MM')
                              and to_char(now() + interval '1 month', 'YYYY-MM') then
    raise exception 'Resposta inválida.';
  end if;
  if public.papel_lembrete(eu, tipo_lembrete) is null then
    raise exception 'Este lembrete não faz parte da sua função.' using errcode = 'insufficient_privilege';
  end if;

  insert into public.lembretes_ciclos (pessoa_id, tipo, referencia, concluido_em, adiado_em)
  values (eu, tipo_lembrete, ciclo,
          case when resposta = 'feito' then now() end,
          case when resposta = 'adiar' then now() end)
  on conflict (pessoa_id, tipo, referencia) do update
  set concluido_em = case when resposta = 'feito' then now() else public.lembretes_ciclos.concluido_em end,
      adiado_em = case when resposta = 'adiar' then now() else public.lembretes_ciclos.adiado_em end;
end;
$$;

revoke execute on function public.responder_lembrete(text, text, text) from public, anon;
grant execute on function public.responder_lembrete(text, text, text) to authenticated;

-- Auxiliares: sem anon (a policy de servos_designados roda como authenticated).
revoke execute on function public.superintendente_servico_da(integer) from public, anon;
grant execute on function public.superintendente_servico_da(integer) to authenticated;
revoke execute on function public.lembrete_dia_valido(text, integer, boolean) from public, anon;
grant execute on function public.lembrete_dia_valido(text, integer, boolean) to authenticated;
