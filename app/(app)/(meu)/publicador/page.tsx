import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, CircleCheck, CircleDashed } from "lucide-react";
import { getPessoa } from "@/lib/pessoa";
import {
  deslocarMes,
  formatarDataHora,
  mesEmAndamento,
  mesesAbertos,
  paraData,
  rotuloMesTitulo,
} from "@/lib/mes";
import { servicoIntegral, SIGLA_SERVICO, type Relatorio } from "@/lib/types";
import { canaisNotificacao } from "@/lib/notificacoes/config";
import { relatorioFaladoDisponivel } from "@/lib/ia/relatorio-falado";
import { RelatorioForm } from "./relatorio-form";
import { Horas } from "../../_visao/horas";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { StatusPendente } from "../../_visao/status-pendente";

export const metadata: Metadata = { title: "Meu relatório" };

export default function PublicadorPage({ searchParams }: PageProps<"/publicador">) {
  return (
    <Suspense fallback={<Carregando />}>
      <PainelPublicador searchParams={searchParams} />
    </Suspense>
  );
}

async function PainelPublicador({
  searchParams,
}: {
  searchParams: PageProps<"/publicador">["searchParams"];
}) {
  const { supabase, userId, pessoa, erroPessoa } = await getPessoa();
  if (erroPessoa || !pessoa) {
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }

  const abertos = mesesAbertos();
  const [anterior, mesAtual] = abertos;

  const { data } = await supabase
    .from("relatorios")
    .select(
      "id, publicador_id, mes, tipo_servico, horas, horas_abono, estudos, participou_ministerio, observacoes, enviado_em",
    )
    .eq("publicador_id", pessoa.id)
    .gte("mes", paraData(deslocarMes(mesAtual, -5)))
    .order("mes", { ascending: false })
    .overrideTypes<Relatorio[], { merge: false }>();

  const relatorios = data ?? [];

  // Convite para ativar os lembretes: só se a instalação tem notificações e a
  // pessoa ainda não ativou nenhuma (aparelho ou e-mail).
  const canais = canaisNotificacao();
  let convidarLembretes = false;
  if (canais.push || canais.email) {
    const [aparelhos, preferencia] = await Promise.all([
      supabase.from("push_inscricoes").select("id", { count: "exact", head: true }).eq("pessoa_id", pessoa.id),
      supabase.from("notificacoes_preferencias").select("email").eq("pessoa_id", pessoa.id).maybeSingle<{ email: boolean }>(),
    ]);
    convidarLembretes = !aparelhos.error && (aparelhos.count ?? 0) === 0 && !preferencia.data?.email;
  }
  const doMes = (m: string) => relatorios.find((r) => r.mes === paraData(m));

  // Padrão: o último mês fechado. O atual fica disponível para quem envia
  // nos últimos dias do mês.
  const { mes: mesParam } = await searchParams;
  const mes = typeof mesParam === "string" && abertos.includes(mesParam) ? mesParam : anterior;

  const atual = doMes(mes);
  const historico = relatorios.filter((r) => !abertos.includes(r.mes.slice(0, 7)));
  const primeiroNome = pessoa.nome.split(" ")[0];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-slate-500">Olá{primeiroNome ? `, ${primeiroNome}` : ""} 👋</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          Meu relatório
        </h1>
      </div>

      <SeletorMes abertos={abertos} selecionado={mes} enviados={abertos.filter(doMes)} />

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-primaria-50 text-primaria-600">
              <CalendarDays className="size-5" />
            </span>
            <div>
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                {mes === mesAtual ? "Mês atual" : "Mês anterior"}
              </p>
              <p className="text-lg font-semibold">{rotuloMesTitulo(mes)}</p>
            </div>
          </div>
          {atual ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20">
              <CircleCheck className="size-3.5" />
              Enviado em {formatarDataHora(atual.enviado_em)}
            </span>
          ) : (
            <StatusPendente emAberto={mesEmAndamento(mes)} />
          )}
        </div>

        <div className="p-5 sm:p-6">
          <RelatorioForm
            key={mes}
            mes={mes}
            pessoaId={pessoa.id}
            servicoIntegral={servicoIntegral(pessoa)}
            auxiliar={atual?.tipo_servico === "pioneiro_auxiliar"}
            horas={atual?.horas}
            abono={atual?.horas_abono}
            estudos={atual?.estudos}
            participou={atual?.participou_ministerio}
            observacoes={atual?.observacoes}
            jaEnviado={Boolean(atual)}
            convidarLembretes={convidarLembretes}
            vozDisponivel={relatorioFaladoDisponivel()}
            abertos={abertos}
          />
        </div>
      </section>

      {historico.length > 0 && (
        <section className="card">
          <h2 className="border-b border-slate-100 px-5 py-4 text-sm font-semibold sm:px-6">
            Relatórios anteriores
          </h2>
          <ul className="divide-y divide-slate-100">
            {historico.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-4 px-5 py-3 text-sm sm:px-6"
              >
                <span className="flex items-center gap-2">
                  <span>{rotuloMesTitulo(r.mes.slice(0, 7))}</span>
                  {r.tipo_servico !== "publicador" && (
                    <span className="rounded bg-primaria-50 px-1.5 py-0.5 text-[10px] font-semibold text-primaria-700">
                      {SIGLA_SERVICO[r.tipo_servico]}
                    </span>
                  )}
                </span>
                <span className="text-slate-500 tabular-nums">
                  {r.tipo_servico !== "publicador" ? (
                    <>
                      <Horas horas={r.horas} />
                      {r.horas_abono > 0 && (
                        <span className="text-xs font-medium text-primaria-600">
                          {" "}
                          + {r.horas_abono} LDC
                        </span>
                      )}
                    </>
                  ) : r.participou_ministerio ? (
                    "Participou"
                  ) : (
                    "Não participou"
                  )}{" "}
                  · <strong className="font-semibold text-slate-900">{r.estudos}</strong> estudos
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function SeletorMes({
  abertos,
  selecionado,
  enviados,
}: {
  abertos: string[];
  selecionado: string;
  enviados: string[];
}) {
  return (
    <nav aria-label="Mês do relatório" className="card grid grid-cols-2 gap-1 p-1">
      {abertos.map((m) => {
        const ativo = m === selecionado;
        const enviado = enviados.includes(m);
        return (
          <Link
            key={m}
            href={`/publicador?mes=${m}`}
            aria-current={ativo ? "page" : undefined}
            className={`flex items-center justify-center gap-2 rounded-2xl px-3 py-2 text-sm font-medium transition ${
              ativo
                ? "bg-primaria-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            {enviado ? (
              <CircleCheck className={`size-4 ${ativo ? "" : "text-emerald-600"}`} />
            ) : (
              <CircleDashed
                className={`size-4 ${ativo ? "" : mesEmAndamento(m) ? "text-slate-400" : "text-amber-600"}`}
              />
            )}
            {rotuloMesTitulo(m)}
          </Link>
        );
      })}
    </nav>
  );
}

function Carregando() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="skeleton h-4 w-24" />
        <div className="skeleton h-8 w-72 max-w-full" />
      </div>
      <div className="skeleton h-12 rounded-2xl" />
      <div className="card space-y-5 p-6">
        <div className="skeleton h-10 w-48" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="skeleton h-32" />
          <div className="skeleton h-32" />
        </div>
        <div className="skeleton h-10 w-40" />
      </div>
    </div>
  );
}
