"use client";

import { useActionState } from "react";
import { CircleAlert, CircleCheck, CircleX, LoaderCircle } from "lucide-react";
import { responderExclusao, type InstalacaoState } from "./actions";

const inicial: InstalacaoState = { status: "idle" };

/** Resposta do administrador a um pedido de exclusão pendente. */
export function ResponderPedido({ id }: { id: number }) {
  const [state, formAction, pending] = useActionState(responderExclusao, inicial);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="solicitacao" value={id} />
      <textarea
        key={`resposta-${state.mensagem ?? ""}`}
        name="resposta"
        rows={2}
        maxLength={1000}
        defaultValue={state.valores?.resposta}
        placeholder="Resposta para a pessoa (obrigatória ao recusar)"
        aria-label="Resposta para a pessoa"
        className="input"
      />
      {state.status === "erro" && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {state.mensagem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="situacao" value="concluida" disabled={pending} className="btn-primary">
          {pending ? <LoaderCircle className="size-4 animate-spin" /> : <CircleCheck className="size-4" />}
          Marcar como concluído
        </button>
        <button type="submit" name="situacao" value="recusada" disabled={pending} className="btn-secondary">
          <CircleX className="size-4" />
          Recusar
        </button>
      </div>
    </form>
  );
}
