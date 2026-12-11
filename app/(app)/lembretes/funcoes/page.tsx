import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CircleCheck, History } from "lucide-react";
import { TituloCartao } from "../../_administracao/titulo";
import { formatarDataHora } from "@/lib/mes";
import { LEMBRETES, definicaoLembrete, rotuloCiclo, type TipoLembrete } from "@/lib/notificacoes/funcoes";
import { exigirLembretes } from "../_acesso";
import { carregarLembretes } from "../_funcoes/dados";
import { GruposLembretes } from "../_funcoes/gerenciar";

export const metadata: Metadata = { title: "Lembretes das funções" };

// Aba Funções: lembretes de quem tem função de servo, secretário ou
// coordenador (contas e publicações), com o histórico do que foi feito.
export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Funcoes />
    </Suspense>
  );
}

type Concluido = {
  tipo: TipoLembrete;
  referencia: string;
  concluido_em: string;
};

async function Funcoes() {
  const { area, supabase, pessoa } = await exigirLembretes();
  if (!area.funcoes) redirect("/lembretes");

  const itens = (await carregarLembretes()) ?? [];
  const tipos = LEMBRETES.map((l) => l.tipo);
  const { data: concluidos, error } = await supabase
    .from("lembretes_ciclos")
    .select("tipo, referencia, concluido_em")
    .eq("pessoa_id", pessoa.id)
    .in("tipo", tipos)
    .not("concluido_em", "is", null)
    .order("concluido_em", { ascending: false })
    .limit(12)
    .overrideTypes<Concluido[], { merge: false }>();
  if (error) console.error("Erro ao carregar o histórico dos lembretes:", error);

  return (
    <>
      <GruposLembretes itens={itens} />

      <section className="card rounded-3xl p-6">
        <TituloCartao icone={History}>Histórico</TituloCartao>
        {(concluidos ?? []).length === 0 ? (
          <p className="mt-4 text-base text-slate-500">Nada marcado como feito ainda.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-200 border-t border-slate-200 text-base">
            {(concluidos ?? []).map((c) => (
              <li key={`${c.tipo}-${c.referencia}`} className="flex items-start gap-3 py-4">
                <CircleCheck className="mt-0.5 size-6 shrink-0 text-primaria-600" />
                <span>
                  <span className="text-slate-800">
                    {definicaoLembrete(c.tipo).rotulo} {rotuloCiclo({ tipo: c.tipo, referencia: c.referencia })}
                  </span>
                  <span className="block text-slate-500">{formatarDataHora(c.concluido_em)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
