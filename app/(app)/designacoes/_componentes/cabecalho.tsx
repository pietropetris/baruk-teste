import Link from "next/link";
import { Rows3 } from "lucide-react";
import { semanaAtual } from "@/lib/designacoes/semana";
import { SeletorSemana } from "./seletor-semana";

/**
 * Título da página e seletor de semana (‹ Semana de 3 – 9 de nov. de 2026 ›,
 * com o calendário). "Montar/editar múltiplas semanas" e as ações (Exportar) ficam
 * na base da página (`RodapeAcoes`). No
 * celular o seletor fica embaixo do título; a partir de "sm", no canto
 * direito. "Ir para esta semana" aparece quando outra está aberta.
 */
export function Cabecalho({
  titulo,
  caminho,
  semana,
  semanas = 1,
}: {
  titulo: string;
  caminho: string;
  semana: string;
  /** Quantas semanas a lista mostra (1 = só esta). */
  semanas?: number;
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
        <SeletorSemana caminho={caminho} semana={semana} semanas={semanas} />
      </div>
    </div>
  );
}

/** Base da página: lista de várias semanas (quem edita) e ações como Exportar. */
export function RodapeAcoes({
  caminho,
  semana,
  semanas = 1,
  podeMultiplas = false,
  acoes,
  antes,
}: {
  caminho: string;
  semana: string;
  semanas?: number;
  /** Quem edita esta área pode abrir a lista de várias semanas. */
  podeMultiplas?: boolean;
  /** Botões extras (ex.: Exportar). */
  acoes?: React.ReactNode;
  /** Primeiro botão da linha (ex.: Editar designações). */
  antes?: React.ReactNode;
}) {
  const multiplas = semanas > 1;
  if (!podeMultiplas && !acoes && !antes) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
      {antes}
      {podeMultiplas && (
        <Link
          href={multiplas ? `${caminho}?semana=${semana}` : `${caminho}?semana=${semana}&semanas=4`}
          className="btn-secondary h-11 shrink-0 gap-1.5 px-3 text-sm"
        >
          <Rows3 className="size-4" />
          {multiplas ? "Voltar a uma semana" : "Montar/editar múltiplas semanas"}
        </Link>
      )}
      {acoes}
    </div>
  );
}
