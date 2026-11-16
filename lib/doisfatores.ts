import "server-only";
import { createHash, randomInt } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

// Segundo fator de autenticação (migração 045). O código do app autenticador
// (TOTP) é do Supabase Auth (MFA); aqui ficam os códigos de recuperação e a
// redefinição. Usa a chave secreta: só chame depois de conferir quem pede.

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem O/0/I/1/L
const QUANTIDADE_CODIGOS = 10;

/** Deixa o código como foi gerado: maiúsculas, sem espaços nem hífens. */
export const normalizarCodigo = (texto: string) => texto.toUpperCase().replace(/[^A-Z0-9]/g, "");

const hashDoCodigo = (codigo: string) => createHash("sha256").update(normalizarCodigo(codigo)).digest("hex");

/** "ABCD-EFGH-JKLM": 12 caracteres aleatórios (cerca de 60 bits). */
function novoCodigo(): string {
  const letras = Array.from({ length: 12 }, () => ALFABETO[randomInt(ALFABETO.length)]);
  return [letras.slice(0, 4), letras.slice(4, 8), letras.slice(8, 12)].map((g) => g.join("")).join("-");
}

/** Cria um conjunto novo de códigos de recuperação (apaga os anteriores) e os devolve uma única vez. */
export async function gerarCodigosDeRecuperacao(usuarioId: string): Promise<string[] | null> {
  const admin = createAdminClient();
  const codigos = Array.from({ length: QUANTIDADE_CODIGOS }, novoCodigo);
  const { error: apagar } = await admin.from("codigos_recuperacao_2fa").delete().eq("usuario_id", usuarioId);
  if (apagar) {
    console.error("Erro ao apagar códigos de recuperação:", apagar.message);
    return null;
  }
  const { error } = await admin
    .from("codigos_recuperacao_2fa")
    .insert(codigos.map((c) => ({ usuario_id: usuarioId, hash: hashDoCodigo(c) })));
  if (error) {
    console.error("Erro ao gravar códigos de recuperação:", error.message);
    return null;
  }
  return codigos;
}

/** Gera códigos de recuperação só se a pessoa ainda não tiver nenhum sem usar (devolve null se já tinha). */
export async function gerarCodigosSeNaoHouver(usuarioId: string): Promise<string[] | null> {
  if ((await codigosRestantes(usuarioId)) > 0) return null;
  return gerarCodigosDeRecuperacao(usuarioId);
}

/** Quantos códigos de recuperação ainda não foram usados. */
export async function codigosRestantes(usuarioId: string): Promise<number> {
  const { count, error } = await createAdminClient()
    .from("codigos_recuperacao_2fa")
    .select("id", { count: "exact", head: true })
    .eq("usuario_id", usuarioId)
    .is("usado_em", null);
  if (error) console.error("Erro ao contar códigos de recuperação:", error.message);
  return count ?? 0;
}

/** Remove o app autenticador (e os códigos) de um login: a pessoa cadastra outro no próximo acesso. */
export async function redefinirSegundoFator(usuarioId: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: usuarioId });
  if (error) {
    console.error("Erro ao listar fatores:", error.message);
    return false;
  }
  for (const f of data?.factors ?? []) {
    const { error: erroApagar } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: usuarioId });
    if (erroApagar) {
      console.error("Erro ao remover fator:", erroApagar.message);
      return false;
    }
  }
  await admin.from("codigos_recuperacao_2fa").delete().eq("usuario_id", usuarioId);
  return true;
}

/**
 * Usa um código de recuperação: se for válido e ainda não usado, marca como usado
 * e remove o app autenticador (a pessoa cadastra um novo logo em seguida).
 */
export async function usarCodigoDeRecuperacao(usuarioId: string, codigo: string): Promise<boolean> {
  const normal = normalizarCodigo(codigo);
  if (normal.length !== 12) return false;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("codigos_recuperacao_2fa")
    .update({ usado_em: new Date().toISOString() })
    .eq("usuario_id", usuarioId)
    .eq("hash", hashDoCodigo(normal))
    .is("usado_em", null)
    .select("id")
    .maybeSingle();
  if (error || !data) return false;
  return redefinirSegundoFator(usuarioId);
}

/** Quem já tem o app autenticador cadastrado (e confirmado), entre estes logins. */
export async function comSegundoFator(usuarioIds: string[]): Promise<Set<string>> {
  const admin = createAdminClient();
  const com = new Set<string>();
  await Promise.all(
    usuarioIds.map(async (id) => {
      const { data } = await admin.auth.admin.mfa.listFactors({ userId: id });
      if ((data?.factors ?? []).some((f) => f.status === "verified")) com.add(id);
    }),
  );
  return com;
}
