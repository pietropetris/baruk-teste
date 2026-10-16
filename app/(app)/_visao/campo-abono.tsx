"use client";

import { useState } from "react";
import { HardHat, X } from "lucide-react";
import { LIMITE_MENSAL_COM_ABONO } from "@/lib/abono";

/**
 * Abono de horas (LDC) de pioneiros. Fica escondido atrás do botão
 * "Registrar abono de horas (LDC)" — já aparece aberto se o mês tem abono.
 * Fechar o campo zera o abono enviado.
 */
export function CampoAbono({
  id,
  name = "horas_abono",
  valorInicial,
  form,
}: {
  id: string;
  name?: string;
  valorInicial?: number;
  /** Atributo form, quando o campo fica fora do <form> (edição em massa). */
  form?: string;
}) {
  const [aberto, setAberto] = useState(Boolean(valorInicial && valorInicial > 0));

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primaria-600 hover:text-primaria-800 hover:underline"
      >
        <HardHat className="size-4" />
        Registrar abono de horas (LDC)
      </button>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="label flex items-center gap-1.5">
          <HardHat className="size-4 text-primaria-600" />
          Abono de horas (LDC)
        </label>
        <button
          type="button"
          onClick={() => setAberto(false)}
          title="Remover abono"
          aria-label="Remover abono"
          className="flex size-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="size-4" />
        </button>
      </div>
      <input
        id={id}
        name={name}
        form={form}
        type="number"
        inputMode="numeric"
        min={0}
        max={744}
        step={1}
        defaultValue={valorInicial || undefined}
        placeholder="0"
        autoFocus={!valorInicial}
        className="input tabular-nums"
      />
      <p className="text-xs text-slate-500">
        Conta no total do mês até completar {LIMITE_MENSAL_COM_ABONO} horas. O valor informado fica
        registrado mesmo além do limite.
      </p>
    </div>
  );
}
