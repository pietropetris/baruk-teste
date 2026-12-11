"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, LoaderCircle, Mail } from "lucide-react";
import { esqueciSenha, type EsqueciState } from "@/app/auth/actions";

const inicial: EsqueciState = {};

export function EsqueciForm() {
  const [state, formAction, pending] = useActionState(esqueciSenha, inicial);

  if (state.enviado) {
    return (
      <div className="space-y-5">
        <p role="status" className="flex items-start gap-2 text-sm text-emerald-700">
          <CircleCheck className="mt-0.5 size-4 shrink-0" />
          Se houver uma conta com esse e-mail, enviamos o link para criar uma nova senha. Confira também o spam.
        </p>
        <Link href="/login" className="btn-secondary w-full">
          Voltar para o login
        </Link>
      </div>
    );
  }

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
        <label htmlFor="email" className="text-sm font-medium text-slate-700">
          E-mail
        </label>
        <div className="relative">
          <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={state.email}
            placeholder="voce@exemplo.com"
            className="input pl-9"
          />
        </div>
      </div>

      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending && <LoaderCircle className="size-4 animate-spin" />}
        {pending ? "Enviando…" : "Enviar link"}
      </button>
      <p className="text-center text-sm">
        <Link href="/login" className="font-medium text-primaria-700 hover:underline">
          Voltar para o login
        </Link>
      </p>
    </form>
  );
}
