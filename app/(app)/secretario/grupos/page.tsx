import { Suspense } from "react";
import type { Metadata } from "next";
import { Info } from "lucide-react";
import { exigirSecretario } from "@/lib/permissoes";
import { nomeDoGrupo } from "@/lib/grupos";
import { ROTULO_DESIGNACAO, type Grupo, type Pessoa } from "@/lib/types";
import { GrupoCard, NovoGrupo, type OpcaoSuperintendente } from "./grupo-form";

export const metadata: Metadata = { title: "Grupos de Campo" };

export default function GruposPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <ListaGrupos />
    </Suspense>
  );
}

async function ListaGrupos() {
  const { supabase, pessoa } = await exigirSecretario();

  const [gruposRes, pessoasRes] = await Promise.all([
    supabase
      .from("grupos")
      .select("id, nome, superintendente_id")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<Grupo[], { merge: false }>(),
    supabase
      .from("pessoas")
      .select("id, nome, designacao, grupo_id, ativo")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<Pick<Pessoa, "id" | "nome" | "designacao" | "grupo_id" | "ativo">[], { merge: false }>(),
  ]);

  const erro = gruposRes.error ?? pessoasRes.error;
  if (erro) throw new Error(`Erro ao carregar grupos: ${erro.message}`);

  const grupos = gruposRes.data ?? [];
  const pessoas = pessoasRes.data ?? [];
  const congregacao = pessoa.congregacao?.nome;

  // Superintendentes: anciãos e servos ativos. Quem já é superintendente
  // continua na lista mesmo que o cadastro mude, para não sumir do campo.
  const nomePorId = new Map(pessoas.map((p) => [p.id, p.nome]));
  const designados = new Set(grupos.map((g) => g.superintendente_id));
  const opcoes: OpcaoSuperintendente[] = pessoas
    .filter((p) => (p.ativo && p.designacao !== "publicador") || designados.has(p.id))
    .map((p) => ({
      id: p.id,
      nome: p.nome,
      designacao: ROTULO_DESIGNACAO[p.designacao],
    }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Grupos de Campo</h1>
        <p className="mt-1 text-sm text-slate-500">
          {grupos.length} {grupos.length === 1 ? "grupo" : "grupos"}
        </p>
      </div>

      {grupos.length === 1 && congregacao && (
        <p className="flex items-start gap-3 rounded-2xl bg-slate-200/60 px-4 py-3.5 text-sm text-slate-600">
          <Info className="mt-0.5 size-5 shrink-0" />
          Com um só grupo, ele aparece nos relatórios como “Grupo {congregacao}
          ”. Ao criar um segundo grupo, os nomes cadastrados passam a ser usados.
        </p>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-5">
          {grupos.map((g) => {
            const membros = pessoas.filter((p) => p.grupo_id === g.id);
            return (
              <GrupoCard
                key={g.id}
                grupo={g}
                nomeExibido={nomeDoGrupo(g.nome, grupos.length, congregacao)}
                superintendente={nomePorId.get(g.superintendente_id ?? "") ?? null}
                ativos={membros.filter((p) => p.ativo).length}
                membros={membros.length}
                opcoes={opcoes}
              />
            );
          })}
        </div>

        <NovoGrupo opcoes={opcoes} />
      </div>
    </div>
  );
}
