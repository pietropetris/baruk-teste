---
name: migracao
description: Cria uma migração nova do banco do Baruk (supabase/migrations/NNN_nome.sql) com o próximo número e o modelo do projeto (idempotente, RLS, funções com permissão conferida) e atualiza schema.sql e CLAUDE.md. Use sempre que uma mudança precisar de tabela, coluna, policy, trigger ou função nova no Postgres.
---

# Nova migração do Baruk

Argumento opcional: o nome curto da migração em português, com `_` (ex.: `habilitacoes`).
Se não vier, deduza do que a mudança faz.

## 1. Número

- Liste `supabase/migrations/` e pegue o maior `NNN` + 1 (três dígitos). Confira com a
  linha "Última: **NNN**" do `CLAUDE.md`; se divergirem, avise o usuário antes de seguir.
- Rode `npx supabase migration list --linked` e confira que não há migração local pendente
  (local sem remoto). Se houver, avise: a nova vai depender dela.

## 2. Arquivo `supabase/migrations/NNN_nome.sql`

Regras do projeto (CLAUDE.md → Convenções e "SQL portável"):

- **Idempotente**: `create table if not exists`, `add column if not exists`,
  `create or replace function`, `drop policy if exists` antes de `create policy`,
  `drop trigger if exists` antes de `create trigger`, `create index if not exists`.
- **Sem `begin`/`commit`**: a Supabase CLI já roda cada arquivo numa transação.
- **Comentário no topo** (`-- ===` … `-- NNN: título`) explicando o porquê, em português.
- **Toda tabela nova**: `alter table … enable row level security;` e as policies no
  mesmo arquivo. Leitura e escrita pelas funções de permissão existentes
  (`secretario_da`, `ve_registros_da`, `coordenador_da`, `supervisiona`,
  `admin_da_instalacao`, `minha_pessoa_id`), nunca `using (true)`.
  Sem policy de escrita = só funções `security definer` ou a chave secreta gravam.
- **Funções `security definer`**: sempre `set search_path = ''` e nomes qualificados
  (`public.tabela`, `auth.uid()`); a primeira coisa é conferir a permissão
  (`if not public.xxx_da(...) then raise exception '…' using errcode = 'insufficient_privilege';`).
  No fim: `revoke execute on function … from public, anon;` e
  `grant execute on function … to authenticated;` (ou revogue também de
  `authenticated` se só outras funções/triggers a chamam).
- **Parâmetros** com nomes que não colidem com colunas (ex.: `alvo`, `congregacao`,
  `nome_pessoa`), porque o plpgsql acusa ambiguidade.
- **Mensagens de erro** em português, legíveis para o usuário (o app mostra
  `P0001`/`23514` como vieram, via `mensagemDoBanco`). Pergunta de confirmação usa
  `errcode = 'BK001'` (como o acúmulo de funções da 020).
- **Constraints com nome** (`constraint tabela_coluna_check check (…)`).
- **Portável**: só SQL do Postgres; o que é do Supabase (`auth.uid()`, `auth.users`)
  fica nas funções de permissão.
- **Dados**: nada específico de uma congregação (nome, número) e nenhum dado real.

## 3. Depois do arquivo

1. **`supabase/schema.sql`** (estado completo, para leitura): acrescente o conteúdo da
   migração numa seção própria antes de "Dados iniciais (exemplo)"; se a migração
   substitui uma função que já está no schema (`create or replace`), troque a versão
   antiga em vez de duplicar. O arquivo usa CRLF: preserve.
2. **`CLAUDE.md`**: troque "Última: **NNN**" e "a próxima é a **NNN+1**"; se criou
   tabela, acrescente uma linha em `docs/modelo-de-dados.md`.
3. **Revisão**: peça ao agente `revisor-rls` para revisar o arquivo novo.
4. **Aplicar**: não rode `db push` por conta própria. Diga ao usuário:
   `npx supabase db push --linked`, e depois confira com `npx supabase migration list --linked`.
   Lembre que o push do código para a `main` só deve ir depois da migração aplicada
   (o hook de push bloqueia se esquecer).
