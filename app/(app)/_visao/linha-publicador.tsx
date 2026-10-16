"use client";

import { useId, useState } from "react";
import { MessageSquareText } from "lucide-react";

/**
 * Linha da tabela de um grupo. Quando há observações, mostra um ícone ao lado
 * do nome que abre/fecha uma linha extra com o texto completo.
 */
export function LinhaPublicador({
  nome,
  observacoes,
  colunas,
  children,
}: {
  nome: React.ReactNode;
  observacoes?: string | null;
  /** Total de colunas da tabela (para a linha da observação ocupar tudo). */
  colunas: number;
  /** As demais células (<td>) da linha. */
  children: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const id = useId();

  return (
    <>
      <tr className={`hover:bg-slate-50/60 ${aberto ? "bg-slate-50/60" : ""}`}>
        <td className="px-4 py-3 font-medium sm:px-5">
          <span className="flex items-center gap-2">
            {nome}
            {observacoes && (
              <button
                type="button"
                onClick={() => setAberto((a) => !a)}
                aria-expanded={aberto}
                aria-controls={id}
                title={aberto ? "Ocultar observações" : "Ver observações"}
                className={`-m-1 flex size-7 items-center justify-center rounded-md transition ${
                  aberto
                    ? "bg-primaria-100 text-primaria-700"
                    : "text-primaria-500 hover:bg-primaria-50 hover:text-primaria-700"
                }`}
              >
                <MessageSquareText className="size-4" />
                <span className="sr-only">Observações</span>
              </button>
            )}
          </span>
        </td>
        {children}
      </tr>
      {observacoes && aberto && (
        <tr id={id} className="bg-slate-50/60">
          <td colSpan={colunas} className="px-4 pb-3 sm:px-5">
            <p className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm whitespace-pre-line text-slate-700">
              {observacoes}
            </p>
          </td>
        </tr>
      )}
    </>
  );
}
