import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Sun, Users } from "lucide-react";
import {
  REUNIOES,
  resumoDoAno,
  resumoDoMes,
  type Assistencia,
  type Resumo,
} from "@/lib/assistencia";
import {
  anoDeServico,
  deslocarMes,
  mesAtual,
  mesesDoAnoDeServico,
  mesValido,
  paraData,
  rotuloAnoDeServico,
  rotuloMes,
  rotuloMesTitulo,
} from "@/lib/mes";
import { exigirSecretario } from "@/lib/permissoes";
import { CopiarBotao } from "../../_visao/copiar-botao";
import { FormAssistencia } from "./form-assistencia";

export const metadata: Metadata = { title: "Reuniões" };

export default function ReunioesPage({ searchParams }: PageProps<"/secretario/reunioes">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {searchParams.then(({ mes }) => (
        <Conteudo mesParam={mes} />
      ))}
    </Suspense>
  );
}

async function Conteudo({ mesParam }: { mesParam: string | string[] | undefined }) {
  const { supabase, pessoa } = await exigirSecretario();
  const hoje = mesAtual();
  const anoAtual = anoDeServico(hoje);
  const pedido = typeof mesParam === "string" && mesValido(mesParam) && mesParam <= hoje ? mesParam : null;
  const setembro = hoje.endsWith("-09");
  const inicio = Math.min(pedido ? anoDeServico(pedido) : anoAtual, anoAtual - 1);

  const { data, error } = await supabase
    .from("assistencias")
    .select("mes, reuniao, semana, assistencia, nota")
    .eq("congregacao_id", pessoa.congregacao_id)
    .gte("mes", paraData(`${inicio}-09`))
    .lte("mes", paraData(hoje))
    .overrideTypes<Assistencia[], { merge: false }>();
  if (error) throw new Error(`Erro ao carregar a assistência: ${error.message}`);
  const lista = (data ?? []).map((a) => ({ ...a, mes: a.mes.slice(0, 7) }));

  // Sem mês na URL: o mês atual, se já tem lançamentos; senão o último mês
  // lançado (ex.: começo de outubro, com setembro preenchido).
  const ultimoLancado = lista.reduce<string | null>((m, a) => (m === null || a.mes > m ? a.mes : m), null);
  const mes = pedido ?? (lista.some((a) => a.mes === hoje) ? hoje : (ultimoLancado ?? hoje));
  const anoMes = anoDeServico(mes);

  // As médias do topo seguem o mês escolhido (e o ano de serviço dele).
  const nomeMes = mes.slice(0, 4) === hoje.slice(0, 4) ? rotuloMes(mes).split(" ")[0] : rotuloMes(mes);
  const fds = "fim_semana" as const;
  const mds = "meio_semana" as const;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Assistência às reuniões</h1>
        <p className="mt-1 text-sm text-slate-500">
          Médias = assistência total ÷ reuniões realizadas. A média do ano conta todas as reuniões do
          ano de serviço.
        </p>
      </div>

      {setembro && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-slate-700">
            Ano de serviço {rotuloAnoDeServico(anoAtual - 1)} — acabou de fechar
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Metrica
              icone={<Users className="size-3.5" />}
              rotulo={`Meio de semana · média ${rotuloAnoDeServico(anoAtual - 1)}`}
              resumo={resumoDoAno(lista, anoAtual - 1, mds)}
              destaque
            />
            <Metrica
              icone={<Sun className="size-3.5" />}
              rotulo={`Fim de semana · média ${rotuloAnoDeServico(anoAtual - 1)}`}
              resumo={resumoDoAno(lista, anoAtual - 1, fds)}
              destaque
            />
          </div>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metrica
          icone={<Sun className="size-3.5" />}
          rotulo={`Fim de semana · média de ${nomeMes}`}
          resumo={resumoDoMes(lista, mes, fds)}
        />
        <Metrica
          icone={<Users className="size-3.5" />}
          rotulo={`Meio de semana · média de ${nomeMes}`}
          resumo={resumoDoMes(lista, mes, mds)}
        />
        <Metrica
          icone={<Users className="size-3.5" />}
          rotulo={`Meio de semana · média ${rotuloAnoDeServico(anoMes)}`}
          resumo={resumoDoAno(lista, anoMes, mds)}
        />
        <Metrica
          icone={<Sun className="size-3.5" />}
          rotulo={`Fim de semana · média ${rotuloAnoDeServico(anoMes)}`}
          resumo={resumoDoAno(lista, anoMes, fds)}
        />
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-slate-900">Lançar assistência</h2>
          <SeletorMes mes={mes} hoje={hoje} />
        </div>
        <FormAssistencia
          key={mes}
          mes={mes}
          rotuloMes={rotuloMesTitulo(mes)}
          lancadas={lista.filter((a) => a.mes === mes)}
        />
      </section>

      <AnoDeServico lista={lista} ano={anoMes} hoje={hoje} mesAtivo={mes} />
    </div>
  );
}

function Metrica({
  icone,
  rotulo,
  resumo,
  destaque,
}: {
  icone: React.ReactNode;
  rotulo: string;
  resumo: Resumo;
  destaque?: boolean;
}) {
  return (
    <div className={destaque ? "rounded-2xl bg-indigo-600 p-4 text-white shadow-sm sm:p-5" : "card p-4 sm:p-5"}>
      <div className="flex items-start justify-between gap-2">
        <p
          className={`flex items-center gap-1.5 text-xs font-medium ${destaque ? "text-indigo-100" : "text-slate-500"}`}
        >
          {icone}
          {rotulo}
        </p>
        {resumo.media !== null && <CopiarBotao valor={resumo.media} rotulo={rotulo} claro={destaque} />}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
        {resumo.media?.toLocaleString("pt-BR") ?? "—"}
      </p>
      <p className={`mt-1 text-xs ${destaque ? "text-indigo-100" : "text-slate-500"}`}>
        {resumo.reunioes === 0
          ? "Nenhuma reunião lançada"
          : `${resumo.reunioes} ${resumo.reunioes === 1 ? "reunião" : "reuniões"} · total ${resumo.total.toLocaleString("pt-BR")}`}
      </p>
    </div>
  );
}

function SeletorMes({ mes, hoje }: { mes: string; hoje: string }) {
  const anterior = deslocarMes(mes, -1);
  const proximo = deslocarMes(mes, 1);
  const botao =
    "flex size-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900";
  return (
    <div className="card flex items-center gap-1 p-1">
      <Link href={`/secretario/reunioes?mes=${anterior}`} className={botao} aria-label="Mês anterior">
        <ChevronLeft className="size-4" />
      </Link>
      <span className="min-w-36 px-2 text-center text-sm font-medium">{rotuloMesTitulo(mes)}</span>
      {proximo <= hoje ? (
        <Link href={`/secretario/reunioes?mes=${proximo}`} className={botao} aria-label="Próximo mês">
          <ChevronRight className="size-4" />
        </Link>
      ) : (
        <span className={`${botao} pointer-events-none opacity-30`} aria-hidden>
          <ChevronRight className="size-4" />
        </span>
      )}
    </div>
  );
}

/** Resumo do ano de serviço, mês a mês (como o verso do S-88). */
function AnoDeServico({
  lista,
  ano,
  hoje,
  mesAtivo,
}: {
  lista: Assistencia[];
  ano: number;
  hoje: string;
  mesAtivo: string;
}) {
  const meses = mesesDoAnoDeServico(ano);
  const celula = (r: Resumo) =>
    r.reunioes === 0 ? (
      <span className="text-slate-300">—</span>
    ) : (
      <>
        <span className="font-medium text-slate-900 tabular-nums">{r.media}</span>
        <span className="ml-1.5 hidden text-xs text-slate-400 sm:inline">
          {r.reunioes} reun. · {r.total.toLocaleString("pt-BR")}
        </span>
      </>
    );

  return (
    <section className="card overflow-hidden">
      <h2 className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 font-semibold text-slate-900 sm:px-5">
        <CalendarDays className="size-4 text-indigo-600" />
        Ano de serviço {rotuloAnoDeServico(ano)}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
              <th className="px-4 py-2.5 sm:px-5">Mês</th>
              {REUNIOES.map((r) => (
                <th key={r.valor} className="px-4 py-2.5">
                  {r.rotulo} <span className="normal-case">(média)</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {meses.map((m) => (
              <tr key={m} className={m === mesAtivo ? "bg-indigo-50/50" : m > hoje ? "text-slate-300" : ""}>
                <td className="px-4 py-2.5 sm:px-5">
                  {m > hoje ? (
                    rotuloMesTitulo(m)
                  ) : (
                    <Link href={`/secretario/reunioes?mes=${m}`} className="hover:text-indigo-700 hover:underline">
                      {rotuloMesTitulo(m)}
                    </Link>
                  )}
                </td>
                {REUNIOES.map((r) => (
                  <td key={r.valor} className="px-4 py-2.5">
                    {m > hoje ? null : celula(resumoDoMes(lista, m, r.valor))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50 font-medium">
              <td className="px-4 py-2.5 sm:px-5">Ano</td>
              {REUNIOES.map((r) => (
                <td key={r.valor} className="px-4 py-2.5">
                  {celula(resumoDoAno(lista, ano, r.valor))}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
