import type { Metadata } from "next";
import { Feather } from "lucide-react";
import { CONGREGACAO } from "@/lib/congregacao";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm">
            <Feather className="size-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Baruk</h1>
          <p className="mt-1 text-sm text-slate-500">
            Congregação {CONGREGACAO.nome} · Entre com seu e-mail e senha
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
