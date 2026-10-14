import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, CircleCheck, Pencil } from "lucide-react";
import { exigirSecretario } from "@/lib/permissoes";
import {
  deslocarMes,
  formatarDataHora,
  mesAtual,
  mesEmAndamento,
  mesValido,
  paraData,
  rotuloMesTitulo,
  ultimoMesFechado,
} from "@/lib/mes";
import type { Relatorio } from "@/lib/types";
import { StatusPendente } from "../../../_visao/status-pendente";
import { LancamentoForm } from "../lancamento-form";

export const metadata: Metadata = { title: "Lançar relatório" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function LancamentoPage({
  params,
  searchParams,
}: PageProps<"/secretario/relatorio/[pessoa]">) {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
        {Promise.all([params, searchParams]).then(([{ pessoa }, { mes }]) => (
          <Lancamento pessoaId={pessoa} mesParam={mes} />
        ))}
      </Suspense>
    </div>
  );
}

type RelatorioLancamento = Pick<
  Relatorio,
  "tipo_servico" | "horas" | "estudos" | "participou_ministerio" | "observacoes" | "enviado_em"
>;

async function Lancamento({
  pessoaId,
  mesParam,
}: {
  pessoaId: string;
  mesParam: string | string[] | undefined;
}) {
  if (!UUID.test(pessoaId)) notFound();
  const { supabase, pessoa: secretario } = await exigirSecretario();

  const hoje = mesAtual();
  const mes = mesValido(mesParam) && mesParam <= hoje ? mesParam : ultimoMesFechado();

  const [pessoaRes, relatorioRes] = await Promise.all([
    supabase
      .from("pessoas")
      .select("id, nome, pioneiro_regular")
      .eq("id", pessoaId)
      .eq("congregacao_id", secretario.congregacao_id)
      .maybeSingle<{ id: string; nome: string; pioneiro_regular: boolean }>(),
    supabase
      .from("relatorios")
      .select("tipo_servico, horas, estudos, participou_ministerio, observacoes, enviado_em")
      .eq("publicador_id", pessoaId)
      .eq("mes", paraData(mes))
      .maybeSingle<RelatorioLancamento>(),
  ]);

  const erro = pessoaRes.error ?? relatorioRes.error;
  if (erro) throw new Error(`Erro ao carregar relatório: ${erro.message}`);
  const pessoa = pessoaRes.data;
  if (!pessoa) notFound();
  const relatorio = relatorioRes.data ?? undefined;

  const anterior = deslocarMes(mes, -1);
  const proximo = deslocarMes(mes, 1);
  const botao =
    "flex size-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900";

  return (
    <>
      <Link
        href={`/secretario?mes=${mes}`}
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ChevronLeft className="size-4" />
        Relatórios de {rotuloMesTitulo(mes).toLowerCase()}
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-sm text-slate-500">
            <Pencil className="size-3.5" />
            {relatorio ? "Corrigir relatório" : "Lançar relatório"}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{pessoa.nome}</h1>
        </div>
        <div className="card flex items-center gap-1 p-1">
          <Link
            href={`/secretario/relatorio/${pessoa.id}?mes=${anterior}`}
            className={botao}
            aria-label="Mês anterior"
          >
            <ChevronLeft className="size-4" />
          </Link>
          <span className="min-w-36 px-2 text-center text-sm font-medium">
            {rotuloMesTitulo(mes)}
          </span>
          {proximo <= hoje ? (
            <Link
              href={`/secretario/relatorio/${pessoa.id}?mes=${proximo}`}
              className={botao}
              aria-label="Próximo mês"
            >
              <ChevronRight className="size-4" />
            </Link>
          ) : (
            <span className={`${botao} pointer-events-none opacity-30`} aria-hidden>
              <ChevronRight className="size-4" />
            </span>
          )}
        </div>
      </div>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-3 sm:px-6">
          <span className="text-sm font-medium">{rotuloMesTitulo(mes)}</span>
          {relatorio ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20">
              <CircleCheck className="size-3.5" />
              Enviado em {formatarDataHora(relatorio.enviado_em)}
            </span>
          ) : (
            <StatusPendente emAberto={mesEmAndamento(mes)} />
          )}
        </div>
        <div className="p-5 sm:p-6">
          <LancamentoForm
            key={mes}
            pessoaId={pessoa.id}
            mes={mes}
            pioneiroRegular={pessoa.pioneiro_regular}
            relatorio={relatorio}
          />
        </div>
      </section>
    </>
  );
}
