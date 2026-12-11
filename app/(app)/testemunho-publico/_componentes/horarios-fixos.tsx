"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, MapPin, PencilLine, Plus, Repeat, Trash2, UsersRound } from "lucide-react";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import { dataBR } from "@/lib/territorios/analise";
import { horaTP, resumoItens, type Equipamento, type PontoTP, type ProgramacaoTP } from "@/lib/tp/tipos";
import { excluirTurno } from "../../campo/actions";
import { FormTurno, type TurnoParaEditar } from "../../campo/_componentes/form-turno";
import { PainelHorario } from "./painel-horario";

type Painel = { tipo: "novo"; dia: number } | { tipo: "editar"; turno: TurnoParaEditar };

const DIAS_CURTOS = ["", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];

/**
 * Horários fixos (se repetem toda semana): um dia da semana por linha, com o mesmo painel "Novo horário"
 * da tela de Horários (aqui só o modo recorrente).
 */
export function HorariosFixos({
  fixos,
  pontos,
  equipamentos,
  pessoas,
  semana,
  hoje,
  podeDesignar,
}: {
  fixos: ProgramacaoTP[];
  pontos: PontoTP[];
  equipamentos: Equipamento[];
  pessoas: PessoaDesignavel[];
  semana: string;
  hoje: string;
  podeDesignar: boolean;
}) {
  const [painel, setPainel] = useState<Painel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, iniciar] = useTransition();
  const [idExcluindo, setIdExcluindo] = useState<string | null>(null);

  function excluir(id: string) {
    if (!confirm("Excluir este horário fixo? Ele deixa de valer em todas as semanas.")) return;
    setErro(null);
    setIdExcluindo(id);
    iniciar(async () => {
      const r = await excluirTurno(id);
      if (!r.ok) setErro(r.mensagem);
      setIdExcluindo(null);
    });
  }

  const paraEditar = (t: ProgramacaoTP): TurnoParaEditar => ({
    id: t.turno_id,
    ponto_id: t.ponto_id,
    fixo: true,
    data: null,
    dia_semana: t.dia_semana,
    inicio: t.inicio,
    fim: t.fim,
    itens: t.itens,
    ocasiao: t.ocasiao,
    vigencia_desde: t.vigencia_desde,
    vigencia_ate: t.vigencia_ate,
    saida_id: null,
    pessoas: t.pessoas.map((p) => p.id),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 lg:flex-1">
          <h1 className="text-3xl font-bold tracking-tight">Horários fixos</h1>
          <p className="mt-1 text-sm text-slate-500">
            Dupla, ponto e ferramenta que se repetem toda semana (por exemplo, toda segunda das 18h às 19h).
          </p>
        </div>
        {podeDesignar && (
          <button
            type="button"
            onClick={() => setPainel({ tipo: "novo", dia: 1 })}
            className="btn-primary h-14 w-full gap-2 rounded-2xl text-lg font-bold lg:h-12 lg:w-auto lg:px-6 lg:text-base"
          >
            <Plus className="size-5" />
            Novo horário fixo
          </button>
        )}
      </div>
      {erro && <p className="text-sm text-red-600">{erro}</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start">
        {fixos.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-400 px-6 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-xl bg-primaria-100 text-primaria-800">
              <Repeat className="size-6" />
            </span>
            <p className="mt-2 text-lg font-bold text-slate-900">Nenhum horário fixo cadastrado</p>
            <p className="max-w-sm text-sm text-slate-500">
              Os horários que você criar aparecerão aqui e se repetem toda semana.
            </p>
          </div>
        ) : (
          <ul className="space-y-3" aria-label="Horários fixos por dia da semana">
            {[1, 2, 3, 4, 5, 6, 7].map((dia) => {
              const doDia = fixos.filter((t) => t.dia_semana === dia).sort((a, b) => a.inicio.localeCompare(b.inicio));
              const adicionar = podeDesignar ? (
                <button
                  type="button"
                  onClick={() => setPainel({ tipo: "novo", dia })}
                  aria-label={`Adicionar horário fixo: ${DIAS_CURTOS[dia]}`}
                  className="flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-400 text-sm font-semibold text-slate-600 transition hover:border-primaria-500 hover:text-primaria-800 sm:w-auto sm:px-4"
                >
                  <Plus className="size-4" />
                  <span className="hidden sm:inline">Adicionar</span>
                </button>
              ) : null;
              return (
                <li key={dia} className="flex items-start gap-3" aria-label={DIAS_CURTOS[dia]}>
                  <span className="flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-primaria-100 text-primaria-800">
                    <span className="text-xs font-semibold tracking-wide">{DIAS_CURTOS[dia]}</span>
                    <Repeat className="mt-1 size-4" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-2">
                    {doDia.length === 0 ? (
                      <div className="flex min-h-14 items-center gap-3">
                        <span className="min-w-0 flex-1 text-base text-slate-500">Nenhum horário fixo</span>
                        {adicionar}
                      </div>
                    ) : (
                      <>
                        {doDia.map((t) => (
                          <div key={t.turno_id} className="flex items-start gap-3 rounded-2xl bg-white p-3 shadow-sm">
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                                <span className="text-lg font-semibold tabular-nums text-slate-900">
                                  {horaTP(t.inicio)} às {horaTP(t.fim)}
                                </span>
                                <span className="flex items-center gap-1 text-sm text-slate-700">
                                  <MapPin className="size-3.5 shrink-0 text-sky-600" />
                                  {t.ponto_nome}
                                </span>
                              </p>
                              <p className="text-sm text-slate-600">
                                {resumoItens(t.itens)}
                                {t.vigencia_ate && (
                                  <span className="text-slate-400"> · até {dataBR(t.vigencia_ate)}</span>
                                )}
                              </p>
                              <p className="flex items-center gap-1.5 text-sm">
                                <UsersRound className="size-3.5 shrink-0 text-slate-400" />
                                {t.pessoas.length === 0 ? (
                                  <span className="font-semibold text-amber-700">A designar</span>
                                ) : (
                                  <span className="font-medium text-slate-900">
                                    {t.pessoas.map((p) => p.nome).join(" e ")}
                                  </span>
                                )}
                              </p>
                            </div>
                            {podeDesignar && (
                              <span className="flex shrink-0 gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPainel({
                                      tipo: "editar",
                                      turno: paraEditar(t),
                                    })
                                  }
                                  aria-label="Alterar horário fixo"
                                  className="flex size-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                                >
                                  <PencilLine className="size-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idExcluindo === t.turno_id}
                                  onClick={() => excluir(t.turno_id)}
                                  aria-label="Excluir horário fixo"
                                  className="flex size-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                                >
                                  {idExcluindo === t.turno_id ? (
                                    <LoaderCircle className="size-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="size-4" />
                                  )}
                                </button>
                              </span>
                            )}
                          </div>
                        ))}
                        {adicionar && <div className="flex justify-end">{adicionar}</div>}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {painel && (
          <PainelHorario>
            <FormTurno
              key={painel.tipo === "novo" ? `novo-${painel.dia}` : painel.turno.id}
              modos={["fixo"]}
              turno={painel.tipo === "editar" ? painel.turno : undefined}
              diaInicial={painel.tipo === "novo" ? painel.dia : 1}
              pontos={pontos}
              equipamentos={equipamentos}
              pessoas={pessoas}
              saidas={[]}
              semana={semana}
              hoje={hoje}
              rodapeFixo
              aoFechar={() => setPainel(null)}
            />
          </PainelHorario>
        )}
      </div>
    </div>
  );
}
