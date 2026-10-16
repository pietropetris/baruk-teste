import { Suspense } from "react";
import type { Metadata } from "next";
import { CadastroIndisponivel } from "../_visao/cadastro-indisponivel";
import { canaisNotificacao, configPush } from "@/lib/notificacoes/config";
import { COLUNAS_PREFERENCIAS, escolhasDe, type LinhaPreferencias } from "@/lib/notificacoes/avisos";
import { getPessoa } from "@/lib/pessoa";
import { GerenciarNotificacoes } from "./gerenciar";

export const metadata: Metadata = { title: "Notificações" };

export default function NotificacoesPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Notificações</h1>
        <p className="mt-1 text-sm text-slate-500">
          Lembretes do relatório mensal. Você escolhe se quer receber e onde.
        </p>
      </div>
      <Suspense fallback={<div className="skeleton h-64 rounded-2xl" />}>
        <Conteudo />
      </Suspense>
    </div>
  );
}

async function Conteudo() {
  const { supabase, userId, pessoa, erroPessoa } = await getPessoa();
  if (erroPessoa || !pessoa) return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;

  const canais = canaisNotificacao();
  if (!canais.push && !canais.email) {
    return (
      <div className="card p-6 text-sm text-slate-600">
        As notificações não estão configuradas nesta instalação do Baruk.
      </div>
    );
  }

  const [claims, preferencia] = await Promise.all([
    supabase.auth.getClaims(),
    supabase
      .from("notificacoes_preferencias")
      .select(COLUNAS_PREFERENCIAS)
      .eq("pessoa_id", pessoa.id)
      .maybeSingle<LinhaPreferencias>(),
  ]);

  return (
    <GerenciarNotificacoes
      chavePublica={configPush()?.chavePublica ?? null}
      emailDisponivel={canais.email}
      emailLogin={(claims.data?.claims.email as string | undefined) ?? null}
      emailAtivo={preferencia.data?.email ?? false}
      escolhas={escolhasDe(preferencia.data ?? null)}
      secretario={pessoa.funcoes.includes("secretario")}
    />
  );
}
