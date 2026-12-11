import { Suspense } from "react";
import type { Metadata } from "next";
import { ChevronDown, KeyRound, MailCheck } from "lucide-react";
import { estadosDosAcessos } from "@/lib/acesso";
import { exigirCoordenador } from "@/lib/permissoes";
import { ROTULO_DESIGNACAO, type EstadoAcesso, type Pessoa } from "@/lib/types";
import { AcessoApp } from "../../secretario/pessoas/acesso-app";

export const metadata: Metadata = { title: "Acessos ao app" };

export default function AcessosPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Acessos />
    </Suspense>
  );
}

type PessoaAcesso = Pick<Pessoa, "id" | "nome" | "designacao" | "funcoes"> & {
  usuario_id: string | null;
};

async function Acessos() {
  const { supabase, pessoa: coordenador } = await exigirCoordenador();

  const { data, error } = await supabase
    .from("pessoas")
    .select("id, nome, designacao, funcoes, usuario_id")
    .eq("congregacao_id", coordenador.congregacao_id)
    .eq("ativo", true)
    .order("nome")
    .overrideTypes<PessoaAcesso[], { merge: false }>();
  if (error) throw new Error(`Erro ao carregar pessoas: ${error.message}`);

  const pessoas = data ?? [];
  // Lido pela API de administração, depois de exigirCoordenador().
  const estados = await estadosDosAcessos(pessoas.flatMap((p) => (p.usuario_id ? [p.usuario_id] : [])));
  const estadoDe = (p: PessoaAcesso): EstadoAcesso =>
    p.usuario_id
      ? (estados.get(p.usuario_id) ?? {
          tipo: "ativo",
          email: "(e-mail indisponível)",
          ultimoAcesso: null,
        })
      : { tipo: "sem-acesso" };
  const comAcesso = pessoas.filter((p) => p.usuario_id).length;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Acessos ao app</h1>
        <p className="mt-1 text-sm text-slate-500">
          {comAcesso} de {pessoas.length} com acesso. Toque numa pessoa para convidar ou ver o acesso.
        </p>
      </div>

      {pessoas.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">Nenhuma pessoa cadastrada ainda.</div>
      ) : (
        <ul className="card divide-y divide-slate-200 overflow-hidden">
          {pessoas.map((p) => {
            const estado = estadoDe(p);
            return (
              <li key={p.id}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition hover:bg-slate-50 sm:px-5 [&::-webkit-details-marker]:hidden">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-slate-900">{p.nome}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{ROTULO_DESIGNACAO[p.designacao]}</p>
                    </div>
                    <Situacao estado={estado} />
                    <ChevronDown className="size-4 shrink-0 text-slate-300 transition group-open:rotate-180" />
                  </summary>
                  <div className="border-t border-slate-200 bg-slate-50/40">
                    <AcessoApp
                      pessoaId={p.id}
                      nome={p.nome}
                      estado={estado}
                      bloqueioRemocao={
                        p.id === coordenador.id
                          ? "Este é o seu acesso."
                          : p.funcoes.length > 0
                            ? "O acesso de quem tem funções administrativas não pode ser removido."
                            : undefined
                      }
                    />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Situacao({ estado }: { estado: EstadoAcesso }) {
  if (estado.tipo === "convite-pendente") {
    return (
      <span
        className="flex items-center gap-1 text-xs text-amber-700"
        title="Convite enviado, aguardando o primeiro acesso"
      >
        <MailCheck className="size-3.5" />
        <span className="hidden sm:inline">Convite pendente</span>
      </span>
    );
  }
  const tem = estado.tipo === "ativo";
  return (
    <span
      title={tem ? "Tem acesso ao app" : "Sem acesso ao app"}
      className={`flex items-center gap-1 text-xs ${tem ? "text-emerald-700" : "text-slate-400"}`}
    >
      <KeyRound className="size-3.5" />
      <span className="hidden sm:inline">{tem ? "Com acesso" : "Sem acesso"}</span>
    </span>
  );
}
