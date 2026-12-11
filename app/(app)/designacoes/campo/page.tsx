import { Suspense } from "react";
import type { Metadata } from "next";
import { motivoSaidaAnulada, ordenarSaidas, saidaValeNaSemana, type Saida } from "@/lib/designacoes/campo";
import { getBaseDesignacoes, getSemana, type BaseDesignacoes } from "@/lib/designacoes/dados";
import { quantasSemanas, semanaDaUrl } from "@/lib/designacoes/semana";
import { getPessoa } from "@/lib/pessoa";
import type { TerritorioDaSaida, TerritorioOpcao } from "@/lib/territorios/tipos";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { BlocoSemana, listaSemanas, MaisSemanas } from "../_componentes/bloco-semana";
import { Cabecalho, RodapeAcoes } from "../_componentes/cabecalho";
import { Campo } from "../_componentes/campo";

export const metadata: Metadata = { title: "Reuniões de campo" };

const CAMINHO = "/designacoes/campo";

export default function CampoPage({ searchParams }: PageProps<"/designacoes/campo">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {searchParams.then(({ semana, semanas }) => (
        <Conteudo semanaParam={semana} semanasParam={semanas} />
      ))}
    </Suspense>
  );
}

async function Conteudo({
  semanaParam,
  semanasParam,
}: {
  semanaParam: string | string[] | undefined;
  semanasParam: string | string[] | undefined;
}) {
  const base = await getBaseDesignacoes();
  if (!base) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  // Depois de carregar o cadastro (leitura dinâmica): a semana padrão usa a data de hoje.
  const semana = semanaDaUrl(semanaParam);
  const quantas = quantasSemanas(semanasParam);
  const partesAgora = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const pa = (t: string) => partesAgora.find((x) => x.type === t)?.value ?? "00";
  const agora = {
    hoje: `${pa("year")}-${pa("month")}-${pa("day")}`,
    minutos: Number(pa("hour")) * 60 + Number(pa("minute")),
  };
  const { supabase, congregacaoId } = base;

  const [saidasRes, podeRes, { pessoa }, gruposRes] = await Promise.all([
    supabase
      .from("saidas_campo")
      .select(
        "id, dia_semana, horario, duracao_minutos, local, alternancia_inicio, alternancia_local, dirigente_fixo_id, grupo_id, encontro_id, encontro_dirigente_fixo_id, data, descricao, visita",
      )
      .eq("congregacao_id", congregacaoId)
      .overrideTypes<Saida[], { merge: false }>(),
    supabase.rpc("posso_designar_territorio"),
    getPessoa(),
    supabase
      .from("grupos")
      .select("id, nome")
      .eq("congregacao_id", congregacaoId)
      .order("nome")
      .overrideTypes<{ id: number; nome: string }[], { merge: false }>(),
  ]);
  if (saidasRes.error) throw new Error(`Erro ao carregar as reuniões de campo: ${saidasRes.error.message}`);

  // Lista de territórios para designar (migração 033). Falha aqui não derruba a tela.
  const podeDesignarTerritorio = podeRes.data === true;
  let opcoes: TerritorioOpcao[] = [];
  if (podeDesignarTerritorio) {
    const r = await supabase.rpc("territorios_para_campo");
    if (r.error) console.error("Erro ao carregar os territórios:", r.error.message);
    opcoes = (r.data ?? []) as TerritorioOpcao[];
  }
  const saidas = ordenarSaidas(saidasRes.data ?? []);
  const grupos = gruposRes.data ?? [];

  return (
    <div className="space-y-5">
      <Cabecalho titulo="Reuniões de campo" caminho={CAMINHO} semana={semana} semanas={quantas} />
      {listaSemanas(semana, quantas).map((s) => (
        <Semana
          key={s}
          semana={s}
          varias={quantas > 1}
          base={base}
          saidas={saidas}
          grupos={grupos}
          opcoes={opcoes}
          podeDesignarTerritorio={podeDesignarTerritorio}
          minhaPessoa={pessoa?.id ?? null}
          agora={agora}
        />
      ))}
      {quantas > 1 && <MaisSemanas caminho={CAMINHO} semana={semana} quantas={quantas} />}
      <div className={quantas === 1 ? "lg:hidden" : undefined}>
        <RodapeAcoes caminho={CAMINHO} semana={semana} semanas={quantas} podeMultiplas={base.areas.has("campo")} />
      </div>
    </div>
  );
}

async function Semana({
  semana,
  varias,
  base,
  saidas,
  grupos,
  opcoes,
  podeDesignarTerritorio,
  minhaPessoa,
  agora,
}: {
  semana: string;
  varias: boolean;
  base: BaseDesignacoes;
  saidas: Saida[];
  grupos: { id: number; nome: string }[];
  opcoes: TerritorioOpcao[];
  podeDesignarTerritorio: boolean;
  minhaPessoa: string | null;
  agora: { hoje: string; minutos: number };
}) {
  const { supabase, congregacaoId } = base;
  const dadosSemana = await getSemana(semana);
  const evento = {
    evento: dadosSemana.evento,
    assembleia_data: dadosSemana.assembleiaData,
  };
  const [designacoesRes, territoriosRes, encontrosRes] = await Promise.all([
    supabase
      .from("designacoes_campo")
      .select("saida_id, dirigente_id")
      .eq("congregacao_id", congregacaoId)
      .eq("semana", semana)
      .overrideTypes<{ saida_id: number; dirigente_id: string | null }[], { merge: false }>(),
    supabase.rpc("territorios_da_semana", { semana_ref: semana }),
    supabase
      .from("encontros_dirigentes")
      .select("encontro_id, dirigente_id")
      .eq("congregacao_id", congregacaoId)
      .eq("semana", semana)
      .overrideTypes<{ encontro_id: string; dirigente_id: string | null }[], { merge: false }>(),
  ]);
  if (encontrosRes.error) console.error("Erro ao carregar os dirigentes das saídas:", encontrosRes.error.message);
  if (designacoesRes.error) throw new Error(`Erro ao carregar as reuniões de campo: ${designacoesRes.error.message}`);
  if (territoriosRes.error) console.error("Erro ao carregar os territórios da semana:", territoriosRes.error.message);
  const territorios = Object.fromEntries(
    ((territoriosRes.data ?? []) as TerritorioDaSaida[]).map((x) => [x.saida_id, x]),
  );

  return (
    <BlocoSemana semana={semana} varias={varias}>
      <Campo
        key={semana}
        semana={semana}
        saidas={saidas.filter((x) => saidaValeNaSemana(x, semana, evento))}
        anuladas={saidas.flatMap((x) => {
          // Só as que valeriam na semana se não fosse o evento.
          const motivo = saidaValeNaSemana(x, semana, null) ? motivoSaidaAnulada(x, semana, evento) : null;
          return motivo ? [{ saida: x, motivo }] : [];
        })}
        evento={dadosSemana.evento}
        grupos={grupos}
        dirigentesEncontro={Object.fromEntries((encontrosRes.data ?? []).map((e) => [e.encontro_id, e.dirigente_id]))}
        dirigentes={Object.fromEntries((designacoesRes.data ?? []).map((d) => [d.saida_id, d.dirigente_id]))}
        pessoas={base.pessoas}
        podeEditar={base.areas.has("campo")}
        territorios={territorios}
        opcoesTerritorio={opcoes}
        podeDesignarTerritorio={podeDesignarTerritorio}
        minhaPessoa={minhaPessoa}
        agora={agora}
        varias={varias}
      />
    </BlocoSemana>
  );
}
