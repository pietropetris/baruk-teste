import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// Cofre das integrações: cifra os dados (AES-256-GCM) antes de irem para o banco
// (tabela integracoes_config, migração 058). A chave é derivada de
// INSTALACAO_SEGREDO: o banco só guarda texto cifrado, e quem lê o banco sem o
// ambiente do servidor não abre nada. Trocar INSTALACAO_SEGREDO deixa o que já
// estava guardado ilegível (a tela pede para informar de novo).

const VERSAO = "v1";

function chave(): Buffer {
  const segredo = process.env.INSTALACAO_SEGREDO?.trim();
  if (!segredo) throw new Error("INSTALACAO_SEGREDO não está definida: não dá para guardar nem ler integrações.");
  return Buffer.from(hkdfSync("sha256", segredo, "baruk-integracoes", "cofre-v1", 32));
}

/** Há chave para cifrar? (sem INSTALACAO_SEGREDO o painel não guarda nada) */
export function cofreDisponivel(): boolean {
  return Boolean(process.env.INSTALACAO_SEGREDO?.trim());
}

export function cifrar(valor: unknown): string {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chave(), iv);
  const dados = Buffer.concat([cifra.update(JSON.stringify(valor), "utf8"), cifra.final()]);
  return [VERSAO, iv, cifra.getAuthTag(), dados].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** Abre o texto cifrado; devolve null se a chave mudou ou o dado foi alterado. */
export function decifrar<T>(texto: string): T | null {
  try {
    const [versao, iv, tag, dados] = texto.split(".");
    if (versao !== VERSAO || !iv || !tag || !dados) return null;
    const decifra = createDecipheriv("aes-256-gcm", chave(), Buffer.from(iv, "base64url"));
    decifra.setAuthTag(Buffer.from(tag, "base64url"));
    const claro = Buffer.concat([decifra.update(Buffer.from(dados, "base64url")), decifra.final()]);
    return JSON.parse(claro.toString("utf8")) as T;
  } catch {
    return null;
  }
}
