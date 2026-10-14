import Link from "next/link";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Footprints,
  Users,
} from "lucide-react";
import { getPerfil } from "@/lib/perfil";
import {
  deslocarMes,
  mesAtual,
  mesEmAndamento,
  mesValido,
  paraData,
  rotuloMesTitulo,
  ultimoMesFechado,
} from "@/lib/mes";
import { ehPioneiro, type Grupo, type Perfil, type Relatorio, type TipoServico } from "@/lib/types";
import { CopiarBotao } from "./copiar-botao";
import { LinhaPublicador as Linha } from "./linha-publicador";
import { StatusPendente } from "./status-pendente";

// Visão consolidada dos relatórios de um mês, agrupada por grupo de campo.
// Usada pelo secretário (congregação toda) e pelo superintendente (seu grupo).

type RelatorioResumo = Pick<
  Relatorio,
  "publicador_id" | "tipo_servico" | "horas" | "estudos" | "participou_ministerio" | "observacoes"
>;

type PerfilResumo = Pick<Perfil, "id" | "nome" | "grupo_id" | "pioneiro_regular">;

type LinhaPublicador = PerfilResumo & { relatorio?: RelatorioResumo };

type GrupoComPublicadores = {
  id: number | null;
  nome: string;
  publicadores: LinhaPublicador[];
};

const SIGLA_PIONEIRO: Partial<Record<TipoServico, string>> = {
  pioneiro_regular: "PR",
  pioneiro_auxiliar: "PA",
};

const NOME_PIONEIRO: Partial<Record<TipoServico, string>> = {
  pioneiro_regular: "Pioneiro regular",
  pioneiro_auxiliar: "Pioneiro auxiliar",
};

/**
 * Mês da URL, limitado a meses válidos que não estejam no futuro.
 * Sem mês na URL: o último mês fechado.
 */
export function mesDaUrl(valor: string | string[] | undefined): { mes: string; hoje: string } {
  const hoje = mesAtual();
  const mes = mesValido(valor) && valor <= hoje ? valor : ultimoMesFechado();
  return { mes, hoje };
}

export async function VisaoRelatorios({
  mes,
  hoje,
  base,
  rotulo,
  grupos: gruposFiltro,
  mostrarObservacoes = false,
}: {
  mes: string;
  hoje: string;
  /** Rota da página, usada pelo seletor de mês. */
  base: string;
  rotulo: string;
  /** Restringe a estes grupos. Sem filtro: todos, incluindo "Sem grupo". */
  grupos?: Grupo[];
  /** Observações são dirigidas ao secretário; os demais não as veem. */
  mostrarObservacoes?: boolean;
}) {
  const { supabase } = await getPerfil();

  let perfisQuery = supabase
    .from("perfis")
    .select("id, nome, grupo_id, pioneiro_regular")
    .eq("ativo", true)
    .order("nome");
  if (gruposFiltro) perfisQuery = perfisQuery.in("grupo_id", gruposFiltro.map((g) => g.id));

  const [gruposRes, perfisRes, relatoriosRes] = await Promise.all([
    gruposFiltro
      ? { data: gruposFiltro, error: null }
      : supabase
          .from("grupos")
          .select("id, nome, superintendente_id")
          .order("nome")
          .overrideTypes<Grupo[], { merge: false }>(),
    perfisQuery.overrideTypes<PerfilResumo[], { merge: false }>(),
    supabase
      .from("relatorios")
      .select(
        mostrarObservacoes
          ? "publicador_id, tipo_servico, horas, estudos, participou_ministerio, observacoes"
          : "publicador_id, tipo_servico, horas, estudos, participou_ministerio",
      )
      .eq("mes", paraData(mes))
      .overrideTypes<RelatorioResumo[], { merge: false }>(),
  ]);

  const erro = gruposRes.error ?? perfisRes.error ?? relatoriosRes.error;
  if (erro) throw new Error(`Erro ao carregar dados: ${erro.message}`);

  const relatorioPorPublicador = new Map(
    (relatoriosRes.data ?? []).map((r) => [r.publicador_id, r]),
  );
  const linhas: LinhaPublicador[] = (perfisRes.data ?? []).map((p) => ({
    ...p,
    relatorio: relatorioPorPublicador.get(p.id),
  }));

  const grupos: GrupoComPublicadores[] = (gruposRes.data ?? []).map((g) => ({
    id: g.id,
    nome: g.nome,
    publicadores: linhas.filter((l) => l.grupo_id === g.id),
  }));
  const idsGrupos = new Set(grupos.map((g) => g.id));
  const semGrupo = linhas.filter((l) => l.grupo_id === null || !idsGrupos.has(l.grupo_id));
  if (semGrupo.length > 0) {
    grupos.push({ id: null, nome: "Sem grupo", publicadores: semGrupo });
  }

  const totalPublicadores = linhas.length;
  const enviados = linhas.filter((l) => l.relatorio).length;
  const participaram = contarParticipacao(linhas);
  const totalHoras = soma(linhas, "horas");
  const totalEstudos = soma(linhas, "estudos");
  const percentual = totalPublicadores ? Math.round((enviados / totalPublicadores) * 100) : 0;
  const emAberto = mesEmAndamento(mes);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">{rotulo}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Relatórios do mês
          </h1>
        </div>
        <SeletorMes base={base} mes={mes} hoje={hoje} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Resumo
          icone={<Users className="size-4" />}
          rotulo="Relatórios enviados"
          valor={enviados}
          sufixo={`/${totalPublicadores}`}
          detalhe={
            <>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${percentual}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {totalPublicadores - enviados} {emAberto ? "em aberto" : "pendente(s)"}
              </p>
            </>
          }
        />
        <Resumo
          icone={<Footprints className="size-4" />}
          rotulo="Participaram"
          valor={participaram}
        />
        <Resumo
          icone={<Clock className="size-4" />}
          rotulo="Total de Horas"
          valor={totalHoras}
          destaque
        />
        <Resumo
          icone={<BookOpen className="size-4" />}
          rotulo="Total de Estudos Bíblicos"
          valor={totalEstudos}
        />
      </div>

      {grupos.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          Nenhum publicador cadastrado ainda.
        </div>
      ) : (
        <div className="space-y-5">
          {grupos.map((g) => (
            <TabelaGrupo key={g.id ?? "sem-grupo"} grupo={g} emAberto={emAberto} />
          ))}
        </div>
      )}
    </div>
  );
}

export function PerfilIndisponivel({ userId, erro }: { userId: string; erro?: string }) {
  return (
    <div className="card mx-auto max-w-xl space-y-3 p-6 text-sm">
      <h1 className="flex items-center gap-2 text-lg font-semibold text-amber-700">
        <CircleAlert className="size-5" />
        Não foi possível carregar seu perfil
      </h1>
      <p className="text-slate-600">
        {erro
          ? "A consulta à tabela perfis retornou um erro:"
          : "Nenhuma linha em perfis foi retornada para o seu usuário. Verifique se o id do perfil é igual ao id em auth.users e se a política RLS permite a leitura."}
      </p>
      {erro && (
        <pre className="overflow-x-auto rounded-lg bg-slate-100 p-3 text-xs text-slate-700">
          {erro}
        </pre>
      )}
      <p className="text-slate-500">
        Seu id de usuário:{" "}
        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{userId}</code>
      </p>
    </div>
  );
}

/** Condição no mês: a do relatório enviado ou, se pendente, a do perfil. */
function tipoServico(linha: LinhaPublicador): TipoServico {
  return (
    linha.relatorio?.tipo_servico ?? (linha.pioneiro_regular ? "pioneiro_regular" : "publicador")
  );
}

function soma(linhas: LinhaPublicador[], campo: "horas" | "estudos") {
  return linhas.reduce((acc, l) => acc + (l.relatorio?.[campo] ?? 0), 0);
}

function contarParticipacao(linhas: LinhaPublicador[]) {
  return linhas.filter((l) => l.relatorio?.participou_ministerio).length;
}

function SeletorMes({ base, mes, hoje }: { base: string; mes: string; hoje: string }) {
  const anterior = deslocarMes(mes, -1);
  const proximo = deslocarMes(mes, 1);
  const botao =
    "flex size-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900";

  return (
    <div className="card flex items-center gap-1 p-1">
      <Link href={`${base}?mes=${anterior}`} className={botao} aria-label="Mês anterior">
        <ChevronLeft className="size-4" />
      </Link>
      <span className="min-w-36 px-2 text-center text-sm font-medium">
        {rotuloMesTitulo(mes)}
      </span>
      {proximo <= hoje ? (
        <Link href={`${base}?mes=${proximo}`} className={botao} aria-label="Próximo mês">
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

function Resumo({
  icone,
  rotulo,
  valor,
  sufixo,
  detalhe,
  destaque,
}: {
  icone: React.ReactNode;
  rotulo: string;
  valor: number;
  sufixo?: string;
  detalhe?: React.ReactNode;
  destaque?: boolean;
}) {
  return (
    <div
      className={
        destaque
          ? "rounded-2xl bg-indigo-600 p-4 text-white shadow-sm sm:p-5"
          : "card p-4 sm:p-5"
      }
    >
      <div className="flex items-start justify-between gap-2">
        <p
          className={`flex items-center gap-1.5 text-xs font-medium ${destaque ? "text-indigo-100" : "text-slate-500"}`}
        >
          {icone}
          {rotulo}
        </p>
        <CopiarBotao valor={valor} rotulo={rotulo} claro={destaque} />
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
        {valor.toLocaleString("pt-BR")}
        {sufixo && (
          <span
            className={`text-lg font-medium ${destaque ? "text-indigo-200" : "text-slate-400"}`}
          >
            {sufixo}
          </span>
        )}
      </p>
      {detalhe}
    </div>
  );
}

function Situacao({ linha }: { linha: LinhaPublicador }) {
  const r = linha.relatorio;
  if (!r) return <span className="text-slate-300">—</span>;

  if (ehPioneiro(r.tipo_servico)) {
    return (
      <span className="font-semibold text-slate-900 tabular-nums">
        {r.horas} <span className="font-normal text-slate-500">hrs</span>
      </span>
    );
  }

  return r.participou_ministerio ? (
    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-emerald-700 ring-1 ring-emerald-600/20">
      Participou
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-slate-500 ring-1 ring-slate-400/20">
      Não participou
    </span>
  );
}

function TabelaGrupo({ grupo, emAberto }: { grupo: GrupoComPublicadores; emAberto: boolean }) {
  const enviados = grupo.publicadores.filter((p) => p.relatorio).length;
  const participaram = contarParticipacao(grupo.publicadores);
  const horas = soma(grupo.publicadores, "horas");
  const estudos = soma(grupo.publicadores, "estudos");

  return (
    <section className="card overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
        <h2 className="font-semibold">{grupo.nome}</h2>
        <span className="text-xs text-slate-500">
          {enviados} de {grupo.publicadores.length} enviaram
        </span>
      </header>

      {grupo.publicadores.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-slate-500">
          Nenhum publicador neste grupo.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                <th className="px-4 py-2.5 sm:px-5">Publicador</th>
                <th className="px-2 py-2.5">Status</th>
                <th className="px-2 py-2.5">Situação</th>
                <th className="px-4 py-2.5 text-right sm:px-5">Estudos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {grupo.publicadores.map((p) => {
                const tipo = tipoServico(p);
                return (
                  <Linha
                    key={p.id}
                    colunas={4}
                    observacoes={p.relatorio?.observacoes}
                    nome={
                      <>
                        {p.nome}
                        {SIGLA_PIONEIRO[tipo] && (
                          <span
                            title={NOME_PIONEIRO[tipo]}
                            className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700"
                          >
                            {SIGLA_PIONEIRO[tipo]}
                          </span>
                        )}
                      </>
                    }
                  >
                    <td className="px-2 py-3">
                      {p.relatorio ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20">
                          <CircleCheck className="size-3.5" />
                          <span className="hidden sm:inline">Enviado</span>
                        </span>
                      ) : (
                        <StatusPendente emAberto={emAberto} compacto />
                      )}
                    </td>
                    <td className="px-2 py-3">
                      <Situacao linha={p} />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums sm:px-5">
                      {p.relatorio ? p.relatorio.estudos : <span className="text-slate-300">—</span>}
                    </td>
                  </Linha>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50/60 font-semibold">
                <td className="px-4 py-2.5 sm:px-5" colSpan={2}>
                  Subtotal
                </td>
                <td className="px-2 py-2.5 text-xs font-medium whitespace-nowrap text-slate-600">
                  {participaram} participaram{horas > 0 && ` · ${horas} hrs`}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums sm:px-5">{estudos}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

export function CarregandoVisao() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="skeleton h-4 w-32" />
          <div className="skeleton h-8 w-60" />
        </div>
        <div className="skeleton h-11 w-56" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-24 rounded-2xl" />
        ))}
      </div>
      <div className="skeleton h-64 rounded-2xl" />
    </div>
  );
}
