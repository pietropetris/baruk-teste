import type { Metadata } from "next";
import { LogoPena } from "@/app/logo-pena";
import { SenhaForm } from "./senha-form";

export const metadata: Metadata = { title: "Definir senha" };

// Acessada pelo link do convite (ou de redefinição): a sessão já foi criada em
// /auth/confirmar, e o proxy manda para o login quem chegar aqui sem sessão.
export default function DefinirSenhaPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-primaria-600 text-dourado shadow-sm">
            <LogoPena className="size-8" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Bem-vindo ao Baruk</h1>
          <p className="mt-1 text-sm text-slate-500">Crie a senha que você usará para entrar.</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <SenhaForm />
        </div>
      </div>
    </main>
  );
}
