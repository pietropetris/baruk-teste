"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Hash, LoaderCircle, Mic, PencilLine, Save, StickyNote, X } from "lucide-react";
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
  // Celular e tablet: a edição aberta pelo botão cobre a tela inteira.
  const [cheia, setCheia] = useState(false);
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
      setCheia(false);
    }
    return r;
  }, inicial);

  function cancelar() {
    setPorVoz(null);
    setValores(valoresIniciais(lancadas));
    setLidas(new Set());
    setEditando(false);
    setCheia(false);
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
      setValores((v) => ({
        ...v,
        [chave]: { modo: "numero", valor: String(a.assistencia) },
      }));
      setLidas(new Set([chave]));
      setEditando(true);
      const rotulo = REUNIOES.find((r) => r.valor === a.reuniao)!.rotulo;
      const anterior = antes.valor && antes.valor !== String(a.assistencia) ? ` (antes: ${antes.valor})` : "";
      setPorVoz(
        `Pelo assistente: ${rotulo.toLowerCase()}, semana ${a.semana}, ${a.assistencia}${anterior}. Confira e toque em Salvar mês.`,
      );
    };
    receber();
    window.addEventListener(EVENTO_ENTREGA, receber);
    return () => window.removeEventListener(EVENTO_ENTREGA, receber);
  }, [mes]);

  // Tela cheia (abaixo de "lg"): a página de trás não rola.
  useEffect(() => {
    if (!cheia || !window.matchMedia("(max-width: 1023px)").matches) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, [cheia]);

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

  // Barras: a escala é 30 (ou o maior número lançado, se passar disso).
  const maior = Math.max(
    30,
    ...REUNIOES.flatMap((r) => SEMANAS.map((s) => valores[`${r.valor}_${s}`])).map((c) =>
      c.modo === "numero" && /^\d+$/.test(c.valor) ? Number(c.valor) : 0,
    ),
  );
  const cor: Record<Reuniao, string> = {
    meio_semana: "bg-primaria-500",
    fim_semana: "bg-primaria-600",
  };
  const botaoContorno =
    "inline-flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-primaria-700 bg-white px-5 text-base font-bold text-primaria-900 transition hover:bg-primaria-50 disabled:cursor-not-allowed disabled:opacity-60";
  const botaoPrimario = "btn-primary h-12 px-5 text-base font-bold";

  return (
    <div
      className={
        cheia
          ? "fixed top-0 right-0 bottom-0 left-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-marfim px-4 pt-5 lg:static lg:z-auto lg:block lg:overflow-visible lg:bg-transparent lg:p-0"
          : ""
      }
    >
      {cheia && (
        <div className="mb-4 flex items-start justify-between gap-3 lg:hidden">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Editar assistência</h2>
            <p className="text-sm text-slate-500">{rotuloMes}</p>
          </div>
          <button
            type="button"
            onClick={cancelar}
            aria-label="Fechar a edição"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60"
          >
            <X className="size-6" />
          </button>
        </div>
      )}
      <form
        action={salvar}
        className={cheia ? "flex flex-1 flex-col lg:card lg:block lg:overflow-hidden" : "card overflow-hidden"}
      >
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
        <div className={cheia ? "card overflow-hidden lg:rounded-none lg:shadow-none" : ""}>
          <h2 className="px-5 pt-5 pb-3 text-xl font-bold">Relatório de Assistência</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  <th className="w-20 px-3 py-3 sm:w-36 sm:px-5">{rotuloMes}</th>
                  {REUNIOES.map((r) => (
                    <th key={r.valor} className="px-1.5 py-3 sm:px-3">
                      {r.rotulo}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {SEMANAS.map((semana) => (
                  <tr key={semana}>
                    <th
                      scope="row"
                      className="px-3 py-3.5 text-left text-base font-medium text-slate-900 sm:px-5 sm:whitespace-nowrap"
                    >
                      Semana {semana}
                    </th>
                    {REUNIOES.map((r) => {
                      const chave = `${r.valor}_${semana}` as const;
                      return (
                        <td key={r.valor} className="px-1.5 py-3 sm:px-3">
                          {editando ? (
                            <CampoSemana
                              chave={chave}
                              rotulo={`${r.rotulo}, semana ${semana}`}
                              celula={valores[chave]}
                              lida={lidas.has(chave)}
                              onChange={(c) => alterar(chave, c)}
                            />
                          ) : (
                            <CelulaLeitura celula={valores[chave]} maior={maior} cor={cor[r.valor]} />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-200/50 text-slate-600">
                {(
                  [
                    ["Reuniões", (r: Reuniao) => resumoDe(r).reunioes],
                    ["Total", (r: Reuniao) => resumoDe(r).total.toLocaleString("pt-BR")],
                    ["Média", (r: Reuniao) => resumoDe(r).media ?? "—"],
                  ] as const
                ).map(([rotulo, valor], i) => (
                  <tr key={rotulo}>
                    <th
                      scope="row"
                      className={`px-3 py-1.5 text-left font-medium sm:px-5 ${i === 0 ? "pt-4" : ""} ${i === 2 ? "pb-4" : ""}`}
                    >
                      {rotulo}
                    </th>
                    {REUNIOES.map((r) => (
                      <td
                        key={r.valor}
                        className={`px-1.5 py-1.5 tabular-nums sm:px-3 ${i === 0 ? "pt-4" : ""} ${i === 2 ? "pb-4 font-bold text-slate-900" : ""}`}
                      >
                        {valor(r.valor)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tfoot>
            </table>
          </div>
        </div>

        <div
          className={`flex flex-wrap items-center gap-3 ${
            cheia
              ? "sticky bottom-0 z-10 -mx-4 mt-auto border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:mx-0 lg:mt-0 lg:border-t-0 lg:bg-transparent lg:p-5"
              : "p-5"
          }`}
        >
          {editando ? (
            <>
              <button type="submit" disabled={salvando} className={`${botaoPrimario} flex-1 lg:flex-none`}>
                {salvando ? <LoaderCircle className="size-5 animate-spin" /> : <Save className="size-5" />}
                {salvando ? "Salvando…" : "Salvar mês"}
              </button>
              {lancadas.length > 0 && (
                <button
                  type="button"
                  onClick={cancelar}
                  disabled={salvando}
                  className={`${botaoContorno} flex-1 lg:flex-none`}
                >
                  Cancelar
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditando(true);
                setCheia(true);
              }}
              className={botaoPrimario}
            >
              <PencilLine className="size-5" />
              Editar assistência
            </button>
          )}
          {leituraIa && <BotaoLerFoto onLida={setLeitura} desativado={salvando} larga />}
          {porVoz && editando && (
            <p role="status" className="flex basis-full items-start gap-2 text-sm text-primaria-800">
              <Mic className="mt-0.5 size-4 shrink-0" />
              {porVoz}
            </p>
          )}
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
    </div>
  );
}

/** Semana fora da edição: o número com uma barra (proporcional a 30), a nota (não houve reunião) ou um traço. */
function CelulaLeitura({ celula, maior, cor }: { celula: Celula; maior: number; cor: string }) {
  if (celula.valor === "") return <span className="flex h-10 items-center text-slate-300">—</span>;
  if (celula.modo === "nota") {
    return (
      <span className="flex h-10 items-center">
        <span
          title={celula.valor}
          className="truncate rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-600/20"
        >
          {celula.valor}
        </span>
      </span>
    );
  }
  const n = /^\d+$/.test(celula.valor) ? Number(celula.valor) : 0;
  return (
    <span className="block space-y-1.5">
      <span className="block text-2xl leading-none font-bold text-slate-900 tabular-nums">{celula.valor}</span>
      <span className="block h-1.5 overflow-hidden rounded-full bg-slate-200" role="presentation">
        <span
          className={`block h-full rounded-full ${cor}`}
          style={{ width: `${Math.min(100, (n / maior) * 100)}%` }}
        />
      </span>
    </span>
  );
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
        className={`input h-11 rounded-xl py-2 pr-10 ${lida ? "ring-2 ring-primaria-300" : ""} ${nota ? "border-amber-300 bg-amber-50 text-amber-900 placeholder:text-amber-700/50" : "tabular-nums"}`}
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
