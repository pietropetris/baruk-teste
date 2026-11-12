"use client";

import { useActionState } from "react";
import { BellRing, CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { lembrarPendentes, type EstadoAvulso } from "../secretario/lembrete-avulso";

// Botão do secretário: "Lembrar quem não enviou" (avulso, na hora). O envio
// respeita canais, silêncio e pausa de cada pessoa, no máximo um por dia.

export function LembreteAvulso({ mes, pendentes }: { mes: string; pendentes: number }) {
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
      <button type="submit" disabled={pending || pendentes === 0} className="btn-secondary">
        {pending ? <LoaderCircle className="size-4 animate-spin" /> : <BellRing className="size-4" />}
        Lembrar quem não enviou
        {pendentes > 0 && <span className="text-slate-500">({pendentes})</span>}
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
