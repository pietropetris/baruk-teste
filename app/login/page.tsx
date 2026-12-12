import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { LogoPena } from "@/app/logo-pena";
import { LinkSupabase } from "./link-supabase";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-primaria-600 text-dourado shadow-sm">
            <LogoPena className="size-8" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Baruk</h1>
          <p className="mt-1 text-sm text-slate-500">
            Entre com seu e-mail e senha
          </p>
        </div>

        <LinkSupabase />
        <Suspense>
          <AvisoLink searchParams={searchParams} />
        </Suspense>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <LoginForm />
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          <Link href="/privacidade" className="hover:text-slate-800 hover:underline">
            Como o Baruk usa seus dados
          </Link>
          {" · "}
          <Link href="/termos" className="hover:text-slate-800 hover:underline">
            Termos de uso
          </Link>
        </p>
      </div>
    </main>
  );
}

/** Aviso para quem chegou por um link de e-mail vencido ou já usado. */
async function AvisoLink({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { erro } = await searchParams;
  if (erro !== "link") return null;

  return (
    <p
      role="alert"
      className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      Este link expirou ou já foi usado. Use &ldquo;Esqueci minha senha&rdquo; ou peça um novo convite ao secretário.
    </p>
  );
}
