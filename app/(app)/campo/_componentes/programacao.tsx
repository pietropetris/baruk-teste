"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  CalendarDays,
  LoaderCircle,
  MapPin,
  PencilLine,
  Plus,
  Repeat,
  ShoppingCart,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import { NOMES_DIAS } from "@/lib/designacoes/semana";
import type { Saida } from "@/lib/designacoes/campo";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import { dataBR } from "@/lib/territorios/analise";
import { horaTP, resumoItens, type Equipamento, type PontoTP, type ProgramacaoTP } from "@/lib/tp/tipos";
import { LinhaMarcavel } from "../../_visao/linha-marcavel";
import { GerenciarSaidas } from "../../designacoes/_componentes/gerenciar-saidas";
import { excluirTurno } from "../actions";
import { FormTurno, type TurnoParaEditar } from "./form-turno";

type Tipo = "saida" | "tp";

/**
 * Editar programação de campo: um só lugar para criar e alterar saídas de campo e testemunho público,
 * avulsos ou fixos (recorrentes). O testemunho público também pode ficar dentro de uma saída.
 */
export function Programacao({
  saidas,
  grupos,
  pessoas,
  pontos,
  equipamentos,
  turnos,
  semana,
  hoje,
  podeSaidas,
  podeTP,
  podePontos,
}: {
  saidas: Saida[];
  grupos: { id: number; nome: string }[];
  pessoas: PessoaDesignavel[];
  pontos: PontoTP[];
  equipamentos: Equipamento[];
  turnos: ProgramacaoTP[];
  semana: string;
  hoje: string;
  podeSaidas: boolean;
  podeTP: boolean;
  podePontos: boolean;
}) {
  const [adicionando, setAdicionando] = useState(false);
  const [tipo, setTipo] = useState<Tipo>(podeSaidas ? "saida" : "tp");
  const [editando, setEditando] = useState<TurnoParaEditar | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [excluindo, iniciar] = useTransition();
  const [idExcluindo, setIdExcluindo] = useState<string | null>(null);

  const soltos = turnos.filter((t) => t.saida_id === null);
  const fixos = soltos.filter((t) => t.fixo);
  const avulsos = soltos.filter((t) => !t.fixo);
  const formTP = adicionando && tipo === "tp";
  const formSaida = adicionando && tipo === "saida";

  function excluir(id: string) {
    if (!confirm("Excluir este horário de testemunho público?")) return;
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
    fixo: t.fixo,
    data: t.data_local,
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
      <div className="flex flex-wrap items-center gap-2">
        {!adicionando && (
          <button type="button" onClick={() => setAdicionando(true)} className="btn-primary h-12 gap-2 px-5 text-base">
            <Plus className="size-4" />
            Adicionar evento de campo
          </button>
        )}
        {podeTP && (
          <Link
            href="/testemunho-publico/equipamentos"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-base font-semibold text-slate-900 shadow-sm transition hover:bg-primaria-50 disabled:opacity-60"
          >
            <ShoppingCart className="size-4" />
            Equipamentos
          </Link>
        )}
        <Link
          href="/testemunho-publico/pontos"
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-base font-semibold text-slate-900 shadow-sm transition hover:bg-primaria-50 disabled:opacity-60"
        >
          <MapPin className="size-4" />
          {podePontos ? "Gerenciar pontos de TP" : "Pontos de TP"}
        </Link>
      </div>

      {adicionando && (
        <section className="space-y-4 rounded-3xl bg-white p-5 shadow-sm" aria-label="Adicionar evento de campo">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-xl font-bold">Adicionar evento de campo</h2>
            <button
              type="button"
              onClick={() => {
                setAdicionando(false);
                setEditando(null);
              }}
              aria-label="Fechar"
              className="rounded p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="size-5" />
            </button>
          </div>
          {podeSaidas && podeTP && (
            <div
              className="flex w-fit rounded-lg border border-slate-200 p-0.5 text-sm"
              role="group"
              aria-label="Tipo de evento"
            >
              {(["saida", "tp"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tipo === t}
                  onClick={() => setTipo(t)}
                  className={`rounded-md px-3 py-1.5 font-medium transition ${
                    tipo === t ? "bg-primaria-600 text-white" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {t === "saida" ? "Saída de Campo" : "Testemunho Público"}
                </button>
              ))}
            </div>
          )}
          {formTP && (
            <FormTurno
              key="novo-tp"
              modos={["avulso", "fixo"]}
              pontos={pontos}
              equipamentos={equipamentos}
              pessoas={pessoas}
              saidas={[]}
              semana={semana}
              hoje={hoje}
              aoFechar={() => setAdicionando(false)}
            />
          )}
          {formSaida && (
            <GerenciarSaidas
              key="nova-saida"
              abrirNova
              aoTerminar={() => setAdicionando(false)}
              semana={semana}
              saidas={[]}
              grupos={grupos}
              pessoas={pessoas}
              tp={podeTP ? { pontos, equipamentos, turnos, hoje } : undefined}
            />
          )}
        </section>
      )}

      {(podeSaidas || podeTP) && (
        <GerenciarSaidas
          key="lista-saidas"
          semana={semana}
          saidas={saidas}
          grupos={grupos}
          pessoas={pessoas}
          podeEditarSaidas={podeSaidas}
          tp={podeTP ? { pontos, equipamentos, turnos, hoje } : undefined}
        />
      )}

      {podeTP && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold tracking-widest text-primaria-700/80 uppercase">
            Testemunho público fora das saídas
          </h2>
          {editando && (
            <div className="rounded-3xl bg-white p-5 shadow-sm">
              <FormTurno
                key={editando.id}
                modos={["avulso", "fixo"]}
                turno={editando}
                pontos={pontos}
                equipamentos={equipamentos}
                pessoas={pessoas}
                saidas={[]}
                semana={semana}
                hoje={hoje}
                aoFechar={() => setEditando(null)}
              />
            </div>
          )}
          {erro && <p className="text-sm text-red-600">{erro}</p>}
          {soltos.length === 0 && (
            <p className="text-sm text-slate-500">Nenhum horário de testemunho público cadastrado.</p>
          )}
          {[
            { titulo: "Fixos (toda semana)", lista: fixos },
            { titulo: "Avulsos (datas marcadas)", lista: avulsos },
          ].map(
            ({ titulo, lista }) =>
              lista.length > 0 && (
                <div key={titulo} className="space-y-1">
                  <h3 className="text-xs font-semibold tracking-wide text-primaria-700 uppercase">{titulo}</h3>
                  <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm">
                    {lista.map((t) => {
                      return (
                        <LinhaMarcavel
                          key={t.turno_id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-sm"
                        >
                          <span className="min-w-0 space-y-0.5">
                            <span className="flex flex-wrap items-center gap-x-2">
                              <span className="flex items-center gap-1 font-medium text-slate-900">
                                {t.fixo ? (
                                  <Repeat className="size-3.5 text-slate-400" />
                                ) : (
                                  <CalendarDays className="size-3.5 text-slate-400" />
                                )}
                                {t.fixo ? NOMES_DIAS[t.dia_semana] : t.data_local ? dataBR(t.data_local) : ""} ·{" "}
                                {horaTP(t.inicio)}–{horaTP(t.fim)}
                              </span>
                              <span className="flex items-center gap-1 text-slate-600">
                                <MapPin className="size-3.5 text-sky-600" />
                                {t.ponto_nome}
                              </span>
                              <span className="flex items-center gap-1 text-slate-500">
                                <ShoppingCart className="size-3.5" />
                                {resumoItens(t.itens)}
                              </span>
                              {t.ocasiao && (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                                  {t.ocasiao}
                                </span>
                              )}
                            </span>
                            <span className="flex items-center gap-1 text-xs">
                              <UsersRound className="size-3 text-slate-400" />
                              {t.pessoas.length ? (
                                t.pessoas.map((p) => p.nome).join(" e ")
                              ) : (
                                <span className="text-slate-400">A designar</span>
                              )}
                              {t.fixo && t.vigencia_ate && (
                                <span className="text-slate-400"> · até {dataBR(t.vigencia_ate)}</span>
                              )}
                            </span>
                          </span>
                          <span className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => setEditando(paraEditar(t))}
                              aria-label="Alterar horário"
                              className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                            >
                              <PencilLine className="size-4" />
                            </button>
                            <button
                              type="button"
                              disabled={excluindo}
                              onClick={() => excluir(t.turno_id)}
                              aria-label="Excluir horário"
                              className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                            >
                              {excluindo && idExcluindo === t.turno_id ? (
                                <LoaderCircle className="size-4 animate-spin" />
                              ) : (
                                <Trash2 className="size-4" />
                              )}
                            </button>
                          </span>
                        </LinhaMarcavel>
                      );
                    })}
                  </ul>
                </div>
              ),
          )}
        </section>
      )}
    </div>
  );
}
