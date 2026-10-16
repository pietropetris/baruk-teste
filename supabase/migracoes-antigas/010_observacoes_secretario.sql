-- =====================================================================
-- Migração 010: observações do secretário no Registro de Publicador.
--
-- São diferentes das observações que o publicador envia no relatório
-- (relatorios.observacoes). Vão no registro oficial e ficam numa tabela
-- própria para que o RLS controle quem as lê:
--   • leem: secretário, coordenador e SS da congregação e o superintendente
--     do grupo da pessoa — o próprio publicador NÃO lê;
--   • escreve: só o secretário.
-- Uma por pessoa e mês; pode existir mesmo sem relatório no mês.
--
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

begin;

create table if not exists public.observacoes_registro (
  id             bigint generated always as identity primary key,
  congregacao_id integer not null references public.congregacoes (id),
  publicador_id  uuid not null references public.pessoas (id) on delete cascade,
  mes            date not null check (extract(day from mes) = 1),
  texto          text not null check (length(texto) between 1 and 1000),
  atualizado_em  timestamptz not null default now(),
  unique (publicador_id, mes)
);

create index if not exists observacoes_registro_congregacao_idx
  on public.observacoes_registro (congregacao_id);

-- Congregação vem da pessoa (e não muda depois).
create or replace function public.preparar_observacao_registro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    select p.congregacao_id into new.congregacao_id
    from public.pessoas p where p.id = new.publicador_id;
  else
    new.congregacao_id := old.congregacao_id;
  end if;
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists observacoes_registro_preparar on public.observacoes_registro;
create trigger observacoes_registro_preparar
  before insert or update on public.observacoes_registro
  for each row execute function public.preparar_observacao_registro();

alter table public.observacoes_registro enable row level security;

drop policy if exists "observacoes_registro_select" on public.observacoes_registro;
create policy "observacoes_registro_select" on public.observacoes_registro
  for select to authenticated
  using (
    public.ve_registros_da(congregacao_id)
    or public.supervisiona(publicador_id)
  );

drop policy if exists "observacoes_registro_write" on public.observacoes_registro;
create policy "observacoes_registro_write" on public.observacoes_registro
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

commit;
