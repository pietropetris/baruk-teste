import { ehSecretario } from "@/lib/permissoes";
import { getPessoa } from "@/lib/pessoa";
import { carregarLembretes } from "./dados";
import { GerenciarLembretes } from "./gerenciar";

/**
 * Card "Lembretes da função" de Configurações, separado do card
 * Notificações (que diz onde receber). Só aparece com algum canal configurado
 * e para quem tem um desses lembretes: servo de contas, administrador da
 * conta bancária, secretário, coordenador e servo de publicações. O servo de
 * contas e o de publicações escolhem aqui se os lembretes deles ficam no card
 * ou numa área própria (migração 024).
 */
export async function SecaoLembretes() {
  const dados = await carregarLembretes();
  if (!dados) return null;
  const { pessoa } = await getPessoa();
  return <GerenciarLembretes itens={dados.itens} areas={dados.areas} secretario={ehSecretario(pessoa)} />;
}
