-- =====================================================================
-- Migração 015: telefone, endereço e contato de emergência das pessoas.
--
-- • contatos: um por pessoa (opcional). Tabela própria, e não colunas em
--   pessoas, porque pessoas é lida pela comissão, pelo SG e pela própria
--   pessoa; estes dados ficam só com o secretário (leitura e escrita).
-- • endereco_atualizado_em: preenchido pelo banco quando algum campo do
--   endereço muda (mostrado na ficha como "última alteração").
--
-- Execute no Supabase Dashboard → SQL Editor.
-- =====================================================================

begin;

create table if not exists public.contatos (
  pessoa_id              uuid primary key references public.pessoas (id) on delete cascade,
  congregacao_id         integer not null references public.congregacoes (id),
  telefone               text constraint contatos_telefone_check check (length(telefone) <= 30),
  cep                    text constraint contatos_cep_check check (cep ~ '^\d{5}-\d{3}$'),
  logradouro             text constraint contatos_logradouro_check check (length(logradouro) <= 200),
  numero                 text constraint contatos_numero_check check (length(numero) <= 20),
  complemento            text constraint contatos_complemento_check check (length(complemento) <= 100),
  bairro                 text constraint contatos_bairro_check check (length(bairro) <= 100),
  cidade                 text constraint contatos_cidade_check check (length(cidade) <= 100),
  uf                     text constraint contatos_uf_check check (uf ~ '^[A-Z]{2}$'),
  endereco_atualizado_em timestamptz,
  emergencia_nome        text constraint contatos_emergencia_nome_check check (length(emergencia_nome) <= 120),
  emergencia_telefone    text constraint contatos_emergencia_telefone_check check (length(emergencia_telefone) <= 30),
  emergencia_parentesco  text constraint contatos_emergencia_parentesco_check check (length(emergencia_parentesco) <= 50),
  emergencia_testemunha  boolean not null default false,
  atualizado_em          timestamptz not null default now()
);

create index if not exists contatos_congregacao_idx on public.contatos (congregacao_id);

-- Congregação vem da pessoa (e não muda depois); data da última alteração
-- do endereço.
create or replace function public.preparar_contato()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    select p.congregacao_id into new.congregacao_id
    from public.pessoas p where p.id = new.pessoa_id;
    new.endereco_atualizado_em := case
      when num_nonnulls(new.cep, new.logradouro, new.numero, new.complemento,
                        new.bairro, new.cidade, new.uf) > 0 then now()
    end;
  else
    new.pessoa_id := old.pessoa_id;
    new.congregacao_id := old.congregacao_id;
    if (new.cep, new.logradouro, new.numero, new.complemento, new.bairro, new.cidade, new.uf)
       is distinct from
       (old.cep, old.logradouro, old.numero, old.complemento, old.bairro, old.cidade, old.uf) then
      new.endereco_atualizado_em := now();
    else
      new.endereco_atualizado_em := old.endereco_atualizado_em;
    end if;
  end if;
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists contatos_preparar on public.contatos;
create trigger contatos_preparar
  before insert or update on public.contatos
  for each row execute function public.preparar_contato();

alter table public.contatos enable row level security;

drop policy if exists "contatos_secretario" on public.contatos;
create policy "contatos_secretario" on public.contatos
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));

commit;
