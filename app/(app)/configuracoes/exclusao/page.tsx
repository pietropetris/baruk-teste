import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, Clock, CircleCheck, CircleX } from "lucide-react";
import { getPessoa } from "@/lib/pessoa";
import { formatarData } from "@/lib/mes";
import { FormularioExclusao } from "./formulario";

export const metadata: Metadata = { title: "Solicitar exclusão dos meus dados" };

export default function ExclusaoPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        href="/configuracoes"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ChevronLeft className="size-4" />
        Configurações
      </Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Solicitar exclusão dos meus dados</h1>
        <p className="mt-1 text-sm text-slate-500">
          O pedido vai para o administrador da instalação, que combina com a congregação o que será feito. Veja{" "}
          <Link href="/privacidade" className="font-medium text-primaria-600 hover:underline">
            como o Baruk usa seus dados
          </Link>
          .
        </p>
      </div>
      <Suspense fallback={<div className="skeleton h-72 rounded-2xl" />}>
        <Pedidos />
      </Suspense>
    </div>
  );
}

type Pedido = {
  id: number;
  abrangencia: "todos" | "acesso";
  mensagem: string | null;
  situacao: "pendente" | "concluida" | "recusada";
  resposta: string | null;
  criada_em: string;
  respondida_em: string | null;
};

async function Pedidos() {
  const { supabase, userId } = await getPessoa();
  const { data, error } = await supabase
    .from("solicitacoes_exclusao")
    .select("id, abrangencia, mensagem, situacao, resposta, criada_em, respondida_em")
    .eq("usuario_id", userId)
    .order("criada_em", { ascending: false })
    .overrideTypes<Pedido[], { merge: false }>();
  if (error) console.error("Erro ao carregar pedidos de exclusão:", error);

  const pedidos = data ?? [];
  const pendente = pedidos.some((p) => p.situacao === "pendente");

  return (
    <>
      {pedidos.length > 0 && (
        <section className="card divide-y divide-slate-100">
          {pedidos.map((p) => (
            <div key={p.id} className="space-y-1.5 p-5 text-sm sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-slate-900">
                  {p.abrangencia === "todos" ? "Todos os meus dados" : "Só o meu acesso ao app"}
                </p>
                <Situacao situacao={p.situacao} />
              </div>
              <p className="text-xs text-slate-500">
                Pedido em {formatarData(p.criada_em)}
                {p.respondida_em && ` · respondido em ${formatarData(p.respondida_em)}`}
              </p>
              {p.mensagem && <p className="text-slate-600">“{p.mensagem}”</p>}
              {p.resposta && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                  <span className="font-medium">Resposta:</span> {p.resposta}
                </p>
              )}
            </div>
          ))}
        </section>
      )}

      {!pendente && (
        <section className="card p-5 sm:p-6">
          <h2 className="mb-4 font-semibold">{pedidos.length > 0 ? "Novo pedido" : "Pedido"}</h2>
          <FormularioExclusao />
        </section>
      )}
    </>
  );
}

function Situacao({ situacao }: { situacao: Pedido["situacao"] }) {
  if (situacao === "pendente") {
    return (
      <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
        <Clock className="size-3.5" />
        Em análise
      </span>
    );
  }
  const concluida = situacao === "concluida";
  return (
    <span
      className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        concluida ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
      }`}
    >
      {concluida ? <CircleCheck className="size-3.5" /> : <CircleX className="size-3.5" />}
      {concluida ? "Concluído" : "Recusado"}
    </span>
  );
}
