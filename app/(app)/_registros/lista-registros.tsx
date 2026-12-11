import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getPessoa } from "@/lib/pessoa";
import { getAcessos, getGruposSupervisionados } from "@/lib/permissoes";
import { nomeDoGrupo } from "@/lib/grupos";
import { anoDeServico, mesAtual, paraData, rotuloMes, ultimoMesFechado } from "@/lib/mes";
import {
  inicioJanelaMetricas,
  MESES_PARA_INATIVO,
  MESES_PARTICIPACAO,
  metricasDaPessoa,
  REQUISITO_PIONEIRO_REGULAR,
  type MetricasPessoa,
  type RelatorioMetricas,
} from "@/lib/registro";
import {
  CATEGORIAS_SERVICO,
  ROTULO_DESIGNACAO,
  ROTULO_SERVICO,
  servicoIntegral,
  SIGLA_SERVICO,
  type Grupo,
  type Pessoa,
  type TipoServico,
} from "@/lib/types";
import { CadastroIndisponivel } from "../_visao/cadastro-indisponivel";
import { AlternadorModo, modoDaUrl, type ModoVisao } from "../_visao/visao-relatorios";
import { anoMaisAntigo } from "./ano-mais-antigo";
import { BotaoExportar, ExportarProvider, PainelExportar } from "./botao-exportar";

type PessoaBanco = Pick<
  Pessoa,
  "id" | "nome" | "designacao" | "pioneiro_regular" | "pioneiro_especial" | "missionario_campo" | "grupo_id" | "ativo"
> & { created_at: string };

type PessoaRegistro = PessoaBanco & {
  tipo: TipoServico;
  metricas: MetricasPessoa;
};

// Lista dos Registros de Publicador. Usada em /registros (coordenador, SS,
// superintendentes) e em /secretario/registros (aba da área do secretário).
export async function ListaRegistros({
  searchParams,
  base,
  exportavel = false,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  /** Rota da lista; as fichas ficam em `${base}/[id]`. */
  base: string;
  /** Secretário: botões "Exportar" e "Importar". */
  exportavel?: boolean;
}) {
  const { supabase, userId, pessoa, erroPessoa } = await getPessoa();
  if (erroPessoa || !pessoa) {
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }

  // Quem só pode ver o próprio registro vai direto para ele.
  const { registros } = await getAcessos();
  if (registros === "proprio") redirect(`/registros/${pessoa.id}`);

  const params = await searchParams;
  // Os Registros têm só Geral e Categoria de serviço.
  const modo: ModoVisao = modoDaUrl(params.modo) === "categoria" ? "categoria" : "geral";
  const mostrarInativos = params.inativos === "1";
  const supervisionados = registros === "grupo" ? await getGruposSupervisionados() : null;

  // Categoria (PR/PA/publicador) pelo último mês fechado, como nos relatórios.
  const mesReferencia = ultimoMesFechado();
  const anoAtual = anoDeServico(mesAtual());

  let pessoasQuery = supabase
    .from("pessoas")
    .select("id, nome, designacao, pioneiro_regular, pioneiro_especial, missionario_campo, grupo_id, ativo, created_at")
    .eq("congregacao_id", pessoa.congregacao_id)
    .order("nome");
  if (!mostrarInativos) pessoasQuery = pessoasQuery.eq("ativo", true);
  if (supervisionados)
    pessoasQuery = pessoasQuery.in(
      "grupo_id",
      supervisionados.map((g) => g.id),
    );

  const [gruposRes, pessoasRes, relatoriosRes] = await Promise.all([
    supabase
      .from("grupos")
      .select("id, nome, superintendente_id")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<Grupo[], { merge: false }>(),
    pessoasQuery.overrideTypes<PessoaBanco[], { merge: false }>(),
    // Relatórios do ano de serviço e dos últimos 7 meses: métricas da lista.
    supabase
      .from("relatorios")
      .select("publicador_id, mes, tipo_servico, horas, horas_abono, estudos, participou_ministerio")
      .eq("congregacao_id", pessoa.congregacao_id)
      .gte("mes", paraData(inicioJanelaMetricas(anoAtual)))
      .lte("mes", paraData(mesAtual()))
      .overrideTypes<(RelatorioMetricas & { publicador_id: string })[], { merge: false }>(),
  ]);

  const erro = gruposRes.error ?? pessoasRes.error ?? relatoriosRes.error;
  if (erro) throw new Error(`Erro ao carregar registros: ${erro.message}`);

  const todosGrupos = gruposRes.data ?? [];
  const relatorios = relatoriosRes.data ?? [];
  const porPessoa = Map.groupBy(relatorios, (r) => r.publicador_id);
  const pessoas: PessoaRegistro[] = (pessoasRes.data ?? []).map((p) => {
    const doPublicador = porPessoa.get(p.id) ?? [];
    const noMes = doPublicador.find((r) => r.mes.slice(0, 7) === mesReferencia);
    return {
      ...p,
      tipo: noMes?.tipo_servico ?? servicoIntegral(p) ?? "publicador",
      metricas: metricasDaPessoa({
        servicoIntegral: servicoIntegral(p),
        mesCadastro: p.created_at.slice(0, 7),
        anoAtual,
        relatorios: doPublicador,
      }),
    };
  });

  const idsVisiveis = supervisionados && new Set(supervisionados.map((g) => g.id));
  const gruposExibidos = idsVisiveis ? todosGrupos.filter((g) => idsVisiveis.has(g.id)) : todosGrupos;
  const secoes = gruposExibidos.map((g) => ({
    id: g.id as number | null,
    nome: nomeDoGrupo(g.nome, todosGrupos.length, pessoa.congregacao?.nome),
    pessoas: pessoas.filter((p) => p.grupo_id === g.id),
  }));
  const idsGrupos = new Set(gruposExibidos.map((g) => g.id));
  const semGrupo = pessoas.filter((p) => p.grupo_id === null || !idsGrupos.has(p.grupo_id));
  if (semGrupo.length > 0) secoes.push({ id: null, nome: "Sem grupo", pessoas: semGrupo });

  const url = (m: ModoVisao, inativos: boolean) => {
    const q = new URLSearchParams();
    if (m === "categoria") q.set("modo", "categoria");
    if (inativos) q.set("inativos", "1");
    const texto = q.toString();
    return texto ? `${base}?${texto}` : base;
  };

  const anoMinimo = exportavel ? await anoMaisAntigo(supabase, pessoa.congregacao_id, anoAtual) : anoAtual;

  const conteudo = (
    <div className="space-y-6">
      {/* Exportar e Importar no canto direito a partir de "sm"; no celular, embaixo do título. */}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-4">
        <div className="min-w-0">
          <p className="text-sm text-slate-500">
            {registros === "grupo" ? secoes.map((s) => s.nome).join(" · ") : "Congregação"}
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Registros de Publicador</h1>
          <p className="mt-1 text-sm text-slate-500">
            {pessoas.length} {mostrarInativos ? "pessoas" : "cadastros ativos"} ·{" "}
            <Link
              href={url(modo, !mostrarInativos)}
              className="font-semibold text-primaria-900 underline underline-offset-4 hover:text-primaria-700"
            >
              {mostrarInativos ? "Ocultar desativados" : "Mostrar desativados"}
            </Link>
          </p>
        </div>
        {exportavel && (
          <div className="w-full sm:w-auto">
            <BotaoExportar />
          </div>
        )}
      </div>

      <div className="space-y-5">
        <AlternadorModo
          segmentado
          rotuloCelular="Ver"
          modo={modo}
          hrefs={{
            geral: url("geral", mostrarInativos),
            categoria: url("categoria", mostrarInativos),
          }}
        />
        {modo === "categoria" && (
          <p className="text-xs text-slate-500">
            Pioneiros auxiliares conforme o relatório de {rotuloMes(mesReferencia)}.
          </p>
        )}

        {secoes.length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">Nenhum publicador cadastrado ainda.</div>
        ) : (
          secoes.map((s) => (
            <section key={s.id ?? "sem-grupo"} className="card overflow-hidden">
              <header className="flex items-center justify-between gap-2 px-5 pt-5 pb-4">
                <h2 className="text-xl font-bold">{s.nome}</h2>
                <span className="text-sm text-slate-500">
                  {s.pessoas.length} {s.pessoas.length === 1 ? "pessoa" : "pessoas"}
                </span>
              </header>

              {s.pessoas.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-slate-500">Nenhum publicador neste grupo.</p>
              ) : modo === "geral" ? (
                <ListaPessoas pessoas={s.pessoas} mostrarSigla base={base} />
              ) : (
                <div className="space-y-4 px-3 pb-3">
                  {CATEGORIAS_SERVICO.map((c) => {
                    const lista = s.pessoas.filter((p) => p.tipo === c.tipo);
                    if (!c.sempre && lista.length === 0) return null;
                    return (
                      <div key={c.tipo} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                        <div className="flex items-center justify-between bg-slate-200/50 px-5 py-3">
                          <h3 className="text-xs font-semibold tracking-wide text-slate-800 uppercase">{c.titulo}</h3>
                          <span className="text-sm text-slate-500">{lista.length}</span>
                        </div>
                        {lista.length === 0 ? (
                          <p className="px-5 py-3 text-sm text-slate-400">Nenhum.</p>
                        ) : (
                          <ListaPessoas pessoas={lista} mostrarSigla={false} base={base} semCabecalho />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ))
        )}

        {exportavel && (
          <PainelExportar
            anoMinimo={anoMinimo}
            anoAtual={anoAtual}
            pessoas={pessoas.map((p) => ({
              id: p.id,
              nome: p.nome,
              ativo: p.ativo,
            }))}
          />
        )}
      </div>
    </div>
  );

  return exportavel ? <ExportarProvider>{conteudo}</ExportarProvider> : conteudo;
}

// Colunas da lista: nome · progresso · média de horas · média de estudos · seta.
// No celular o progresso e as médias vão para baixo do nome.
const GRADE = "sm:grid sm:grid-cols-[minmax(0,1fr)_13rem_6rem_6rem_1rem] sm:items-center sm:gap-4";

function ListaPessoas({
  pessoas,
  mostrarSigla,
  base,
  semCabecalho = false,
}: {
  pessoas: PessoaRegistro[];
  mostrarSigla: boolean;
  base: string;
  semCabecalho?: boolean;
}) {
  return (
    <div>
      {!semCabecalho && (
        <div
          className={`hidden bg-slate-200/50 px-5 py-2.5 text-xs leading-tight font-semibold tracking-wide text-slate-500 uppercase ${GRADE}`}
        >
          <span>Publicador</span>
          <span>Progresso</span>
          <span>Média de horas</span>
          <span>Média de estudos</span>
          <span />
        </div>
      )}
      <ul className="divide-y divide-slate-200">
        {pessoas.map((p) => {
          const selo =
            mostrarSigla && SIGLA_SERVICO[p.tipo] ? (
              <span className="rounded-md bg-primaria-100 px-2 py-0.5 text-xs font-semibold text-primaria-800">
                {ROTULO_SERVICO[p.tipo]}
              </span>
            ) : null;
          return (
            <li key={p.id}>
              <Link
                href={`${base}/${p.id}`}
                className={`flex items-center gap-3 px-5 py-4 transition hover:bg-slate-50 ${GRADE} ${
                  p.ativo ? "" : "opacity-60"
                }`}
              >
                <div className="min-w-0 flex-1 sm:flex-none">
                  <p className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
                    {p.nome}
                    {selo && <span className="hidden sm:inline-flex">{selo}</span>}
                    {p.metricas.inativo && (
                      <span
                        title={`Sem participação nos últimos ${MESES_PARA_INATIVO} meses`}
                        className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700"
                      >
                        Inativo
                      </span>
                    )}
                    {!p.ativo && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                        Desativado
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                    {ROTULO_DESIGNACAO[p.designacao]}
                    {selo && <span className="sm:hidden">· {selo}</span>}
                  </p>
                  {/* Celular: progresso e médias na linha de baixo. */}
                  <div className="mt-2 flex items-end justify-between gap-3 sm:hidden">
                    <Progresso metricas={p.metricas} className="w-36" />
                    <p className="text-xs text-slate-500 tabular-nums">
                      Média{" "}
                      <b className="text-slate-900">
                        {p.metricas.mediaHoras === null ? "—" : formatar(p.metricas.mediaHoras, true)}
                      </b>{" "}
                      h ·{" "}
                      <b className="text-slate-900">
                        {p.metricas.mediaEstudos === null ? "—" : formatar(p.metricas.mediaEstudos, true)}
                      </b>{" "}
                      estudos
                    </p>
                  </div>
                </div>
                <Progresso metricas={p.metricas} className="hidden sm:block" />
                <Metrica valor={p.metricas.mediaHoras} decimal />
                <Metrica valor={p.metricas.mediaEstudos} decimal />
                <ChevronRight className="size-4 shrink-0 text-slate-400" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function formatar(valor: number, decimal?: boolean) {
  return decimal ? valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : valor.toLocaleString("pt-BR");
}

/**
 * Progresso: horas do ano de serviço em relação a 600 (com barra) ou, para quem não relata horas, as
 * participações nos últimos 6 meses (com uma bolinha por mês).
 */
function Progresso({ metricas: m, className = "" }: { metricas: MetricasPessoa; className?: string }) {
  if (m.horasTotais !== null) {
    const pct = Math.min(100, (m.horasTotais / REQUISITO_PIONEIRO_REGULAR) * 100);
    return (
      <div className={`space-y-1.5 ${className}`}>
        <p className="text-sm tabular-nums text-slate-400">
          <b className="font-bold text-slate-900">{formatar(m.horasTotais)}</b>/{REQUISITO_PIONEIRO_REGULAR} h
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-200" role="presentation">
          <div className="h-full rounded-full bg-primaria-600" style={{ width: `${pct}%` }} />
        </div>
      </div>
    );
  }
  if (m.participacoes !== null) {
    return (
      <div className={`space-y-1.5 ${className}`}>
        <p className="text-sm tabular-nums text-slate-400">
          <b className="font-bold text-slate-900">{m.participacoes}</b>/{MESES_PARTICIPACAO} meses
        </p>
        <div className="flex gap-1" role="presentation">
          {Array.from({ length: MESES_PARTICIPACAO }, (_, i) => (
            <span
              key={i}
              className={`size-2.5 rounded-full ${i < m.participacoes! ? "bg-primaria-500" : "bg-slate-200"}`}
            />
          ))}
        </div>
      </div>
    );
  }
  return <span className={`text-slate-300 ${className}`}>—</span>;
}

/** Uma coluna de média (telas a partir de "sm"). Vazia quando não se aplica. */
function Metrica({ valor, decimal }: { valor: number | null; decimal?: boolean }) {
  return (
    <span className="hidden text-sm tabular-nums sm:block">
      {valor === null ? (
        <span className="text-slate-300">—</span>
      ) : (
        <b className="font-bold text-slate-900">{formatar(valor, decimal)}</b>
      )}
    </span>
  );
}
