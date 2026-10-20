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
  servicoIntegral,
  SIGLA_SERVICO,
  type Grupo,
  type Pessoa,
  type TipoServico,
} from "@/lib/types";
import { CadastroIndisponivel } from "../_visao/cadastro-indisponivel";
import { AlternadorModo, modoDaUrl, type ModoVisao } from "../_visao/visao-relatorios";
import { anoMaisAntigo } from "./ano-mais-antigo";
import { BotaoExportar } from "./botao-exportar";

type PessoaBanco = Pick<
  Pessoa,
  | "id"
  | "nome"
  | "designacao"
  | "pioneiro_regular"
  | "pioneiro_especial"
  | "missionario_campo"
  | "grupo_id"
  | "ativo"
> & { created_at: string };

type PessoaRegistro = PessoaBanco & { tipo: TipoServico; metricas: MetricasPessoa };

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
    .select(
      "id, nome, designacao, pioneiro_regular, pioneiro_especial, missionario_campo, grupo_id, ativo, created_at",
    )
    .eq("congregacao_id", pessoa.congregacao_id)
    .order("nome");
  if (!mostrarInativos) pessoasQuery = pessoasQuery.eq("ativo", true);
  if (supervisionados) pessoasQuery = pessoasQuery.in("grupo_id", supervisionados.map((g) => g.id));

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
  const gruposExibidos = idsVisiveis
    ? todosGrupos.filter((g) => idsVisiveis.has(g.id))
    : todosGrupos;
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

  return (
    <div className="space-y-6">
      {/* Exportar e Importar no canto direito a partir de "sm"; no celular, embaixo do título. */}
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start">
        <div>
          <p className="text-sm text-slate-500">
            {registros === "grupo" ? secoes.map((s) => s.nome).join(" · ") : "Congregação"}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            Registros de Publicador
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {pessoas.length} {mostrarInativos ? "pessoas" : "cadastros ativos"} ·{" "}
            <Link
              href={url(modo, !mostrarInativos)}
              className="font-medium text-primaria-600 hover:underline"
            >
              {mostrarInativos ? "Ocultar desativados" : "Mostrar desativados"}
            </Link>
          </p>
        </div>
        {exportavel && (
          <BotaoExportar
            anoMinimo={await anoMaisAntigo(supabase, pessoa.congregacao_id, anoAtual)}
            anoAtual={anoAtual}
            pessoas={pessoas.map((p) => ({ id: p.id, nome: p.nome, ativo: p.ativo }))}
          />
        )}
      </div>

      <div className="space-y-5">
        <AlternadorModo
          modo={modo}
          hrefs={{ geral: url("geral", mostrarInativos), categoria: url("categoria", mostrarInativos) }}
        />
        {modo === "categoria" && (
          <p className="text-xs text-slate-500">
            Pioneiros auxiliares conforme o relatório de {rotuloMes(mesReferencia)}.
          </p>
        )}

        {secoes.length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">
            Nenhum publicador cadastrado ainda.
          </div>
        ) : (
          secoes.map((s) => (
            <section key={s.id ?? "sem-grupo"} className="card overflow-hidden">
              <header className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
                <h2 className="font-semibold">{s.nome}</h2>
                <span className="text-xs text-slate-500">
                  {s.pessoas.length} {s.pessoas.length === 1 ? "pessoa" : "pessoas"}
                </span>
              </header>

              {s.pessoas.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-slate-500">
                  Nenhum publicador neste grupo.
                </p>
              ) : modo === "geral" ? (
                <ListaPessoas pessoas={s.pessoas} mostrarSigla base={base} />
              ) : (
                <div className="space-y-4 p-2 sm:p-3">
                  {CATEGORIAS_SERVICO.map((c) => {
                    const lista = s.pessoas.filter((p) => p.tipo === c.tipo);
                    if (!c.sempre && lista.length === 0) return null;
                    return (
                      <div key={c.tipo} className="border border-slate-200 bg-white">
                        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 sm:px-5">
                          <h3 className="text-xs font-semibold tracking-wide text-slate-800 uppercase">
                            {c.titulo}
                          </h3>
                          <span className="text-xs text-slate-500">{lista.length}</span>
                        </div>
                        {lista.length === 0 ? (
                          <p className="px-4 py-3 text-sm text-slate-400 sm:px-5">Nenhum.</p>
                        ) : (
                          <ListaPessoas pessoas={lista} mostrarSigla={false} base={base} />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ))
        )}
      </div>
    </div>
  );
}

const SIGLA = SIGLA_SERVICO;

// Colunas da lista: nome · participações · horas totais · média de horas ·
// média de estudos · seta. No celular as métricas vão para baixo do nome.
const GRADE =
  "sm:grid sm:grid-cols-[minmax(0,1fr)_6.5rem_6.5rem_5.5rem_5.5rem_1rem] sm:items-center sm:gap-3";

function ListaPessoas({
  pessoas,
  mostrarSigla,
  base,
}: {
  pessoas: PessoaRegistro[];
  mostrarSigla: boolean;
  base: string;
}) {
  return (
    <div>
      <div
        className={`hidden border-b border-slate-100 px-4 py-2 text-[11px] leading-tight font-medium tracking-wide text-slate-500 uppercase sm:px-5 ${GRADE}`}
      >
        <span>Publicador</span>
        <span className="text-center">Participações (6 meses)</span>
        <span className="text-center">Horas totais</span>
        <span className="text-center">Média de horas</span>
        <span className="text-center">Média de estudos</span>
        <span />
      </div>
      <ul className="divide-y divide-slate-100">
        {pessoas.map((p) => (
          <li key={p.id}>
            <Link
              href={`${base}/${p.id}`}
              className={`flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50 sm:px-5 ${GRADE} ${
                p.ativo ? "" : "opacity-60"
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                  {p.nome}
                  {mostrarSigla && SIGLA[p.tipo] && (
                    <span className="rounded bg-primaria-50 px-1.5 py-0.5 text-[10px] font-semibold text-primaria-700">
                      {SIGLA[p.tipo]}
                    </span>
                  )}
                  {p.metricas.inativo && (
                    <span
                      title={`Sem participação nos últimos ${MESES_PARA_INATIVO} meses`}
                      className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700"
                    >
                      Inativo
                    </span>
                  )}
                  {!p.ativo && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      Desativado
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">{ROTULO_DESIGNACAO[p.designacao]}</p>
                <MetricasCelular metricas={p.metricas} />
              </div>
              <Metrica valor={p.metricas.participacoes} de={MESES_PARTICIPACAO} />
              <Metrica valor={p.metricas.horasTotais} de={REQUISITO_PIONEIRO_REGULAR} />
              <Metrica valor={p.metricas.mediaHoras} decimal />
              <Metrica valor={p.metricas.mediaEstudos} decimal />
              <ChevronRight className="size-4 shrink-0 text-slate-300" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function formatar(valor: number, decimal?: boolean) {
  return decimal
    ? valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 })
    : valor.toLocaleString("pt-BR");
}

/** Uma coluna de métrica (telas a partir de "sm"). Vazia quando não se aplica. */
function Metrica({ valor, de, decimal }: { valor: number | null; de?: number; decimal?: boolean }) {
  return (
    <span className="hidden text-center text-sm tabular-nums sm:block">
      {valor === null ? (
        <span className="text-slate-300">—</span>
      ) : (
        <>
          <span className="font-semibold text-slate-900">{formatar(valor, decimal)}</span>
          {de !== undefined && <span className="text-slate-400">/{de}</span>}
        </>
      )}
    </span>
  );
}

/** As mesmas métricas em uma linha, abaixo do nome, no celular. */
function MetricasCelular({ metricas: m }: { metricas: MetricasPessoa }) {
  const itens = [
    m.participacoes !== null && `${m.participacoes}/${MESES_PARTICIPACAO} participações`,
    m.horasTotais !== null && `${formatar(m.horasTotais)}/${REQUISITO_PIONEIRO_REGULAR} h`,
    m.mediaHoras !== null && `média ${formatar(m.mediaHoras, true)} h`,
    m.mediaEstudos !== null && `${formatar(m.mediaEstudos, true)} estudos`,
  ].filter(Boolean);
  if (itens.length === 0) return null;
  return <p className="mt-1 text-xs text-slate-500 tabular-nums sm:hidden">{itens.join(" · ")}</p>;
}
