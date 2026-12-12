-- =====================================================================
-- 058: Configuração das integrações guardada no banco (cofre)
--   * integracoes_config: uma linha por integração (hoje só "email": o SMTP que o administrador
--     informa em /instalar ou /instalacao/integracoes). O valor é cifrado pelo servidor (AES-256-GCM,
--     chave derivada de INSTALACAO_SEGREDO) antes de chegar aqui: o banco só vê texto cifrado.
--   * Ninguém lê nem grava pela API pública: RLS ligada, sem policy e sem grant para anon e authenticated.
--     Só a chave secreta (servidor) acessa.
-- =====================================================================

create table if not exists public.integracoes_config (
  chave          text primary key,
  valor_cifrado  text not null constraint integracoes_config_valor_check check (length(valor_cifrado) < 8192),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) on delete set null
);

alter table public.integracoes_config enable row level security;
revoke all on public.integracoes_config from public, anon, authenticated;
