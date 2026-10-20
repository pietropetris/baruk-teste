"use client";

import { useState } from "react";
import { ehPioneiro, ROTULO_SERVICO, TIPOS_SERVICO, type TipoServico } from "@/lib/types";

export type RelatorioMes = {
  tipo_servico: TipoServico;
  horas: number;
  horas_abono: number;
  estudos: number;
  participou_ministerio: boolean;
};

/**
 * Células de edição de um relatório (Serviço → Horas/Participou → Estudos),
 * usadas em "Editar todos" (chave = mês) e em "Editar relatórios do mês"
 * (chave = pessoa). Os campos pertencem ao formulário pelo atributo form e se
 * chamam tipo_<chave>, horas_<chave>, abono_<chave>, participou_<chave> e
 * estudos_<chave> (lidos por lerRelatorio, em ./actions).
 */
export function CamposRelatorio({
  formId,
  chave,
  rotulo,
  relatorio: r,
}: {
  formId: string;
  chave: string;
  /** Para leitores de tela: "em Setembro de 2026", "de João Silva". */
  rotulo: string;
  relatorio?: RelatorioMes;
}) {
  const [tipo, setTipo] = useState<TipoServico | "">(r?.tipo_servico ?? "");
  // Abono (LDC) escondido atrás do "+ LDC"; já aberto se o mês tem abono.
  const [comAbono, setComAbono] = useState(Boolean(r?.horas_abono));
  const campo = "input px-2.5 py-1.5 tabular-nums";

  return (
    <>
      <td className="px-2 py-2">
        <select
          form={formId}
          name={`tipo_${chave}`}
          value={tipo}
          onChange={(e) => setTipo(e.target.value as TipoServico | "")}
          aria-label={`Serviço ${rotulo}`}
          className="input min-w-36 px-2.5 py-1.5"
        >
          {/* Relatórios não são excluídos: "sem relatório" só para quem não tem. */}
          {!r && <option value="">Sem relatório</option>}
          {TIPOS_SERVICO.map((t) => (
            <option key={t} value={t}>
              {ROTULO_SERVICO[t]}
            </option>
          ))}
        </select>
      </td>
      <td className="px-2 py-2">
        {tipo === "" ? (
          <span className="text-slate-300">—</span>
        ) : ehPioneiro(tipo) ? (
          <span className="flex items-center gap-2">
            <input
              form={formId}
              name={`horas_${chave}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={744}
              step={1}
              defaultValue={r?.horas || undefined}
              placeholder="Horas"
              aria-label={`Horas ${rotulo}`}
              className={`${campo} w-20`}
            />
            {tipo !== "pioneiro_regular" ? null : comAbono ? (
              <input
                form={formId}
                name={`abono_${chave}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={744}
                step={1}
                defaultValue={r?.horas_abono || undefined}
                placeholder="LDC"
                title="Abono de horas (LDC)"
                aria-label={`Abono de horas (LDC) ${rotulo}`}
                autoFocus={!r?.horas_abono}
                className={`${campo} w-20 border-primaria-200 bg-primaria-50/40`}
              />
            ) : (
              <button
                type="button"
                onClick={() => setComAbono(true)}
                // Fora da sequência do Tab: o fluxo segue Horas → Estudos.
                tabIndex={-1}
                title="Registrar abono de horas (LDC)"
                className="rounded-full px-2 py-1 text-xs font-medium whitespace-nowrap text-primaria-600 transition hover:bg-primaria-50"
              >
                + LDC
              </button>
            )}
          </span>
        ) : (
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm select-none">
            <input
              form={formId}
              name={`participou_${chave}`}
              type="checkbox"
              defaultChecked={r?.participou_ministerio}
              className="size-4 accent-emerald-600"
            />
            Participou
          </label>
        )}
      </td>
      <td className="px-4 py-2 text-right sm:px-5">
        <input
          form={formId}
          name={`estudos_${chave}`}
          type="number"
          inputMode="numeric"
          min={0}
          max={999}
          step={1}
          defaultValue={r?.estudos || undefined}
          placeholder="0"
          disabled={tipo === ""}
          aria-label={`Estudos ${rotulo}`}
          className={`${campo} ml-auto w-20 text-right`}
        />
      </td>
    </>
  );
}
