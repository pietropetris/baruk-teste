"use client";

import { BookOpen, CalendarDays, Check, Mic2, Users, type LucideIcon } from "lucide-react";
import type { AreaSorteio } from "@/lib/designacoes/sorteio";
import { Interruptor } from "../../_visao/interruptor";

const AREAS: Record<AreaSorteio, { rotulo: string; detalhe: string; icone: LucideIcon }> = {
  meio_semana: {
    rotulo: "Meio de semana",
    detalhe: "Todas as partes",
    icone: BookOpen,
  },
  fim_semana: {
    rotulo: "Fim de semana",
    detalhe: "Presidente e leitor",
    icone: CalendarDays,
  },
  indicadores: {
    rotulo: "Indicadores e som",
    detalhe: "Apoio nas reuniões",
    icone: Mic2,
  },
  campo: {
    rotulo: "Reuniões de campo",
    detalhe: "Dirigentes das saídas",
    icone: Users,
  },
};

const TITULO = "text-sm font-semibold tracking-widest text-primaria-700/80 uppercase";

/** O que sortear (cartões marcáveis) e as opções (Manter o que já foi designado, Incluir irmãs). */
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
    <div className="space-y-6">
      <div className="space-y-3">
        <h2 className={TITULO}>O que sortear</h2>
        <div className="grid gap-3">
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
                className={`flex items-center gap-3.5 rounded-2xl bg-white p-4 text-left shadow-sm transition focus-visible:outline-2 focus-visible:outline-primaria-600 ${
                  marcada ? "border-2 border-primaria-600" : "border-2 border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-primaria-700">
                  <Icone className="size-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-slate-900">{rotulo}</span>
                  <span className="block truncate text-sm text-slate-500">{detalhe}</span>
                </span>
                <span
                  className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                    marcada ? "bg-primaria-600 text-white" : "border-2 border-slate-300 text-transparent"
                  }`}
                >
                  <Check className="size-5" />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className={TITULO}>Opções</h2>
        <div className="divide-y divide-slate-200 rounded-2xl bg-white shadow-sm">
          <label className="flex items-center gap-4 p-4">
            <Interruptor ligado={manter} aoMudar={aoManter} rotulo="Manter o que já foi designado" />
            <span>
              <span className="block text-base font-semibold text-slate-900">Manter o que já foi designado</span>
              <span className="block text-sm text-slate-500">Sorteia só os vazios.</span>
            </span>
          </label>
          <label className={`flex items-center gap-4 p-4 ${escolhidas.has("indicadores") ? "" : "opacity-50"}`}>
            <Interruptor
              ligado={incluirIrmas}
              aoMudar={aoIncluirIrmas}
              rotulo="Incluir irmãs no som e no microfone"
              desativado={!escolhidas.has("indicadores")}
            />
            <span>
              <span className="block text-base font-semibold text-slate-900">Incluir irmãs no som</span>
              <span className="block text-sm text-slate-500">
                {escolhidas.has("indicadores")
                  ? "Também no microfone, só quando faltam irmãos."
                  : "Vale com “Indicadores e som”."}
              </span>
            </span>
          </label>
        </div>
      </div>
    </div>
  );
}
