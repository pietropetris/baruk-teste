import type { Metadata } from "next";
import { LogoPena } from "@/app/logo-pena";
import { EsqueciForm } from "./esqueci-form";

export const metadata: Metadata = { title: "Esqueci minha senha" };

export default function EsqueciSenhaPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-primaria-600 text-dourado shadow-sm">
            <LogoPena className="size-8" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Esqueci minha senha</h1>
          <p className="mt-1 text-sm text-slate-500">Enviaremos um link para você criar uma nova.</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <EsqueciForm />
        </div>
      </div>
    </main>
  );
}
