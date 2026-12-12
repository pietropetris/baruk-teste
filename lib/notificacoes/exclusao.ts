import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerConfigEmail } from "./config";
import { criarCorreio, enviarEmail } from "./envio";

// Aviso por e-mail aos administradores da instalação quando chega um pedido
// de exclusão de dados (migração 021). Só com o SMTP configurado; o texto não
// leva nome nem dados de quem pediu (eles ficam na página Instalação).

export async function avisarAdministradoresExclusao(origem: string): Promise<void> {
  const config = await lerConfigEmail();
  if (!config) return;

  const admin = createAdminClient();
  const { data, error } = await admin.from("administradores").select("usuario_id");
  if (error) {
    console.error("[exclusão] Erro ao ler administradores:", error.message);
    return;
  }

  const emails: string[] = [];
  for (const { usuario_id } of data ?? []) {
    const { data: u } = await admin.auth.admin.getUserById(usuario_id);
    if (u.user?.email) emails.push(u.user.email);
  }
  if (emails.length === 0) return;

  const correio = criarCorreio(config);
  const aviso = {
    titulo: "Baruk: novo pedido de exclusão de dados",
    texto:
      "Uma pessoa pediu a exclusão dos seus dados no Baruk. Abra a página Instalação para ver o pedido, combinar com a congregação e registrar a resposta.",
    caminho: "/instalacao",
  };
  const rodape = "Você recebe este aviso porque é administrador da instalação do Baruk.";
  await Promise.all(emails.map((para) => enviarEmail(correio, config, para, aviso, origem, rodape)));
}
