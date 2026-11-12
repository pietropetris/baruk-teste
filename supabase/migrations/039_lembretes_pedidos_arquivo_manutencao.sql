-- =============================================================================
-- 039: Pedidos de publicações, arquivo da congregação e Contato de Manutenção
--
--  1. Novos lembretes das funções (mesmo esquema da 022/023: dia, hora,
--     repetições, "continuar me lembrando"):
--       pedido_mensal — pedido mensal de publicações (servo de publicações e
--                       superintendente de serviço, que o supervisiona);
--       pedido_anual  — pedido anual de publicações (idem; o mês é escolhido);
--       arquivo       — conferir o arquivo da congregação, todo janeiro
--                       (secretário).
--     Para os anuais, lembretes_funcao ganha a coluna "mes".
--  2. Função de servo "Contato de Manutenção" (designado pelo coordenador).
--  3. manutencao_lembretes: lembretes de manutenção do Salão — os semestrais
--     nascem das datas dos congressos (eventos_congregacao): um pós-congresso
--     (até 1 mês depois) e outro 6 meses depois — e os personalizados
--     (objeto/alvo, serviço, vencimento, data do lembrete) do contato.
--     Fichas de trabalho e grupos de manutenção ficam para uma etapa futura.
-- =============================================================================

-- 1. Lembretes das funções ------------------------------------------------------
alter table public.lembretes_funcao drop constraint if exists lembretes_funcao_tipo_check;
alter table public.lembretes_funcao add constraint lembretes_funcao_tipo_check
  check (tipo in ('deposito', 'fechamento', 'auditoria', 'inventario', 'pedido_mensal', 'pedido_anual', 'arquivo'));

alter table public.lembretes_ciclos drop constraint if exists lembretes_ciclos_tipo_check;
alter table public.lembretes_ciclos add constraint lembretes_ciclos_tipo_check
  check (tipo in ('deposito', 'fechamento', 'auditoria', 'inventario', 'pedido_mensal', 'pedido_anual', 'arquivo'));

-- Mês dos lembretes anuais (pedido anual; o arquivo é sempre janeiro).
alter table public.lembretes_funcao add column if not exists mes smallint;
alter table public.lembretes_funcao drop constraint if exists lembretes_funcao_mes_check;
alter table public.lembretes_funcao add constraint lembretes_funcao_mes_check
  check (mes is null or mes between 1 and 12);

create or replace function public.lembrete_dia_valido(tipo_lembrete text, valor integer, principal boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case tipo_lembrete
    when 'deposito' then valor between 0 and 6
    when 'fechamento' then valor between -5 and 10 and valor <> 0
    when 'inventario' then valor between -5 and 10 and valor <> 0
    when 'auditoria' then case when principal then valor = 5 else valor between 1 and 15 end
    -- Pedidos e arquivo: dias do próprio mês.
    when 'pedido_mensal' then valor between 1 and 28
    when 'pedido_anual' then valor between 1 and 28
    when 'arquivo' then valor between 1 and 28
    else false
  end;
$$;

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
  elsif tipo_lembrete = 'inventario' then
    return case when 'servo_publicacoes' = any (servos) then 'completo' end;
  elsif tipo_lembrete in ('pedido_mensal', 'pedido_anual') then
    return case
      when 'servo_publicacoes' = any (servos) or 'superintendente_servico' = any (funcoes_app) then 'completo'
    end;
  elsif tipo_lembrete = 'arquivo' then
    return case when 'secretario' = any (funcoes_app) then 'completo' end;
  end if;
  return null;
end;
$$;

revoke execute on function public.papel_lembrete(uuid, text) from public, anon, authenticated;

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
      when new.ativo and (not old.ativo or new.dia <> old.dia or new.hora <> old.hora or new.extras <> old.extras
                          or new.mes is distinct from old.mes)
        then now()
      else old.ativado_em
    end;
  end if;
  new.atualizado_em := now();

  -- Mês: só os anuais têm; o arquivo é sempre janeiro.
  if new.tipo = 'arquivo' then
    new.mes := 1;
  elsif new.tipo = 'pedido_anual' then
    if new.mes is null then
      raise exception 'Escolha o mês do pedido anual.' using errcode = 'check_violation';
    end if;
  else
    new.mes := null;
  end if;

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

-- Os lembretes anuais têm ciclo de até 12 meses: a resposta aceita ciclos mais antigos.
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
  -- Depósito: data; os outros: mês. Só ciclos recentes (o envio lê os dos
  -- últimos meses: 8 nos mensais e trimestrais, 14 nos anuais).
  if tipo_lembrete is null
    or tipo_lembrete not in ('deposito', 'fechamento', 'auditoria', 'inventario', 'pedido_mensal', 'pedido_anual', 'arquivo')
    or resposta is null or resposta not in ('feito', 'adiar')
    or ciclo is null
    or (tipo_lembrete = 'deposito' and ciclo !~ '^\d{4}-\d{2}-\d{2}$')
    or (tipo_lembrete <> 'deposito' and ciclo !~ '^\d{4}-(0[1-9]|1[0-2])$')
    or (tipo_lembrete = 'arquivo' and ciclo not like '%-01')
    or left(ciclo, 7) not between
         to_char(now() - (case when tipo_lembrete in ('pedido_anual', 'arquivo') then interval '14 months' else interval '8 months' end), 'YYYY-MM')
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

-- 2. Contato de Manutenção --------------------------------------------------------
alter table public.servos_designados drop constraint if exists servos_designados_funcao_check;
alter table public.servos_designados add constraint servos_designados_funcao_check
  check (funcao in ('servo_contas', 'servo_publicacoes', 'admin_conta_bancaria', 'servo_territorios',
                    'contato_manutencao'));

alter table public.historico_funcoes drop constraint if exists historico_funcoes_funcao_check;
alter table public.historico_funcoes add constraint historico_funcoes_funcao_check
  check (funcao in ('secretario', 'coordenador', 'superintendente_servico', 'superintendente_grupo',
                    'servo_contas', 'servo_publicacoes', 'admin_conta_bancaria', 'editor_designacoes',
                    'servo_territorios', 'contato_manutencao'));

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
  elsif funcao_servo = 'servo_territorios' then
    if not public.superintendente_servico_da(congregacao) then
      raise exception 'Apenas o superintendente de serviço designa o servo de territórios.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'admin_conta_bancaria' then
    if not public.coordenador_da(congregacao) then
      raise exception 'Apenas o coordenador designa o administrador da conta bancária.'
        using errcode = 'insufficient_privilege';
    end if;
  elsif funcao_servo = 'contato_manutencao' then
    if not public.coordenador_da(congregacao) then
      raise exception 'Apenas o coordenador designa o contato de manutenção.'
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

-- O usuário atual é o Contato de Manutenção desta congregação?
create or replace function public.contato_manutencao_da(congregacao integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.servos_designados s
    join public.pessoas p on p.id = s.pessoa_id
    where s.congregacao_id = congregacao
      and s.funcao = 'contato_manutencao'
      and p.usuario_id = (select auth.uid())
      and p.ativo
  );
$$;

revoke execute on function public.contato_manutencao_da(integer) from public, anon;
grant execute on function public.contato_manutencao_da(integer) to authenticated;

-- 3. Lembretes de manutenção --------------------------------------------------------
create table if not exists public.manutencao_lembretes (
  id             uuid primary key default gen_random_uuid(),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  -- 'congresso': gerado a partir de um congresso (eventos_congregacao);
  -- 'personalizado': criado pelo contato.
  origem         text not null default 'personalizado'
                 constraint manutencao_lembretes_origem_check check (origem in ('congresso', 'personalizado')),
  evento_id      bigint references public.eventos_congregacao (id) on delete cascade,
  fase           text constraint manutencao_lembretes_fase_check check (fase in ('pos_congresso', 'seis_meses')),
  -- Objeto/alvo (ex.: "Ar-condicionado do Salão") e o serviço a fazer.
  objeto         text not null constraint manutencao_lembretes_objeto_check check (char_length(btrim(objeto)) between 1 and 120),
  servico        text not null constraint manutencao_lembretes_servico_check check (char_length(btrim(servico)) between 1 and 200),
  vencimento     date not null,
  lembrar_em     date not null,
  concluido_em   timestamptz,
  criado_por     uuid references public.pessoas (id) on delete set null,
  criado_em      timestamptz not null default now(),
  constraint manutencao_lembretes_datas_check check (lembrar_em <= vencimento),
  constraint manutencao_lembretes_origem_evento_check
    check ((origem = 'congresso') = (evento_id is not null and fase is not null)),
  constraint manutencao_lembretes_evento_fase_unico unique (evento_id, fase)
);

create index if not exists manutencao_lembretes_congregacao_idx
  on public.manutencao_lembretes (congregacao_id, vencimento);

alter table public.manutencao_lembretes enable row level security;

-- Só o contato da congregação lê e mexe; os gerados por congresso não se criam
-- nem se apagam à mão (apagar o congresso os remove).
drop policy if exists "manutencao_lembretes_select" on public.manutencao_lembretes;
create policy "manutencao_lembretes_select" on public.manutencao_lembretes
  for select to authenticated
  using (public.contato_manutencao_da(congregacao_id));

drop policy if exists "manutencao_lembretes_insert" on public.manutencao_lembretes;
create policy "manutencao_lembretes_insert" on public.manutencao_lembretes
  for insert to authenticated
  with check (
    public.contato_manutencao_da(congregacao_id)
    and origem = 'personalizado'
    and evento_id is null
    and fase is null
    and (criado_por is null or criado_por = (select public.minha_pessoa_id()))
  );

drop policy if exists "manutencao_lembretes_update" on public.manutencao_lembretes;
create policy "manutencao_lembretes_update" on public.manutencao_lembretes
  for update to authenticated
  using (public.contato_manutencao_da(congregacao_id))
  with check (public.contato_manutencao_da(congregacao_id));

drop policy if exists "manutencao_lembretes_delete" on public.manutencao_lembretes;
create policy "manutencao_lembretes_delete" on public.manutencao_lembretes
  for delete to authenticated
  using (public.contato_manutencao_da(congregacao_id) and origem = 'personalizado');

-- Os imutáveis de cada linha não mudam por update (congregação, origem, congresso).
create or replace function public.travar_manutencao_lembrete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.congregacao_id := old.congregacao_id;
  new.origem := old.origem;
  new.evento_id := old.evento_id;
  new.fase := old.fase;
  new.criado_por := old.criado_por;
  new.criado_em := old.criado_em;
  return new;
end;
$$;

revoke execute on function public.travar_manutencao_lembrete() from public, anon, authenticated;

drop trigger if exists manutencao_lembretes_travar on public.manutencao_lembretes;
create trigger manutencao_lembretes_travar
  before update on public.manutencao_lembretes
  for each row execute function public.travar_manutencao_lembrete();

-- Congresso → manutenções: pós-congresso (aviso no dia seguinte, vence em 1 mês) e
-- 6 meses depois (aviso 14 dias antes). Só congressos de até 1 mês atrás em diante.
create or replace function public.gerar_manutencao_congresso(congregacao integer)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.manutencao_lembretes
    (congregacao_id, origem, evento_id, fase, objeto, servico, vencimento, lembrar_em)
  select e.congregacao_id, 'congresso', e.id, f.fase, 'Salão do Reino',
         case f.fase
           when 'pos_congresso' then 'Manutenção pós-congresso de ' || to_char(e.data, 'DD/MM/YYYY')
           else 'Manutenção semestral (6 meses após o congresso de ' || to_char(e.data, 'DD/MM/YYYY') || ')'
         end,
         case f.fase
           when 'pos_congresso' then (e.data + interval '1 month')::date
           else (e.data + interval '6 months')::date
         end,
         case f.fase
           when 'pos_congresso' then e.data + 1
           else (e.data + interval '6 months')::date - 14
         end
  from public.eventos_congregacao e
  cross join (values ('pos_congresso'), ('seis_meses')) as f(fase)
  where e.congregacao_id = congregacao
    and e.tipo = 'congresso'
    and e.data >= current_date - 30
  on conflict (evento_id, fase) do nothing;
$$;

revoke execute on function public.gerar_manutencao_congresso(integer) from public, anon, authenticated;

-- A tela do contato pede a sincronização ao abrir (só da própria congregação).
create or replace function public.sincronizar_manutencao()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or not public.contato_manutencao_da(c) then
    raise exception 'Apenas o contato de manutenção.' using errcode = 'insufficient_privilege';
  end if;
  perform public.gerar_manutencao_congresso(c);
end;
$$;

revoke execute on function public.sincronizar_manutencao() from public, anon;
grant execute on function public.sincronizar_manutencao() to authenticated;
