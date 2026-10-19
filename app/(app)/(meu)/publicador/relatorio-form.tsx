"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  BookOpen,
  Check,
  CircleAlert,
  CircleCheck,
  Clock,
  Footprints,
  LoaderCircle,
  NotebookPen,
  Send,
} from "lucide-react";
import type { ServicoIntegral } from "@/lib/types";
import { lerDiario, totaisDoMes, type TotaisMes } from "@/lib/diario";
import { CampoAbono } from "../../_visao/campo-abono";
import { enviarRelatorio, type RelatorioState } from "./actions";

const initialState: RelatorioState = { status: "idle" };

type Props = {
  /** Mês do relatório, "YYYY-MM". */
  mes: string;
  /** Para ler o diário de Registrar horas deste aparelho. */
  pessoaId: string;
  /** Serviço de tempo integral do cadastro (PR, especial ou missionário), se houver. */
  servicoIntegral: ServicoIntegral | null;
  /** O relatório já enviado foi como pioneiro auxiliar. */
  auxiliar: boolean;
  horas?: number;
  /** Abono de horas (LDC) já registrado no mês. */
  abono?: number;
  estudos?: number;
  participou?: boolean;
  observacoes?: string | null;
  jaEnviado: boolean;
  /** Notificações disponíveis e ainda não ativadas: convida após o envio. */
  convidarLembretes?: boolean;
};

export function RelatorioForm({
  mes,
  pessoaId,
  servicoIntegral,
  auxiliar: auxiliarInicial,
  horas,
  abono,
  estudos,
  participou,
  observacoes,
  jaEnviado,
  convidarLembretes,
}: Props) {
  const [state, formAction, pending] = useActionState(enviarRelatorio, initialState);
  const [auxiliar, setAuxiliar] = useState(auxiliarInicial);
  const pioneiro = servicoIntegral !== null || auxiliar;
  const campoHoras = useRef<HTMLInputElement>(null);

  // Diário de Registrar horas (só neste aparelho): sugere as horas do mês e, se o
  // mês foi marcado lá como pioneiro auxiliar, já marca aqui (antes do envio).
  const [diario, setDiario] = useState<TotaisMes | null>(null);
  useEffect(() => {
    const d = lerDiario(pessoaId);
    const totais = totaisDoMes(d.lancamentos, mes);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lê o localStorage só no navegador
    setDiario(totais.campo.minutos + totais.ldc.minutos > 0 ? totais : null);
    if (!jaEnviado && servicoIntegral === null && d.auxiliar.includes(mes)) setAuxiliar(true);
  }, [pessoaId, mes, jaEnviado, servicoIntegral]);

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="mes" value={mes} />

      {servicoIntegral === null && (
        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm transition select-none hover:bg-slate-50 has-checked:border-primaria-300 has-checked:bg-primaria-50/60">
          <input
            type="checkbox"
            name="auxiliar"
            checked={auxiliar}
            onChange={(e) => setAuxiliar(e.target.checked)}
            className="size-4 accent-primaria-600"
          />
          <span>
            <span className="font-medium text-slate-900">Fui pioneiro auxiliar neste mês</span>
            <span className="block text-xs text-slate-500">Marque para relatar horas</span>
          </span>
        </label>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {pioneiro ? (
          <Campo
            id="horas"
            label="Horas"
            ajuda="Horas no ministério"
            icone={<Clock className="size-5" />}
            defaultValue={horas}
            max={744}
            inputRef={campoHoras}
          />
        ) : (
          <Participacao defaultChecked={participou} />
        )}
        <Campo
          id="estudos"
          label="Estudos bíblicos"
          ajuda="Estudos diferentes dirigidos"
          icone={<BookOpen className="size-5" />}
          defaultValue={estudos}
          max={999}
        />
      </div>

      {pioneiro && diario && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primaria-100 bg-primaria-50/60 px-3 py-2.5 text-sm text-primaria-800">
          <span className="flex items-center gap-2">
            <NotebookPen className="size-4 shrink-0" />
            <span>
              Horas registradas: <strong>{diario.campo.horas} h</strong>
              {diario.ldc.horas > 0 && servicoIntegral === "pioneiro_regular" && <> + {diario.ldc.horas} h LDC</>}
              {diario.campo.sobra > 0 && (
                <span className="text-primaria-700"> ({diario.campo.sobra} min passam para o mês seguinte)</span>
              )}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              if (campoHoras.current) campoHoras.current.value = String(diario.campo.horas);
            }}
            className="font-medium underline hover:text-primaria-950"
          >
            Usar
          </button>
        </div>
      )}

      {/* Abono (LDC) é só de pioneiros regulares. */}
      {servicoIntegral === "pioneiro_regular" && (
        <CampoAbono id="horas_abono" valorInicial={abono} />
      )}

      <div className="space-y-1.5">
        <label htmlFor="observacoes" className="text-sm font-medium text-slate-700">
          Observações <span className="font-normal text-slate-400">(opcional)</span>
        </label>
        <textarea
          id="observacoes"
          name="observacoes"
          rows={3}
          maxLength={500}
          defaultValue={observacoes ?? ""}
          placeholder="Algum comentário para o secretário?"
          className="input resize-none"
        />
      </div>

      {state.status !== "idle" && (
        <div
          role={state.status === "erro" ? "alert" : "status"}
          className={
            state.status === "erro"
              ? "flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
              : "flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700"
          }
        >
          {state.status === "erro" ? (
            <CircleAlert className="size-4 shrink-0" />
          ) : (
            <CircleCheck className="size-4 shrink-0" />
          )}
          {state.mensagem}
        </div>
      )}

      {state.status === "sucesso" && convidarLembretes && (
        <Link
          href="/notificacoes"
          className="flex items-center gap-2 rounded-lg border border-primaria-100 bg-primaria-50/60 px-3 py-2.5 text-sm text-primaria-800 transition hover:bg-primaria-50"
        >
          <Bell className="size-4 shrink-0" />
          Quer ser lembrado no mês que vem? <span className="font-medium underline">Ativar lembretes</span>
        </Link>
      )}

      <button type="submit" disabled={pending} className="btn-primary w-full sm:w-auto">
        {pending ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          <Send className="size-4" />
        )}
        {pending ? "Enviando…" : jaEnviado ? "Atualizar relatório" : "Enviar relatório"}
      </button>
    </form>
  );
}

function Campo({
  id,
  label,
  ajuda,
  icone,
  defaultValue,
  max,
  inputRef,
}: {
  id: string;
  label: string;
  ajuda: string;
  icone: React.ReactNode;
  defaultValue?: number;
  max: number;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <label
      htmlFor={id}
      className="block cursor-text rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition focus-within:border-primaria-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-primaria-500/10"
    >
      <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <span className="text-primaria-600">{icone}</span>
        {label}
      </span>
      <input
        ref={inputRef}
        id={id}
        name={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        step={1}
        defaultValue={defaultValue}
        placeholder="0"
        className="mt-2 w-full bg-transparent text-4xl font-semibold tracking-tight text-slate-900 tabular-nums outline-none placeholder:text-slate-300"
      />
      <span className="mt-1 block text-xs text-slate-500">{ajuda}</span>
    </label>
  );
}

function Participacao({ defaultChecked }: { defaultChecked?: boolean }) {
  return (
    <label
      htmlFor="participou"
      className="group flex cursor-pointer flex-col justify-between rounded-xl border-2 border-slate-200 bg-slate-50/60 p-4 transition select-none hover:border-emerald-300 has-checked:border-emerald-500 has-checked:bg-emerald-50 has-focus-visible:ring-4 has-focus-visible:ring-emerald-500/20"
    >
      <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <span className="text-emerald-600">
          <Footprints className="size-5" />
        </span>
        Ministério
      </span>
      <span className="mt-3 flex items-center gap-3">
        <input
          id="participou"
          name="participou"
          type="checkbox"
          defaultChecked={defaultChecked}
          className="peer sr-only"
        />
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md border-2 border-slate-300 bg-white text-transparent transition peer-checked:border-emerald-600 peer-checked:bg-emerald-600 peer-checked:text-white">
          <Check className="size-4" strokeWidth={3} />
        </span>
        <span className="text-lg font-semibold text-slate-900">
          Participei no ministério
        </span>
      </span>
      <span className="mt-1 block text-xs text-slate-500">
        Marque se participou em alguma forma de pregação este mês
      </span>
    </label>
  );
}
