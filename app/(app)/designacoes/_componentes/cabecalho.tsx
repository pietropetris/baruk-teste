import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { deslocarSemana, rotuloSemana, semanaAtual } from "@/lib/designacoes/semana";

/**
 * Título da página e seletor de semana (‹ 3 – 9 de nov. de 2026 ›). No
 * celular o seletor fica embaixo do título, na largura toda; a partir de
 * "sm", no canto direito. "Esta semana" aparece quando outra está aberta.
 */
export function Cabecalho({ titulo, caminho, semana }: { titulo: string; caminho: string; semana: string }) {
  const botao =
    "flex size-9 shrink-0 items-center justify-center rounded-lg text-primaria-600 transition hover:bg-primaria-50";
  const atual = semanaAtual();
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{titulo}</h1>
        {semana !== atual && (
          <Link href={caminho} className="mt-1 inline-block text-sm font-medium text-primaria-600 hover:underline">
            Ir para esta semana
          </Link>
        )}
      </div>
      <div className="card flex w-full items-center justify-between gap-1 p-1 sm:w-fit">
        <Link href={`${caminho}?semana=${deslocarSemana(semana, -1)}`} className={botao} aria-label="Semana anterior">
          <ChevronLeft className="size-5" />
        </Link>
        <span className="min-w-44 px-2 text-center text-sm font-medium">{rotuloSemana(semana)}</span>
        <Link href={`${caminho}?semana=${deslocarSemana(semana, 1)}`} className={botao} aria-label="Próxima semana">
          <ChevronRight className="size-5" />
        </Link>
      </div>
    </div>
  );
}
