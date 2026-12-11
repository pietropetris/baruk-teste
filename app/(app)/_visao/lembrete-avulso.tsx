"use client";

import { useActionState } from "react";
import { Bell, BellRing, CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { lembrarPendentes, type EstadoAvulso } from "../secretario/lembrete-avulso";

// Botão do secretário: "Lembrar quem não enviou" (avulso, na hora). O envio
// respeita canais, silêncio e pausa de cada pessoa, no máximo um por dia.

export function LembreteAvulso({
  mes,
  pendentes,
  contorno = false,
}: {
  mes: string;
  pendentes: number;
  contorno?: boolean;
}) {
  const [estado, formAction, pending] = useActionState(
    async (anterior: EstadoAvulso, dados: FormData) => {
      if (!window.confirm("Enviar agora um lembrete a quem ainda não entregou o relatório?")) return anterior;
      return lembrarPendentes(anterior, dados);
    },
    { status: "idle" } as EstadoAvulso,
  );

  return (
    <form action={formAction} className="space-y-1.5">
      <input type="hidden" name="mes" value={mes} />
      <button
        type="submit"
        disabled={pending || pendentes === 0}
        className={
          contorno
            ? "inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-primaria-700 bg-white px-5 text-base font-bold text-primaria-900 transition hover:bg-primaria-50 disabled:cursor-not-allowed disabled:opacity-60 lg:w-auto"
            : "btn-secondary"
        }
      >
        {pending ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : contorno ? (
          <Bell className="size-4" />
        ) : (
          <BellRing className="size-4" />
        )}
        Lembrar quem não enviou
        {pendentes > 0 && <span className={contorno ? "" : "text-slate-500"}>({pendentes})</span>}
      </button>
      {estado.status !== "idle" && (
        <p
          role="status"
          className={`flex items-start gap-1.5 text-sm ${estado.status === "ok" ? "text-primaria-700" : "text-red-700"}`}
        >
          {estado.status === "ok" ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
          )}
          {estado.mensagem}
        </p>
      )}
    </form>
  );
}
