import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { CalendarDays, Sun, Users } from "lucide-react";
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
import { leituraIaDisponivel } from "@/lib/ia/folha-assistencia";
import { exigirSecretario } from "@/lib/permissoes";
import { CopiarBotao } from "../../_visao/copiar-botao";
import { SeletorMes } from "../../_visao/seletor-mes";
import { ExportarS88 } from "./exportar-s88";
import { FormAssistencia } from "./form-assistencia";
import { infoModelo } from "./modelo";
import { COOKIE_MEDIAS_ANUAIS, lerMediasAnuais } from "./medias-anuais";
import { OpcoesMedias } from "./opcoes-medias";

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
  // Médias anuais no topo: sempre, nunca ou só em setembro (preferência do aparelho).
  const mediasAnuais = lerMediasAnuais((await cookies()).get(COOKIE_MEDIAS_ANUAIS)?.value);
  const mostrarAnuais = mediasAnuais === "sempre" || (mediasAnuais === "setembro" && setembro);

  const modeloS88 = infoModelo(supabase, pessoa.congregacao_id);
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
      {/* Celular: título e ⋮ na 1ª linha, seletor de mês embaixo. A partir de
          "sm": título, ⋮ e seletor na mesma linha (seletor no canto direito). */}
      <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-4 sm:grid-cols-[1fr_auto_auto]">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Assistência às reuniões</h1>
        <OpcoesMedias valor={mediasAnuais} />
        <div className="col-span-2 sm:col-span-1">
          <SeletorMes
            mes={mes}
            anterior={`/secretario/reunioes?mes=${deslocarMes(mes, -1)}`}
            proximo={deslocarMes(mes, 1) <= hoje ? `/secretario/reunioes?mes=${deslocarMes(mes, 1)}` : null}
          />
        </div>
      </div>

      {setembro && mostrarAnuais && (
        <section className="space-y-2">
          <h2 className="text-sm font-medium text-slate-700">
            Ano de serviço {rotuloAnoDeServico(anoAtual - 1)} — acabou de fechar
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <Metrica
              icone={<Sun className="size-3.5" />}
              titulo="Fim de semana"
              periodo="Média anual"
              copia={`média do fim de semana em ${rotuloAnoDeServico(anoAtual - 1)}`}
              resumo={resumoDoAno(lista, anoAtual - 1, fds)}
              destaque
            />
            <Metrica
              icone={<Users className="size-3.5" />}
              titulo="Meio de semana"
              periodo="Média anual"
              copia={`média do meio de semana em ${rotuloAnoDeServico(anoAtual - 1)}`}
              resumo={resumoDoAno(lista, anoAtual - 1, mds)}
              destaque
            />
          </div>
        </section>
      )}

      {/* Celular: mensais na 1ª linha e anuais na 2ª, cada reunião na mesma
          coluna. Tela larga: as quatro numa linha (fim de semana anual no fim). */}
      <div className={`grid grid-cols-2 gap-3 ${mostrarAnuais ? "lg:grid-cols-4" : ""}`}>
        <Metrica
          icone={<Sun className="size-3.5" />}
          titulo="Fim de semana"
          periodo="Média mensal"
          copia={`média do fim de semana de ${nomeMes}`}
          resumo={resumoDoMes(lista, mes, fds)}
        />
        <Metrica
          icone={<Users className="size-3.5" />}
          titulo="Meio de semana"
          periodo="Média mensal"
          copia={`média do meio de semana de ${nomeMes}`}
          resumo={resumoDoMes(lista, mes, mds)}
        />
        {mostrarAnuais && (
          <>
            <Metrica
              icone={<Sun className="size-3.5" />}
              titulo="Fim de semana"
              periodo="Média anual"
              copia={`média do fim de semana em ${rotuloAnoDeServico(anoMes)}`}
              resumo={resumoDoAno(lista, anoMes, fds)}
              className="lg:order-last"
            />
            <Metrica
              icone={<Users className="size-3.5" />}
              titulo="Meio de semana"
              periodo="Média anual"
              copia={`média do meio de semana em ${rotuloAnoDeServico(anoMes)}`}
              resumo={resumoDoAno(lista, anoMes, mds)}
            />
          </>
        )}
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold text-slate-900">Relatório de Assistência</h2>
        <FormAssistencia
          key={mes}
          mes={mes}
          rotuloMes={rotuloMesTitulo(mes)}
          lancadas={lista.filter((a) => a.mes === mes)}
          leituraIa={leituraIaDisponivel()}
        />
      </section>

      <AnoDeServico lista={lista} ano={anoMes} hoje={hoje} mesAtivo={mes}>
        <ExportarS88 ano={anoMes} modelo={await modeloS88} />
      </AnoDeServico>
    </div>
  );
}

/**
 * Cartão de média: reunião e período em duas linhas ("Fim de semana" /
 * "Média mensal"), o número com o botão de copiar ao lado e o detalhe.
 * `copia` é o nome completo, para a dica e o leitor de tela do botão.
 */
function Metrica({
  icone,
  titulo,
  periodo,
  copia,
  resumo,
  destaque,
  className = "",
}: {
  icone: React.ReactNode;
  titulo: string;
  periodo: string;
  copia: string;
  resumo: Resumo;
  destaque?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`${destaque ? "rounded-2xl bg-primaria-600 p-4 text-white shadow-sm sm:p-5" : "card p-4 sm:p-5"} ${className}`}
    >
      <p
        className={`flex items-center gap-[11px] text-xs font-medium ${destaque ? "text-primaria-100" : "text-slate-500"}`}
      >
        <span className="shrink-0">{icone}</span>
        <span>
          {titulo}
          <span className="block">{periodo}</span>
        </span>
      </p>
      <div className="mt-[13px] mb-[5px] flex items-center gap-2">
        <p className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
          {resumo.media?.toLocaleString("pt-BR") ?? "—"}
        </p>
        {resumo.media !== null && <CopiarBotao valor={resumo.media} rotulo={copia} claro={destaque} />}
      </div>
      <p className={`mt-1 text-xs ${destaque ? "text-primaria-100" : "text-slate-500"}`}>
        {resumo.reunioes === 0
          ? "Nenhuma reunião lançada"
          : `${resumo.reunioes} ${resumo.reunioes === 1 ? "reunião" : "reuniões"} · total ${resumo.total.toLocaleString("pt-BR")}`}
      </p>
    </div>
  );
}

/** Resumo do ano de serviço, mês a mês (como o verso do S-88). */
function AnoDeServico({
  lista,
  ano,
  hoje,
  mesAtivo,
  children,
}: {
  lista: Assistencia[];
  ano: number;
  hoje: string;
  mesAtivo: string;
  /** Rodapé do card (exportar o S-88). */
  children?: React.ReactNode;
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
        <CalendarDays className="size-4 text-primaria-600" />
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
              <tr key={m} className={m === mesAtivo ? "bg-primaria-50/50" : m > hoje ? "text-slate-300" : ""}>
                <td className="px-4 py-2.5 sm:px-5">
                  {m > hoje ? (
                    rotuloMesTitulo(m)
                  ) : (
                    <Link href={`/secretario/reunioes?mes=${m}`} className="hover:text-primaria-700 hover:underline">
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
      {children}
    </section>
  );
}
