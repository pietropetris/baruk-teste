"use client";

import { useState, useTransition } from "react";
import { CircleAlert, LoaderCircle, PencilLine, Save, Sparkles } from "lucide-react";
import {
  candidatos,
  cargas,
  chaveVaga,
  regraApoio,
  sugerirApoio,
  VAGAS_APOIO,
  type TipoApoio,
} from "@/lib/designacoes/sugestao";
import { ROTULO_PARTE, type Parte, type PessoaDesignavel, type Reuniao } from "@/lib/designacoes/tipos";
import { Interruptor } from "../../_visao/interruptor";
import { salvarApoio } from "../actions";
import { EscolherPessoa, nomeDe } from "./escolher-pessoa";

// Indicadores (dois, irmãos batizados), som e microfone volante (um cada,
// batizados; irmãs só com "Incluir irmãs") das duas reuniões da semana. A
// lista de cada vaga vem ordenada pela sugestão: quem não tem parte na
// reunião, depois quem tem menos partes e menos minutos, depois quem fez
// apoio menos vezes nas últimas semanas.

const REUNIOES: { reuniao: Reuniao; rotulo: string }[] = [
  { reuniao: "meio_semana", rotulo: "Meio de semana" },
  { reuniao: "fim_semana", rotulo: "Fim de semana" },
];

const ROTULO_VAGA = (tipo: TipoApoio, vaga: number) =>
  tipo === "indicador" ? `Indicador ${vaga + 1}` : ROTULO_PARTE[tipo];

function deParte(partes: Parte[]): Record<string, string> {
  const valores: Record<string, string> = {};
  const contagem: Record<string, number> = {};
  for (const p of partes) {
    if (p.secao !== "apoio" || !p.designado_id) continue;
    const base = `${p.reuniao}:${p.tipo}`;
    const vaga = contagem[base] ?? 0;
    contagem[base] = vaga + 1;
    valores[chaveVaga(p.reuniao, p.tipo as TipoApoio, vaga)] = p.designado_id;
  }
  return valores;
}

export function Apoio({
  semana,
  partes,
  pessoas,
  podeEditar,
  apoioRecente,
}: {
  semana: string;
  partes: Parte[];
  pessoas: PessoaDesignavel[];
  podeEditar: boolean;
  /** Vezes em apoio nas últimas semanas, por pessoa (objeto: vem do servidor). */
  apoioRecente: Record<string, number>;
}) {
  const salvos = deParte(partes);
  const partesSemana = partes.filter((p) => p.secao !== "apoio");
  const recente = new Map(Object.entries(apoioRecente));
  const [editando, setEditando] = useState(false);
  const [valores, setValores] = useState<Record<string, string>>(salvos);
  // Liga sozinho se já há uma irmã no som ou no microfone.
  const [incluirIrmas, setIncluirIrmas] = useState(() =>
    Object.values(salvos).some((id) => pessoas.find((p) => p.id === id)?.homem === false),
  );
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  function salvar() {
    setErro(null);
    iniciar(async () => {
      const lista = Object.entries(valores)
        .filter(([, id]) => id)
        .map(([chave, id]) => {
          const [reuniao, tipo] = chave.split(":");
          return { reuniao, tipo, designado_id: id };
        });
      const r = await salvarApoio(semana, lista);
      if (r.ok) setEditando(false);
      else setErro(r.mensagem);
    });
  }

  const textoCarga = (reuniao: Reuniao) => {
    const naReuniao = cargas(partesSemana.filter((p) => p.reuniao === reuniao));
    return (p: PessoaDesignavel) => {
      const c = naReuniao.get(p.id);
      return c ? `${c.partes} ${c.partes === 1 ? "parte" : "partes"}${c.minutos ? `, ${c.minutos} min` : ""} na reunião` : undefined;
    };
  };

  return (
    <section className={`card overflow-hidden ${editando ? "ring-2 ring-primaria-200" : ""}`}>
      {editando && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
          <label className="flex items-center gap-3 text-sm text-slate-700">
            <Interruptor ligado={incluirIrmas} aoMudar={setIncluirIrmas} rotulo="Incluir irmãs no som e no microfone" />
            Incluir irmãs no som e no microfone
          </label>
          <button
            type="button"
            onClick={() =>
              setValores((atual) =>
                sugerirApoio({
                  atual,
                  reunioes: REUNIOES.map((r) => r.reuniao),
                  pessoas,
                  incluirIrmas,
                  partesSemana,
                  apoioRecente: recente,
                }),
              )
            }
            className="btn-secondary py-1.5"
          >
            <Sparkles className="size-4 text-primaria-600" />
            Sugerir para os vazios
          </button>
        </div>
      )}

      <div className="grid gap-px bg-slate-100 sm:grid-cols-2">
        {REUNIOES.map(({ reuniao, rotulo }) => {
          const detalhe = textoCarga(reuniao);
          return (
            <div key={reuniao} className="space-y-3 bg-white p-4 sm:p-5">
              <h2 className="text-xs font-semibold tracking-wide text-primaria-700 uppercase">{rotulo}</h2>
              {VAGAS_APOIO.map(({ tipo, vaga }) => {
                const chave = chaveVaga(reuniao, tipo, vaga);
                const id = valores[chave] ?? null;
                if (!editando) {
                  const nome = nomeDe(pessoas, salvos[chave]);
                  return (
                    <div key={chave} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-slate-600">{ROTULO_VAGA(tipo, vaga)}</span>
                      <span className={nome ? "font-medium text-slate-900" : "text-slate-400"}>{nome ?? "A designar"}</span>
                    </div>
                  );
                }
                // Na ordem da sugestão, sem quem já está em outra vaga desta reunião.
                const ocupados = new Set(
                  VAGAS_APOIO.map((v) => valores[chaveVaga(reuniao, v.tipo, v.vaga)])
                    .filter((x): x is string => Boolean(x) && x !== id),
                );
                const ordem = candidatos({
                  pessoas,
                  reuniao,
                  tipo,
                  incluirIrmas,
                  partesSemana,
                  ocupados,
                  apoioRecente: recente,
                });
                return (
                  <label key={chave} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="w-full text-slate-600 sm:w-36">{ROTULO_VAGA(tipo, vaga)}</span>
                    <EscolherPessoa
                      pessoas={id && !ordem.some((p) => p.id === id) ? [...ordem, ...pessoas.filter((p) => p.id === id)] : ordem}
                      regra={regraApoio(tipo, incluirIrmas)}
                      valor={id}
                      aoMudar={(novo) => setValores((v) => ({ ...v, [chave]: novo ?? "" }))}
                      rotulo={`${rotulo}: ${ROTULO_VAGA(tipo, vaga)}`}
                      detalhe={detalhe}
                      className="min-w-0 flex-1"
                    />
                  </label>
                );
              })}
            </div>
          );
        })}
      </div>

      {podeEditar && (
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
          {editando ? (
            <>
              <button type="button" onClick={salvar} disabled={salvando} className="btn-primary">
                {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
                {salvando ? "Salvando…" : "Salvar"}
              </button>
              <button type="button" onClick={() => setEditando(false)} disabled={salvando} className="btn-secondary">
                Cancelar
              </button>
              {erro && (
                <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
                  <CircleAlert className="size-4 shrink-0" />
                  {erro}
                </p>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setValores(salvos);
                setEditando(true);
              }}
              className="btn-secondary"
            >
              <PencilLine className="size-4" />
              Editar designações
            </button>
          )}
        </div>
      )}
    </section>
  );
}
