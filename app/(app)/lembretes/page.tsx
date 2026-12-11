import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ClipboardList, Send, Users } from "lucide-react";
import { AVISOS, COLUNAS_PREFERENCIAS, escolhasDe, type LinhaPreferencias } from "@/lib/notificacoes/avisos";
import { ehSecretario } from "@/lib/permissoes";
import { exigirLembretes } from "./_acesso";
import { TituloCartao } from "../_administracao/titulo";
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
      <section className="card overflow-hidden rounded-3xl">
        <div className="space-y-3 px-6 pt-6 pb-5">
          <TituloCartao icone={ClipboardList}>Relatório de serviço</TituloCartao>
          <p className="text-base text-slate-500">
            Avisamos se o relatório do mês que fechou ainda não foi enviado. Quem já enviou não recebe nada.
          </p>
        </div>
        <div className="border-t border-slate-200">
          <ListaAvisos definicoes={AVISOS.filter((a) => !a.secretario)} escolhas={escolhas} />
        </div>
        <Link
          href="/publicador"
          className="flex items-center gap-4 border-t border-slate-200 px-6 py-5 text-lg font-bold text-primaria-900 transition hover:bg-slate-50"
        >
          <Send className="size-5 shrink-0 text-slate-500" />
          <span className="flex-1">Enviar meu relatório agora</span>
          <ChevronRight className="size-5 shrink-0 text-slate-400" />
        </Link>
      </section>

      {secretario && (
        <section className="card overflow-hidden rounded-3xl">
          <div className="space-y-3 px-6 pt-6 pb-5">
            <TituloCartao icone={Users}>Para o secretário</TituloCartao>
            <p className="text-base text-slate-500">Um resumo, sem nomes, de quem ainda falta.</p>
          </div>
          <div className="border-t border-slate-200">
            <ListaAvisos definicoes={AVISOS.filter((a) => a.secretario)} escolhas={escolhas} />
          </div>
        </section>
      )}
    </>
  );
}
