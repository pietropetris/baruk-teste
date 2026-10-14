import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ClipboardPen, KeyRound } from "lucide-react";
import { exigirSecretario } from "@/lib/permissoes";
import { nomeDoGrupo } from "@/lib/grupos";
import { ultimoMesFechado } from "@/lib/mes";
import type { Grupo, Pessoa } from "@/lib/types";
import { PessoaForm } from "../pessoa-form";

export const metadata: Metadata = { title: "Editar cadastro" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditarPessoaPage({ params }: PageProps<"/secretario/pessoas/[id]">) {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        href="/secretario/pessoas"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ChevronLeft className="size-4" />
        Pessoas da Congregação
      </Link>
      <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
        {params.then(({ id }) => (
          <Edicao id={id} />
        ))}
      </Suspense>
    </div>
  );
}

type PessoaEdicao = Pick<
  Pessoa,
  "id" | "nome" | "designacao" | "grupo_id" | "pioneiro_regular" | "funcoes" | "ativo"
> & { usuario_id: string | null };

async function Edicao({ id }: { id: string }) {
  if (!UUID.test(id)) notFound();
  const { supabase, pessoa: secretario } = await exigirSecretario();

  const [pessoaRes, gruposRes] = await Promise.all([
    supabase
      .from("pessoas")
      .select("id, nome, designacao, grupo_id, pioneiro_regular, funcoes, ativo, usuario_id")
      .eq("id", id)
      .eq("congregacao_id", secretario.congregacao_id)
      .maybeSingle<PessoaEdicao>(),
    supabase
      .from("grupos")
      .select("id, nome")
      .eq("congregacao_id", secretario.congregacao_id)
      .order("nome")
      .overrideTypes<Pick<Grupo, "id" | "nome">[], { merge: false }>(),
  ]);

  if (pessoaRes.error) throw new Error(`Erro ao carregar cadastro: ${pessoaRes.error.message}`);
  const pessoa = pessoaRes.data;
  if (!pessoa) notFound();

  const grupos = gruposRes.data ?? [];

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{pessoa.nome}</h1>

      <section className="card p-5 sm:p-6">
        <PessoaForm
          pessoa={pessoa}
          grupos={grupos.map((g) => ({
            id: g.id,
            nome: nomeDoGrupo(g.nome, grupos.length, secretario.congregacao?.nome),
          }))}
        />
      </section>

      <section className="card divide-y divide-slate-100 text-sm">
        <div className="flex items-center justify-between gap-4 p-5 sm:px-6">
          <div className="flex items-center gap-3">
            <KeyRound
              className={`size-5 shrink-0 ${pessoa.usuario_id ? "text-emerald-600" : "text-slate-400"}`}
            />
            <div>
              <p className="font-medium text-slate-900">Acesso ao app</p>
              <p className="text-slate-500">
                {pessoa.usuario_id
                  ? "Esta pessoa tem login e envia o próprio relatório."
                  : "Sem login. O convite por e-mail será adicionado em breve."}
              </p>
            </div>
          </div>
        </div>
        <Link
          href={`/secretario/relatorio/${pessoa.id}?mes=${ultimoMesFechado()}`}
          className="flex items-center gap-3 p-5 transition hover:bg-slate-50 sm:px-6"
        >
          <ClipboardPen className="size-5 shrink-0 text-indigo-600" />
          <div>
            <p className="font-medium text-slate-900">Lançar ou corrigir relatório</p>
            <p className="text-slate-500">Para relatórios entregues em papel ou com correções.</p>
          </div>
        </Link>
      </section>
    </>
  );
}
