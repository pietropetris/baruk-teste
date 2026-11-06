// Hook PreToolUse (Bash/PowerShell): antes de um "git push", confere o que
// pode quebrar a produção (cada push na main publica na Vercel):
//   1. migração local que ainda não foi aplicada no banco (o código novo
//      dependeria de tabelas ou funções que não existem);
//   2. erros de tipo (npx tsc --noEmit).
// Se a Supabase CLI não estiver ligada ou sem rede, só avisa (não bloqueia).
//
// Teste manual: echo '{"tool_input":{"command":"git push"}}' | node .claude/hooks/verificar-push.mjs

import { execSync } from "node:child_process";

const entrada = JSON.parse(await lerEntrada() || "{}");
const comando = String(entrada.tool_input?.command ?? "");
if (!/\bgit\s+(?:-C\s+\S+\s+)?push\b/.test(comando)) process.exit(0);

const rodar = (cmd, timeout) =>
  execSync(cmd, { encoding: "utf8", timeout, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 20 * 1024 * 1024 });

const bloqueios = [];
const avisos = [];

// 1. Migrações pendentes.
try {
  const saida = rodar("npx supabase migration list --remote --output-format json", 120_000);
  const json = JSON.parse(saida.slice(saida.indexOf("{")));
  const pendentes = (json.migrations ?? []).filter((m) => m.local && !m.remote).map((m) => m.local);
  if (pendentes.length > 0) {
    bloqueios.push(
      `Migração local ainda não aplicada no banco: ${pendentes.join(", ")}. O usuário precisa rodar "npx supabase db push --remote" antes do push.`,
    );
  }
} catch (e) {
  avisos.push(`Não foi possível conferir as migrações (${String(e.message).split("\n")[0].slice(0, 160)}). Confira com "npx supabase migration list".`);
}

// 2. Tipos.
try {
  rodar("npx tsc --noEmit", 240_000);
} catch (e) {
  const detalhe = `${e.stdout ?? ""}${e.stderr ?? ""}`.trim().split("\n").slice(0, 15).join("\n");
  bloqueios.push(`"npx tsc --noEmit" falhou:\n${detalhe || e.message}`);
}

if (bloqueios.length > 0) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "Push bloqueado (cada push na main publica em produção):\n- " + [...bloqueios, ...avisos].join("\n- "),
      },
    }),
  );
} else if (avisos.length > 0) {
  console.log(JSON.stringify({ systemMessage: avisos.join(" ") }));
}

function lerEntrada() {
  return new Promise((resolver) => {
    let dados = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (p) => (dados += p));
    process.stdin.on("end", () => resolver(dados));
  });
}
