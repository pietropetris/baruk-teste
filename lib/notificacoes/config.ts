import "server-only";

// Configuração das notificações (variáveis de ambiente; ver .env.example).
// Cada canal é opcional: sem as variáveis dele, fica desligado e escondido.
//
//   NEXT_PUBLIC_VAPID_CHAVE_PUBLICA  par de chaves do Web Push (gerado uma vez:
//   VAPID_CHAVE_PRIVADA              npx web-push generate-vapid-keys)
//   VAPID_CONTATO                    e-mail de contato do remetente (mailto:)
//   SMTP_SERVIDOR / SMTP_PORTA       servidor de e-mail (ex.: o do cPanel,
//   SMTP_USUARIO / SMTP_SENHA        porta 465 com SSL)
//   SMTP_REMETENTE                   ex.: "Baruk <baruk@seudominio.com.br>"
//   (o SMTP também pode ser guardado pelo painel, cifrado no banco: lerConfigEmail)
//   NOTIFICACOES_SEGREDO             senha da rota de envio (pg_cron)

import { lerEmailGuardado } from "@/lib/integracoes/email-guardado";

const texto = (nome: string) => process.env[nome]?.trim() || null;

export type ConfigPush = { chavePublica: string; chavePrivada: string; contato: string };
export type ConfigEmail = {
  servidor: string;
  porta: number;
  usuario: string;
  senha: string;
  remetente: string;
};

export function configPush(): ConfigPush | null {
  const chavePublica = texto("NEXT_PUBLIC_VAPID_CHAVE_PUBLICA");
  const chavePrivada = texto("VAPID_CHAVE_PRIVADA");
  const contato = texto("VAPID_CONTATO");
  if (!chavePublica || !chavePrivada || !contato) return null;
  return { chavePublica, chavePrivada, contato: contato.startsWith("mailto:") ? contato : `mailto:${contato}` };
}

/** O SMTP das variáveis de ambiente (SMTP_*). */
export function configEmailAmbiente(): ConfigEmail | null {
  const servidor = texto("SMTP_SERVIDOR");
  const usuario = texto("SMTP_USUARIO");
  const senha = texto("SMTP_SENHA");
  const remetente = texto("SMTP_REMETENTE");
  const porta = Number(texto("SMTP_PORTA") ?? "465");
  if (!servidor || !usuario || !senha || !remetente || !Number.isInteger(porta)) return null;
  return { servidor, porta, usuario, senha, remetente };
}

/**
 * O SMTP em uso: o que o administrador guardou pelo painel (cifrado no banco) e,
 * se não houver, o das variáveis de ambiente.
 */
export async function lerConfigEmail(): Promise<ConfigEmail | null> {
  return (await lerEmailGuardado()) ?? configEmailAmbiente();
}

/** Canais disponíveis nesta instalação (as telas só mostram o que existe). */
export async function lerCanais() {
  return { push: configPush() !== null, email: (await lerConfigEmail()) !== null };
}

export function segredoNotificacoes(): string | null {
  return texto("NOTIFICACOES_SEGREDO");
}
