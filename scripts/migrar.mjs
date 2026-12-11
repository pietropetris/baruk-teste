// Aplica as migrações de supabase/migrations/ no banco, sem precisar da
// Supabase CLI. Pensado para a instalação com um clique: roda antes do build
// (`prebuild`) e deixa o banco novo no mesmo estado do código.
//
// - Usa a mesma tabela da CLI (supabase_migrations.schema_migrations), então
//   as duas formas de aplicar convivem: o que a CLI já aplicou é pulado.
// - Cada arquivo roda numa transação, junto com o registro dele.
// - Sem string de conexão no ambiente, não faz nada (desenvolvimento local e
//   instalações que aplicam as migrações pela CLI continuam como estão).
// - Uso manual: `node scripts/migrar.mjs` (ou `npm run migrar`).
//
// Variáveis lidas (a primeira que existir): BARUK_DATABASE_URL,
// POSTGRES_URL_NON_POOLING (a integração Vercel + Supabase cria esta),
// DATABASE_URL_NON_POOLING, DATABASE_URL.
//
// Lembretes (opcional): com NOTIFICACOES_SEGREDO definido e o endereço do app
// (BARUK_APP_URL ou, na Vercel, VERCEL_PROJECT_PRODUCTION_URL), tenta ativar as
// extensões pg_cron e pg_net e agendar a rota /api/notificacoes. Falhas aqui
// só viram aviso: nunca derrubam o build. Só no ambiente de produção.
//
// Atenção: use a conexão DIRETA (porta 5432) ou o pooler em modo "session".
// O pooler em modo "transaction" (6543) não aceita travas de sessão.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const PASTA = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "supabase", "migrations");
const NOMES_DA_URL = ["BARUK_DATABASE_URL", "POSTGRES_URL_NON_POOLING", "DATABASE_URL_NON_POOLING", "DATABASE_URL"];
// Número qualquer, só para impedir dois builds de migrar ao mesmo tempo.
const TRAVA = 78253001;

const log = (texto) => console.log(`[migrar] ${texto}`);

function urlDoBanco() {
  for (const nome of NOMES_DA_URL) {
    if (process.env[nome]) return { nome, url: process.env[nome] };
  }
  return null;
}

// O Supabase exige SSL; o certificado do pooler não é de uma autoridade
// pública, então a verificação da cadeia fica desligada (a conexão continua
// criptografada). Banco local (localhost) segue sem SSL.
function configuracaoDeConexao(url) {
  const endereco = new URL(url);
  // O pg lê sslmode da URL e entra em conflito com o objeto ssl abaixo.
  endereco.searchParams.delete("sslmode");
  endereco.searchParams.delete("supa");
  const local = ["localhost", "127.0.0.1", "::1"].includes(endereco.hostname);
  return {
    connectionString: endereco.toString(),
    ssl: local ? false : { rejectUnauthorized: false },
  };
}

async function arquivos() {
  const nomes = (await readdir(PASTA)).filter((n) => /^\d+_.+\.sql$/.test(n)).sort();
  return nomes.map((arquivo) => {
    const [, versao, nome] = arquivo.match(/^(\d+)_(.+)\.sql$/);
    return { arquivo, versao, nome };
  });
}

/** Endereço público do app, sem barra no fim (null se não der para saber). */
function enderecoDoApp() {
  const informado = process.env.BARUK_APP_URL?.trim();
  if (informado) return informado.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? `https://${vercel.replace(/^https?:\/\//, "").replace(/\/+$/, "")}` : null;
}

async function agendarLembretes(cliente) {
  const segredo = process.env.NOTIFICACOES_SEGREDO?.trim();
  if (!segredo) return log("Lembretes: sem NOTIFICACOES_SEGREDO, agendamento não configurado.");
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
    return log("Lembretes: fora da produção, agendamento ignorado.");
  }
  const endereco = enderecoDoApp();
  if (!endereco) return log("Lembretes: sem BARUK_APP_URL nem endereço da Vercel, agendamento ignorado.");

  try {
    await cliente.query("create extension if not exists pg_cron");
    await cliente.query("create extension if not exists pg_net with schema extensions");
    await cliente.query("select public.agendar_notificacoes($1, $2)", [`${endereco}/api/notificacoes`, segredo]);
    log(`Lembretes agendados (${endereco}/api/notificacoes).`);
  } catch (erro) {
    log(
      `AVISO: não foi possível agendar os lembretes (${erro.message}). Ative pg_cron e pg_net no Supabase e rode ` +
        "public.agendar_notificacoes à mão (docs/notificacoes.md).",
    );
  }
}

async function main() {
  const origem = urlDoBanco();
  if (!origem) {
    log(`Nenhuma string de conexão (${NOMES_DA_URL.join(", ")}): nada a fazer.`);
    return;
  }

  const cliente = new pg.Client(configuracaoDeConexao(origem.url));
  await cliente.connect();
  try {
    await cliente.query("select pg_advisory_lock($1)", [TRAVA]);
    await aplicar(cliente, origem);
    await agendarLembretes(cliente);
  } finally {
    await cliente.query("select pg_advisory_unlock($1)", [TRAVA]).catch(() => {});
    await cliente.end();
  }
}

async function aplicar(cliente, origem) {
  {

    // Mesmo formato da CLI, para as duas conviverem.
    await cliente.query("create schema if not exists supabase_migrations");
    await cliente.query(`
      create table if not exists supabase_migrations.schema_migrations (
        version text not null primary key,
        statements text[],
        name text
      )`);

    const { rows } = await cliente.query("select version from supabase_migrations.schema_migrations");
    const aplicadas = new Set(rows.map((r) => r.version));
    const pendentes = (await arquivos()).filter((m) => !aplicadas.has(m.versao));

    if (pendentes.length === 0) {
      log("Banco em dia.");
      return;
    }

    log(`${pendentes.length} migração(ões) pendente(s) (conexão: ${origem.nome}).`);
    for (const m of pendentes) {
      const sql = await readFile(path.join(PASTA, m.arquivo), "utf8");
      process.stdout.write(`[migrar] ${m.arquivo} … `);
      try {
        await cliente.query("begin");
        await cliente.query(sql);
        await cliente.query(
          "insert into supabase_migrations.schema_migrations (version, name, statements) values ($1, $2, $3)",
          [m.versao, m.nome, [sql]],
        );
        await cliente.query("commit");
        console.log("ok");
      } catch (erro) {
        await cliente.query("rollback").catch(() => {});
        console.log("ERRO");
        throw new Error(`Falha em ${m.arquivo}: ${erro.message}`);
      }
    }
    log("Migrações aplicadas.");
  }
}

main().catch((erro) => {
  // Falha derruba o build: melhor não publicar código novo sobre um banco velho.
  console.error(`[migrar] ${erro.message}`);
  process.exit(1);
});
