-- =====================================================================
-- 047: Log das aprovações do Sorteio das designações
--   * aprovacoes_sorteio: cada vez que alguém decide sobre a prévia de um sorteio
--     (aprovou dizendo que conferiu, ou disse que precisa editar), com as semanas,
--     as áreas, as opções, se a prévia foi editada, o resultado e o resumo.
--     Serve para auditar e melhorar o sorteio. Não guarda nomes das designações.
--   * registrar_aprovacao_sorteio(): único jeito de gravar (a tabela não tem policy
--     de escrita); só quem edita alguma área das designações registra, e o nome de
--     quem decidiu é guardado como estava na hora.
--   * Leitura: comissão de serviço (ve_registros_da), editores das designações e a
--     própria pessoa.
-- =====================================================================

create table if not exists public.aprovacoes_sorteio (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  pessoa_id      uuid references public.pessoas (id) on delete set null,
  pessoa_nome    text not null,
  decidido_em    timestamptz not null default now(),
  semanas        date[] not null,
  areas          text[] not null,
  opcoes         jsonb not null default '{}'::jsonb,
  -- true: "Sim, conferi"; false: "Não, preciso editar".
  conferiu       boolean not null,
  -- A pessoa mexeu na prévia antes de decidir.
  editado        boolean not null default false,
  resultado      text not null
                 constraint aprovacoes_sorteio_resultado_check
                 check (resultado in ('aplicado', 'parcial', 'nao_aplicado')),
  -- Contagens (semanas aplicadas, designações trocadas pela pessoa, falhas); sem nomes.
  resumo         jsonb not null default '{}'::jsonb,
  constraint aprovacoes_sorteio_semanas_check check (cardinality(semanas) between 1 and 12),
  constraint aprovacoes_sorteio_areas_check
    check (cardinality(areas) between 1 and 4
           and areas <@ array['meio_semana', 'fim_semana', 'indicadores', 'campo']::text[])
);

create index if not exists aprovacoes_sorteio_congregacao_idx
  on public.aprovacoes_sorteio (congregacao_id, decidido_em desc);

alter table public.aprovacoes_sorteio enable row level security;

drop policy if exists "aprovacoes_sorteio_select" on public.aprovacoes_sorteio;
create policy "aprovacoes_sorteio_select" on public.aprovacoes_sorteio
  for select to authenticated
  using (
    public.ve_registros_da(congregacao_id)
    or public.editor_designacoes_da(congregacao_id)
    or pessoa_id = (select public.minha_pessoa_id())
  );

create or replace function public.registrar_aprovacao_sorteio(
  semanas_sorteadas date[],
  areas_sorteadas text[],
  opcoes_usadas jsonb,
  conferiu_previa boolean,
  previa_editada boolean,
  resultado_final text,
  resumo_final jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  congregacao integer := (select public.minha_congregacao_id());
  quem uuid := (select public.minha_pessoa_id());
  nome_quem text;
begin
  if congregacao is null or quem is null
     or coalesce(cardinality((select public.minhas_areas_designacoes())), 0) = 0 then
    raise exception 'Só quem monta as designações registra a aprovação do sorteio.'
      using errcode = 'insufficient_privilege';
  end if;

  select p.nome into nome_quem from public.pessoas p where p.id = quem;

  insert into public.aprovacoes_sorteio
    (congregacao_id, pessoa_id, pessoa_nome, semanas, areas, opcoes, conferiu, editado, resultado, resumo)
  values
    (congregacao, quem, coalesce(nome_quem, 'Sem nome'), semanas_sorteadas, areas_sorteadas,
     coalesce(opcoes_usadas, '{}'::jsonb), conferiu_previa, coalesce(previa_editada, false),
     resultado_final, coalesce(resumo_final, '{}'::jsonb));
end;
$$;

revoke execute on function public.registrar_aprovacao_sorteio(date[], text[], jsonb, boolean, boolean, text, jsonb)
  from public, anon;
grant execute on function public.registrar_aprovacao_sorteio(date[], text[], jsonb, boolean, boolean, text, jsonb)
  to authenticated;
