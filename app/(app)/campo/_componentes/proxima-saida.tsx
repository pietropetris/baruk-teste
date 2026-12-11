import Link from "next/link";
import { Plus } from "lucide-react";
import { ROTULO_LOCAL } from "@/lib/designacoes/campo";
import { iniciais, type ItemSaida } from "./dia-linha";

/**
 * Destaque da próxima saída de campo, no alto de Horários: horário grande, local, dirigente (ou o botão
 * Designar, para quem edita) e quando acontece ("HOJE", "AMANHÃ" ou "QUA 18").
 */
export function ProximaSaida({
  item,
  quando,
  rotulo = "Próxima saída",
  linkDesignar,
}: {
  item: ItemSaida;
  quando: string;
  rotulo?: string;
  /** Quem edita a programação de campo vê o botão Designar quando falta dirigente. */
  linkDesignar?: string;
}) {
  const semDirigente = item.linhas.every((l) => !l.dirigente);
  return (
    <section className="rounded-3xl bg-primaria-600 p-5 text-white shadow-sm" aria-label={rotulo}>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-xs font-semibold tracking-widest text-white/80 uppercase">
          {rotulo} · {quando}
        </p>
        <span className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">
          {item.local === "alternado" ? "Alternado" : ROTULO_LOCAL[item.local]}
        </span>
      </div>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-5xl font-semibold tracking-tight tabular-nums">{item.horario}</span>
        <span className="text-lg font-medium text-white/90">Saída de campo</span>
      </p>
      {(item.visita || item.avulsa || item.descricao) && (
        <p className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
          {item.visita && <span className="rounded-full bg-white/20 px-2 py-0.5">Visita</span>}
          {(item.avulsa || item.descricao) && (
            <span className="rounded-full bg-white/20 px-2 py-0.5">
              {item.avulsa ? "Avulsa" : ""}
              {item.avulsa && item.descricao ? " · " : ""}
              {item.descricao ?? ""}
            </span>
          )}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          {item.linhas.map((l, k) => (
            <p key={k} className="flex min-w-0 items-center gap-2 text-base">
              {l.grupo && <span className="text-sm text-white/70">{l.grupo}:</span>}
              {l.dirigente ? (
                <>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/20 text-xs font-semibold">
                    {iniciais(l.dirigente)}
                  </span>
                  <span className="min-w-0 truncate font-medium">{l.dirigente}</span>
                </>
              ) : (
                <span className="text-white/80">Dirigente a designar</span>
              )}
            </p>
          ))}
        </div>
        {semDirigente && linkDesignar && (
          <Link
            href={linkDesignar}
            className="flex shrink-0 items-center gap-2 rounded-full bg-white px-5 py-3 text-base font-semibold text-primaria-800 transition hover:bg-primaria-50"
          >
            <Plus className="size-5" />
            Designar
          </Link>
        )}
      </div>
    </section>
  );
}
