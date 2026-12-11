// Prepara o backup diário do banco no GitHub, na conta de quem instala o Baruk.
//
// O que faz (usa a CLI do GitHub, `gh`, já logada: https://cli.github.com):
//   1. cria um repositório PRIVADO só de backup (e confere que ficou privado);
//   2. grava nele a rotina .github/workflows/backup.yml;
//   3. grava os segredos do repositório: SUPABASE_DB_URL, BACKUP_SENHA (gerada
//      aqui, mostrada uma única vez) e, se houver Google Drive, RCLONE_CONF;
//   4. dispara o primeiro backup.
//
// Uso:
//   gh auth login                      (uma vez; escopos padrão bastam)
//   node scripts/criar-backup.mjs
//
// Opções (ou variáveis de ambiente):
//   --repo nome            nome do repositório (padrão: baruk-backup)
//   --db-url endereço      SUPABASE_DB_URL: Session pooler do Supabase, com a senha
//   --drive arquivo.conf   configuração do rclone (Google Drive); sem ela, o backup
//                          fica como artefato do GitHub por 30 dias
//
// O Google Drive não tem como ser automático: a autorização é feita no
// navegador, pelo `rclone config` (passo a passo em docs/backup/LEIAME.md).
// Rodar de novo atualiza a rotina e os segredos (a senha é gerada de novo
// só com --nova-senha; sem isso, a existente é mantida).

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function argumento(nome) {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const tem = (nome) => process.argv.includes(`--${nome}`);

function gh(args, { entrada, falhaOk } = {}) {
  try {
    return execFileSync("gh", args, { input: entrada, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
  } catch (e) {
    if (falhaOk) return null;
    const detalhe = (e.stderr || e.message || "").toString().trim();
    throw new Error(`gh ${args.slice(0, 3).join(" ")} falhou: ${detalhe}`);
  }
}

function sair(mensagem) {
  console.error(`\n[backup] ${mensagem}`);
  process.exit(1);
}

async function perguntar(texto) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const resposta = (await rl.question(texto)).trim();
  rl.close();
  return resposta;
}

if (gh(["--version"], { falhaOk: true }) === null) {
  sair("A CLI do GitHub (gh) não foi encontrada. Instale em https://cli.github.com e rode `gh auth login`.");
}
if (gh(["auth", "status"], { falhaOk: true }) === null) sair("Você não está logado no GitHub. Rode `gh auth login`.");

const dono = gh(["api", "user", "--jq", ".login"]);
const nomeRepo = argumento("repo") ?? "baruk-backup";
const repo = `${dono}/${nomeRepo}`;

// --- Banco -----------------------------------------------------------------
let dbUrl = argumento("db-url") ?? process.env.SUPABASE_DB_URL;
if (!dbUrl) {
  console.log(
    "\nCole o endereço do Session pooler do Supabase (painel do projeto → Connect → Session pooler),\n" +
      "já com a senha do banco no lugar de [YOUR-PASSWORD].",
  );
  dbUrl = await perguntar("SUPABASE_DB_URL: ");
}
if (!/^postgres(ql)?:\/\//.test(dbUrl)) sair("O endereço do banco precisa começar com postgresql://");
if (dbUrl.includes("[YOUR-PASSWORD]")) sair("Troque [YOUR-PASSWORD] pela senha do banco.");
if (/:6543\b/.test(dbUrl)) {
  sair("Esse é o pooler em modo transação (porta 6543). Use o Session pooler (porta 5432) ou a conexão direta.");
}

// --- Drive (opcional) ------------------------------------------------------
const arquivoDrive = argumento("drive");
let rcloneConf = null;
if (arquivoDrive) {
  rcloneConf = (await readFile(arquivoDrive, "utf8")).trim();
  if (!rcloneConf.includes("[gdrive]")) sair("O arquivo do rclone precisa ter o remoto chamado [gdrive].");
}
const modelo = rcloneConf ? "backup.yml" : "backup-artefatos.yml";

// --- Repositório privado ---------------------------------------------------
const existe = gh(["repo", "view", repo, "--json", "isPrivate"], { falhaOk: true });
if (existe === null) {
  console.log(`[backup] Criando o repositório privado ${repo}…`);
  gh(["repo", "create", repo, "--private", "--description", "Backup diário do Baruk (dados sensíveis, manter privado)"]);
}
const privado = JSON.parse(gh(["repo", "view", repo, "--json", "isPrivate"])).isPrivate;
if (!privado) sair(`${repo} NÃO é privado. O backup tem dados sensíveis: torne-o privado e rode de novo.`);

// --- Rotina ----------------------------------------------------------------
const conteudo = await readFile(path.join(RAIZ, "docs", "backup", modelo), "utf8");
const caminho = ".github/workflows/backup.yml";
const sha = gh(["api", `repos/${repo}/contents/${caminho}`, "--jq", ".sha"], { falhaOk: true });
const corpo = {
  message: "Rotina de backup do Baruk",
  content: Buffer.from(conteudo).toString("base64"),
  ...(sha ? { sha } : {}),
};
gh(["api", "--method", "PUT", `repos/${repo}/contents/${caminho}`, "--input", "-"], { entrada: JSON.stringify(corpo) });
console.log(`[backup] Rotina gravada (${modelo}).`);

// --- Segredos --------------------------------------------------------------
function segredo(nome, valor) {
  gh(["secret", "set", nome, "--repo", repo], { entrada: valor });
  console.log(`[backup] Segredo ${nome} gravado.`);
}
segredo("SUPABASE_DB_URL", dbUrl);

let senhaNova = null;
const jaTemSenha = (gh(["secret", "list", "--repo", repo, "--json", "name", "--jq", ".[].name"]) ?? "")
  .split("\n")
  .includes("BACKUP_SENHA");
if (!jaTemSenha || tem("nova-senha")) {
  senhaNova = randomBytes(24).toString("base64url");
  segredo("BACKUP_SENHA", senhaNova);
}
if (rcloneConf) segredo("RCLONE_CONF", rcloneConf);

// --- Primeiro backup -------------------------------------------------------
await new Promise((r) => setTimeout(r, 4000)); // o GitHub leva um instante para enxergar a rotina nova
const disparou = gh(["workflow", "run", "backup.yml", "--repo", repo], { falhaOk: true }) !== null;

console.log(`
[backup] Pronto.
  Repositório (privado): https://github.com/${repo}
  Destino: ${rcloneConf ? "Google Drive (pasta Baruk/backups)" : "artefatos do GitHub Actions, por 30 dias"}
  Primeiro backup: ${disparou ? "disparado, acompanhe na aba Actions" : "rode à mão em Actions → Backup do Baruk → Run workflow"}
  Depois disso ele roda sozinho todo dia às 03:00 (Brasília).`);

if (senhaNova) {
  console.log(`
  ┌──────────────────────────────────────────────────────────────────────┐
  │ SENHA DO BACKUP (aparece só desta vez; sem ela o backup não abre):    │
  │ ${senhaNova.padEnd(68)} │
  └──────────────────────────────────────────────────────────────────────┘
  Guarde num gerenciador de senhas ou em papel, fora deste computador.`);
}
if (!rcloneConf) {
  console.log(
    "\n  Quer uma cópia fora do GitHub? Configure o Google Drive (docs/backup/LEIAME.md, passo 2) e rode de novo\n  com --drive caminho/do/rclone.conf",
  );
}
