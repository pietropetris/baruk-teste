"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, MapPin, PencilLine, Plus, Repeat, Trash2, UsersRound } from "lucide-react";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import { horaTP, resumoItens, type Equipamento, type PontoTP, type TurnoTP } from "@/lib/tp/tipos";
import { excluirTurno } from "../../campo/actions";
import { SeloDia } from "../../campo/_componentes/dia-linha";
import { FormTurno, type TurnoParaEditar } from "../../campo/_componentes/form-turno";
import { PainelHorario } from "./painel-horario";

type Painel = { tipo: "novo"; data: string | null } | { tipo: "editar"; turno: TurnoParaEditar };

const diaDaSemana = (iso: string) => ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** Etiqueta pequena (ocasião, fixo, dentro de uma saída). */
const ETIQUETA = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium";

function Hoje() {
  return (
    <span className="shrink-0 rounded-md bg-primaria-600 px-2 py-1 text-xs font-bold tracking-wide text-white">
      HOJE
    </span>
  );
}

function Adicionar({ aoAdicionar, rotulo }: { aoAdicionar: () => void; rotulo: string }) {
  return (
    <button
      type="button"
      onClick={aoAdicionar}
      aria-label={rotulo}
      className="flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-400 text-sm font-semibold text-slate-600 transition hover:border-primaria-500 hover:text-primaria-800 sm:h-11 sm:w-auto sm:px-4"
    >
      <Plus className="size-4" />
      <span className="hidden sm:inline">Adicionar</span>
    </button>
  );
}

function CartaoTurno({
  t,
  hoje,
  podeDesignar,
  excluindo,
  aoEditar,
  aoExcluir,
}: {
  t: TurnoTP;
  hoje: boolean;
  podeDesignar: boolean;
  excluindo: boolean;
  aoEditar: () => void;
  aoExcluir: () => void;
}) {
  const editavel = podeDesignar && !t.fixo;
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-white p-3 shadow-sm">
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
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
          {resumoItens(t.itens)}
          {t.fixo && (
            <span className={`${ETIQUETA} bg-slate-100 text-slate-600`}>
              <Repeat className="size-3" /> Fixo
            </span>
          )}
          {t.saida_id && (
            <span className={`${ETIQUETA} bg-primaria-100 text-primaria-800`}>Dentro de uma saída de campo</span>
          )}
          {t.ocasiao && <span className={`${ETIQUETA} bg-amber-50 text-amber-800`}>{t.ocasiao}</span>}
        </p>
        <p className="flex items-center gap-1.5 text-sm">
          <UsersRound className="size-3.5 shrink-0 text-slate-400" />
          {t.pessoas.length === 0 ? (
            <span className="font-semibold text-amber-700">A designar</span>
          ) : (
            <span className="font-medium text-slate-900">{t.pessoas.map((p) => p.nome).join(" e ")}</span>
          )}
        </p>
      </div>
      {hoje && <Hoje />}
      {editavel && (
        <span className="flex shrink-0 gap-1">
          <button
            type="button"
            onClick={aoEditar}
            aria-label="Alterar horário"
            className="flex size-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <PencilLine className="size-4" />
          </button>
          <button
            type="button"
            disabled={excluindo}
            onClick={aoExcluir}
            aria-label="Excluir horário"
            className="flex size-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
          >
            {excluindo ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          </button>
        </span>
      )}
    </div>
  );
}

/**
 * Horários de testemunho público da semana: um dia por linha (selo, horários e "Adicionar") e, ao lado
 * no desktop (tela cheia no celular), o painel "Novo horário".
 */
export function HorariosSemana({
  turnos,
  dias,
  pontos,
  equipamentos,
  pessoas,
  saidas,
  semana,
  hoje,
  podeDesignar,
}: {
  turnos: TurnoTP[];
  dias: string[];
  pontos: PontoTP[];
  equipamentos: Equipamento[];
  pessoas: PessoaDesignavel[];
  /** Saídas de campo da semana (para o modo "em saída de campo"). */
  saidas: { id: number; dia_semana: number; horario: string }[];
  semana: string;
  hoje: string;
  podeDesignar: boolean;
}) {
  const [painel, setPainel] = useState<Painel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, iniciar] = useTransition();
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

  const paraEditar = (t: TurnoTP): TurnoParaEditar => ({
    id: t.turno_id,
    ponto_id: t.ponto_id,
    fixo: false,
    data: t.data_local,
    dia_semana: t.dia_semana,
    inicio: t.inicio,
    fim: t.fim,
    itens: t.itens,
    ocasiao: t.ocasiao,
    vigencia_desde: null,
    vigencia_ate: null,
    saida_id: t.saida_id,
    pessoas: t.pessoas.map((p) => p.id),
  });

  const chavePainel = painel === null ? "" : painel.tipo === "novo" ? `novo-${painel.data ?? ""}` : painel.turno.id;

  return (
    <div className="space-y-5">
      {podeDesignar && (
        <button
          type="button"
          onClick={() => setPainel({ tipo: "novo", data: null })}
          className="btn-primary h-14 w-full gap-2 rounded-2xl text-lg font-bold lg:h-12 lg:w-auto lg:px-6 lg:text-base"
        >
          <Plus className="size-5" />
          Novo horário
        </button>
      )}
      {erro && <p className="text-sm text-red-600">{erro}</p>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start">
        <ul className="space-y-3" aria-label="A semana">
          {dias.map((dia) => {
            const doDia = turnos.filter((t) => t.data_local === dia).sort((a, b) => a.inicio.localeCompare(b.inicio));
            const ehHoje = dia === hoje;
            const numero = Number(dia.slice(8, 10));
            const adicionar = podeDesignar ? (
              <Adicionar
                aoAdicionar={() => setPainel({ tipo: "novo", data: dia })}
                rotulo={`Adicionar horário no dia ${numero}`}
              />
            ) : null;
            return (
              <li key={dia} className="flex items-start gap-3" aria-label={`Dia ${numero}`}>
                <SeloDia dia={diaDaSemana(dia)} numero={numero} destaque={ehHoje} ativo />
                <div
                  className={`min-w-0 flex-1 ${ehHoje ? "space-y-2 rounded-2xl border-2 border-primaria-700 bg-white p-2" : "space-y-2"}`}
                >
                  {doDia.length === 0 ? (
                    <div className={`flex items-center gap-3 ${ehHoje ? "min-h-12 px-2" : "min-h-14"}`}>
                      <span className="min-w-0 flex-1 text-base text-slate-500">Nenhum horário</span>
                      {ehHoje && <Hoje />}
                      {adicionar}
                    </div>
                  ) : (
                    <>
                      {doDia.map((t, k) => (
                        <CartaoTurno
                          key={`${t.turno_id}-${t.data_local}`}
                          t={t}
                          hoje={ehHoje && k === 0}
                          podeDesignar={podeDesignar}
                          excluindo={idExcluindo === t.turno_id}
                          aoEditar={() => setPainel({ tipo: "editar", turno: paraEditar(t) })}
                          aoExcluir={() => excluir(t.turno_id)}
                        />
                      ))}
                      {adicionar && <div className="flex justify-end">{adicionar}</div>}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {painel && (
          <PainelHorario>
            <FormTurno
              key={chavePainel}
              modos={["avulso", "saida"]}
              turno={painel.tipo === "editar" ? painel.turno : undefined}
              dataInicial={painel.tipo === "novo" ? painel.data : null}
              pontos={pontos}
              equipamentos={equipamentos}
              pessoas={pessoas}
              saidas={saidas}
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
