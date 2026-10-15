"use client";

import { useActionState, useState } from "react";
import { CircleAlert, LoaderCircle, Pencil, Save, X } from "lucide-react";
import { ehPioneiro, type TipoServico } from "@/lib/types";
import { CampoAbono } from "../_visao/campo-abono";
import { salvarObservacaoSecretario, salvarRelatorio, type EdicaoState } from "./actions";

const inicial: EdicaoState = { status: "idle" };

type RelatorioMes = {
  tipo_servico: TipoServico;
  horas: number;
  horas_abono: number;
  estudos: number;
  participou_ministerio: boolean;
};

/**
 * Linha de um mês no registro, editável pelo secretário: o lápis abre, logo
 * abaixo, o editor do relatório e da observação do secretário.
 */
export function MesEditavel({
  colunas,
  celulas,
  extras,
  pessoaId,
  mes,
  rotuloMes,
  pioneiroRegular,
  relatorio,
  observacaoSecretario,
  abertoInicial = false,
  esmaecida = false,
}: {
  colunas: number;
  /** As células (<td>) do mês, exceto a do botão de editar. */
  celulas: React.ReactNode;
  /** Linhas exibidas abaixo do mês (observações). */
  extras?: React.ReactNode;
  pessoaId: string;
  mes: string;
  rotuloMes: string;
  /** Pessoa é pioneira regular hoje (o banco grava novos relatórios como PR). */
  pioneiroRegular: boolean;
  relatorio?: RelatorioMes;
  observacaoSecretario?: string | null;
  abertoInicial?: boolean;
  esmaecida?: boolean;
}) {
  const [aberto, setAberto] = useState(abertoInicial);

  return (
    <>
      <tr className={`${esmaecida ? "text-slate-400" : ""} ${aberto ? "bg-indigo-50/40" : ""}`}>
        {celulas}
        <td className="w-12 pr-3 text-right">
          <button
            type="button"
            onClick={() => setAberto((a) => !a)}
            aria-expanded={aberto}
            aria-label={`${aberto ? "Fechar edição de" : "Editar"} ${rotuloMes}`}
            title={aberto ? "Fechar" : "Editar mês"}
            className={`inline-flex size-8 items-center justify-center rounded-lg transition ${
              aberto
                ? "bg-indigo-100 text-indigo-700"
                : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            }`}
          >
            {aberto ? <X className="size-4" /> : <Pencil className="size-4" />}
          </button>
        </td>
      </tr>
      {extras}
      {aberto && (
        <tr className="bg-indigo-50/40">
          <td colSpan={colunas} className="px-4 pt-1 pb-5 sm:px-5">
            <div className="grid gap-4 lg:grid-cols-2">
              <EditorRelatorio
                pessoaId={pessoaId}
                mes={mes}
                pioneiroRegular={pioneiroRegular}
                relatorio={relatorio}
                onConcluir={() => setAberto(false)}
              />
              <EditorObservacao
                pessoaId={pessoaId}
                mes={mes}
                texto={observacaoSecretario}
                onConcluir={() => setAberto(false)}
              />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function EditorRelatorio({
  pessoaId,
  mes,
  pioneiroRegular,
  relatorio,
  onConcluir,
}: {
  pessoaId: string;
  mes: string;
  pioneiroRegular: boolean;
  relatorio?: RelatorioMes;
  onConcluir: () => void;
}) {
  // Relatórios não são excluídos: o registro permanece (no máximo, o mês fica
  // como publicador que não participou).
  const [salvo, salvar, salvando] = useActionState(
    async (prev: EdicaoState, formData: FormData) => {
      const r = await salvarRelatorio(prev, formData);
      if (r.status === "sucesso") onConcluir();
      return r;
    },
    inicial,
  );
  const [tipo, setTipo] = useState<TipoServico>(
    relatorio?.tipo_servico ?? (pioneiroRegular ? "pioneiro_regular" : "publicador"),
  );
  const permitePR = pioneiroRegular || relatorio?.tipo_servico === "pioneiro_regular";

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">
        {relatorio ? "Editar relatório" : "Lançar relatório"}
      </h3>
      <form action={salvar} className="space-y-4">
        <input type="hidden" name="pessoa_id" value={pessoaId} />
        <input type="hidden" name="mes" value={mes} />

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor={`tipo-${mes}`} className="label">
              Serviço no mês
            </label>
            <select
              id={`tipo-${mes}`}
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

          {ehPioneiro(tipo) ? (
            <Numero id={`horas-${mes}`} nome="horas" rotulo="Horas" max={744} valor={relatorio?.horas} />
          ) : (
            <label className="flex cursor-pointer items-center gap-3 self-end rounded-lg border border-slate-200 px-3 py-2.5 text-sm transition select-none hover:bg-slate-50 has-checked:border-emerald-300 has-checked:bg-emerald-50/60">
              <input
                type="checkbox"
                name="participou"
                defaultChecked={relatorio?.participou_ministerio}
                className="size-4 accent-emerald-600"
              />
              <span className="font-medium text-slate-900">Participou</span>
            </label>
          )}
          <Numero
            id={`estudos-${mes}`}
            nome="estudos"
            rotulo="Estudos bíblicos"
            max={999}
            valor={relatorio?.estudos}
          />
        </div>

        {tipo === "pioneiro_regular" && (
          <CampoAbono id={`abono-${mes}`} valorInicial={relatorio?.horas_abono} />
        )}

        <Aviso estado={salvo} />

        <div>
          <button type="submit" disabled={salvando} className="btn-primary">
            {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
            {relatorio ? "Salvar edição" : "Lançar"}
          </button>
        </div>
      </form>
    </section>
  );
}

function EditorObservacao({
  pessoaId,
  mes,
  texto,
  onConcluir,
}: {
  pessoaId: string;
  mes: string;
  texto?: string | null;
  onConcluir: () => void;
}) {
  const [estado, salvar, salvando] = useActionState(
    async (prev: EdicaoState, formData: FormData) => {
      const r = await salvarObservacaoSecretario(prev, formData);
      if (r.status === "sucesso") onConcluir();
      return r;
    },
    inicial,
  );

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">Observação do secretário</h3>
        <p className="text-xs text-slate-500">
          Visível para a comissão de serviço e o superintendente do grupo, não para o
          publicador.
        </p>
      </div>
      <form action={salvar} className="flex flex-1 flex-col gap-4">
        <input type="hidden" name="pessoa_id" value={pessoaId} />
        <input type="hidden" name="mes" value={mes} />
        <textarea
          name="texto"
          rows={4}
          maxLength={1000}
          defaultValue={texto ?? ""}
          aria-label="Observação do secretário"
          placeholder="Ex.: relatório entregue em papel."
          className="input flex-1 resize-none"
        />
        <Aviso estado={estado} />
        <div>
          <button type="submit" disabled={salvando} className="btn-secondary">
            {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
            Salvar observação
          </button>
        </div>
      </form>
    </section>
  );
}

function Numero({
  id,
  nome,
  rotulo,
  max,
  valor,
}: {
  id: string;
  nome: string;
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
        name={nome}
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

function Aviso({ estado }: { estado: EdicaoState }) {
  if (estado.status !== "erro") return null;
  return (
    <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      {estado.mensagem}
    </p>
  );
}
