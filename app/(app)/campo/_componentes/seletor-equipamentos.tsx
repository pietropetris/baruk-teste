"use client";

import { Minus, Plus } from "lucide-react";
import {
  FERRAMENTAS,
  ROTULO_FERRAMENTA,
  type Equipamento,
  type ItemTP,
  type PontoTP,
  type TipoFerramenta,
} from "@/lib/tp/tipos";

export type Quantidades = Record<TipoFerramenta, number>;

export const SEM_EQUIPAMENTOS: Quantidades = {
  carrinho: 0,
  display: 0,
  mesa: 0,
};

/** Das quantidades de cada tipo para a lista enviada ao servidor (só os que têm ao menos 1). */
export const itensDe = (q: Quantidades): ItemTP[] =>
  FERRAMENTAS.filter((t) => q[t] > 0).map((t) => ({
    tipo: t,
    quantidade: q[t],
  }));

/** De uma lista de itens para as quantidades de cada tipo. */
export const quantidadesDe = (itens: ItemTP[] | undefined): Quantidades => {
  const q = { ...SEM_EQUIPAMENTOS };
  for (const i of itens ?? []) q[i.tipo] = i.quantidade;
  return q;
};

/**
 * Equipamentos do horário: carrinhos, displays e mesas de publicações, cada um com a sua quantidade (0 = não
 * usa). Os tipos que o ponto escolhido não aceita ficam desligados. O banco confere se há unidades livres.
 */
export function SeletorEquipamentos({
  equipamentos,
  ponto,
  valor,
  aoMudar,
}: {
  equipamentos: Equipamento[];
  /** O ponto escolhido (define que tipos podem ser usados); sem ele, todos. */
  ponto?: PontoTP;
  valor: Quantidades;
  aoMudar: (q: Quantidades) => void;
}) {
  return (
    <div className="space-y-1.5">
      <span className="label">Equipamentos que serão usados</span>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Equipamentos">
        {FERRAMENTAS.map((t) => {
          const { singular, plural, icone: Icone } = ROTULO_FERRAMENTA[t];
          const disponiveis = equipamentos.filter((e) => e.tipo === t && e.status === "disponivel").length;
          const aceito = !ponto || ponto.ferramentas.includes(t);
          const usavel = aceito && disponiveis > 0;
          const n = usavel ? Math.min(valor[t], disponiveis) : 0;
          const muda = (novo: number) =>
            aoMudar({
              ...valor,
              [t]: Math.max(0, Math.min(novo, disponiveis)),
            });
          return (
            <div
              key={t}
              className={`flex flex-col gap-1.5 rounded-xl border p-2.5 transition sm:p-3 ${
                n > 0 ? "border-primaria-600 bg-primaria-50 ring-1 ring-primaria-600" : "border-slate-200 bg-white"
              } ${usavel ? "" : "opacity-60"}`}
            >
              <span className="flex items-center gap-1.5">
                <Icone className={`size-4 shrink-0 ${n > 0 ? "text-primaria-700" : "text-slate-500"}`} />
                <span className="min-w-0 truncate text-sm font-medium text-slate-900">{singular}</span>
              </span>
              <span className="text-xs text-slate-500">
                {!aceito ? "O ponto não aceita" : `${disponiveis} ${disponiveis === 1 ? "disponível" : "disponíveis"}`}
              </span>
              <span className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => muda(n - 1)}
                  disabled={!usavel || n === 0}
                  aria-label={`Menos um ${singular.toLowerCase()}`}
                  className="flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-primaria-300 disabled:opacity-40"
                >
                  <Minus className="size-4" />
                </button>
                <span
                  className="min-w-6 text-center text-base font-semibold tabular-nums text-slate-900"
                  aria-label={`${plural}: ${n}`}
                >
                  {n}
                </span>
                <button
                  type="button"
                  onClick={() => muda(n + 1)}
                  disabled={!usavel || n >= disponiveis}
                  aria-label={`Mais um ${singular.toLowerCase()}`}
                  className="flex size-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-primaria-300 disabled:opacity-40"
                >
                  <Plus className="size-4" />
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Quantas unidades de cada tipo estão livres (disponíveis, fora de manutenção). */
export const disponiveisDe = (equipamentos: Equipamento[], tipo: TipoFerramenta) =>
  equipamentos.filter((e) => e.tipo === tipo && e.status === "disponivel").length;

/** O que impede de usar os equipamentos escolhidos (lista vazia = pode salvar). */
export function problemasDeFerramenta(
  equipamentos: Equipamento[],
  ponto: PontoTP | undefined,
  q: Quantidades,
): string[] {
  const problemas: string[] = [];
  for (const t of FERRAMENTAS) {
    if (q[t] <= 0) continue;
    const nome = ROTULO_FERRAMENTA[t].singular.toLowerCase();
    if (ponto && !ponto.ferramentas.includes(t)) problemas.push(`O ponto não aceita ${nome}.`);
    else if (disponiveisDe(equipamentos, t) === 0) problemas.push(`Não há ${nome} disponível.`);
  }
  return problemas;
}

/**
 * "Ferramenta" do horário: três cartões que se marcam (carrinho, display, mesa; cada um mostra quantos estão
 * disponíveis). A quantidade de cada marcado é escolhida em `QuantidadeFerramenta`.
 */
export function SeletorFerramenta({
  equipamentos,
  ponto,
  valor,
  aoMudar,
}: {
  equipamentos: Equipamento[];
  /** O ponto escolhido (define que tipos podem ser usados); sem ele, todos. */
  ponto?: PontoTP;
  valor: Quantidades;
  aoMudar: (q: Quantidades) => void;
}) {
  return (
    <div className="space-y-2">
      <span className="label">Ferramenta</span>
      <div className="grid grid-cols-3 gap-2 sm:gap-3" role="group" aria-label="Ferramenta">
        {FERRAMENTAS.map((t) => {
          const { singular, icone: Icone } = ROTULO_FERRAMENTA[t];
          const disponiveis = disponiveisDe(equipamentos, t);
          const aceito = !ponto || ponto.ferramentas.includes(t);
          const marcado = valor[t] > 0;
          return (
            <button
              key={t}
              type="button"
              aria-pressed={marcado}
              disabled={!aceito}
              onClick={() => aoMudar({ ...valor, [t]: marcado ? 0 : 1 })}
              className={`flex flex-col items-center gap-1 rounded-xl border-2 px-1.5 py-3 text-center transition disabled:opacity-50 ${
                marcado
                  ? "border-primaria-700 bg-primaria-100 text-primaria-900"
                  : "border-slate-200 bg-white text-slate-800 hover:border-primaria-300"
              }`}
            >
              <Icone className="size-5 shrink-0" />
              <span className="text-sm font-semibold">{singular}</span>
              <span className="text-xs text-slate-500">
                {!aceito ? "O ponto não aceita" : `${disponiveis} ${disponiveis === 1 ? "disponível" : "disponíveis"}`}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Quantidade efetiva de um tipo: nunca passa das unidades disponíveis (mínimo 1 enquanto marcado). */
export const quantidadeEfetiva = (equipamentos: Equipamento[], tipo: TipoFerramenta, pedida: number) =>
  pedida <= 0 ? 0 : Math.min(pedida, Math.max(disponiveisDe(equipamentos, tipo), 1));

/** "Quantos usar" de cada ferramenta marcada, com a explicação da conta de unidades. */
export function QuantidadeFerramenta({
  equipamentos,
  valor,
  aoMudar,
}: {
  equipamentos: Equipamento[];
  valor: Quantidades;
  aoMudar: (q: Quantidades) => void;
}) {
  const marcados = FERRAMENTAS.filter((t) => valor[t] > 0);
  if (marcados.length === 0) return null;
  return (
    <div className="space-y-3">
      {marcados.map((t) => {
        const { singular, icone: Icone } = ROTULO_FERRAMENTA[t];
        const maximo = Math.max(disponiveisDe(equipamentos, t), 1);
        const n = quantidadeEfetiva(equipamentos, t, valor[t]);
        const muda = (novo: number) => aoMudar({ ...valor, [t]: Math.max(1, Math.min(novo, maximo)) });
        return (
          <div key={t} className="space-y-1.5">
            <span className="label flex items-center gap-1.5">
              {marcados.length > 1 && <Icone className="size-4 text-slate-500" />}
              {marcados.length > 1 ? `Quantos usar · ${singular.toLowerCase()}` : "Quantos usar"}
            </span>
            <div className="flex h-12 items-center justify-between rounded-xl border border-slate-300 bg-white px-1 shadow-xs">
              <button
                type="button"
                onClick={() => muda(n - 1)}
                disabled={n <= 1}
                aria-label={`Menos um ${singular.toLowerCase()}`}
                className="flex size-10 items-center justify-center rounded-lg text-slate-700 transition hover:bg-primaria-50 disabled:opacity-40"
              >
                <Minus className="size-5" />
              </button>
              <span className="text-base font-semibold tabular-nums text-slate-900" aria-live="polite">
                {n}
              </span>
              <button
                type="button"
                onClick={() => muda(n + 1)}
                disabled={n >= maximo}
                aria-label={`Mais um ${singular.toLowerCase()}`}
                className="flex size-10 items-center justify-center rounded-lg text-slate-700 transition hover:bg-primaria-50 disabled:opacity-40"
              >
                <Plus className="size-5" />
              </button>
            </div>
          </div>
        );
      })}
      <p className="text-sm leading-relaxed text-slate-500">
        Cada horário usa 1 {ROTULO_FERRAMENTA[marcados[0]].singular.toLowerCase()}; só use mais se estiverem sobrando.
        Se faltar para outro horário no mesmo tempo, as unidades extras são tiradas primeiro.
      </p>
    </div>
  );
}
