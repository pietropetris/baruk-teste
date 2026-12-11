"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CircleAlert, LoaderCircle, Lock, Mail } from "lucide-react";
import { entrar, type LoginState } from "@/app/auth/actions";

const initialState: LoginState = {};

export function LoginForm() {
  const [state, formAction, pending] = useActionState(entrar, initialState);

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

      <div className="space-y-1.5">
        <label htmlFor="senha" className="text-sm font-medium text-slate-700">
          Senha
        </label>
        <div className="relative">
          <Lock className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input
            id="senha"
            name="senha"
            type="password"
            autoComplete="current-password"
            required
            placeholder="••••••••"
            className="input pl-9"
          />
        </div>
      </div>

      <p className="-mt-2 text-right text-sm">
        <Link href="/esqueci-senha" className="font-medium text-primaria-700 hover:underline">
          Esqueci minha senha
        </Link>
      </p>

      <button type="submit" disabled={pending} className="btn-primary w-full">
        {pending && <LoaderCircle className="size-4 animate-spin" />}
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
