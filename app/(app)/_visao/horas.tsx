import { abonoContado, detalheAbono, horasContadas } from "@/lib/abono";

/**
 * Horas de um relatório de pioneiro: "55 hrs (15 LDC)". Mostra as horas que
 * contam (campo + abono até o limite) e, entre parênteses, quanto delas é
 * abono. O detalhamento completo fica na dica ao passar o mouse.
 */
export function Horas({ horas, abono = 0 }: { horas: number; abono?: number }) {
  const ldc = abonoContado(horas, abono);

  return (
    <span title={detalheAbono(horas, abono)} className="whitespace-nowrap tabular-nums">
      <span className="font-semibold text-slate-900">{horasContadas(horas, abono)}</span>{" "}
      <span className="text-slate-500">hrs</span>
      {abono > 0 && (
        <span className="text-xs font-medium text-primaria-600"> ({ldc} LDC)</span>
      )}
    </span>
  );
}
