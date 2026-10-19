-- Modelos de formulários oficiais (PDF), enviados pelo secretário de cada
-- congregação. O repositório do Baruk não leva formulários oficiais novos
-- (será público); cada instalação usa o modelo que recebeu. Começa pelo S-88.

create table if not exists public.modelos_formularios (
  congregacao_id integer not null references public.congregacoes (id) on delete cascade,
  formulario     text not null
                 constraint modelos_formularios_formulario_check check (formulario in ('S-88')),
  arquivo        bytea not null
                 constraint modelos_formularios_tamanho_check check (octet_length(arquivo) <= 2 * 1024 * 1024),
  nome_arquivo   text constraint modelos_formularios_nome_check check (length(nome_arquivo) <= 200),
  enviado_em     timestamptz not null default now(),
  primary key (congregacao_id, formulario)
);

alter table public.modelos_formularios enable row level security;

drop policy if exists "modelos_formularios_secretario" on public.modelos_formularios;
create policy "modelos_formularios_secretario" on public.modelos_formularios
  for all to authenticated
  using (public.secretario_da(congregacao_id))
  with check (public.secretario_da(congregacao_id));
