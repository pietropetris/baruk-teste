import Link from "next/link";
import { semanaAtual } from "@/lib/designacoes/semana";
import { SeletorSemana } from "./seletor-semana";

/**
 * Título da página e seletor de semana (‹ Semana de 3 – 9 de nov. de 2026 ›,
 * com o calendário e, para quem edita, "Montar/editar múltiplas semanas"). No
 * celular o seletor fica embaixo do título; a partir de "sm", no canto
 * direito. "Ir para esta semana" aparece quando outra está aberta.
 */
export function Cabecalho({
  titulo,
  caminho,
  semana,
  semanas = 1,
  podeMultiplas = false,
  acoes,
}: {
  titulo: string;
  caminho: string;
  semana: string;
  /** Quantas semanas a lista mostra (1 = só esta). */
  semanas?: number;
  /** Quem edita esta área pode abrir a lista de várias semanas. */
  podeMultiplas?: boolean;
  /** Botões extras ao lado do seletor (ex.: Exportar). */
  acoes?: React.ReactNode;
}) {
  const atual = semanaAtual();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{titulo}</h1>
        {semana !== atual && (
          <Link
            href={semanas > 1 ? `${caminho}?semanas=${semanas}` : caminho}
            className="mt-1 inline-block text-sm font-medium text-primaria-600 hover:underline"
          >
            Ir para esta semana
          </Link>
        )}
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-fit sm:flex-nowrap">
        <SeletorSemana caminho={caminho} semana={semana} semanas={semanas} podeMultiplas={podeMultiplas} />
        {acoes}
      </div>
    </div>
  );
}
