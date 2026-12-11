import Link from "next/link";
import { Plus } from "lucide-react";
import { deslocarSemana, rotuloSemana } from "@/lib/designacoes/semana";

/**
 * Uma semana da lista de várias semanas (Montar/editar múltiplas semanas):
 * com o título "Semana de …" quando há mais de uma. Com uma semana só, não
 * acrescenta nada (o seletor do topo já diz qual é).
 */
export function BlocoSemana({
  semana,
  varias,
  children,
}: {
  semana: string;
  varias: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-5">
      {varias && (
        <h2 className="border-b border-slate-200 pb-2 text-lg font-semibold">Semana de {rotuloSemana(semana)}</h2>
      )}
      {children}
    </section>
  );
}

/** "Exibir mais semanas": mais 4 na lista, a partir da mesma semana inicial. */
export function MaisSemanas({ caminho, semana, quantas }: { caminho: string; semana: string; quantas: number }) {
  if (quantas >= 52) return null;
  return (
    <div className="flex justify-center">
      <Link href={`${caminho}?semana=${semana}&semanas=${quantas + 4}`} scroll={false} className="btn-secondary">
        <Plus className="size-4" />
        Exibir mais semanas
      </Link>
    </div>
  );
}

/** Semana a semana, a partir da inicial. */
export const listaSemanas = (inicio: string, quantas: number) =>
  Array.from({ length: quantas }, (_, i) => deslocarSemana(inicio, i));
