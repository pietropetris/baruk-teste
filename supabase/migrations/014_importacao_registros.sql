-- =====================================================================
-- Migração 014: importação de registros (JSON do Baruk e CSV).
--
-- • importacoes: rastro de cada importação (quem, quando, arquivo, origem).
-- • relatorios, observacoes_registro e pessoas ganham importacao_id: o que
--   veio de cada importação (auditoria; permite desfazer no futuro).
-- • importar_registros(dados): grava uma importação inteira numa transação
--   (tudo ou nada). Roda com as permissões de quem chama (security invoker),
--   então o RLS e as constraints continuam valendo: só o secretário importa,
--   e só para pessoas da própria congregação. Relatórios não são excluídos;
--   mês já registrado é mantido, a não ser que "sobrescrever" seja true.
--
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

begin;

-- 1. Importações ---------------------------------------------------------
create table if not exists public.importacoes (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id),
  feita_por      uuid references public.pessoas (id) on delete set null,
  feita_em       timestamptz not null default now(),
  formato        text not null constraint importacoes_formato_check check (formato in ('json', 'csv')),
  arquivo        text not null constraint importacoes_arquivo_check check (length(arquivo) between 1 and 255),
  -- Congregação de origem informada no arquivo (JSON), para referência.
  origem         text constraint importacoes_origem_check check (length(origem) <= 255)
);

create index if not exists importacoes_congregacao_idx on public.importacoes (congregacao_id);

alter table public.importacoes enable row level security;

drop policy if exists "importacoes_select" on public.importacoes;
create policy "importacoes_select" on public.importacoes
  for select to authenticated
  using (public.ve_registros_da(congregacao_id));

drop policy if exists "importacoes_insert" on public.importacoes;
create policy "importacoes_insert" on public.importacoes
  for insert to authenticated
  with check (
    public.secretario_da(congregacao_id)
    and feita_por = (select public.minha_pessoa_id())
  );

-- 2. Origem dos dados ----------------------------------------------------
alter table public.relatorios
  add column if not exists importacao_id bigint references public.importacoes (id) on delete set null;
alter table public.observacoes_registro
  add column if not exists importacao_id bigint references public.importacoes (id) on delete set null;
alter table public.pessoas
  add column if not exists importacao_id bigint references public.importacoes (id) on delete set null;

-- 3. Importação ------------------------------------------------------------
-- dados = {
--   formato: 'json' | 'csv', arquivo: text, origem: text | null,
--   sobrescrever: boolean,
--   pessoas: [{
--     pessoa_id: uuid | null,          -- null = cadastrar nova pessoa
--     nome: text,                       -- nome da pessoa nova
--     cadastro: {                       -- opcional; na pessoa existente só
--       designacao, sexo, esperanca,    --   completa sexo e datas em branco
--       data_nascimento, data_batismo, servico_integral
--     },
--     relatorios: [{ mes: 'YYYY-MM-01', tipo_servico, horas, horas_abono,
--                    estudos, participou_ministerio, observacoes, enviado_em }],
--     observacoes: [{ mes: 'YYYY-MM-01', texto }]
--   }]
-- }
create or replace function public.importar_registros(dados jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  congregacao integer := public.minha_congregacao_id();
  sobrescrever boolean := coalesce((dados ->> 'sobrescrever')::boolean, false);
  mes_limite date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
  importacao bigint;
  p jsonb;
  c jsonb;
  r jsonb;
  o jsonb;
  pessoa uuid;
  v_mes date;
  servico text;
  pessoas_novas integer := 0;
  pessoas_existentes integer := 0;
  relatorios_novos integer := 0;
  relatorios_sobrescritos integer := 0;
  relatorios_mantidos integer := 0;
  observacoes_novas integer := 0;
  observacoes_sobrescritas integer := 0;
  observacoes_mantidas integer := 0;
begin
  if congregacao is null or not public.secretario_da(congregacao) then
    raise exception 'Apenas o secretário pode importar registros.'
      using errcode = 'insufficient_privilege';
  end if;

  if jsonb_typeof(dados -> 'pessoas') is distinct from 'array'
    or jsonb_array_length(dados -> 'pessoas') = 0 then
    raise exception 'O arquivo não tem pessoas para importar.';
  end if;

  insert into public.importacoes (congregacao_id, feita_por, formato, arquivo, origem)
  values (
    congregacao,
    public.minha_pessoa_id(),
    dados ->> 'formato',
    left(coalesce(nullif(trim(dados ->> 'arquivo'), ''), 'arquivo'), 255),
    left(nullif(trim(dados ->> 'origem'), ''), 255)
  )
  returning id into importacao;

  for p in select * from jsonb_array_elements(dados -> 'pessoas') loop
    pessoa := nullif(p ->> 'pessoa_id', '')::uuid;
    c := coalesce(p -> 'cadastro', '{}'::jsonb);

    if pessoa is null then
      if coalesce(trim(p ->> 'nome'), '') = '' then
        raise exception 'Pessoa sem nome no arquivo.';
      end if;
      servico := c ->> 'servico_integral';
      insert into public.pessoas (
        congregacao_id, nome, designacao, sexo, esperanca, data_nascimento, data_batismo,
        pioneiro_regular, pioneiro_especial, missionario_campo, importacao_id
      )
      values (
        congregacao,
        trim(p ->> 'nome'),
        coalesce(c ->> 'designacao', 'publicador'),
        c ->> 'sexo',
        coalesce(c ->> 'esperanca', 'outras_ovelhas'),
        (c ->> 'data_nascimento')::date,
        (c ->> 'data_batismo')::date,
        servico is not distinct from 'pioneiro_regular',
        servico is not distinct from 'pioneiro_especial',
        servico is not distinct from 'missionario_campo',
        importacao
      )
      returning id into pessoa;
      pessoas_novas := pessoas_novas + 1;
    else
      if not exists (
        select 1 from public.pessoas where id = pessoa and congregacao_id = congregacao
      ) then
        raise exception 'Pessoa de destino não encontrada na congregação.';
      end if;
      -- Completa só o que está em branco no cadastro.
      if c <> '{}'::jsonb then
        update public.pessoas set
          sexo = coalesce(sexo, c ->> 'sexo'),
          data_nascimento = coalesce(data_nascimento, (c ->> 'data_nascimento')::date),
          data_batismo = coalesce(data_batismo, (c ->> 'data_batismo')::date)
        where id = pessoa
          and (sexo is null or data_nascimento is null or data_batismo is null);
      end if;
      pessoas_existentes := pessoas_existentes + 1;
    end if;

    for r in select * from jsonb_array_elements(coalesce(p -> 'relatorios', '[]'::jsonb)) loop
      v_mes := (r ->> 'mes')::date;
      if v_mes > mes_limite then
        raise exception 'O arquivo tem relatório de mês futuro (%).', to_char(v_mes, 'MM/YYYY');
      end if;

      if exists (select 1 from public.relatorios where publicador_id = pessoa and mes = v_mes) then
        if sobrescrever then
          update public.relatorios set
            tipo_servico = r ->> 'tipo_servico',
            horas = (r ->> 'horas')::integer,
            horas_abono = (r ->> 'horas_abono')::integer,
            estudos = (r ->> 'estudos')::integer,
            participou_ministerio = (r ->> 'participou_ministerio')::boolean,
            observacoes = coalesce(nullif(r ->> 'observacoes', ''), observacoes),
            importacao_id = importacao
          where publicador_id = pessoa and mes = v_mes;
          relatorios_sobrescritos := relatorios_sobrescritos + 1;
        else
          relatorios_mantidos := relatorios_mantidos + 1;
        end if;
      else
        insert into public.relatorios (
          publicador_id, mes, tipo_servico, horas, horas_abono, estudos,
          participou_ministerio, observacoes, enviado_em, importacao_id
        )
        values (
          pessoa,
          v_mes,
          r ->> 'tipo_servico',
          (r ->> 'horas')::integer,
          (r ->> 'horas_abono')::integer,
          (r ->> 'estudos')::integer,
          (r ->> 'participou_ministerio')::boolean,
          nullif(r ->> 'observacoes', ''),
          coalesce((r ->> 'enviado_em')::timestamptz, now()),
          importacao
        );
        relatorios_novos := relatorios_novos + 1;
      end if;
    end loop;

    for o in select * from jsonb_array_elements(coalesce(p -> 'observacoes', '[]'::jsonb)) loop
      v_mes := (o ->> 'mes')::date;
      if v_mes > mes_limite then
        raise exception 'O arquivo tem observação de mês futuro (%).', to_char(v_mes, 'MM/YYYY');
      end if;

      if exists (select 1 from public.observacoes_registro where publicador_id = pessoa and mes = v_mes) then
        if sobrescrever then
          update public.observacoes_registro
          set texto = o ->> 'texto', importacao_id = importacao
          where publicador_id = pessoa and mes = v_mes;
          observacoes_sobrescritas := observacoes_sobrescritas + 1;
        else
          observacoes_mantidas := observacoes_mantidas + 1;
        end if;
      else
        insert into public.observacoes_registro (publicador_id, mes, texto, importacao_id)
        values (pessoa, v_mes, o ->> 'texto', importacao);
        observacoes_novas := observacoes_novas + 1;
      end if;
    end loop;
  end loop;

  return jsonb_build_object(
    'importacao_id', importacao,
    'pessoas_novas', pessoas_novas,
    'pessoas_existentes', pessoas_existentes,
    'relatorios_novos', relatorios_novos,
    'relatorios_sobrescritos', relatorios_sobrescritos,
    'relatorios_mantidos', relatorios_mantidos,
    'observacoes_novas', observacoes_novas,
    'observacoes_sobrescritas', observacoes_sobrescritas,
    'observacoes_mantidas', observacoes_mantidas
  );
end;
$$;

revoke execute on function public.importar_registros(jsonb) from public, anon;
grant execute on function public.importar_registros(jsonb) to authenticated;

commit;
