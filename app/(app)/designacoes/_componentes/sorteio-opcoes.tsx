"use client";

import { BookOpen, CalendarDays, Circle, CircleCheck, Mic2, Users, type LucideIcon } from "lucide-react";
import type { AreaSorteio } from "@/lib/designacoes/sorteio";
import { Interruptor } from "../../_visao/interruptor";

const AREAS: Record<AreaSorteio, { rotulo: string; detalhe: string; icone: LucideIcon }> = {
  meio_semana: { rotulo: "Meio de semana", detalhe: "Todas as partes", icone: BookOpen },
  fim_semana: { rotulo: "Fim de semana", detalhe: "Presidente e leitor", icone: CalendarDays },
  indicadores: { rotulo: "Indicadores e som", detalhe: "Apoio nas reuniões", icone: Mic2 },
  campo: { rotulo: "Reuniões de campo", detalhe: "Dirigentes das saídas", icone: Users },
};

/** O que sortear (cards marcáveis), "Falar o que sortear" e as duas opções. */
export function SorteioOpcoes({
  areas,
  escolhidas,
  aoAlternar,
  manter,
  aoManter,
  incluirIrmas,
  aoIncluirIrmas,
}: {
  areas: AreaSorteio[];
  escolhidas: Set<AreaSorteio>;
  aoAlternar: (a: AreaSorteio) => void;
  manter: boolean;
  aoManter: (v: boolean) => void;
  incluirIrmas: boolean;
  aoIncluirIrmas: (v: boolean) => void;
}) {
  return (
    <div className="grid items-start gap-5 md:grid-cols-2">
      <div className="space-y-3">
        <h2 className="label">O que sortear</h2>

        <div className="grid gap-2 sm:grid-cols-2">
          {areas.map((a) => {
            const { rotulo, detalhe, icone: Icone } = AREAS[a];
            const marcada = escolhidas.has(a);
            return (
              <button
                key={a}
                type="button"
                role="checkbox"
                aria-checked={marcada}
                onClick={() => aoAlternar(a)}
                className={`flex items-center gap-3 rounded-xl border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-primaria-600 ${
                  marcada
                    ? "border-primaria-600 bg-primaria-50 opacity-100 ring-1 ring-primaria-600"
                    : "border-slate-200 bg-white opacity-60 hover:opacity-90"
                }`}
              >
                <Icone className={`size-5 shrink-0 ${marcada ? "text-primaria-700" : "text-slate-500"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900">{rotulo}</span>
                  <span className="block truncate text-xs text-slate-500">{detalhe}</span>
                </span>
                {marcada ? (
                  <CircleCheck className="size-5 shrink-0 text-primaria-600" />
                ) : (
                  <Circle className="size-5 shrink-0 text-slate-300" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="label">Opções</h2>
        <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          <Interruptor ligado={manter} aoMudar={aoManter} rotulo="Manter o que já foi designado" />
          <span>
            <span className="block font-medium text-slate-900">Manter o que já foi designado</span>
            <span className="block text-xs text-slate-500">Sorteia só os vazios.</span>
          </span>
        </label>
        <label
          className={`flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700 ${
            escolhidas.has("indicadores") ? "" : "opacity-50"
          }`}
        >
          <Interruptor
            ligado={incluirIrmas}
            aoMudar={aoIncluirIrmas}
            rotulo="Incluir irmãs no som e no microfone"
            desativado={!escolhidas.has("indicadores")}
          />
          <span>
            <span className="block font-medium text-slate-900">Incluir irmãs no som</span>
            <span className="block text-xs text-slate-500">
              {escolhidas.has("indicadores") ? "Também no microfone, só quando faltam irmãos." : "Vale com “Indicadores e som”."}
            </span>
          </span>
        </label>
      </div>
    </div>
  );
}
