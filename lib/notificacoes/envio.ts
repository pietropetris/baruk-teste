import "server-only";
import nodemailer from "nodemailer";
import webpush from "web-push";
import type { ConfigEmail, ConfigPush } from "./config";

// Envio de uma notificação por Web Push ou por e-mail (SMTP).

export type Aviso = {
  titulo: string;
  texto: string;
  /** Caminho no app aberto ao tocar/clicar (ex.: "/publicador"). */
  caminho: string;
  /** Avisos com a mesma marca se substituem no aparelho (ex.: as repetições de um lembrete). */
  marca?: string;
  /**
   * Botões da notificação (Android e computador; o iPhone não mostra) e a
   * chave assinada que os responde em /api/notificacoes/responder.
   */
  respostas?: { feito: string; adiar: string; chave: string };
};

export type InscricaoPush = { endpoint: string; p256dh: string; auth: string };

/** "ok", "expirada" (o aparelho cancelou: apagar a inscrição) ou "falha". */
export async function enviarPush(
  config: ConfigPush,
  inscricao: InscricaoPush,
  aviso: Aviso,
): Promise<"ok" | "expirada" | "falha"> {
  try {
    await webpush.sendNotification(
      { endpoint: inscricao.endpoint, keys: { p256dh: inscricao.p256dh, auth: inscricao.auth } },
      JSON.stringify(aviso),
      {
        vapidDetails: { subject: config.contato, publicKey: config.chavePublica, privateKey: config.chavePrivada },
        TTL: 24 * 60 * 60, // se o aparelho estiver desligado, entrega em até 1 dia
        timeout: 15_000,
      },
    );
    return "ok";
  } catch (e) {
    const { statusCode: status, body } = e as { statusCode?: number; body?: string };
    // Serviço de push (Google, Apple, Mozilla) e resposta, para diagnóstico.
    const servico = URL.canParse(inscricao.endpoint) ? new URL(inscricao.endpoint).host : "?";
    const detalhe = `${servico} ${status ?? "sem status"} ${(e as Error).message} ${String(body ?? "").slice(0, 300)}`;
    if (status === 404 || status === 410) {
      console.warn("[notificações] Inscrição expirada:", detalhe);
      return "expirada";
    }
    console.error("[notificações] Falha no push:", detalhe);
    return "falha";
  }
}

export function criarCorreio(config: ConfigEmail) {
  return nodemailer.createTransport({
    host: config.servidor,
    port: config.porta,
    secure: config.porta === 465,
    auth: { user: config.usuario, pass: config.senha },
    connectionTimeout: 15_000,
  });
}

export type Correio = ReturnType<typeof criarCorreio>;

const escapar = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const RODAPE_LEMBRETE = "Você recebe este lembrete porque o ativou em Notificações, no Baruk.";

/** E-mail simples: o texto do aviso e um botão para abrir o Baruk. */
export async function enviarEmail(
  correio: Correio,
  config: ConfigEmail,
  para: string,
  aviso: Aviso,
  origem: string,
  /** Por que a pessoa recebe o e-mail (padrão: lembrete ativado em Notificações). */
  rodape: string = RODAPE_LEMBRETE,
): Promise<boolean> {
  const link = new URL(aviso.caminho, origem).toString();
  try {
    await correio.sendMail({
      from: config.remetente,
      to: para,
      subject: aviso.titulo,
      text: `${aviso.texto}\n\nAbrir o Baruk: ${link}\n\n${rodape}`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1e293b;max-width:480px">
<p>${escapar(aviso.texto)}</p>
<p><a href="${escapar(link)}" style="display:inline-block;background:#173d35;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">Abrir o Baruk</a></p>
<p style="font-size:12px;color:#64748b">${escapar(rodape)}</p>
</div>`,
    });
    return true;
  } catch (e) {
    console.error("[notificações] Falha no e-mail:", (e as Error).message);
    return false;
  }
}
