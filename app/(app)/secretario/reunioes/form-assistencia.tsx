"use client";

import { useActionState, useState } from "react";
import { CircleAlert, CircleCheck, Hash, LoaderCircle, Save, StickyNote } from "lucide-react";
import { REUNIOES, resumir, SEMANAS, type Assistencia, type Reuniao } from "@/lib/assistencia";
import { salvarAssistencias, type AssistenciaState, type Celula, type ValoresMes } from "./actions";

const inicial: AssistenciaState = { status: "idle" };

function valoresIniciais(lancadas: Assistencia[]): ValoresMes {
  const v = {} as ValoresMes;
  for (const { valor: reuniao } of REUNIOES) {
    for (const semana of SEMANAS) {
      const a = lancadas.find((x) => x.reuniao === reuniao && x.semana === semana);
      v[`${reuniao}_${semana}`] = a?.nota
        ? { modo: "nota", valor: a.nota }
        : { modo: "numero", valor: a?.assistencia?.toString() ?? "" };
    }
  }
  return v;
}

/**
 * Lançamento do mês, como no S-88: semanas 1 a 5 de cada reunião. Semanas
 * podem ficar vazias. O ícone de cada campo troca o número por uma nota
 * (não houve reunião, ex.: "Semana do congresso").
 */
export function FormAssistencia({
  mes,
  rotuloMes,
  lancadas,
}: {
  mes: string;
  rotuloMes: string;
  lancadas: Assistencia[];
}) {
  const [valores, setValores] = useState<ValoresMes>(() => valoresIniciais(lancadas));
  const [estado, salvar, salvando] = useActionState(async (prev: AssistenciaState, fd: FormData) => {
    const r = await salvarAssistencias(prev, fd);
    // Em erro, mantém o que foi digitado (o React limpa o formulário após o envio).
    if (r.valores) setValores(r.valores);
    return r;
  }, inicial);

  function alterar(chave: keyof ValoresMes, celula: Celula) {
    setValores((v) => ({ ...v, [chave]: celula }));
  }

  // Resumo ao vivo do que está no formulário.
  const resumoDe = (reuniao: Reuniao) =>
    resumir(
      SEMANAS.map((semana) => {
        const c = valores[`${reuniao}_${semana}`];
        const numero = c.modo === "numero" && /^\d+$/.test(c.valor) ? Number(c.valor) : null;
        return { mes, reuniao, semana, assistencia: numero, nota: null };
      }),
    );

  return (
    <form action={salvar} className="card overflow-hidden">
      <input type="hidden" name="mes" value={mes} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
              <th className="w-20 px-3 py-2.5 sm:w-28 sm:px-5">{rotuloMes}</th>
              {REUNIOES.map((r) => (
                <th key={r.valor} className="px-1.5 py-2.5 sm:px-3">
                  {r.rotulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {SEMANAS.map((semana) => (
              <tr key={semana}>
                <th scope="row" className="px-3 py-2 text-left font-medium whitespace-nowrap text-slate-700 sm:px-5">
                  Semana {semana}
                </th>
                {REUNIOES.map((r) => {
                  const chave = `${r.valor}_${semana}` as const;
                  return (
                    <td key={r.valor} className="px-1.5 py-2 sm:px-3">
                      <CampoSemana
                        chave={chave}
                        rotulo={`${r.rotulo}, semana ${semana}`}
                        celula={valores[chave]}
                        onChange={(c) => alterar(chave, c)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-slate-200 bg-slate-50 text-slate-600">
            {(
              [
                ["Reuniões", (r: Reuniao) => resumoDe(r).reunioes],
                ["Total", (r: Reuniao) => resumoDe(r).total.toLocaleString("pt-BR")],
                ["Média", (r: Reuniao) => resumoDe(r).media ?? "—"],
              ] as const
            ).map(([rotulo, valor]) => (
              <tr key={rotulo}>
                <th scope="row" className="px-3 py-1.5 text-left font-medium sm:px-5">
                  {rotulo}
                </th>
                {REUNIOES.map((r) => (
                  <td
                    key={r.valor}
                    className={`px-1.5 py-1.5 tabular-nums sm:px-3 ${rotulo === "Média" ? "font-semibold text-slate-900" : ""}`}
                  >
                    {valor(r.valor)}
                  </td>
                ))}
              </tr>
            ))}
          </tfoot>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
        <button type="submit" disabled={salvando} className="btn-primary">
          {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          {salvando ? "Salvando…" : "Salvar mês"}
        </button>
        {estado.status !== "idle" && estado.mensagem && (
          <p
            role={estado.status === "erro" ? "alert" : "status"}
            className={`flex items-center gap-2 text-sm ${estado.status === "erro" ? "text-red-700" : "text-emerald-700"}`}
          >
            {estado.status === "erro" ? (
              <CircleAlert className="size-4 shrink-0" />
            ) : (
              <CircleCheck className="size-4 shrink-0" />
            )}
            {estado.mensagem}
          </p>
        )}
      </div>
    </form>
  );
}

/** Campo de uma semana: número de assistentes ou nota (não houve reunião). */
function CampoSemana({
  chave,
  rotulo,
  celula,
  onChange,
}: {
  chave: string;
  rotulo: string;
  celula: Celula;
  onChange: (c: Celula) => void;
}) {
  const nota = celula.modo === "nota";
  return (
    <div className="relative">
      <input type="hidden" name={`modo_${chave}`} value={celula.modo} />
      <input
        name={`valor_${chave}`}
        aria-label={nota ? `${rotulo}: motivo de não ter havido reunião` : rotulo}
        value={celula.valor}
        onChange={(e) => onChange({ ...celula, valor: e.target.value })}
        inputMode={nota ? "text" : "numeric"}
        maxLength={nota ? 100 : 4}
        placeholder={nota ? "Ex.: Semana do congresso" : ""}
        title={nota && celula.valor ? celula.valor : undefined}
        autoComplete="off"
        className={`input py-2 pr-10 ${nota ? "border-amber-300 bg-amber-50 text-amber-900 placeholder:text-amber-700/50" : "tabular-nums"}`}
      />
      <button
        type="button"
        onClick={() => onChange({ modo: nota ? "numero" : "nota", valor: "" })}
        title={nota ? "Voltar para número" : "Não houve reunião (adicionar nota)"}
        aria-label={nota ? `${rotulo}: voltar para número` : `${rotulo}: não houve reunião, adicionar nota`}
        className={`absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-md transition ${
          nota ? "text-amber-700 hover:bg-amber-100" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        }`}
      >
        {nota ? <Hash className="size-4" /> : <StickyNote className="size-4" />}
      </button>
    </div>
  );
}
