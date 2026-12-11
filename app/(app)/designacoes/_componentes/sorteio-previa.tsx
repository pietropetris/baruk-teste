"use client";

import { LinhaMarcavel } from "../../_visao/linha-marcavel";
import { horaCurta } from "@/lib/designacoes/campo";
import { NOMES_DIAS, rotuloSemana } from "@/lib/designacoes/semana";
import type { AreaSorteio, SemanaSorteio } from "@/lib/designacoes/sorteio";
import { regraApoio, VAGAS_APOIO, type TipoApoio } from "@/lib/designacoes/sugestao";
import {
  comAjudante,
  regraAjudante,
  regraDaParte,
  ROTULO_EVENTO,
  ROTULO_PARTE,
  semReuniao,
  type Parte,
  type PessoaDesignavel,
  type Reuniao,
} from "@/lib/designacoes/tipos";
import { EscolherPessoa, nomeDe } from "./escolher-pessoa";

type Saida = {
  id: number;
  dirigente_fixo_id: string | null;
  dia_semana: number;
  horario: string;
};

/** Onde a pessoa mexeu na prévia (uma designação). */
export type Lugar =
  | {
      tipo: "parte";
      reuniao: Reuniao;
      indice: number;
      campo: "designado_id" | "ajudante_id";
    }
  | { tipo: "apoio"; chave: string }
  | { tipo: "campo"; saida: number };

const TITULO = "text-[11px] font-semibold tracking-wide text-primaria-700 uppercase";

/**
 * Prévia compacta do sorteio: uma linha por designação, o que mudou em destaque.
 * Com `editando`, cada nome vira uma lista para trocar a pessoa. Nada é salvo aqui.
 */
export function SorteioPrevia({
  proposta,
  antes,
  areas,
  pessoas,
  saidas,
  incluirIrmas,
  editando,
  aoTrocar,
}: {
  proposta: SemanaSorteio[];
  antes: SemanaSorteio[];
  areas: Set<AreaSorteio>;
  pessoas: PessoaDesignavel[];
  saidas: Saida[];
  incluirIrmas: boolean;
  editando: boolean;
  aoTrocar: (semana: string, lugar: Lugar, pessoa: string | null) => void;
}) {
  const nome = (id: string | null | undefined) => nomeDe(pessoas, id);
  const mudou = (atual: string | null | undefined, anterior: string | null | undefined) =>
    atual && atual !== anterior ? "font-semibold text-primaria-700" : "text-slate-900";

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {proposta.map((s) => {
        const a = antes.find((x) => x.semana === s.semana);
        if (!a) return null;
        if (semReuniao(s.evento)) {
          return (
            <section key={s.semana} className="card px-3 py-2 text-xs text-slate-500">
              <span className="font-medium text-slate-700">{rotuloSemana(s.semana)}</span> — {ROTULO_EVENTO[s.evento]}:
              sem reuniões.
            </section>
          );
        }

        /** Nome (ou lista, ao editar) de uma designação. */
        const celula = (
          lugar: Lugar,
          valor: string | null,
          anterior: string | null | undefined,
          regra: Parameters<typeof EscolherPessoa>[0]["regra"],
          rotulo: string,
        ) =>
          editando ? (
            <EscolherPessoa
              pessoas={pessoas}
              regra={regra}
              valor={valor}
              aoMudar={(id) => aoTrocar(s.semana, lugar, id)}
              rotulo={rotulo}
              vazio="—"
              className="max-w-44 py-1 text-xs"
            />
          ) : (
            <span className={mudou(valor, anterior)}>{nome(valor) ?? "—"}</span>
          );

        const linhasDe = (reuniao: Reuniao, partes: Parte[], partesAntes: Parte[]) =>
          partes.map((p, j) => {
            if (p.tipo === "discurso_publico" || p.tipo === "discurso_superintendente") return null;
            const ant = partesAntes[j];
            const titulo = p.tipo === "personalizada" && p.tema ? p.tema : ROTULO_PARTE[p.tipo];
            const par = comAjudante(p.tipo) || p.tipo === "estudo_biblico";
            return (
              <LinhaMarcavel
                key={`${reuniao}-${j}`}
                className="-mx-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-md px-1.5 py-1.5"
              >
                <span className="text-slate-600">{titulo}</span>
                <span className="flex flex-wrap items-center gap-1">
                  {celula(
                    {
                      tipo: "parte",
                      reuniao,
                      indice: j,
                      campo: "designado_id",
                    },
                    p.designado_id,
                    ant?.designado_id,
                    regraDaParte(reuniao, p.tipo),
                    `${titulo}: designado`,
                  )}
                  {par && (p.ajudante_id || editando) && (
                    <>
                      <span className="text-slate-400">{p.tipo === "estudo_biblico" ? "leitor" : "/"}</span>
                      {celula(
                        {
                          tipo: "parte",
                          reuniao,
                          indice: j,
                          campo: "ajudante_id",
                        },
                        p.ajudante_id,
                        ant?.ajudante_id,
                        regraAjudante(p.tipo),
                        `${titulo}: ajudante`,
                      )}
                    </>
                  )}
                </span>
              </LinhaMarcavel>
            );
          });

        const semCampoFixo = saidas.filter((x) => !x.dirigente_fixo_id && x.id in s.campo);
        return (
          <section key={s.semana} className="card space-y-2 p-3 text-xs">
            <h3 className="text-sm font-semibold">
              {rotuloSemana(s.semana)}
              {s.evento !== "normal" && (
                <span className="ml-2 text-xs font-normal text-slate-500">{ROTULO_EVENTO[s.evento]}</span>
              )}
            </h3>
            <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
              {areas.has("meio_semana") && (
                <div>
                  <h4 className={TITULO}>Meio de semana</h4>
                  <ul className="divide-y divide-slate-200">{linhasDe("meio_semana", s.meio, a.meio)}</ul>
                </div>
              )}
              {areas.has("fim_semana") && (
                <div>
                  <h4 className={TITULO}>Fim de semana</h4>
                  <ul className="divide-y divide-slate-200">{linhasDe("fim_semana", s.fim, a.fim)}</ul>
                </div>
              )}
              {areas.has("indicadores") && (
                <div>
                  <h4 className={TITULO}>Indicadores e som</h4>
                  {(["meio_semana", "fim_semana"] as const).map((r) => (
                    <div key={r} className="flex flex-wrap items-center gap-x-1 gap-y-0.5 py-0.5">
                      <span className="text-slate-600">{r === "meio_semana" ? "Meio:" : "Fim:"}</span>
                      {VAGAS_APOIO.map((v, k) => {
                        const chave = `${r}:${v.tipo}:${v.vaga}`;
                        return (
                          <span key={chave} className="inline-flex items-center">
                            {k > 0 && !editando ? <span className="mr-1 text-slate-400">,</span> : null}
                            {celula(
                              { tipo: "apoio", chave },
                              s.apoio[chave] ?? null,
                              a.apoio[chave],
                              regraApoio(v.tipo as TipoApoio, incluirIrmas),
                              `${v.tipo} ${r}`,
                            )}
                          </span>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
              {areas.has("campo") && semCampoFixo.length > 0 && (
                <div>
                  <h4 className={TITULO}>Campo</h4>
                  <ul>
                    {semCampoFixo.map((x) => (
                      <LinhaMarcavel
                        key={x.id}
                        className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-1.5"
                      >
                        <span className="text-slate-600">
                          {NOMES_DIAS[x.dia_semana]} · {horaCurta(x.horario)}
                        </span>
                        {celula(
                          { tipo: "campo", saida: x.id },
                          s.campo[x.id] ?? null,
                          a.campo[x.id],
                          "dirigente_campo",
                          `Campo ${NOMES_DIAS[x.dia_semana]}`,
                        )}
                      </LinhaMarcavel>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
