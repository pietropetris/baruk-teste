// Hook PreToolUse (Bash/PowerShell): antes de um "git commit", bloqueia o que
// não pode entrar no repositório do Baruk, que será público (CLAUDE.md →
// "Nada de dados reais no repositório"): arquivos .env, chaves e senhas,
// formulários oficiais e arquivos de exportação ou backup.
//
// Teste manual: echo '{"tool_input":{"command":"git commit -m x"}}' | node .claude/hooks/verificar-commit.mjs

import { execFileSync } from "node:child_process";

const entrada = JSON.parse(await lerEntrada() || "{}");
const comando = String(entrada.tool_input?.command ?? "");
if (!/\bgit\s+(?:-C\s+\S+\s+)?commit\b/.test(comando)) process.exit(0);

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 });

// O que vai no commit: o que está no índice e, com -a/--all, também o
// que foi alterado e ainda não foi adicionado.
const incluiTudo = /\s(?:-[a-zA-Z]*a[a-zA-Z]*|--all)\b/.test(comando);
const listar = (...extra) =>
  git("diff", ...extra, "--name-status", "--diff-filter=ACMR")
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const partes = l.split("\t");
      return { status: partes[0][0], caminho: partes.at(-1) };
    });
const arquivos = [...listar("--cached"), ...(incluiTudo ? listar() : [])];

const problemas = [];

for (const { status, caminho } of arquivos) {
  const nome = caminho.split("/").at(-1).toLowerCase();
  if (/^\.env(\..+)?$/.test(nome) && nome !== ".env.example") {
    problemas.push(`${caminho}: arquivo de ambiente (credenciais)`);
  }
  if (/\.(pem|key|p12|pfx)$/.test(nome)) problemas.push(`${caminho}: chave ou certificado`);
  // Formulários oficiais e exportações: só bloqueia arquivos novos (o S-21
  // ainda está no repositório até ir para o banco, como o S-88).
  if (status === "A" && /\.(pdf|csv|xlsx?|docx?|7z|zip|rar|dump|bak|sql\.gz)$/.test(nome)) {
    problemas.push(`${caminho}: PDF, planilha, documento ou backup (formulário oficial ou dados reais?)`);
  }
  if (/^(baruk-registros|baruk-diario|contatos|backup)[-_.]/.test(nome) && nome.endsWith(".json")) {
    problemas.push(`${caminho}: parece uma exportação do Baruk (dados reais)`);
  }
}

// Conteúdo: chaves e senhas nas linhas adicionadas.
const SEGREDOS = [
  [/sb_secret_[A-Za-z0-9_-]{16,}/, "chave secreta do Supabase"],
  [/sk-ant-[A-Za-z0-9_-]{16,}/, "chave da Anthropic"],
  [/sk-(?:proj-)?[A-Za-z0-9_-]{32,}/, "chave da OpenAI"],
  [/AIza[0-9A-Za-z_-]{30,}/, "chave do Google"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "chave privada"],
  [/(?:SMTP_SENHA|VAPID_CHAVE_PRIVADA|NOTIFICACOES_SEGREDO|SUPABASE_SECRET_KEY)\s*=\s*[^\s#]{6,}/, "variável secreta com valor"],
  [/postgres(?:ql)?:\/\/[^:\s]+:[^@\s]{6,}@/, "endereço do banco com senha"],
];
const diff = incluiTudo ? git("diff", "-U0", "HEAD") : git("diff", "--cached", "-U0");
let arquivoAtual = "";
for (const linha of diff.split("\n")) {
  if (linha.startsWith("+++ ")) arquivoAtual = linha.slice(6);
  if (!linha.startsWith("+") || linha.startsWith("+++")) continue;
  if (/x{6,}|<[^>]+>|\.\.\./i.test(linha)) continue; // exemplos (.env.example, documentação)
  for (const [padrao, descricao] of SEGREDOS) {
    if (padrao.test(linha)) problemas.push(`${arquivoAtual}: ${descricao}`);
  }
}

if (problemas.length === 0) process.exit(0);

const unicos = [...new Set(problemas)];
console.log(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason:
        "Commit bloqueado: o repositório do Baruk será público e não pode receber credenciais, dados reais nem formulários oficiais.\n- " +
        unicos.join("\n- ") +
        "\nTire esses arquivos do commit (git restore --staged <arquivo>) ou, se for um falso alarme, peça ao usuário para fazer o commit.",
    },
  }),
);

function lerEntrada() {
  return new Promise((resolver) => {
    let dados = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (p) => (dados += p));
    process.stdin.on("end", () => resolver(dados));
  });
}
