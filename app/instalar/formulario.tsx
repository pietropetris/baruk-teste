"use client";

import { useActionState } from "react";
import { CircleAlert, KeyRound, LoaderCircle, Lock, Mail } from "lucide-react";
import { instalar, type InstalarState } from "./actions";

const inicial: InstalarState = {};

export function FormularioInstalar() {
  const [state, formAction, pending] = useActionState(instalar, inicial);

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

      <div className="space-y-1.5">
        <label htmlFor="segredo" className="text-sm font-medium text-slate-700">
          Senha de instalação
        </label>
        <div className="relative">
          <KeyRound className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input id="segredo" name="segredo" type="password" required autoComplete="off" className="input pl-9" />
        </div>
        <p className="text-xs text-slate-500">
          A que você definiu em <code>INSTALACAO_SEGREDO</code> ao instalar.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="email" className="text-sm font-medium text-slate-700">
          Seu e-mail (administrador da instalação)
        </label>
        <div className="relative">
          <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={state.email}
            className="input pl-9"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="senha" className="text-sm font-medium text-slate-700">
          Senha (mínimo 10 caracteres)
        </label>
        <div className="relative">
          <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input id="senha" name="senha" type="password" required minLength={10} autoComplete="new-password" className="input pl-9" />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="confirmacao" className="text-sm font-medium text-slate-700">
          Repita a senha
        </label>
        <div className="relative">
          <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input id="confirmacao" name="confirmacao" type="password" required minLength={10} autoComplete="new-password" className="input pl-9" />
        </div>
      </div>

      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending && <LoaderCircle className="size-4 animate-spin" />}
        {pending ? "Instalando…" : "Concluir instalação"}
      </button>
    </form>
  );
}
