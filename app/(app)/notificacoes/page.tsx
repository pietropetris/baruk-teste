import { redirect } from "next/navigation";

// As notificações ficam em Configurações; este endereço continua valendo para
// links antigos (e-mails, favoritos).
export default function NotificacoesPage() {
  redirect("/configuracoes#notificacoes");
}
