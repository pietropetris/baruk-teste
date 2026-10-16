import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  Gauge,
  Hourglass,
  Target,
} from "lucide-react";
import { getPessoa } from "@/lib/pessoa";
import { ehSecretario, getAcessos, veTodosRegistros } from "@/lib/permissoes";
import { nomeDoGrupo } from "@/lib/grupos";
import {
  anoDeServico,
  mesAtual,
  mesEmAndamento,
  mesesDoAnoDeServico,
  paraData,
  rotuloAnoDeServico,
  rotuloMesTitulo,
} from "@/lib/mes";
import { REQUISITO_PIONEIRO_REGULAR, resumoPioneiro } from "@/lib/registro";
import {
  ehPioneiro,
  ROTULO_DESIGNACAO,
  ROTULO_ESPERANCA,
  ROTULO_SERVICO,
  ROTULO_SEXO,
  servicoIntegral,
  SIGLA_SERVICO,
  type DadosS21,
  type Pessoa,
  type Relatorio,
  type ServicoIntegral,
} from "@/lib/types";
import { abonoContado, horasContadas } from "@/lib/abono";
import { Horas } from "../_visao/horas";
import { StatusPendente } from "../_visao/status-pendente";
import { anoMaisAntigo } from "./ano-mais-antigo";
import { TabelaEditavel } from "./tabela-editavel";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PessoaRegistro = Pick<
  Pessoa,
  | "id"
  | "nome"
  | "designacao"
  | "pioneiro_regular"
  | "pioneiro_especial"
  | "missionario_campo"
  | "grupo_id"
  | "ativo"
  | "congregacao_id"
> &
  DadosS21;

type RelatorioRegistro = Pick<
  Relatorio,
  "mes" | "tipo_servico" | "horas" | "horas_abono" | "estudos" | "participou_ministerio" | "enviado_em"
> & { observacoes?: string | null };

/**
 * Ficha do Registro de Publicador. Somente leitura em /registros/[id];
 * editável pelo secretário em /secretario/registros/[id].
 */
export async function Registro({
  id,
  anoParam,
  base,
  editavel = false,
  mesParam,
}: {
  id: string;
  anoParam: string | string[] | undefined;
  /** Rota da lista de registros (link de volta e troca de ano). */
  base: string;
  /** Secretário: cada mês ganha o editor de relatório e observação. */
  editavel?: boolean;
  /** Mês ("YYYY-MM") cujo editor já abre aberto (ex.: vindo da Visão Congregacional). */
  mesParam?: string | string[] | undefined;
}) {
  if (!UUID.test(id)) notFound();
  const { supabase, pessoa: leitor } = await getPessoa();
  if (!leitor) notFound();

  // O RLS só devolve a pessoa a quem pode ver o registro: ela mesma, o
  // superintendente do grupo, ou secretário/coordenador/SS da congregação.
  const { data: pessoa, error } = await supabase
    .from("pessoas")
    .select(
      "id, nome, designacao, pioneiro_regular, pioneiro_especial, missionario_campo, grupo_id, ativo, congregacao_id, sexo, esperanca, data_nascimento, data_batismo",
    )
    .eq("id", id)
    .maybeSingle<PessoaRegistro>();
  if (error) throw new Error(`Erro ao carregar registro: ${error.message}`);
  if (!pessoa) notFound();

  const integral = servicoIntegral(pessoa);
  // Dados do S-21 (sexo, esperança, datas): comissão de serviço e SG do grupo.
  const mostrarDadosS21 = leitor.id !== pessoa.id || veTodosRegistros(leitor);

  const anoAtual = anoDeServico(mesAtual());
  const anoNumero = Number(anoParam);
  const ano =
    typeof anoParam === "string" && Number.isInteger(anoNumero) && anoNumero >= 2000 && anoNumero <= anoAtual
      ? anoNumero
      : anoAtual;
  const meses = mesesDoAnoDeServico(ano);

  const proprio = leitor.id === pessoa.id;
  // Observações do publicador (enviadas no relatório): o secretário vê todas;
  // a própria pessoa vê as suas só nos meses em que foi pioneira.
  const buscarObsPublicador = ehSecretario(leitor) || proprio;
  const obsPublicadorVisivel = (r: RelatorioRegistro) =>
    ehSecretario(leitor) || (proprio && ehPioneiro(r.tipo_servico));
  // Observações do secretário (registro oficial): comissão de serviço e o
  // superintendente do grupo. O RLS já filtra; o publicador não vê as suas.
  const mostrarObsSecretario = !proprio || veTodosRegistros(leitor);

  const [relatoriosRes, gruposRes, acessos, obsSecretarioRes] = await Promise.all([
    supabase
      .from("relatorios")
      .select(
        buscarObsPublicador
          ? "mes, tipo_servico, horas, horas_abono, estudos, participou_ministerio, enviado_em, observacoes"
          : "mes, tipo_servico, horas, horas_abono, estudos, participou_ministerio, enviado_em",
      )
      .eq("publicador_id", pessoa.id)
      .gte("mes", paraData(meses[0]))
      .lte("mes", paraData(meses[11]))
      .order("mes")
      .overrideTypes<RelatorioRegistro[], { merge: false }>(),
    supabase
      .from("grupos")
      .select("id, nome")
      .eq("congregacao_id", pessoa.congregacao_id)
      .overrideTypes<{ id: number; nome: string }[], { merge: false }>(),
    getAcessos(),
    mostrarObsSecretario
      ? supabase
          .from("observacoes_registro")
          .select("mes, texto")
          .eq("publicador_id", pessoa.id)
          .gte("mes", paraData(meses[0]))
          .lte("mes", paraData(meses[11]))
          .overrideTypes<{ mes: string; texto: string }[], { merge: false }>()
      : { data: [], error: null },
  ]);
  if (relatoriosRes.error) throw new Error(`Erro ao carregar relatórios: ${relatoriosRes.error.message}`);

  const relatorios = relatoriosRes.data ?? [];
  const porMes = new Map(relatorios.map((r) => [r.mes.slice(0, 7), r]));
  // Sem a migração 010 a tabela não existe: segue sem observações do secretário.
  if (obsSecretarioRes.error) console.error("Observações do secretário:", obsSecretarioRes.error.message);
  const obsSecretario = new Map((obsSecretarioRes.data ?? []).map((o) => [o.mes.slice(0, 7), o.texto]));
  const mesAberto = typeof mesParam === "string" ? mesParam : undefined;
  const grupos = gruposRes.data ?? [];
  const grupo = grupos.find((g) => g.id === pessoa.grupo_id);
  const nomeGrupo = grupo ? nomeDoGrupo(grupo.nome, grupos.length, leitor.congregacao?.nome) : "Sem grupo";

  const foiPR = relatorios.some((r) => r.tipo_servico === "pioneiro_regular");
  const mostrarMetas = foiPR || (pessoa.pioneiro_regular && ano === anoAtual);
  const resumo = mostrarMetas ? resumoPioneiro(ano, relatorios) : null;

  const hoje = mesAtual();
  // Horas que contam: campo + abono (LDC) até o limite mensal.
  const totalHoras = relatorios.reduce((acc, r) => acc + horasContadas(r.horas, r.horas_abono), 0);
  const totalLdc = relatorios.reduce((acc, r) => acc + abonoContado(r.horas, r.horas_abono), 0);
  const totalEstudos = relatorios.reduce((acc, r) => acc + r.estudos, 0);
  const colunas = editavel ? 6 : 5;

  const cabecalho = (
    <>
      <th className="px-4 py-2.5 sm:px-5">Mês</th>
      <th className="px-2 py-2.5">Status</th>
      <th className="px-2 py-2.5">Serviço</th>
      <th className="px-2 py-2.5">Relatório</th>
      <th className="px-4 py-2.5 text-right sm:px-5">Estudos</th>
    </>
  );
  const rodape = (
    <>
      <td className="px-4 py-3 sm:px-5" colSpan={2}>
        Total{" "}
        <span className="font-normal text-slate-500">
          · {relatorios.length} de 12 {relatorios.length === 1 ? "relatório" : "relatórios"}
        </span>
      </td>
      <td className="px-2 py-3" />
      <td className="px-2 py-3 tabular-nums">
        {totalHoras > 0 ? (
          <span className="whitespace-nowrap">
            {totalHoras} <span className="font-normal text-slate-500">hrs</span>
            {totalLdc > 0 && (
              <span className="text-xs font-medium text-primaria-600"> ({totalLdc} LDC)</span>
            )}
          </span>
        ) : (
          <span className="text-slate-300">—</span>
        )}
      </td>
      <td className="px-4 py-3 text-right tabular-nums sm:px-5">{totalEstudos}</td>
    </>
  );
  const linhas = meses.map((m) => {
    const r = porMes.get(m);
    const futuro = m > hoje;
    return {
      mes: m,
      rotulo: rotuloMesTitulo(m),
      futuro,
      relatorio: r,
      observacaoSecretario: obsSecretario.get(m),
      celulas: <CelulasMes mes={m} relatorio={r} futuro={futuro} anoEncerrado={ano < anoAtual} />,
      extras: (
        <ObservacoesMes
          colunas={colunas}
          publicador={r && obsPublicadorVisivel(r) ? r.observacoes : null}
          secretario={obsSecretario.get(m)}
        />
      ),
    };
  });

  const urlAno = (a: number) =>
    a === anoAtual ? `${base}/${pessoa.id}` : `${base}/${pessoa.id}?ano=${a}`;
  const botao =
    "flex size-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900";

  return (
    <div className="space-y-6">
      {acessos.registros !== "proprio" && (
        <Link
          href={base}
          className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
        >
          <ChevronLeft className="size-4" />
          Registros de Publicador
        </Link>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">
            {proprio ? "Meu registro de publicador" : "Registro de publicador"}
          </p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            {pessoa.nome}
            {integral && (
              <span
                title={ROTULO_SERVICO[integral]}
                className="rounded bg-primaria-50 px-2 py-0.5 text-xs font-semibold text-primaria-700"
              >
                {SIGLA_SERVICO[integral]}
              </span>
            )}
            {!pessoa.ativo && (
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                Desativado
              </span>
            )}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {ROTULO_DESIGNACAO[pessoa.designacao]} · {nomeGrupo}
          </p>
        </div>

        <div>
          <div className="card flex items-center gap-1 p-1">
            <Link href={urlAno(ano - 1)} className={botao} aria-label="Ano de serviço anterior">
              <ChevronLeft className="size-4" />
            </Link>
            <span className="min-w-44 px-2 text-center text-sm font-medium">
              Ano de serviço {rotuloAnoDeServico(ano)}
            </span>
            {ano < anoAtual ? (
              <Link href={urlAno(ano + 1)} className={botao} aria-label="Próximo ano de serviço">
                <ChevronRight className="size-4" />
              </Link>
            ) : (
              <span className={`${botao} pointer-events-none opacity-30`} aria-hidden>
                <ChevronRight className="size-4" />
              </span>
            )}
          </div>
        </div>
      </div>

      {mostrarDadosS21 && <DadosRegistro pessoa={pessoa} integral={integral} />}

      {resumo && (
        <section aria-label="Metas de pioneiro regular" className="grid grid-cols-2 gap-3">
          <Cartao
            icone={<Clock className="size-4" />}
            rotulo="Total de horas no ano"
            valor={resumo.totalHoras.toLocaleString("pt-BR")}
            detalhe={`${resumo.mesesRelatados} ${resumo.mesesRelatados === 1 ? "mês relatado" : "meses relatados"} como PR`}
            destaque
          />
          <Cartao
            icone={<Gauge className="size-4" />}
            rotulo="Média por mês"
            valor={formatarMedia(resumo.mediaMensal)}
            detalhe="horas por mês relatado"
          />
          <Cartao
            icone={<Target className="size-4" />}
            rotulo={`Faltam para ${REQUISITO_PIONEIRO_REGULAR} horas`}
            valor={resumo.faltam === 0 ? "Cumprido" : resumo.faltam.toLocaleString("pt-BR")}
            detalhe={resumo.faltam === 0 ? "Requisito anual alcançado" : "horas"}
          />
          <Cartao
            icone={<Hourglass className="size-4" />}
            rotulo="Média necessária"
            valor={
              resumo.faltam === 0
                ? "—"
                : resumo.mediaNecessaria === null
                  ? "Ano encerrado"
                  : formatarMedia(resumo.mediaNecessaria)
            }
            detalhe={
              resumo.faltam === 0 || resumo.mediaNecessaria === null
                ? undefined
                : `horas por mês nos ${resumo.mesesRestantes} ${resumo.mesesRestantes === 1 ? "mês restante" : "meses restantes"}`
            }
          />
        </section>
      )}

      {editavel ? (
        <TabelaEditavel
          pessoaId={pessoa.id}
          servicoIntegral={integral}
          pessoaNome={pessoa.nome}
          anoMinimo={await anoMaisAntigo(supabase, pessoa.congregacao_id, anoAtual, pessoa.id)}
          anoAtual={anoAtual}
          mesAberto={mesAberto}
          cabecalho={cabecalho}
          linhas={linhas}
          rodape={rodape}
        />
      ) : (
        <section className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                  {cabecalho}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {linhas.map((l) => (
                  <Fragment key={l.mes}>
                    <tr className={l.futuro ? "text-slate-400" : undefined}>{l.celulas}</tr>
                    {l.extras}
                  </Fragment>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50/60 font-semibold">
                <tr>{rodape}</tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

/** As células de um mês (sem a <tr>, para servir também à linha editável). */
function CelulasMes({
  mes,
  relatorio: r,
  futuro,
  anoEncerrado,
}: {
  mes: string;
  relatorio?: RelatorioRegistro;
  futuro: boolean;
  anoEncerrado: boolean;
}) {
  const vazio = <span className="text-slate-300">—</span>;

  return (
    <>
      <td className="px-4 py-3 font-medium sm:px-5">{rotuloMesTitulo(mes)}</td>
      <td className="px-2 py-3">
        {r ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20">
            <CircleCheck className="size-3.5" />
            Enviado
          </span>
        ) : futuro ? (
          vazio
        ) : (
          <StatusPendente emAberto={mesEmAndamento(mes)} naoEnviado={anoEncerrado} />
        )}
      </td>
      <td className="px-2 py-3 text-slate-600">{r ? ROTULO_SERVICO[r.tipo_servico] : vazio}</td>
      <td className="px-2 py-3">
        {!r ? (
          vazio
        ) : ehPioneiro(r.tipo_servico) ? (
          <Horas horas={r.horas} abono={r.horas_abono} />
        ) : r.participou_ministerio ? (
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-emerald-700 ring-1 ring-emerald-600/20">
            Participou
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-slate-500 ring-1 ring-slate-400/20">
            Não participou
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-right tabular-nums sm:px-5">{r ? r.estudos : vazio}</td>
    </>
  );
}

/** Linhas cinza com as observações do mês, quando visíveis para quem lê. */
function ObservacoesMes({
  colunas,
  publicador,
  secretario,
}: {
  colunas: number;
  publicador?: string | null;
  secretario?: string | null;
}) {
  return (
    <>
      {secretario && (
        <tr className="bg-slate-50">
          <td
            colSpan={colunas}
            className="px-4 py-2.5 align-middle text-sm whitespace-pre-line text-slate-600 sm:px-5"
          >
            <span className="font-medium text-slate-700">Observação do secretário: </span>
            {secretario}
          </td>
        </tr>
      )}
      {publicador && (
        <tr className="bg-slate-50">
          <td
            colSpan={colunas}
            className="px-4 py-2.5 align-middle text-sm whitespace-pre-line text-slate-600 sm:px-5"
          >
            <span className="font-medium text-slate-700">Observação do publicador: </span>
            {publicador}
          </td>
        </tr>
      )}
    </>
  );
}

/** Cabeçalho do S-21: dados pessoais e privilégios (somente leitura). */
function DadosRegistro({
  pessoa,
  integral,
}: {
  pessoa: PessoaRegistro;
  integral: ServicoIntegral | null;
}) {
  const data = (iso: string | null) =>
    iso ? iso.split("-").reverse().join("/") : <span className="text-slate-300">—</span>;
  const itens: { rotulo: string; valor: React.ReactNode }[] = [
    { rotulo: "Data de nascimento", valor: data(pessoa.data_nascimento) },
    { rotulo: "Data de batismo", valor: data(pessoa.data_batismo) },
    {
      rotulo: "Sexo",
      valor: pessoa.sexo ? ROTULO_SEXO[pessoa.sexo] : <span className="text-slate-300">—</span>,
    },
    { rotulo: "Esperança", valor: ROTULO_ESPERANCA[pessoa.esperanca] },
    { rotulo: "Designação", valor: ROTULO_DESIGNACAO[pessoa.designacao] },
    { rotulo: "Tempo integral", valor: integral ? ROTULO_SERVICO[integral] : "—" },
  ];

  return (
    <section aria-label="Dados do registro" className="card p-4 sm:p-5">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
        {itens.map((i) => (
          <div key={i.rotulo}>
            <dt className="text-xs text-slate-500">{i.rotulo}</dt>
            <dd className="mt-0.5 font-medium text-slate-900">{i.valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Cartao({
  icone,
  rotulo,
  valor,
  detalhe,
  destaque,
}: {
  icone: React.ReactNode;
  rotulo: string;
  valor: string;
  detalhe?: string;
  destaque?: boolean;
}) {
  return (
    <div className={destaque ? "rounded-2xl bg-primaria-600 p-4 text-white shadow-sm sm:p-5" : "card p-4 sm:p-5"}>
      <p
        className={`flex items-center gap-1.5 text-xs font-medium ${destaque ? "text-primaria-100" : "text-slate-500"}`}
      >
        {icone}
        {rotulo}
      </p>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{valor}</p>
      {detalhe && (
        <p className={`mt-1 text-xs ${destaque ? "text-primaria-100" : "text-slate-500"}`}>{detalhe}</p>
      )}
    </div>
  );
}

function formatarMedia(valor: number | null): string {
  if (valor === null) return "—";
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}
