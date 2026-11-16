import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { sair } from "@/app/auth/actions";
import { LogoPena } from "@/app/logo-pena";
import { createClient } from "@/lib/supabase/server";
import { Cadastro } from "./cadastro";
import { FormCodigo } from "./form-codigo";

export const metadata: Metadata = { title: "Verificação em duas etapas" };

// Segundo fator (migrações 045 e 046): passkey ou app autenticador; obrigatório para anciãos e
// comissão de serviço quando o coordenador exige, opcional para qualquer pessoa. Fica fora de (app) para abrir mesmo
// quando o resto do app está bloqueado até a pessoa confirmar o código.
export default function DoisFatoresPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-primaria-600 text-dourado shadow-sm">
            <LogoPena className="size-8" />
          </div>
          <h1 className="flex items-center justify-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
            <ShieldCheck className="size-6 text-primaria-600" />
            Verificação em duas etapas
          </h1>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <Suspense fallback={<div className="skeleton h-48 rounded-xl" />}>
            <Conteudo />
          </Suspense>
        </div>
        <form action={sair} className="mt-6 text-center">
          <button type="submit" className="text-xs text-slate-500 hover:text-slate-800 hover:underline">
            Sair
          </button>
        </form>
      </div>
    </main>
  );
}

async function Conteudo() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims) redirect("/login");
  // Já confirmado nesta sessão: nada a fazer aqui.
  if ((claims.claims as { aal?: string }).aal === "aal2") redirect("/");

  const { data: fatores } = await supabase.auth.mfa.listFactors();
  const app = (fatores?.totp ?? []).length > 0;
  const passkey = fatores?.webauthn?.[0]?.id ?? null;
  return app || passkey ? <FormCodigo fatorPasskey={passkey} temApp={app} /> : <Cadastro />;
}
