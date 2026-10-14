import { CircleDashed } from "lucide-react";

/**
 * Relatório ainda não enviado. Enquanto o mês está em andamento é só
 * "Em aberto" (cinza); depois que o mês termina passa a "Pendente" (âmbar).
 */
export function StatusPendente({
  emAberto,
  compacto,
}: {
  emAberto: boolean;
  /** Em telas pequenas mostra só o ícone (tabelas). */
  compacto?: boolean;
}) {
  const rotulo = emAberto ? "Em aberto" : "Pendente";
  const cores = emAberto
    ? "bg-slate-100 text-slate-600 ring-slate-400/20"
    : "bg-amber-50 text-amber-700 ring-amber-600/20";

  return (
    <span
      title={rotulo}
      className={`inline-flex items-center rounded-full font-medium whitespace-nowrap ring-1 ${cores} ${
        compacto ? "gap-1 px-2 py-0.5 text-xs" : "gap-1.5 px-3 py-1 text-xs"
      }`}
    >
      <CircleDashed className="size-3.5" />
      <span className={compacto ? "hidden sm:inline" : undefined}>{rotulo}</span>
    </span>
  );
}
