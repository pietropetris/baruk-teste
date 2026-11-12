import Link from "next/link";
import {
  BookOpen,
  CircleCheck,
  Clock,
  Footprints,
  Users,
} from "lucide-react";
import { getPessoa } from "@/lib/pessoa";
import { nomeDoGrupo } from "@/lib/grupos";
import { LembreteAvulso } from "./lembrete-avulso";
import { SeletorMes } from "./seletor-mes";
import {
  anoDeServico,
  deslocarMes,
  mesAtual,
  mesEmAndamento,
  mesValido,
  paraData,
  rotuloMes,
  ultimoMesFechado,
} from "@/lib/mes";
import {
  CATEGORIAS_SERVICO,
  ehPioneiro,
  ROTULO_SERVICO,
  servicoIntegral,
  SIGLA_SERVICO,
  type Grupo,
  type Pessoa,
  type Relatorio,
  type TipoServico,
} from "@/lib/types";
import { CartaoGrupoEditavel } from "./cartao-grupo";
import { CopiarBotao } from "./copiar-botao";
import { Horas } from "./horas";
import { LinhaPublicador as Linha } from "./linha-publicador";
import { StatusPendente } from "./status-pendente";

// Visão consolidada dos relatórios de um mês, agrupada por grupo de campo.
// Usada pelo secretário (congregação toda) e pelo superintendente (seu grupo).

type RelatorioResumo = Pick<
  Relatorio,
  "publicador_id" | "tipo_servico" | "horas" | "horas_abono" | "estudos" | "participou_ministerio" | "observacoes"
>;

type PessoaResumo = Pick<
  Pessoa,
  "id" | "nome" | "grupo_id" | "pioneiro_regular" | "pioneiro_especial" | "missionario_campo"
>;

type LinhaPublicador = PessoaResumo & { relatorio?: RelatorioResumo };

type GrupoComPublicadores = {
  id: number | null;
  nome: string;
  publicadores: LinhaPublicador[];
};

/**
 * "geral": todos em ordem alfabética; "status": igual, com os pendentes no
 * topo; "categoria": separados em PR, PA e publicadores.
 */
export type ModoVisao = "geral" | "status" | "categoria";

/**
 * Mês da URL, limitado a meses válidos que não estejam no futuro.
 * Sem mês na URL: o último mês fechado.
 */
export function mesDaUrl(valor: string | string[] | undefined): { mes: string; hoje: string } {
  const hoje = mesAtual();
  const mes = mesValido(valor) && valor <= hoje ? valor : ultimoMesFechado();
  return { mes, hoje };
}

export function modoDaUrl(valor: string | string[] | undefined): ModoVisao {
  return valor === "categoria" || valor === "status" ? valor : "geral";
}

/** Monta a URL da página preservando mês e modo. */
function urlVisao(base: string, mes: string, modo: ModoVisao) {
  return modo === "geral" ? `${base}?mes=${mes}` : `${base}?mes=${mes}&modo=${modo}`;
}

export async function VisaoRelatorios({
  mes,
  hoje,
  modo,
  base,
  rotulo,
  congregacaoId,
  grupos: gruposFiltro,
  mostrarObservacoes = false,
  permiteLancar = false,
}: {
  mes: string;
  hoje: string;
  modo: ModoVisao;
  /** Rota da página, usada pelo seletor de mês e pelo alternador de modo. */
  base: string;
  /** Linha acima do título; sem ela, os nomes dos grupos; `null` = nenhuma. */
  rotulo?: string | null;
  congregacaoId: number;
  /** Restringe a estes grupos. Sem filtro: todos, incluindo "Sem grupo". */
  grupos?: Grupo[];
  /** Observações são dirigidas ao secretário; os demais não as veem. */
  mostrarObservacoes?: boolean;
  /** Secretário: o nome de cada pessoa leva ao lançamento/correção do relatório do mês. */
  permiteLancar?: boolean;
}) {
  const { supabase, pessoa } = await getPessoa();

  // O RLS já restringe à congregação do usuário; o filtro explícito documenta
  // a intenção e protege caso uma policy seja ampliada no futuro.
  let pessoasQuery = supabase
    .from("pessoas")
    .select("id, nome, grupo_id, pioneiro_regular, pioneiro_especial, missionario_campo")
    .eq("congregacao_id", congregacaoId)
    .eq("ativo", true)
    .order("nome");
  if (gruposFiltro) pessoasQuery = pessoasQuery.in("grupo_id", gruposFiltro.map((g) => g.id));

  const [gruposRes, pessoasRes, relatoriosRes] = await Promise.all([
    // Sempre todos os grupos da congregação: o total decide o nome exibido.
    supabase
      .from("grupos")
      .select("id, nome, superintendente_id")
      .eq("congregacao_id", congregacaoId)
      .order("nome")
      .overrideTypes<Grupo[], { merge: false }>(),
    pessoasQuery.overrideTypes<PessoaResumo[], { merge: false }>(),
    supabase
      .from("relatorios")
      .select(
        mostrarObservacoes
          ? "publicador_id, tipo_servico, horas, horas_abono, estudos, participou_ministerio, observacoes"
          : "publicador_id, tipo_servico, horas, horas_abono, estudos, participou_ministerio",
      )
      .eq("congregacao_id", congregacaoId)
      .eq("mes", paraData(mes))
      .overrideTypes<RelatorioResumo[], { merge: false }>(),
  ]);

  const erro = gruposRes.error ?? pessoasRes.error ?? relatoriosRes.error;
  if (erro) throw new Error(`Erro ao carregar dados: ${erro.message}`);

  const todosGrupos = gruposRes.data ?? [];
  const idsFiltro = gruposFiltro && new Set(gruposFiltro.map((g) => g.id));
  const gruposExibidos = idsFiltro ? todosGrupos.filter((g) => idsFiltro.has(g.id)) : todosGrupos;
  const nomeExibido = (g: Grupo) =>
    nomeDoGrupo(g.nome, todosGrupos.length, pessoa?.congregacao?.nome);

  const relatorioPorPublicador = new Map(
    (relatoriosRes.data ?? []).map((r) => [r.publicador_id, r]),
  );
  const linhas: LinhaPublicador[] = (pessoasRes.data ?? []).map((p) => ({
    ...p,
    relatorio: relatorioPorPublicador.get(p.id),
  }));

  const grupos: GrupoComPublicadores[] = gruposExibidos.map((g) => ({
    id: g.id,
    nome: nomeExibido(g),
    publicadores: linhas.filter((l) => l.grupo_id === g.id),
  }));
  const idsGrupos = new Set(grupos.map((g) => g.id));
  const semGrupo = linhas.filter((l) => l.grupo_id === null || !idsGrupos.has(l.grupo_id));
  if (semGrupo.length > 0) {
    grupos.push({ id: null, nome: "Sem grupo", publicadores: semGrupo });
  }

  const totalPublicadores = linhas.length;
  const enviados = linhas.filter((l) => l.relatorio).length;
  const percentual = totalPublicadores ? Math.round((enviados / totalPublicadores) * 100) : 0;
  const emAberto = mesEmAndamento(mes);
  // Cards por categoria: relatórios enviados no mês com aquele serviço.
  const daCategoria = (tipo: TipoServico) => linhas.filter((l) => l.relatorio?.tipo_servico === tipo);
  const pr = daCategoria("pioneiro_regular");
  const pa = daCategoria("pioneiro_auxiliar");
  const publicadores = daCategoria("publicador");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {rotulo !== null && (
            <p className="mb-1 text-sm text-slate-500">
              {rotulo ?? gruposExibidos.map(nomeExibido).join(" · ")}
            </p>
          )}
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Relatórios do mês
          </h1>
        </div>
        <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:items-end">
          <SeletorMes
            mes={mes}
            anterior={urlVisao(base, deslocarMes(mes, -1), modo)}
            proximo={deslocarMes(mes, 1) <= hoje ? urlVisao(base, deslocarMes(mes, 1), modo) : null}
          />
          {permiteLancar && (mes === ultimoMesFechado() || mes === mesAtual()) && (
            <LembreteAvulso mes={mes} pendentes={Math.max(0, totalPublicadores - enviados)} />
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* O card inteiro leva à exibição por Status (pendentes no topo). */}
        <Link
          href={urlVisao(base, mes, "status")}
          className="card p-4 transition hover:border-primaria-200 hover:bg-primaria-50/30 sm:p-5"
        >
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Users className="size-4" />
            Relatórios enviados
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
            {enviados}
            <span className="text-lg font-medium text-slate-400">/{totalPublicadores}</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${percentual}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            {totalPublicadores - enviados} {emAberto ? "em aberto" : "pendente(s)"}
          </p>
        </Link>
        <CardCategoria
          icone={<Clock className="size-4" />}
          titulo="Pioneiros regulares"
          valores={[
            { rotulo: "Relatando", valor: pr.length, copia: "quantidade de pioneiros regulares" },
            { rotulo: "Horas", valor: soma(pr, "horas"), copia: "horas dos pioneiros regulares" },
            { rotulo: "Estudos", valor: soma(pr, "estudos"), copia: "estudos dos pioneiros regulares" },
          ]}
          destaque
        />
        <CardCategoria
          icone={<Clock className="size-4" />}
          titulo="Pioneiros auxiliares"
          valores={[
            { rotulo: "Relatando", valor: pa.length, copia: "quantidade de pioneiros auxiliares" },
            { rotulo: "Horas", valor: soma(pa, "horas"), copia: "horas dos pioneiros auxiliares" },
            { rotulo: "Estudos", valor: soma(pa, "estudos"), copia: "estudos dos pioneiros auxiliares" },
          ]}
        />
        <CardCategoria
          icone={<Footprints className="size-4" />}
          titulo="Publicadores"
          valores={[
            { rotulo: "Relatando", valor: publicadores.length, copia: "quantidade de publicadores" },
            { rotulo: "Estudos", valor: soma(publicadores, "estudos"), copia: "estudos dos publicadores" },
          ]}
        />
      </div>

      {grupos.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          Nenhum publicador cadastrado ainda.
        </div>
      ) : (
        <div className="space-y-5">
          <AlternadorModo
            modo={modo}
            hrefs={{
              geral: urlVisao(base, mes, "geral"),
              status: urlVisao(base, mes, "status"),
              categoria: urlVisao(base, mes, "categoria"),
            }}
          />
          {grupos.map((g) => (
            <TabelaGrupo
              key={g.id ?? "sem-grupo"}
              grupo={g}
              emAberto={emAberto}
              modo={modo}
              mesLancamento={permiteLancar ? mes : undefined}
            />
          ))}
          {grupos.length > 1 && <Totais linhas={linhas} />}
        </div>
      )}
    </div>
  );
}

/** Condição no mês: a do relatório enviado ou, se pendente, a do cadastro. */
function tipoServico(linha: LinhaPublicador): TipoServico {
  return (
    linha.relatorio?.tipo_servico ?? servicoIntegral(linha) ?? "publicador"
  );
}

/**
 * Soma de estudos ou de horas. Horas = só as de campo: o abono (LDC) não entra
 * na Visão Congregacional, apenas nos Registros de Publicador.
 */
function soma(linhas: LinhaPublicador[], campo: "horas" | "estudos") {
  return linhas.reduce((acc, l) => acc + (l.relatorio?.[campo] ?? 0), 0);
}

function contarParticipacao(linhas: LinhaPublicador[]) {
  return linhas.filter((l) => l.relatorio?.participou_ministerio).length;
}

/**
 * "Exibir por: [Geral | Status | Categoria de serviço]". `hrefs` dá o link de
 * cada modo; modos sem link não aparecem (os Registros não têm Status). No
 * celular estreito, as opções descem para a linha de baixo.
 */
export function AlternadorModo({
  modo,
  hrefs,
}: {
  modo: ModoVisao;
  hrefs: Partial<Record<ModoVisao, string>>;
}) {
  const opcoes = (
    [
      { valor: "geral", rotulo: "Geral" },
      { valor: "status", rotulo: "Status" },
      { valor: "categoria", rotulo: "Categoria de serviço" },
    ] as const
  ).filter((o) => hrefs[o.valor]);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span id="rotulo-modo" className="text-sm font-medium text-slate-600">
        Exibir por:
      </span>
      <nav aria-labelledby="rotulo-modo" className="card flex items-center gap-1 p-1">
        {opcoes.map((o) => {
          const ativo = o.valor === modo;
          return (
            <Link
              key={o.valor}
              href={hrefs[o.valor]!}
              aria-current={ativo ? "page" : undefined}
              className={`rounded-2xl px-3 py-2 text-sm font-medium whitespace-nowrap transition ${
                ativo
                  ? "bg-primaria-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {o.rotulo}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

/**
 * Card de uma categoria de serviço: quantidade relatando, horas e estudos,
 * cada valor com o próprio botão de copiar.
 */
function CardCategoria({
  icone,
  titulo,
  valores,
  destaque,
}: {
  icone: React.ReactNode;
  titulo: string;
  /** `copia`: nome do valor para a dica do botão de copiar. */
  valores: { rotulo: string; valor: number; copia: string }[];
  destaque?: boolean;
}) {
  return (
    <div className={destaque ? "rounded-2xl bg-primaria-600 p-4 text-white shadow-sm sm:p-5" : "card p-4 sm:p-5"}>
      <p className={`flex items-center gap-1.5 text-xs font-medium ${destaque ? "text-primaria-100" : "text-slate-500"}`}>
        {icone}
        {titulo}
      </p>
      {/* Número e nome numa linha ("2 Relatando"), copiar no canto direito. */}
      <ul className="mt-2 space-y-1">
        {valores.map((v) => (
          <li key={v.rotulo} className="flex items-center justify-between gap-2">
            <span className="flex items-baseline gap-2">
              <span className="min-w-[2ch] text-lg font-semibold tracking-tight tabular-nums sm:text-xl">
                {v.valor.toLocaleString("pt-BR")}
              </span>
              <span className={`text-xs ${destaque ? "text-primaria-100" : "text-slate-500"}`}>{v.rotulo}</span>
            </span>
            <CopiarBotao valor={v.valor} rotulo={v.copia} claro={destaque} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Totais da congregação (com mais de um grupo), abaixo do último grupo. */
function Totais({ linhas }: { linhas: LinhaPublicador[] }) {
  const valores = [
    { rotulo: "Participaram", valor: contarParticipacao(linhas), icone: Footprints },
    { rotulo: "Horas", valor: soma(linhas, "horas"), icone: Clock },
    { rotulo: "Estudos bíblicos", valor: soma(linhas, "estudos"), icone: BookOpen },
  ];
  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-slate-100 bg-slate-50/60 px-4 py-3 font-semibold sm:px-5">Totais</h2>
      <dl className="grid grid-cols-3 divide-x divide-slate-100">
        {valores.map(({ rotulo, valor, icone: Icone }) => (
          <div key={rotulo} className="px-4 py-3 sm:px-5">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Icone className="hidden size-4 sm:block" />
              {rotulo}
            </dt>
            <dd className="mt-1 flex items-center gap-2">
              <span className="text-xl font-semibold tracking-tight tabular-nums">{valor.toLocaleString("pt-BR")}</span>
              <CopiarBotao valor={valor} rotulo={`total de ${rotulo.toLowerCase()}`} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Número com botão de copiar ao lado (subtotais por categoria). */
function Copiavel({
  valor,
  rotulo,
  sufixo,
  alinharDireita,
}: {
  valor: number;
  rotulo: string;
  sufixo?: string;
  alinharDireita?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-2 whitespace-nowrap ${alinharDireita ? "justify-end" : ""}`}
    >
      <span className="tabular-nums">
        {valor.toLocaleString("pt-BR")}
        {sufixo && <span className="font-normal text-slate-500"> {sufixo}</span>}
      </span>
      <CopiarBotao valor={valor} rotulo={rotulo} />
    </span>
  );
}

function ColunaRelatorio({ linha }: { linha: LinhaPublicador }) {
  const r = linha.relatorio;
  if (!r) return <span className="text-slate-300">—</span>;

  if (ehPioneiro(r.tipo_servico)) {
    return (
      <Horas horas={r.horas} />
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

function LinhaTabela({
  linha,
  emAberto,
  mostrarSigla,
  mesLancamento,
}: {
  linha: LinhaPublicador;
  emAberto: boolean;
  mostrarSigla: boolean;
  /** Quando informado, o nome é um link para lançar/corrigir o relatório deste mês. */
  mesLancamento?: string;
}) {
  const tipo = tipoServico(linha);
  const sigla = mostrarSigla ? SIGLA_SERVICO[tipo] : undefined;

  return (
    <Linha
      colunas={4}
      observacoes={linha.relatorio?.observacoes}
      nome={
        <>
          {mesLancamento ? (
            <Link
              href={`/secretario/registros/${linha.id}?ano=${anoDeServico(mesLancamento)}&mes=${mesLancamento}`}
              title={linha.relatorio ? "Corrigir relatório" : "Lançar relatório"}
              className="decoration-slate-300 underline-offset-4 hover:text-primaria-700 hover:underline"
            >
              {linha.nome}
            </Link>
          ) : (
            linha.nome
          )}
          {sigla && (
            <span
              title={ROTULO_SERVICO[tipo]}
              className="rounded bg-primaria-50 px-1.5 py-0.5 text-[10px] font-semibold text-primaria-700"
            >
              {sigla}
            </span>
          )}
        </>
      }
    >
      <td className="px-2 py-3">
        {linha.relatorio ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20">
            <CircleCheck className="size-3.5" />
            <span className="hidden sm:inline">Enviado</span>
          </span>
        ) : (
          <StatusPendente emAberto={emAberto} compacto />
        )}
      </td>
      <td className="px-2 py-3">
        <ColunaRelatorio linha={linha} />
      </td>
      <td className="px-4 py-3 text-right tabular-nums sm:px-5">
        {linha.relatorio ? linha.relatorio.estudos : <span className="text-slate-300">—</span>}
      </td>
    </Linha>
  );
}

/** Larguras fixas: mantêm as colunas alinhadas entre as tabelas de cada categoria. */
function Colunas() {
  return (
    <colgroup>
      <col className="w-[40%]" />
      <col className="w-[18%]" />
      <col className="w-[24%]" />
      <col className="w-[18%]" />
    </colgroup>
  );
}

/** Títulos das colunas. Nos quadros por categoria, o nome da categoria ocupa a 1ª coluna. */
function CabecalhoColunas({ categoria }: { categoria?: string }) {
  return (
    <thead className={categoria ? "border-b border-slate-200 bg-slate-50" : undefined}>
      <tr className="text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
        {categoria ? (
          <th scope="col" className="px-4 py-2.5 font-semibold text-slate-800 sm:px-5">
            {categoria}
          </th>
        ) : (
          <th className="px-4 py-2.5 font-medium sm:px-5">Publicador</th>
        )}
        <th className="px-2 py-2.5 font-medium">Status</th>
        <th className="px-2 py-2.5 font-medium">Relatório</th>
        <th className="px-4 py-2.5 text-right font-medium sm:px-5">Estudos</th>
      </tr>
    </thead>
  );
}

function TabelaGrupo({
  grupo,
  emAberto,
  modo,
  mesLancamento,
}: {
  grupo: GrupoComPublicadores;
  emAberto: boolean;
  modo: ModoVisao;
  mesLancamento?: string;
}) {
  const enviados = grupo.publicadores.filter((p) => p.relatorio).length;
  const participaram = contarParticipacao(grupo.publicadores);
  const horas = soma(grupo.publicadores, "horas");
  const estudos = soma(grupo.publicadores, "estudos");

  const linhaTotal = (
    <tr className="font-semibold">
      <td className="px-4 py-3 sm:px-5" colSpan={2}>
        {modo !== "categoria" ? (
          "Subtotal"
        ) : (
          <>
            Total{" "}
            <span className="font-normal text-slate-500">
              · {enviados} {enviados === 1 ? "relatório" : "relatórios"}
            </span>
          </>
        )}
      </td>
      <td className="px-2 py-3 text-xs font-medium whitespace-nowrap text-slate-600">
        {participaram} participaram{horas > 0 && ` · ${horas} hrs`}
      </td>
      <td className="px-4 py-3 text-right tabular-nums sm:px-5">{estudos}</td>
    </tr>
  );

  // Status: pendentes no topo, cada parte em ordem alfabética (a lista já vem por nome).
  const ordenados =
    modo === "status"
      ? [...grupo.publicadores.filter((p) => !p.relatorio), ...grupo.publicadores.filter((p) => p.relatorio)]
      : grupo.publicadores;
  const resumo = `${enviados} de ${grupo.publicadores.length} enviaram`;

  const conteudo =
      grupo.publicadores.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-slate-500">
          Nenhum publicador neste grupo.
        </p>
      ) : modo !== "categoria" ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <CabecalhoColunas />
            <tbody className="divide-y divide-slate-100">
              {ordenados.map((p) => (
                <LinhaTabela
                  key={p.id}
                  linha={p}
                  emAberto={emAberto}
                  mostrarSigla
                  mesLancamento={mesLancamento}
                />
              ))}
            </tbody>
            <tfoot className="border-t border-slate-200 bg-slate-50/60">{linhaTotal}</tfoot>
          </table>
        </div>
      ) : (
        <>
          <div className="space-y-4 p-2 sm:p-3">
            {CATEGORIAS_SERVICO.map((c) => {
              const linhas = grupo.publicadores.filter((p) => tipoServico(p) === c.tipo);
              if (!c.sempre && linhas.length === 0) return null;
              return (
                <QuadroCategoria
                  mesLancamento={mesLancamento}
                  key={c.tipo}
                  tipo={c.tipo}
                  titulo={c.titulo}
                  linhas={linhas}
                  emAberto={emAberto}
                />
              );
            })}
          </div>
          <div className="overflow-x-auto border-t border-slate-200 bg-slate-50/60">
            <table className="w-full min-w-[34rem] table-fixed text-sm">
              <Colunas />
              <tbody>{linhaTotal}</tbody>
            </table>
          </div>
        </>
      );

  // Secretário: menu ⋮ com "Editar relatórios do mês".
  if (mesLancamento) {
    return (
      <CartaoGrupoEditavel
        nome={grupo.nome}
        resumo={resumo}
        mes={mesLancamento}
        rotuloMes={rotuloMes(mesLancamento)}
        pessoas={grupo.publicadores.map((p) => ({
          id: p.id,
          nome: p.nome,
          relatorio: p.relatorio && {
            tipo_servico: p.relatorio.tipo_servico,
            horas: p.relatorio.horas,
            horas_abono: p.relatorio.horas_abono,
            estudos: p.relatorio.estudos,
            participou_ministerio: p.relatorio.participou_ministerio,
          },
        }))}
      >
        {conteudo}
      </CartaoGrupoEditavel>
    );
  }

  return (
    <section className="card overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
        <h2 className="font-semibold">{grupo.nome}</h2>
        <span className="text-xs text-slate-500">{resumo}</span>
      </header>
      {conteudo}
    </section>
  );
}

/**
 * Uma categoria no modo "Por categoria": quadro próprio com título, colunas,
 * pessoas e subtotal copiável. A quantidade é a de relatórios enviados —
 * o número que vai para a filial.
 */
function QuadroCategoria({
  tipo,
  titulo,
  linhas,
  emAberto,
  mesLancamento,
}: {
  tipo: TipoServico;
  titulo: string;
  linhas: LinhaPublicador[];
  emAberto: boolean;
  mesLancamento?: string;
}) {
  const enviados = linhas.filter((l) => l.relatorio).length;
  const faltam = linhas.length - enviados;
  const pioneiros = ehPioneiro(tipo);
  const rotulo = titulo.toLowerCase();

  return (
    <div className="overflow-x-auto border border-slate-200 bg-white">
      <table className="w-full min-w-[34rem] table-fixed text-sm">
        <Colunas />
        <CabecalhoColunas categoria={titulo} />
        <tbody className="divide-y divide-slate-100">
          {linhas.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-4 py-3 text-sm text-slate-400 sm:px-5">
                Nenhum neste mês.
              </td>
            </tr>
          ) : (
            linhas.map((p) => (
              <LinhaTabela
                key={p.id}
                linha={p}
                emAberto={emAberto}
                mostrarSigla={false}
                mesLancamento={mesLancamento}
              />
            ))
          )}
        </tbody>
        <tfoot className="border-t border-slate-200 bg-primaria-50/40 font-semibold text-slate-900">
          <tr>
            <td className="px-4 py-3.5 sm:px-5" colSpan={2}>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Copiavel
                  valor={enviados}
                  rotulo={`Quantidade de ${rotulo}`}
                  sufixo={enviados === 1 ? "relatório" : "relatórios"}
                />
                {faltam > 0 && (
                  <span className="text-xs font-normal text-slate-500">
                    ({faltam} {emAberto ? "em aberto" : faltam === 1 ? "pendente" : "pendentes"})
                  </span>
                )}
              </span>
            </td>
            <td className="px-2 py-3.5">
              {pioneiros ? (
                <Copiavel valor={soma(linhas, "horas")} rotulo={`Horas de ${rotulo}`} sufixo="hrs" />
              ) : (
                <Copiavel
                  valor={contarParticipacao(linhas)}
                  rotulo="Publicadores que participaram"
                  sufixo="participaram"
                />
              )}
            </td>
            <td className="px-4 py-3.5 text-right sm:px-5">
              <Copiavel valor={soma(linhas, "estudos")} rotulo={`Estudos de ${rotulo}`} alinharDireita />
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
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
        <div className="skeleton h-11 w-80 max-w-full" />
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
