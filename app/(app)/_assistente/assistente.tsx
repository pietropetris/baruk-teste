import { assistenteDisponivel } from "@/lib/ia/comandos";
import { getAcessos } from "@/lib/permissoes";
import { getPessoa } from "@/lib/pessoa";
import { AssistenteVoz } from "./assistente-voz";

/** Microfone flutuante do assistente de voz: só com a IA configurada e cadastro ativo. */
export async function Assistente() {
  if (!assistenteDisponivel()) return null;
  const { pessoa } = await getPessoa();
  if (!pessoa) return null;
  const { secretario } = await getAcessos();

  const exemplos = secretario
    ? ["Abrir as reuniões", "A reunião de domingo teve 85", "Exportar o S-21 do João Silva"]
    : ["Registrar duas horas hoje", "Fazer meu relatório", "Abrir meu registro"];
  return <AssistenteVoz exemplos={exemplos} />;
}
