import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ClipboardPen } from "lucide-react";
import { AVISOS, COLUNAS_PREFERENCIAS, escolhasDe, type LinhaPreferencias } from "@/lib/notificacoes/avisos";
import { ehSecretario } from "@/lib/permissoes";
import { exigirLembretes } from "./_acesso";
import { ListaAvisos } from "./_relatorio/avisos";

export const metadata: Metadata = { title: "Lembretes" };

// Aba Relatório: os avisos do relatório mensal (dia 1, último aviso no dia 5
// e, para o secretário, o resumo de pendências).
export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-72 rounded-2xl" />}>
      <Relatorio />
    </Suspense>
  );
}

async function Relatorio() {
  const { supabase, pessoa } = await exigirLembretes();
  const { data, error } = await supabase
    .from("notificacoes_preferencias")
    .select(COLUNAS_PREFERENCIAS)
    .eq("pessoa_id", pessoa.id)
    .maybeSingle<LinhaPreferencias>();
  if (error) console.error("Erro ao carregar os avisos do relatório:", error);
  const escolhas = escolhasDe(data ?? null);
  const secretario = ehSecretario(pessoa);

  return (
    <>
      <section className="card overflow-hidden">
        <div className="px-5 pt-5 pb-4 sm:px-6">
          <h2 className="font-semibold">Relatório de serviço</h2>
          <p className="mt-1 text-sm text-slate-500">
            Avisamos se o relatório do mês que fechou ainda não foi enviado. Quem já enviou não recebe nada.
          </p>
        </div>
        <div className="border-t border-slate-100">
          <ListaAvisos definicoes={AVISOS.filter((a) => !a.secretario)} escolhas={escolhas} />
        </div>
        <Link
          href="/publicador"
          className="flex items-center gap-3 border-t border-slate-100 px-5 py-3.5 text-sm font-medium text-primaria-700 transition hover:bg-slate-50 sm:px-6"
        >
          <ClipboardPen className="size-4 shrink-0" />
          <span className="flex-1">Enviar meu relatório agora</span>
          <ChevronRight className="size-4 shrink-0 text-slate-300" />
        </Link>
      </section>

      {secretario && (
        <section className="card overflow-hidden">
          <div className="px-5 pt-5 pb-4 sm:px-6">
            <h2 className="font-semibold">Para o secretário</h2>
            <p className="mt-1 text-sm text-slate-500">Um resumo, sem nomes, de quem ainda falta.</p>
          </div>
          <div className="border-t border-slate-100">
            <ListaAvisos definicoes={AVISOS.filter((a) => a.secretario)} escolhas={escolhas} />
          </div>
        </section>
      )}
    </>
  );
}
