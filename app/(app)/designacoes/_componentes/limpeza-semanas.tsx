"use client";

import { LinhaMarcavel } from "../../_visao/linha-marcavel";
import { useState, useTransition } from "react";
import { CircleAlert } from "lucide-react";
import { grupoDaSemana, ordenarGrupos, type GrupoLimpeza } from "@/lib/designacoes/limpeza";
import { rotuloSemana } from "@/lib/designacoes/semana";
import { definirExcecaoLimpeza } from "../actions";

// Limpeza do Salão em várias semanas (Montar/editar múltiplas semanas): uma
// linha por semana com o grupo do rodízio; quem edita troca o grupo da
// semana (exceção) ou volta ao rodízio. Grupos e início do rodízio ficam na
// visão de uma semana só.

export function LimpezaSemanas({
  semanas,
  grupos,
  inicio,
  excecoes,
  podeEditar,
}: {
  semanas: string[];
  grupos: GrupoLimpeza[];
  inicio: string | null;
  /** Exceções por semana: [semana, grupo]. */
  excecoes: [string, number][];
  podeEditar: boolean;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const ordem = ordenarGrupos(grupos);
  const mapaExcecoes = new Map(excecoes);

  if (ordem.length === 0 || !inicio) {
    return (
      <p className="card px-5 py-8 text-center text-sm text-slate-500">
        {ordem.length === 0 ? "Nenhum grupo de limpeza criado." : "O rodízio ainda não começou."} Use “Voltar a uma
        semana” para configurar.
      </p>
    );
  }

  return (
    <section className="card overflow-hidden">
      <ul className="divide-y divide-slate-200 text-sm">
        {semanas.map((s) => {
          const g = grupoDaSemana(ordem, inicio, mapaExcecoes, s);
          const pelaOrdem = grupoDaSemana(ordem, inicio, new Map(), s).grupo;
          return (
            <LinhaMarcavel
              key={s}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5"
            >
              <span className="font-medium text-slate-900">Semana de {rotuloSemana(s)}</span>
              {podeEditar ? (
                <select
                  value={g.excecao && g.grupo ? String(g.grupo.id) : ""}
                  disabled={ocupado}
                  aria-label={`Grupo de limpeza: semana de ${rotuloSemana(s)}`}
                  onChange={(e) =>
                    iniciar(async () => {
                      setErro(null);
                      const r = await definirExcecaoLimpeza(s, e.target.value ? Number(e.target.value) : null);
                      if (!r.ok) setErro(r.mensagem);
                    })
                  }
                  className="input w-full px-2.5 py-1.5 sm:w-64"
                >
                  <option value="">Pelo rodízio{pelaOrdem ? ` (${pelaOrdem.nome})` : ""}</option>
                  {ordem.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nome}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-slate-700">
                  {g.grupo?.nome ?? "—"}
                  {g.excecao && <span className="ml-1.5 text-xs text-slate-500">fora do rodízio</span>}
                </span>
              )}
            </LinhaMarcavel>
          );
        })}
      </ul>
      {erro && (
        <p role="alert" className="flex items-center gap-1.5 border-t border-slate-200 px-5 py-3 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </section>
  );
}
