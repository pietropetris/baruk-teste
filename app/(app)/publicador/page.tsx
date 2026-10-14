import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarDays, CircleCheck, CircleDashed } from "lucide-react";
import { getPerfil } from "@/lib/perfil";
import { deslocarMes, formatarDataHora, mesAtual, paraData, rotuloMes } from "@/lib/mes";
import { ehPioneiro, type Relatorio } from "@/lib/types";
import { RelatorioForm } from "./relatorio-form";

export const metadata: Metadata = { title: "Meu relatório" };

export default function PublicadorPage() {
  return (
    <Suspense fallback={<Carregando />}>
      <PainelPublicador />
    </Suspense>
  );
}

async function PainelPublicador() {
  const { supabase, userId, perfil } = await getPerfil();
  const mes = mesAtual();

  const { data } = await supabase
    .from("relatorios")
    .select("id, publicador_id, mes, horas, estudos, participou_ministerio, observacoes, enviado_em")
    .eq("publicador_id", userId)
    .gte("mes", paraData(deslocarMes(mes, -5)))
    .order("mes", { ascending: false })
    .overrideTypes<Relatorio[], { merge: false }>();

  const relatorios = data ?? [];
  const atual = relatorios.find((r) => r.mes === paraData(mes));
  const anteriores = relatorios.filter((r) => r.mes !== paraData(mes));
  const primeiroNome = perfil?.nome.split(" ")[0];
  const pioneiro = ehPioneiro(perfil?.papel);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-slate-500">Olá{primeiroNome ? `, ${primeiroNome}` : ""} 👋</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          Meu relatório
        </h1>
      </div>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <CalendarDays className="size-5" />
            </span>
            <div>
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Mês atual
              </p>
              <p className="text-lg font-semibold capitalize">{rotuloMes(mes)}</p>
            </div>
          </div>
          {atual ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20">
              <CircleCheck className="size-3.5" />
              Enviado em {formatarDataHora(atual.enviado_em)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-600/20">
              <CircleDashed className="size-3.5" />
              Pendente
            </span>
          )}
        </div>

        <div className="p-5 sm:p-6">
          <RelatorioForm
            pioneiro={pioneiro}
            horas={atual?.horas}
            estudos={atual?.estudos}
            participou={atual?.participou_ministerio}
            observacoes={atual?.observacoes}
            jaEnviado={Boolean(atual)}
          />
        </div>
      </section>

      {anteriores.length > 0 && (
        <section className="card">
          <h2 className="border-b border-slate-100 px-5 py-4 text-sm font-semibold sm:px-6">
            Relatórios anteriores
          </h2>
          <ul className="divide-y divide-slate-100">
            {anteriores.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-4 px-5 py-3 text-sm sm:px-6"
              >
                <span className="capitalize">{rotuloMes(r.mes.slice(0, 7))}</span>
                <span className="text-slate-500 tabular-nums">
                  {r.horas > 0 ? (
                    <>
                      <strong className="font-semibold text-slate-900">{r.horas}</strong> h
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

function Carregando() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="skeleton h-4 w-24" />
        <div className="skeleton h-8 w-72 max-w-full" />
      </div>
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
