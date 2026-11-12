-- =============================================================================
-- 040: Sem observações nas casas e "não houve campo"
--
--  1. Observações das casas: o campo livre convidava a anotar dados sensíveis
--     (sobre moradores). Apaga o que existe e o banco passa a recusar: a
--     coluna continua (para não quebrar funções), mas só aceita nulo.
--  2. "Não houve campo": o dirigente informa de uma vez que a saída dele não
--     aconteceu (ou ninguém saiu). Fica em territorio_sem_campo, liberando a
--     unidade designada para a sequência, e some do aviso para registrar o
--     território. Registrar o trabalho depois desfaz a marca.
-- =============================================================================

-- 1. Casas sem observações ---------------------------------------------------------
update public.territorio_imoveis set observacoes = null where observacoes is not null;

alter table public.territorio_imoveis drop constraint if exists territorio_imoveis_sem_observacao_check;
alter table public.territorio_imoveis add constraint territorio_imoveis_sem_observacao_check
  check (observacoes is null);

-- 2. Não houve campo --------------------------------------------------------------
create table if not exists public.territorio_sem_campo (
  saida_id       bigint not null references public.saidas_campo (id) on delete cascade,
  semana         date not null
                 constraint territorio_sem_campo_segunda_check check (extract(isodow from semana) = 1),
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  -- Motivo opcional ("chuva", "ninguém compareceu"…).
  motivo         text constraint territorio_sem_campo_motivo_check check (motivo is null or char_length(motivo) <= 200),
  registrado_por uuid references public.pessoas (id) on delete set null,
  registrado_em  timestamptz not null default now(),
  primary key (saida_id, semana)
);

alter table public.territorio_sem_campo enable row level security;
revoke all on public.territorio_sem_campo from anon, authenticated;

-- Registrar o trabalho depois desfaz o "não houve campo".
create or replace function public.limpar_sem_campo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.territorio_sem_campo s where s.saida_id = new.saida_id and s.semana = new.semana;
  return null;
end;
$$;

revoke execute on function public.limpar_sem_campo() from public, anon, authenticated;

drop trigger if exists limpar_sem_campo on public.territorio_trabalhos;
create trigger limpar_sem_campo
  after insert on public.territorio_trabalhos
  for each row execute function public.limpar_sem_campo();

-- A unidade de uma saída marcada "não houve campo" deixa de estar reservada.
create or replace function public.unidade_reservada(
  territorio uuid, divisao uuid, saida_excluida bigint, semana_excluida date
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.territorio_designacoes h
    where h.territorio_id = territorio
      and (h.divisao_id is null or h.divisao_id = divisao)
      and (h.saida_id is distinct from saida_excluida or h.semana is distinct from semana_excluida)
      and h.semana >= public.segunda_br() - 21
      and not exists (
        select 1 from public.territorio_trabalhos w where w.saida_id = h.saida_id and w.semana = h.semana
      )
      and not exists (
        select 1 from public.territorio_sem_campo n where n.saida_id = h.saida_id and n.semana = h.semana
      )
  );
$$;

revoke execute on function public.unidade_reservada(uuid, uuid, bigint, date) from public, anon, authenticated;

-- As saídas que o usuário dirige (semana atual e anterior), com ou sem território.
create or replace function public.minhas_saidas_campo()
returns table (
  saida_id bigint,
  semana date,
  dia_semana smallint,
  horario time,
  sem_campo boolean,
  motivo text,
  com_trabalho boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null or public.minha_pessoa_id() is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select s.id, w.semana, s.dia_semana, s.horario,
         exists (select 1 from public.territorio_sem_campo x where x.saida_id = s.id and x.semana = w.semana),
         (select x.motivo from public.territorio_sem_campo x where x.saida_id = s.id and x.semana = w.semana),
         exists (select 1 from public.territorio_trabalhos t where t.saida_id = s.id and t.semana = w.semana)
  from public.saidas_campo s
  cross join (values (public.segunda_br()), (public.segunda_br() - 7)) as w(semana)
  where s.congregacao_id = c and public.sou_dirigente(s.id, w.semana)
  order by w.semana desc, s.dia_semana, s.horario;
end;
$$;

revoke execute on function public.minhas_saidas_campo() from public, anon;
grant execute on function public.minhas_saidas_campo() to authenticated;

-- O dirigente (ou quem cuida dos territórios) informa que não houve campo.
create or replace function public.registrar_sem_campo(saida bigint, semana_ref date, motivo_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  if not (public.sou_dirigente(saida, semana_ref)
          or (public.cuida_territorios_da(c) and semana_ref in (public.segunda_br(), public.segunda_br() - 7))) then
    raise exception 'Você não é o dirigente desta saída.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.saidas_campo s where s.id = saida and s.congregacao_id = c) then
    raise exception 'Saída não encontrada.';
  end if;
  -- Trava a saída para a conferência abaixo e o insert não correrem com um registro de trabalho.
  perform 1 from public.saidas_campo s where s.id = saida for update;
  if length(coalesce(motivo_texto, '')) > 200 then
    raise exception 'O motivo pode ter até 200 caracteres.';
  end if;
  if exists (select 1 from public.territorio_trabalhos t where t.saida_id = saida and t.semana = semana_ref) then
    raise exception 'Esta saída já tem trabalho registrado.';
  end if;

  insert into public.territorio_sem_campo (saida_id, semana, congregacao_id, motivo, registrado_por)
  values (saida, semana_ref, c, nullif(btrim(motivo_texto), ''), public.minha_pessoa_id())
  on conflict (saida_id, semana) do update
    set motivo = excluded.motivo, registrado_por = excluded.registrado_por, registrado_em = now();
end;
$$;

revoke execute on function public.registrar_sem_campo(bigint, date, text) from public, anon;
grant execute on function public.registrar_sem_campo(bigint, date, text) to authenticated;

create or replace function public.desfazer_sem_campo(saida bigint, semana_ref date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  if not (public.sou_dirigente(saida, semana_ref)
          or (public.cuida_territorios_da(c) and semana_ref in (public.segunda_br(), public.segunda_br() - 7))) then
    raise exception 'Você não é o dirigente desta saída.' using errcode = 'insufficient_privilege';
  end if;
  delete from public.territorio_sem_campo s
  where s.saida_id = saida and s.semana = semana_ref and s.congregacao_id = c;
end;
$$;

revoke execute on function public.desfazer_sem_campo(bigint, date) from public, anon;
grant execute on function public.desfazer_sem_campo(bigint, date) to authenticated;

-- A lista do dirigente passa a dizer se a saída ficou "sem campo".
drop function if exists public.meu_territorio_campo();
create or replace function public.meu_territorio_campo()
returns table (
  saida_id bigint,
  semana date,
  dia_semana smallint,
  horario time,
  local text,
  territorio_id uuid,
  territorio_numero text,
  territorio_nome text,
  divisao_id uuid,
  divisao_nome text,
  trabalho jsonb,
  sem_campo boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c integer := public.minha_congregacao_id();
begin
  if c is null then
    raise exception 'Sem acesso.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select s.id, d.semana, s.dia_semana, s.horario, public.local_da_saida(s.id, d.semana),
         t.id, t.numero, t.nome, v.id, v.nome,
         (select jsonb_build_object(
            'territorio_id', w.territorio_id, 'divisao_id', w.divisao_id, 'concluida', w.concluida,
            'diferente', w.diferente, 'motivo', w.motivo)
          from public.territorio_trabalhos w where w.saida_id = s.id and w.semana = d.semana),
         exists (select 1 from public.territorio_sem_campo n where n.saida_id = s.id and n.semana = d.semana)
  from public.territorio_designacoes d
  join public.saidas_campo s on s.id = d.saida_id
  join public.territorios t on t.id = d.territorio_id
  left join public.territorio_divisoes v on v.id = d.divisao_id
  where d.congregacao_id = c and public.sou_dirigente(d.saida_id, d.semana)
  order by d.semana desc, s.dia_semana, s.horario;
end;
$$;

revoke execute on function public.meu_territorio_campo() from public, anon;
grant execute on function public.meu_territorio_campo() to authenticated;
