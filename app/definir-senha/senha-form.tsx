"use client";

import { useActionState } from "react";
import { CircleAlert, LoaderCircle, Lock } from "lucide-react";
import { definirSenha, type SenhaState } from "./actions";

const initialState: SenhaState = {};

export function SenhaForm() {
  const [state, formAction, pending] = useActionState(definirSenha, initialState);

  return (
    <form action={formAction} className="space-y-5">
      {state.erro && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          {state.erro}
        </div>
      )}

      <Campo id="senha" rotulo="Nova senha" ajuda="Pelo menos 8 caracteres." />
      <Campo id="confirmacao" rotulo="Repita a senha" />

      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending && <LoaderCircle className="size-4 animate-spin" />}
        {pending ? "Salvando…" : "Salvar senha e entrar"}
      </button>
    </form>
  );
}

function Campo({ id, rotulo, ajuda }: { id: string; rotulo: string; ajuda?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="label">
        {rotulo}
      </label>
      <div className="relative">
        <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          name={id}
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={72}
          className="input pl-9"
        />
      </div>
      {ajuda && <p className="text-xs text-slate-500">{ajuda}</p>}
    </div>
  );
}
