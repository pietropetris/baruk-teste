"use client";

import { useState } from "react";
import { CircleCheck, CircleDashed, CircleX, PartyPopper } from "lucide-react";
import {
  DIAS,
  DIAS_CURTOS,
  FAIXA_PERIODO,
  PERIODOS,
  percentual,
  ROTULO_PERIODO,
  rotuloAtividade,
  type Atividade,
  type Celula,
  type Totais,
} from "@/lib/territorios/analise";

// Gráficos da Análise de territórios: HTML e SVG simples, nas cores do tema (as variáveis da
// paleta trocam sozinhas no modo escuro). Estados com ícone e nome, nunca só a cor.

/** Mesmas cores do mapa. */
export const COR = {
  feito: "#16A34A",
  nao_encontrado: "#F59E0B",
  pendente: "#94A3B8",
  nao_visitar: "#DC2626",
} as const;

const ESTADOS = [
  { chave: "feitas", rotulo: "Feitas", cor: COR.feito, icone: CircleCheck },
  {
    chave: "naoEncontradas",
    rotulo: "Não encontradas",
    cor: COR.nao_encontrado,
    icone: CircleX,
  },
  {
    chave: "pendentes",
    rotulo: "Pendentes",
    cor: COR.pendente,
    icone: CircleDashed,
  },
] as const;

export function Legenda() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {ESTADOS.map((e) => (
        <li key={e.chave} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: e.cor }} aria-hidden />
          {e.rotulo}
        </li>
      ))}
    </ul>
  );
}

/** Número grande com legenda (casas feitas, cobertura…). */
export function Indicador({
  valor,
  rotulo,
  detalhe,
  cor,
}: {
  valor: string;
  rotulo: string;
  detalhe?: string;
  cor?: string;
}) {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm sm:p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
        {cor && <span className="size-2.5 rounded-sm" style={{ backgroundColor: cor }} aria-hidden />}
        {rotulo}
      </p>
      <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-3xl">{valor}</p>
      {detalhe && <p className="mt-0.5 text-xs text-slate-500">{detalhe}</p>}
    </div>
  );
}

/** Barra única: feitas, não encontradas e pendentes do total (2 px de respiro entre os trechos). */
export function BarraProporcao({ t }: { t: Totais }) {
  const total = t.feitas + t.naoEncontradas + t.pendentes;
  if (total === 0) return <p className="text-sm text-slate-500">Sem casas nos registros escolhidos.</p>;
  return (
    <div className="space-y-2">
      <div
        className="flex h-5 gap-0.5 overflow-hidden rounded-md"
        role="img"
        aria-label={`${t.feitas} feitas, ${t.naoEncontradas} não encontradas, ${t.pendentes} pendentes`}
      >
        {ESTADOS.map((e) => {
          const v = t[e.chave];
          return v > 0 ? (
            <span
              key={e.chave}
              title={`${e.rotulo}: ${v} (${percentual(v, total)}%)`}
              style={{ width: `${(v / total) * 100}%`, backgroundColor: e.cor }}
            />
          ) : null;
        })}
      </div>
      <Legenda />
    </div>
  );
}

/** Uma barra empilhada por quadra/território: onde falta casa. */
export function BarrasPorUnidade({ atividades }: { atividades: Atividade[] }) {
  const maximo = Math.max(1, ...atividades.map((a) => a.casas_total));
  const lista = atividades.slice(0, 40);
  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {lista.map((a) => {
          const partes = [
            { e: ESTADOS[0], v: a.casas_feitas },
            { e: ESTADOS[1], v: a.casas_nao_encontradas },
            { e: ESTADOS[2], v: a.casas_pendentes },
          ];
          return (
            <li
              key={a.atividade_id}
              className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-2 text-xs sm:grid-cols-[9rem_1fr_3.5rem]"
            >
              <span
                className="truncate text-slate-700"
                title={`Território ${a.territorio_numero} · ${rotuloAtividade(a)}`}
              >
                <span className="font-medium">T{a.territorio_numero}</span> · {rotuloAtividade(a)}
              </span>
              <span
                className="flex h-4 gap-0.5 overflow-hidden rounded-md bg-slate-100"
                style={{
                  width: `${Math.max((a.casas_total / maximo) * 100, 4)}%`,
                }}
                role="img"
                aria-label={`${a.casas_feitas} feitas, ${a.casas_nao_encontradas} não encontradas, ${a.casas_pendentes} pendentes`}
              >
                {partes.map(({ e, v }) =>
                  v > 0 ? (
                    <span
                      key={e.chave}
                      title={`${e.rotulo}: ${v}`}
                      style={{
                        width: `${(v / Math.max(a.casas_total, 1)) * 100}%`,
                        backgroundColor: e.cor,
                      }}
                    />
                  ) : null,
                )}
              </span>
              <span className="text-right text-slate-500 tabular-nums">
                {percentual(a.casas_feitas, a.casas_total)}%
              </span>
            </li>
          );
        })}
      </ul>
      {atividades.length > lista.length && (
        <p className="text-xs text-slate-500">
          Mostrando {lista.length} de {atividades.length}.
        </p>
      )}
      <Legenda />
    </div>
  );
}

type Metrica = "media" | "casas" | "registros";

const VALOR: Record<Metrica, (c: Celula) => number> = {
  media: (c) => (c.atividades ? c.feitas / c.atividades : 0),
  casas: (c) => c.feitas,
  registros: (c) => c.atividades,
};
const ROTULO_METRICA: Record<Metrica, string> = {
  media: "Média de casas feitas por quadra",
  casas: "Casas feitas",
  registros: "Quadras concluídas",
};

/** Dia da semana × período (manhã, tarde, noite): quanto foi feito em cada horário. */
export function MapaDeCalor({ celulas, metricaInicial = "media" }: { celulas: Celula[]; metricaInicial?: Metrica }) {
  const [metrica, setMetrica] = useState<Metrica>(metricaInicial);
  const valores = celulas.map(VALOR[metrica]);
  const maximo = Math.max(...valores, 0);
  const formatar = (v: number) =>
    metrica === "media" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : String(Math.round(v));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="O que mostrar">
        {(Object.keys(ROTULO_METRICA) as Metrica[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMetrica(m)}
            aria-pressed={metrica === m}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              metrica === m
                ? "border-primaria-600 bg-primaria-50 text-primaria-800"
                : "border-slate-200 bg-white text-slate-600 hover:border-primaria-300"
            }`}
          >
            {ROTULO_METRICA[m]}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <div className="grid min-w-[22rem] grid-cols-[4.5rem_repeat(3,minmax(0,1fr))] gap-1 text-xs">
          <span />
          {PERIODOS.map((p) => (
            <span key={p} className="px-1 pb-1 text-center text-slate-600">
              <span className="block font-medium">{ROTULO_PERIODO[p]}</span>
              <span className="block text-[11px] text-slate-500">{FAIXA_PERIODO[p]}</span>
            </span>
          ))}
          {[1, 2, 3, 4, 5, 6, 7].map((dia) => (
            <div key={dia} className="contents">
              <span className="flex items-center text-slate-700">
                <span className="hidden sm:inline">{DIAS[dia]}</span>
                <span className="sm:hidden">{DIAS_CURTOS[dia]}</span>
              </span>
              {PERIODOS.map((p) => {
                const c = celulas.find((x) => x.dia === dia && x.periodo === p)!;
                const v = VALOR[metrica](c);
                const intensidade = maximo > 0 ? v / maximo : 0;
                return (
                  <span
                    key={p}
                    title={`${DIAS[dia]}, ${ROTULO_PERIODO[p].toLowerCase()}: ${c.atividades} quadra(s), ${c.feitas} casas feitas, ${c.naoEncontradas} não encontradas, ${c.pendentes} pendentes`}
                    className="flex h-10 items-center justify-center rounded-md border border-slate-200 font-medium tabular-nums"
                    style={{
                      backgroundColor:
                        v > 0
                          ? `color-mix(in oklab, var(--color-primaria-500) ${Math.round(12 + intensidade * 88)}%, var(--color-white))`
                          : "transparent",
                      color: intensidade > 0.55 ? "#fff" : "var(--color-slate-800)",
                    }}
                  >
                    {v > 0 ? formatar(v) : <span className="text-slate-400">·</span>}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="text-xs text-slate-500">Mais escuro, mais casas. Horário da saída de campo (Brasília).</p>
    </div>
  );
}

/** Feriado nacional contra dia comum: média de casas feitas por quadra. */
export function FeriadoContraComum({
  feriado,
  comum,
}: {
  feriado: Totais & { mediaFeitas: number };
  comum: Totais & { mediaFeitas: number };
}) {
  if (feriado.atividades === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-slate-500">
        <PartyPopper className="size-4" /> Nenhum registro caiu em feriado nacional neste período.
      </p>
    );
  }
  const maximo = Math.max(feriado.mediaFeitas, comum.mediaFeitas, 1);
  const linhas = [
    { rotulo: "Feriado", t: feriado },
    { rotulo: "Dia comum", t: comum },
  ];
  return (
    <ul className="space-y-2.5">
      {linhas.map(({ rotulo, t }) => (
        <li key={rotulo} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-2 text-xs">
          <span className="text-slate-700">{rotulo}</span>
          <span className="h-4 overflow-hidden rounded-md bg-slate-100">
            <span
              className="block h-full rounded-md"
              style={{
                width: `${(t.mediaFeitas / maximo) * 100}%`,
                backgroundColor: "var(--color-primaria-500)",
              }}
            />
          </span>
          <span className="text-slate-600 tabular-nums">
            {t.mediaFeitas.toLocaleString("pt-BR", {
              maximumFractionDigits: 1,
            })}{" "}
            casas · {t.atividades} quadra(s)
          </span>
        </li>
      ))}
    </ul>
  );
}
