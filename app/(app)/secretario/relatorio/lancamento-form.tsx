"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { CircleAlert, LoaderCircle, Save, Trash2 } from "lucide-react";
import { ehPioneiro, type TipoServico } from "@/lib/types";
import { excluirLancamento, salvarLancamento, type LancamentoState } from "./actions";

const initialState: LancamentoState = {};

type Props = {
  pessoaId: string;
  mes: string;
  /** Pessoa é pioneira regular hoje: o banco grava como PR. */
  pioneiroRegular: boolean;
  relatorio?: {
    tipo_servico: TipoServico;
    horas: number;
    estudos: number;
    participou_ministerio: boolean;
    observacoes: string | null;
  };
};

export function LancamentoForm({ pessoaId, mes, pioneiroRegular, relatorio }: Props) {
  const [state, formAction, pending] = useActionState(salvarLancamento, initialState);
  const [estadoExclusao, excluirAction, excluindo] = useActionState(excluirLancamento, initialState);
  const [tipo, setTipo] = useState<TipoServico>(
    relatorio?.tipo_servico ?? (pioneiroRegular ? "pioneiro_regular" : "publicador"),
  );
  const erro = state.erro ?? estadoExclusao.erro;

  // PR só é opção para quem é pioneiro regular (ou já foi registrado assim neste mês).
  const permitePR = pioneiroRegular || relatorio?.tipo_servico === "pioneiro_regular";

  return (
    <div className="space-y-6">
      <form action={formAction} className="space-y-5">
        <input type="hidden" name="pessoa_id" value={pessoaId} />
        <input type="hidden" name="mes" value={mes} />

        <div className="space-y-1.5">
          <label htmlFor="tipo_servico" className="label">
            Serviço no mês
          </label>
          <select
            id="tipo_servico"
            name="tipo_servico"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoServico)}
            className="input"
          >
            <option value="publicador">Publicador</option>
            <option value="pioneiro_auxiliar">Pioneiro auxiliar</option>
            {permitePR && <option value="pioneiro_regular">Pioneiro regular</option>}
          </select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {ehPioneiro(tipo) ? (
            <Numero id="horas" rotulo="Horas" max={744} valor={relatorio?.horas} />
          ) : (
            <label className="flex cursor-pointer items-center gap-3 self-end rounded-lg border border-slate-200 px-4 py-3 text-sm transition select-none hover:bg-slate-50 has-checked:border-emerald-300 has-checked:bg-emerald-50/60">
              <input
                type="checkbox"
                name="participou"
                defaultChecked={relatorio?.participou_ministerio}
                className="size-4 accent-emerald-600"
              />
              <span className="font-medium text-slate-900">Participou no ministério</span>
            </label>
          )}
          <Numero id="estudos" rotulo="Estudos bíblicos" max={999} valor={relatorio?.estudos} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="observacoes" className="label">
            Observações <span className="font-normal text-slate-400">(opcional)</span>
          </label>
          <textarea
            id="observacoes"
            name="observacoes"
            rows={3}
            maxLength={500}
            defaultValue={relatorio?.observacoes ?? ""}
            className="input resize-none"
          />
        </div>

        {erro && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            {erro}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} className="btn-primary">
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
            {pending ? "Salvando…" : relatorio ? "Salvar correção" : "Lançar relatório"}
          </button>
          <Link href={`/secretario?mes=${mes}`} className="btn-secondary">
            Cancelar
          </Link>
        </div>
      </form>

      {relatorio && (
        <form
          action={excluirAction}
          onSubmit={(e) => {
            if (!confirm("Excluir este relatório? O mês voltará a constar como pendente.")) {
              e.preventDefault();
            }
          }}
          className="border-t border-slate-100 pt-5"
        >
          <input type="hidden" name="pessoa_id" value={pessoaId} />
          <input type="hidden" name="mes" value={mes} />
          <button type="submit" disabled={excluindo} className="btn-danger">
            {excluindo ? <LoaderCircle className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            Excluir relatório
          </button>
        </form>
      )}
    </div>
  );
}

function Numero({
  id,
  rotulo,
  max,
  valor,
}: {
  id: string;
  rotulo: string;
  max: number;
  valor?: number;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="label">
        {rotulo}
      </label>
      <input
        id={id}
        name={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        step={1}
        defaultValue={valor}
        placeholder="0"
        className="input tabular-nums"
      />
    </div>
  );
}
