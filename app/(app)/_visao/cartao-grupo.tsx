"use client";

import { useActionState, useId, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, PencilLine, Save } from "lucide-react";
import { salvarMesEmMassa, type EdicaoState } from "../_registros/actions";
import { CamposRelatorio, type RelatorioMes } from "../_registros/campos-relatorio";
import { MenuAcoes } from "./menu-acoes";

const inicial: EdicaoState = { status: "idle" };

export type PessoaEdicao = {
  id: string;
  nome: string;
  relatorio?: RelatorioMes;
};

/**
 * Cartão de um grupo na Visão Congregacional do secretário: menu ⋮ com
 * "Editar relatórios do mês", que troca a tabela por campos de todas as
 * pessoas do grupo (Tab avança Serviço → Horas/Participou → Estudos →
 * próxima pessoa) e grava tudo de uma vez.
 */
export function CartaoGrupoEditavel({
  nome,
  resumo,
  mes,
  rotuloMes,
  pessoas,
  children,
}: {
  nome: string;
  /** "5 de 6 enviaram". */
  resumo: string;
  mes: string;
  rotuloMes: string;
  pessoas: PessoaEdicao[];
  /** A tabela do grupo (fora da edição). */
  children: React.ReactNode;
}) {
  const [editando, setEditando] = useState(false);
  const [estado, salvar, salvando] = useActionState(async (prev: EdicaoState, formData: FormData) => {
    const r = await salvarMesEmMassa(prev, formData);
    if (r.status === "sucesso") setEditando(false);
    return r;
  }, inicial);
  const formId = useId();

  return (
    <section className={`card overflow-hidden ${editando ? "ring-2 ring-primaria-200" : ""}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5 pb-4">
        <h2 className="text-xl font-bold">{nome}</h2>
        <span className="flex items-center gap-2">
          <span className="text-sm text-slate-500">{resumo}</span>
          {!editando && pessoas.length > 0 && (
            <span className="-my-1 inline-flex">
              <MenuAcoes
                rotulo={`Ações de ${nome}`}
                itens={[
                  {
                    rotulo: "Editar relatórios do mês",
                    icone: PencilLine,
                    onSelect: () => setEditando(true),
                  },
                ]}
              />
            </span>
          )}
        </span>
      </header>

      {editando ? (
        <>
          <div className="flex items-center gap-2 border-b border-primaria-100 bg-primaria-50 px-4 py-2.5 text-sm text-primaria-800 sm:px-5">
            <PencilLine className="size-4 shrink-0" />
            Editando os relatórios de {rotuloMes}. Use Tab para avançar entre os campos.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                  <th className="px-4 py-2.5 sm:px-5">Publicador</th>
                  <th className="px-2 py-2.5">Serviço</th>
                  <th className="px-2 py-2.5">Relatório</th>
                  <th className="px-4 py-2.5 text-right sm:px-5">Estudos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pessoas.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2 font-medium sm:px-5">{p.nome}</td>
                    <CamposRelatorio formId={formId} chave={p.id} rotulo={`de ${p.nome}`} relatorio={p.relatorio} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form
            id={formId}
            action={salvar}
            className="flex flex-wrap items-center gap-3 border-t border-slate-200 bg-slate-50/60 px-4 py-3 sm:px-5"
          >
            <input type="hidden" name="mes" value={mes} />
            {pessoas.map((p) => (
              <span key={p.id} hidden>
                <input type="hidden" name="pessoas" value={p.id} />
                <input type="hidden" name={`nome_${p.id}`} value={p.nome} />
              </span>
            ))}
            <button type="submit" disabled={salvando} className="btn-primary">
              {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
              {salvando ? "Salvando…" : "Salvar tudo"}
            </button>
            <button type="button" disabled={salvando} onClick={() => setEditando(false)} className="btn-secondary">
              Cancelar
            </button>
            {estado.status === "erro" && (
              <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
                <CircleAlert className="size-4 shrink-0" />
                {estado.mensagem}
              </p>
            )}
          </form>
        </>
      ) : (
        <>
          {children}
          {estado.status === "sucesso" && (
            <p
              role="status"
              className="flex items-center gap-1.5 border-t border-slate-200 px-4 py-2.5 text-sm text-emerald-700 sm:px-5"
            >
              <CircleCheck className="size-4 shrink-0" />
              {estado.mensagem}
            </p>
          )}
        </>
      )}
    </section>
  );
}
