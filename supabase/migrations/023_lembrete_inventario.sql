-- =====================================================================
-- 023: Lembrete do inventário mensal de publicações (servo de publicações)
--   * Novo tipo 'inventario' nos lembretes das funções (migração 022), com o
--     mesmo esquema: dia e hora, repetições e "continuar me lembrando".
--   * Mensal como o fechamento de contas: o dia conta em relação ao dia 1 do
--     mês seguinte ao do inventário (de 5 dias antes até o dia 10; padrão dia 1).
--   * Só o servo de publicações (designado pelo SS) recebe.
-- =====================================================================

alter table public.lembretes_funcao drop constraint if exists lembretes_funcao_tipo_check;
alter table public.lembretes_funcao add constraint lembretes_funcao_tipo_check
  check (tipo in ('deposito', 'fechamento', 'auditoria', 'inventario'));

alter table public.lembretes_ciclos drop constraint if exists lembretes_ciclos_tipo_check;
alter table public.lembretes_ciclos add constraint lembretes_ciclos_tipo_check
  check (tipo in ('deposito', 'fechamento', 'auditoria', 'inventario'));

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
  end if;
  return null;
end;
$$;

revoke execute on function public.papel_lembrete(uuid, text) from public, anon, authenticated;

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
  -- últimos ~7 meses).
  if tipo_lembrete is null or tipo_lembrete not in ('deposito', 'fechamento', 'auditoria', 'inventario')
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
revoke execute on function public.lembrete_dia_valido(text, integer, boolean) from public, anon;
grant execute on function public.lembrete_dia_valido(text, integer, boolean) to authenticated;
