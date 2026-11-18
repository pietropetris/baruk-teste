"use client";

import { useState, useTransition } from "react";
import { Clock, LoaderCircle, MapPin, PencilLine, Plus, Repeat, Trash2, UsersRound } from "lucide-react";
import { NOMES_DIAS } from "@/lib/designacoes/semana";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import { dataBR } from "@/lib/territorios/analise";
import { horaTP, ROTULO_FERRAMENTA, type Equipamento, type PontoTP, type TipoFerramenta, type TurnoTP } from "@/lib/tp/tipos";
import { excluirTurno } from "../actions";
import { FormTurno, type TurnoParaEditar } from "./form-turno";

export type FixoTP = {
  turno_id: string;
  ponto_id: string;
  ponto_nome: string;
  tipo: TipoFerramenta;
  dia_semana: number;
  inicio: string;
  fim: string;
  quantidade: number;
  vigencia_desde: string;
  vigencia_ate: string | null;
  pessoas: { id: string; nome: string }[];
};

type Comum = {
  pontos: PontoTP[];
  equipamentos: Equipamento[];
  pessoas: PessoaDesignavel[];
  saidas: { id: number; dia_semana: number; horario: string }[];
  semana: string;
  hoje: string;
  podeDesignar: boolean;
};

function Cartao({
  titulo,
  tipo,
  ponto,
  horario,
  quantidade,
  pessoas,
  extra,
  acoes,
}: {
  titulo?: string;
  tipo: TipoFerramenta;
  ponto: string;
  horario: string;
  quantidade: number;
  pessoas: { id: string; nome: string }[];
  extra?: React.ReactNode;
  acoes?: React.ReactNode;
}) {
  const { singular, icone: Icone } = ROTULO_FERRAMENTA[tipo];
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-primaria-50 sm:px-5">
      <div className="min-w-0 space-y-1">
        {titulo && <p className="text-xs font-medium text-slate-500">{titulo}</p>}
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="flex items-center gap-1.5 font-medium text-slate-900">
            <Clock className="size-3.5 text-slate-400" />
            {horario}
          </span>
          <span className="flex items-center gap-1.5 text-slate-600">
            <MapPin className="size-3.5 text-sky-600" />
            {ponto}
          </span>
          <span className="flex items-center gap-1.5 text-slate-600">
            <Icone className="size-3.5 text-slate-400" />
            {quantidade > 1 ? `${quantidade} × ` : ""}
            {singular}
          </span>
        </p>
        <p className="flex items-center gap-1.5 text-sm">
          <UsersRound className="size-3.5 text-slate-400" />
          {pessoas.length === 0 ? (
            <span className="text-slate-400">A designar</span>
          ) : (
            <span className="font-medium text-slate-900">{pessoas.map((p) => p.nome).join(" e ")}</span>
          )}
        </p>
        {extra}
      </div>
      {acoes}
    </li>
  );
}

function Acoes({ aoEditar, aoExcluir, excluindo }: { aoEditar: () => void; aoExcluir: () => void; excluindo: boolean }) {
  return (
    <span className="flex gap-1">
      <button
        type="button"
        onClick={aoEditar}
        aria-label="Alterar horário"
        className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
      >
        <PencilLine className="size-4" />
      </button>
      <button
        type="button"
        disabled={excluindo}
        onClick={aoExcluir}
        aria-label="Excluir horário"
        className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
      >
        {excluindo ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
      </button>
    </span>
  );
}

/** Horários da semana, por dia (os fixos aparecem nos dias em que valem). */
export function HorariosDaSemana({ turnos, dias, ...c }: Comum & { turnos: TurnoTP[]; dias: string[] }) {
  const [editando, setEditando] = useState<TurnoParaEditar | "novo" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [excluindo, iniciar] = useTransition();
  const [idExcluindo, setIdExcluindo] = useState<string | null>(null);

  function excluir(id: string) {
    if (!confirm("Excluir este horário?")) return;
    setErro(null);
    setIdExcluindo(id);
    iniciar(async () => {
      const r = await excluirTurno(id);
      if (!r.ok) setErro(r.mensagem);
      setIdExcluindo(null);
    });
  }

  return (
    <div className="space-y-4">
      {c.podeDesignar && editando === null && (
        <button type="button" onClick={() => setEditando("novo")} className="btn-primary">
          <Plus className="size-4" />
          Novo horário
        </button>
      )}
      {editando !== null && (
        <FormTurno
          key={editando === "novo" ? "novo" : editando.id}
          modos={["avulso", "fixo", "saida"]}
          turno={editando === "novo" ? undefined : editando}
          aoFechar={() => setEditando(null)}
          {...c}
        />
      )}
      {erro && <p className="text-sm text-red-600">{erro}</p>}

      <div className="card divide-y divide-slate-100 overflow-hidden">
        {dias.map((dia) => {
          const doDia = turnos.filter((t) => t.data_local === dia);
          const [, m, d] = dia.split("-").map(Number);
          const diaSemana = doDia[0]?.dia_semana ?? ((new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
          return (
            <section key={dia}>
              <h3 className="bg-slate-50/80 px-4 py-2.5 text-sm font-semibold text-primaria-700 sm:px-5">
                {NOMES_DIAS[diaSemana]}, {d}/{m}
              </h3>
              {doDia.length === 0 ? (
                <p className="px-4 py-3 text-sm text-slate-400 sm:px-5">Nenhum horário.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {doDia.map((t) => (
                    <Cartao
                      key={`${t.turno_id}-${t.data_local}`}
                      tipo={t.tipo}
                      ponto={t.ponto_nome}
                      horario={`${horaTP(t.inicio)} às ${horaTP(t.fim)}`}
                      quantidade={t.quantidade}
                      pessoas={t.pessoas}
                      extra={
                        t.fixo ? (
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <Repeat className="size-3" /> Horário fixo
                          </span>
                        ) : t.saida_id ? (
                          <span className="text-xs text-slate-500">Dentro de uma saída de campo</span>
                        ) : undefined
                      }
                      acoes={
                        c.podeDesignar && !t.fixo ? (
                          <Acoes
                            aoEditar={() =>
                              setEditando({
                                id: t.turno_id,
                                ponto_id: t.ponto_id,
                                tipo: t.tipo,
                                fixo: false,
                                data: t.data_local,
                                dia_semana: t.dia_semana,
                                inicio: t.inicio,
                                fim: t.fim,
                                quantidade: t.quantidade,
                                vigencia_desde: null,
                                vigencia_ate: null,
                                saida_id: t.saida_id,
                                pessoas: t.pessoas.map((p) => p.id),
                              })
                            }
                            aoExcluir={() => excluir(t.turno_id)}
                            excluindo={excluindo && idExcluindo === t.turno_id}
                          />
                        ) : undefined
                      }
                    />
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Horários fixos ao longo da semana. */
export function HorariosFixos({ fixos, ...c }: Comum & { fixos: FixoTP[] }) {
  const [editando, setEditando] = useState<TurnoParaEditar | "novo" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [excluindo, iniciar] = useTransition();
  const [idExcluindo, setIdExcluindo] = useState<string | null>(null);

  function excluir(id: string) {
    if (!confirm("Excluir este horário fixo?")) return;
    setErro(null);
    setIdExcluindo(id);
    iniciar(async () => {
      const r = await excluirTurno(id);
      if (!r.ok) setErro(r.mensagem);
      setIdExcluindo(null);
    });
  }

  return (
    <div className="space-y-4">
      {c.podeDesignar && editando === null && (
        <button type="button" onClick={() => setEditando("novo")} className="btn-primary">
          <Plus className="size-4" />
          Novo horário fixo
        </button>
      )}
      {editando !== null && (
        <FormTurno
          key={editando === "novo" ? "novo" : editando.id}
          modos={["fixo"]}
          turno={editando === "novo" ? undefined : editando}
          aoFechar={() => setEditando(null)}
          {...c}
        />
      )}
      {erro && <p className="text-sm text-red-600">{erro}</p>}

      {fixos.length === 0 ? (
        <p className="card px-5 py-8 text-center text-sm text-slate-500">Nenhum horário fixo cadastrado.</p>
      ) : (
        <div className="card divide-y divide-slate-100 overflow-hidden">
          {[1, 2, 3, 4, 5, 6, 7].map((dia) => {
            const doDia = fixos.filter((f) => f.dia_semana === dia);
            if (doDia.length === 0) return null;
            return (
              <section key={dia}>
                <h3 className="bg-slate-50/80 px-4 py-2.5 text-sm font-semibold text-primaria-700 sm:px-5">{NOMES_DIAS[dia]}</h3>
                <ul className="divide-y divide-slate-100">
                  {doDia.map((f) => (
                    <Cartao
                      key={f.turno_id}
                      tipo={f.tipo}
                      ponto={f.ponto_nome}
                      horario={`${horaTP(f.inicio)} às ${horaTP(f.fim)}`}
                      quantidade={f.quantidade}
                      pessoas={f.pessoas}
                      extra={
                        <span className="text-xs text-slate-500">
                          Desde {dataBR(f.vigencia_desde)}
                          {f.vigencia_ate ? ` até ${dataBR(f.vigencia_ate)}` : ""}
                        </span>
                      }
                      acoes={
                        c.podeDesignar ? (
                          <Acoes
                            aoEditar={() =>
                              setEditando({
                                id: f.turno_id,
                                ponto_id: f.ponto_id,
                                tipo: f.tipo,
                                fixo: true,
                                data: null,
                                dia_semana: f.dia_semana,
                                inicio: f.inicio,
                                fim: f.fim,
                                quantidade: f.quantidade,
                                vigencia_desde: f.vigencia_desde,
                                vigencia_ate: f.vigencia_ate,
                                saida_id: null,
                                pessoas: f.pessoas.map((p) => p.id),
                              })
                            }
                            aoExcluir={() => excluir(f.turno_id)}
                            excluindo={excluindo && idExcluindo === f.turno_id}
                          />
                        ) : undefined
                      }
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
