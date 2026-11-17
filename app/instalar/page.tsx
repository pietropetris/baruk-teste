import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LogoPena } from "@/app/logo-pena";
import { instalacaoVazia } from "@/lib/instalacao";
import { FormularioInstalar } from "./formulario";

export const metadata: Metadata = { title: "Instalar" };

export default function InstalarPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-primaria-600 text-dourado shadow-sm">
            <LogoPena className="size-8" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Instalar o Baruk</h1>
          <p className="mt-1 text-sm text-slate-500">Crie o administrador desta instalação</p>
        </div>
        <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
          <Conteudo />
        </Suspense>
      </div>
    </main>
  );
}

// Só existe numa instalação sem administrador; depois disso, a rota some.
async function Conteudo() {
  if (!(await instalacaoVazia())) notFound();

  if (!process.env.INSTALACAO_SEGREDO) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
        Defina a variável <code>INSTALACAO_SEGREDO</code> (uma senha longa qualquer) no ambiente do servidor e
        publique de novo. Ela impede que outra pessoa configure esta instalação antes de você.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <FormularioInstalar />
    </div>
  );
}
