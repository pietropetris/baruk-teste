import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarX2, Plus, Star } from "lucide-react";
import {
  agruparEncontros,
  dirigenteEfetivo,
  motivoSaidaAnulada,
  ordenarSaidas,
  saidaValeNaSemana,
  type Saida,
} from "@/lib/designacoes/campo";
import { getBaseDesignacoes, getSemana } from "@/lib/designacoes/dados";
import { semanaDaUrl, somarDias } from "@/lib/designacoes/semana";
import { ROTULO_EVENTO, semReuniao } from "@/lib/designacoes/tipos";
import { getPessoa } from "@/lib/pessoa";
import { getBaseTP } from "@/lib/tp/dados";
import type { TurnoTP } from "@/lib/tp/tipos";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { Cabecalho } from "../../designacoes/_componentes/cabecalho";
import { DiaLinha, type ItemSaida } from "../_componentes/dia-linha";
import { ProximaSaida } from "../_componentes/proxima-saida";

export const metadata: Metadata = { title: "Horários de campo" };

const CAMINHO = "/campo/horarios";

type Filtro = "tudo" | "campo" | "tp";
const FILTROS: { valor: Filtro; rotulo: string }[] = [
  { valor: "tudo", rotulo: "Tudo" },
  { valor: "campo", rotulo: "Saídas de campo" },
  { valor: "tp", rotulo: "Testemunho público" },
];

export default function Pagina({ searchParams }: PageProps<"/campo/horarios">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {searchParams.then(({ semana, filtro }) => (
        <Conteudo semanaParam={semana} filtroParam={filtro} />
      ))}
    </Suspense>
  );
}

async function Conteudo({
  semanaParam,
  filtroParam,
}: {
  semanaParam: string | string[] | undefined;
  filtroParam: string | string[] | undefined;
}) {
  const base = await getBaseDesignacoes();
  if (!base) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  const filtro: Filtro = filtroParam === "campo" || filtroParam === "tp" ? filtroParam : "tudo";
  const semana = semanaDaUrl(semanaParam);
  const { supabase, congregacaoId } = base;
  const tp = await getBaseTP();
  // Agora, em Brasília: define a próxima saída (destaque) e as que já foram feitas (esmaecidas).
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const parte = (t: string) => partes.find((x) => x.type === t)?.value ?? "00";
  const hoje = `${parte("year")}-${parte("month")}-${parte("day")}`;
  const agoraMin = Number(parte("hour")) * 60 + Number(parte("minute"));

  const [saidasRes, gruposRes, designacoesRes, encontrosRes, turnosRes, dadosSemana] = await Promise.all([
    supabase
      .from("saidas_campo")
      .select(
        "id, dia_semana, horario, duracao_minutos, local, alternancia_inicio, alternancia_local, dirigente_fixo_id, grupo_id, encontro_id, encontro_dirigente_fixo_id, data, descricao, visita",
      )
      .eq("congregacao_id", congregacaoId)
      .overrideTypes<Saida[], { merge: false }>(),
    supabase
      .from("grupos")
      .select("id, nome")
      .eq("congregacao_id", congregacaoId)
      .overrideTypes<{ id: number; nome: string }[], { merge: false }>(),
    supabase
      .from("designacoes_campo")
      .select("saida_id, dirigente_id")
      .eq("congregacao_id", congregacaoId)
      .eq("semana", semana)
      .overrideTypes<{ saida_id: number; dirigente_id: string | null }[], { merge: false }>(),
    supabase
      .from("encontros_dirigentes")
      .select("encontro_id, dirigente_id")
      .eq("congregacao_id", congregacaoId)
      .eq("semana", semana)
      .overrideTypes<{ encontro_id: string; dirigente_id: string | null }[], { merge: false }>(),
    supabase.rpc("tp_turnos_periodo", {
      de: semana,
      ate: somarDias(semana, 6),
    }),
    getSemana(semana),
  ]);
  if (saidasRes.error) throw new Error(`Erro ao carregar as saídas de campo: ${saidasRes.error.message}`);
  if (turnosRes.error) console.error("Erro ao carregar o testemunho público:", turnosRes.error.message);

  const evento = {
    evento: dadosSemana.evento,
    assembleia_data: dadosSemana.assembleiaData,
  };
  const saidas = ordenarSaidas(saidasRes.data ?? []);
  const turnos = (turnosRes.data ?? []) as TurnoTP[];
  const semanais = Object.fromEntries((designacoesRes.data ?? []).map((d) => [d.saida_id, d.dirigente_id]));
  const doEncontro = Object.fromEntries((encontrosRes.data ?? []).map((e) => [e.encontro_id, e.dirigente_id]));
  const nomeDe = (id: string | null) => base.pessoas.find((p) => p.id === id)?.nome ?? null;
  const nomeGrupo = (id: number | null | undefined) => gruposRes.data?.find((g) => g.id === id)?.nome ?? null;

  const dias = Array.from({ length: 7 }, (_, i) => {
    const n = i + 1;
    const data = somarDias(semana, i);
    const validas = saidas.filter((s) => s.dia_semana === n && saidaValeNaSemana(s, semana, evento));
    const itens: ItemSaida[] = agruparEncontros(validas).map((enc) => {
      const primeira = enc.saidas[0];
      const ids = enc.saidas.map((s) => s.id);
      return {
        chave: enc.chave,
        horario: primeira.horario.slice(0, 5),
        local: primeira.local,
        avulsa: Boolean(primeira.data),
        descricao: primeira.descricao ?? null,
        visita: Boolean(primeira.visita),
        linhas: enc.saidas.map((s) => ({
          grupo: nomeGrupo(s.grupo_id),
          dirigente: nomeDe(dirigenteEfetivo(s, semanais, doEncontro)),
        })),
        tp: turnos.filter((t) => t.data_local === data && t.saida_id !== null && ids.includes(t.saida_id)),
        passada:
          data < hoje ||
          (data === hoje &&
            Number(primeira.horario.slice(0, 2)) * 60 +
              Number(primeira.horario.slice(3, 5)) +
              (primeira.duracao_minutos ?? 120) <
              agoraMin),
        proxima: false,
        hoje: data === hoje,
      };
    });
    const idsValidos = new Set(validas.map((s) => s.id));
    const avulsosTP = turnos.filter(
      (t) => t.data_local === data && (t.saida_id === null || !idsValidos.has(t.saida_id)),
    );
    const anuladas = saidas
      .filter((s) => s.dia_semana === n && saidaValeNaSemana(s, semana, null) && !saidaValeNaSemana(s, semana, evento))
      .map((s) => ({
        id: s.id,
        horario: s.horario.slice(0, 5),
        motivo: motivoSaidaAnulada(s, semana, evento) ?? "",
      }));
    return { data, n, itens, avulsosTP, anuladas };
  });

  // A próxima saída: a primeira que ainda não terminou.
  let proximaData = "";
  for (const d of dias) {
    const alvo = d.itens.find((i) => !i.passada);
    if (alvo) {
      alvo.proxima = true;
      proximaData = d.data;
      break;
    }
  }
  const proxima = dias.flatMap((d) => d.itens).find((i) => i.proxima);
  const rotuloDiaCurto = ["", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];
  const quando =
    proximaData === hoje
      ? "HOJE"
      : proximaData === somarDias(hoje, 1)
        ? "AMANHÃ"
        : proximaData
          ? `${rotuloDiaCurto[dias.find((d) => d.data === proximaData)?.n ?? 1]} ${Number(proximaData.slice(8, 10))}`
          : "";
  const podeProgramar = base.areas.has("campo") || Boolean(tp?.perm.designar);
  const linkDesignar = base.areas.has("campo") ? `/designacoes/campo?semana=${semana}` : undefined;

  const extra = filtro === "tudo" ? "" : `&filtro=${filtro}`;
  return (
    <div className="space-y-4">
      <Cabecalho titulo="Horários" caminho={CAMINHO} semana={semana} extra={extra} />

      {dadosSemana.evento !== "normal" && (
        <p className="flex flex-wrap items-center gap-x-2 rounded-xl border border-primaria-100 bg-primaria-50/60 px-4 py-2.5 text-sm font-medium text-primaria-800">
          {semReuniao(dadosSemana.evento) ? (
            <CalendarX2 className="size-4 shrink-0" />
          ) : (
            <Star className="size-4 shrink-0" />
          )}
          {dadosSemana.evento === "reuniao_especial" ? "Semana Especial" : ROTULO_EVENTO[dadosSemana.evento]}
          {dadosSemana.evento === "visita_superintendente" && dadosSemana.superintendente
            ? ` (${dadosSemana.superintendente})`
            : ""}
          {dadosSemana.evento === "visita_superintendente" && (
            <span className="font-normal">· as saídas normais ficam anuladas; vale a programação da visita</span>
          )}
          {dadosSemana.evento === "congresso" && <span className="font-normal">· sem saídas de sexta a domingo</span>}
          {dadosSemana.evento === "assembleia" && (
            <span className="font-normal">· sem saídas no dia da assembleia</span>
          )}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filtro" className="flex flex-wrap gap-2">
          {FILTROS.map((f) => (
            <Link
              key={f.valor}
              href={`${CAMINHO}?semana=${semana}${f.valor === "tudo" ? "" : `&filtro=${f.valor}`}`}
              aria-current={filtro === f.valor ? "true" : undefined}
              className={`rounded-xl border px-4 py-2 text-base font-semibold transition ${
                filtro === f.valor
                  ? "border-primaria-600 bg-primaria-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-primaria-300"
              }`}
            >
              {f.rotulo}
            </Link>
          ))}
        </nav>
        {podeProgramar && (
          <Link href="/campo/programacao" className="btn-primary hidden h-12 gap-2 px-5 text-base lg:inline-flex">
            <Plus className="size-5" />
            Adicionar saída
          </Link>
        )}
      </div>

      {/* Celular e tablet: a próxima saída acima da lista. Desktop: a lista à esquerda e a próxima saída à direita. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-8">
        {proxima && filtro !== "tp" && (
          <div className="lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1">
            <ProximaSaida item={proxima} quando={quando} linkDesignar={linkDesignar} />
          </div>
        )}

        <section aria-label="A semana inteira" className="space-y-2 lg:col-start-1 lg:row-start-1">
          <h2 className="text-xs font-semibold tracking-widest text-primaria-700/80 uppercase">A semana inteira</h2>
          {/* Só a lista rola (no celular) quando há muitas saídas; o resto da página fica no lugar. */}
          <ul className="max-h-[calc(100dvh-30rem)] min-h-56 space-y-2 overflow-y-auto overscroll-contain pb-2 sm:max-h-none sm:overflow-visible">
            {dias.map((d) => (
              <DiaLinha
                key={d.data}
                data={d.data}
                dia={d.n}
                itens={d.itens}
                avulsosTP={d.avulsosTP}
                anuladas={d.anuladas}
                filtro={filtro}
                linkAdicionar={podeProgramar ? "/campo/programacao" : undefined}
                linkDesignar={linkDesignar}
              />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
