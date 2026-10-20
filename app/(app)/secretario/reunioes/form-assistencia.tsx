"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Hash, LoaderCircle, Mic, PencilLine, Save, StickyNote } from "lucide-react";
import { EVENTO_ENTREGA, tomarAssistencia } from "@/lib/comandos/entrega";
import { REUNIOES, resumir, SEMANAS, type Assistencia, type Reuniao } from "@/lib/assistencia";
import type { LeituraFolha } from "@/lib/ia/folha-assistencia";
import { salvarAssistencias, type AssistenciaState, type Celula, type ValoresMes } from "./actions";
import { analisar, BotaoLerFoto, PainelLeitura } from "./leitura-foto";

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
 * Relatório de assistência do mês, como no S-88: semanas 1 a 5 de cada
 * reunião. Semanas podem ficar vazias. O ícone de cada campo troca o número
 * por uma nota (não houve reunião, ex.: "Semana do congresso").
 * Mês sem lançamentos abre editável ("Salvar mês"); com lançamentos, abre só
 * para leitura, com "Editar assistência".
 * Com a IA configurada (`leituraIa`), "Ler foto da folha" preenche os campos
 * a partir da foto da folha S-3-T, depois de uma conferência.
 */
export function FormAssistencia({
  mes,
  rotuloMes,
  lancadas,
  leituraIa,
}: {
  mes: string;
  rotuloMes: string;
  lancadas: Assistencia[];
  /** Módulo de IA configurado: mostra "Ler foto da folha". */
  leituraIa: boolean;
}) {
  const [valores, setValores] = useState<ValoresMes>(() => valoresIniciais(lancadas));
  const [editando, setEditando] = useState(lancadas.length === 0);
  const [leitura, setLeitura] = useState<LeituraFolha | null>(null);
  // Campos preenchidos pela leitura, destacados até serem editados ou salvos.
  const [lidas, setLidas] = useState<Set<string>>(new Set());
  /** Aviso do assistente de voz sobre a semana que ele preencheu. */
  const [porVoz, setPorVoz] = useState<string | null>(null);
  const [estado, salvar, salvando] = useActionState(async (prev: AssistenciaState, fd: FormData) => {
    const r = await salvarAssistencias(prev, fd);
    // Em erro, mantém o que foi digitado (o React limpa o formulário após o envio).
    if (r.valores) setValores(r.valores);
    if (r.status === "sucesso") {
      setLidas(new Set());
      setPorVoz(null);
      // Volta para leitura, a não ser que o mês tenha ficado sem nenhum lançamento.
      const preenchido = [...fd.entries()].some(([k, v]) => k.startsWith("valor_") && String(v).trim() !== "");
      setEditando(!preenchido);
    }
    return r;
  }, inicial);

  function cancelar() {
    setPorVoz(null);
    setValores(valoresIniciais(lancadas));
    setLidas(new Set());
    setEditando(false);
  }

  function alterar(chave: keyof ValoresMes, celula: Celula) {
    setValores((v) => ({ ...v, [chave]: celula }));
    setLidas((l) => {
      if (!l.has(chave)) return l;
      const nova = new Set(l);
      nova.delete(chave);
      return nova;
    });
  }

  // Semana falada no assistente de voz (ao abrir ou com a tela já aberta):
  // preenche, destaca e espera "Salvar mês".
  const valoresAtuais = useRef(valores);
  useEffect(() => {
    valoresAtuais.current = valores;
  });
  useEffect(() => {
    const receber = () => {
      const a = tomarAssistencia(mes);
      if (!a) return;
      const chave = `${a.reuniao}_${a.semana}` as keyof ValoresMes;
      const antes = valoresAtuais.current[chave];
      setValores((v) => ({ ...v, [chave]: { modo: "numero", valor: String(a.assistencia) } }));
      setLidas(new Set([chave]));
      setEditando(true);
      const rotulo = REUNIOES.find((r) => r.valor === a.reuniao)!.rotulo;
      const anterior = antes.valor && antes.valor !== String(a.assistencia) ? ` (antes: ${antes.valor})` : "";
      setPorVoz(`Pelo assistente: ${rotulo.toLowerCase()}, semana ${a.semana}, ${a.assistencia}${anterior}. Confira e toque em Salvar mês.`);
    };
    receber();
    window.addEventListener(EVENTO_ENTREGA, receber);
    return () => window.removeEventListener(EVENTO_ENTREGA, receber);
  }, [mes]);

  const analise = leitura ? analisar(leitura, valores) : null;

  function preencher(substituir: Set<keyof ValoresMes>) {
    if (!analise) return;
    const novas = [
      ...analise.preencher,
      ...analise.divergencias.filter((d) => substituir.has(d.chave)).map((d) => ({ chave: d.chave, celula: d.lida })),
    ];
    setValores((v) => {
      const nv = { ...v };
      for (const { chave, celula } of novas) nv[chave] = celula;
      return nv;
    });
    setLidas(new Set(novas.map((n) => n.chave)));
    setLeitura(null);
    setEditando(true);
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
      {leitura && analise && (
        <PainelLeitura
          leitura={leitura}
          analise={analise}
          nomeMes={rotuloMes.split(" ")[0].toLowerCase()}
          onPreencher={preencher}
          onDescartar={() => setLeitura(null)}
        />
      )}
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
                      {editando ? (
                        <CampoSemana
                          chave={chave}
                          rotulo={`${r.rotulo}, semana ${semana}`}
                          celula={valores[chave]}
                          lida={lidas.has(chave)}
                          onChange={(c) => alterar(chave, c)}
                        />
                      ) : (
                        <CelulaLeitura celula={valores[chave]} />
                      )}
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
        {editando ? (
          <>
            <button type="submit" disabled={salvando} className="btn-primary">
              {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
              {salvando ? "Salvando…" : "Salvar mês"}
            </button>
            {lancadas.length > 0 && (
              <button type="button" onClick={cancelar} disabled={salvando} className="btn-secondary">
                Cancelar
              </button>
            )}
          </>
        ) : (
          <button type="button" onClick={() => setEditando(true)} className="btn-secondary">
            <PencilLine className="size-4" />
            Editar assistência
          </button>
        )}
        {porVoz && editando && (
          <p role="status" className="flex basis-full items-start gap-2 text-sm text-primaria-800">
            <Mic className="mt-0.5 size-4 shrink-0" />
            {porVoz}
          </p>
        )}
        {leituraIa && <BotaoLerFoto onLida={setLeitura} desativado={salvando} />}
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

/** Semana fora da edição: o número, a nota (não houve reunião) ou um traço. */
function CelulaLeitura({ celula }: { celula: Celula }) {
  if (celula.valor === "") return <span className="flex h-10 items-center px-3 text-slate-300">—</span>;
  if (celula.modo === "nota") {
    return (
      <span className="flex h-10 items-center px-3">
        <span
          title={celula.valor}
          className="truncate rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-600/20"
        >
          {celula.valor}
        </span>
      </span>
    );
  }
  return <span className="flex h-10 items-center px-3 font-medium text-slate-900 tabular-nums">{celula.valor}</span>;
}

/** Campo de uma semana: número de assistentes ou nota (não houve reunião). */
function CampoSemana({
  chave,
  rotulo,
  celula,
  lida,
  onChange,
}: {
  chave: string;
  rotulo: string;
  celula: Celula;
  /** Preenchido pela leitura da foto: destacado até ser editado ou salvo. */
  lida?: boolean;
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
        title={lida ? "Lido da foto — confira" : nota && celula.valor ? celula.valor : undefined}
        autoComplete="off"
        className={`input py-2 pr-10 ${lida ? "ring-2 ring-primaria-300" : ""} ${nota ? "border-amber-300 bg-amber-50 text-amber-900 placeholder:text-amber-700/50" : "tabular-nums"}`}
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
