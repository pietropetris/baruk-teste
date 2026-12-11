import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { deslocarSemana, rotuloSemana, semanaAtual } from "@/lib/designacoes/semana";
import { CalendarioSemana } from "../../designacoes/_componentes/seletor-semana";

const BOTAO =
  "card flex size-11 shrink-0 items-center justify-center text-primaria-700 transition hover:bg-primaria-50";

/** "7 – 13 de dez. de 2026" → "7 – 13 dez. de 2026". */
const rotuloCurto = (semana: string) => rotuloSemana(semana).replace(/(\d) de ([a-zç]+\.)/g, "$1 $2");

/** Título e seletor de semana (‹ 7 – 13 dez. de 2026 › e o calendário). No celular o seletor ocupa a linha de baixo. */
export function CabecalhoSemana({ titulo, caminho, semana }: { titulo: string; caminho: string; semana: string }) {
  const ir = (s: string) => `${caminho}?semana=${s}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{titulo}</h1>
        {semana !== semanaAtual() && (
          <Link href={caminho} className="mt-1 inline-block text-sm font-medium text-primaria-600 hover:underline">
            Ir para esta semana
          </Link>
        )}
      </div>
      <div className="flex w-full items-center gap-2 sm:w-auto">
        <Link href={ir(deslocarSemana(semana, -1))} className={BOTAO} aria-label="Semana anterior">
          <ChevronLeft className="size-5" />
        </Link>
        <span className="min-w-0 flex-1 text-center text-base font-semibold whitespace-nowrap sm:min-w-44 sm:flex-none">
          {rotuloCurto(semana)}
        </span>
        <Link href={ir(deslocarSemana(semana, 1))} className={BOTAO} aria-label="Próxima semana">
          <ChevronRight className="size-5" />
        </Link>
        <CalendarioSemana caminho={caminho} semana={semana} sufixo="" />
      </div>
    </div>
  );
}
