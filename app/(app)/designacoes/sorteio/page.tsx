import { Suspense } from "react";
import type { Metadata } from "next";
import { getBaseDesignacoes } from "@/lib/designacoes/dados";
import { estruturaFimPadrao, estruturaMeioPadrao } from "@/lib/designacoes/modelos";
import { deslocarSemana, semanaAtual, semanaValida } from "@/lib/designacoes/semana";
import { historicoDePartes, type AreaSorteio, type Registro, type SemanaSorteio } from "@/lib/designacoes/sorteio";
import type { Evento, Parte } from "@/lib/designacoes/tipos";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { Sorteio } from "../_componentes/sorteio";

export const metadata: Metadata = { title: "Sorteio das designações" };

/** Semanas de histórico para equilibrar quem fez há mais tempo. */
const HISTORICO = 26;
const MAXIMO_SEMANAS = 8;

export default function SorteioPage({ searchParams }: PageProps<"/designacoes/sorteio">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {searchParams.then(({ de, n }) => (
        <Conteudo deParam={de} nParam={n} />
      ))}
    </Suspense>
  );
}

type ParteSemana = Parte & { semana: string };

async function Conteudo({ deParam, nParam }: { deParam: string | string[] | undefined; nParam: string | string[] | undefined }) {
  const base = await getBaseDesignacoes();
  if (!base) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  const areas = (["meio_semana", "fim_semana", "indicadores", "campo"] as AreaSorteio[]).filter((a) => base.areas.has(a));
  if (areas.length === 0) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Sorteio das designações</h1>
        <p className="card px-5 py-8 text-center text-sm text-slate-500">
          Só quem monta as designações (coordenador, superintendente de serviço e editores) faz o sorteio.
        </p>
      </div>
    );
  }

  // Padrão: a partir da próxima semana, 4 semanas.
  const atual = semanaAtual();
  const de = semanaValida(deParam) ? deParam : deslocarSemana(atual, 1);
  const n = Math.min(Math.max(Number(nParam) || 4, 1), MAXIMO_SEMANAS);
  const ate = deslocarSemana(de, n - 1);
  const inicioHistorico = deslocarSemana(de, -HISTORICO);
  const { supabase, congregacaoId } = base;

  const [partesRes, semanasRes, saidasRes, campoRes] = await Promise.all([
    supabase
      .from("partes_reuniao")
      .select("id, semana, reuniao, secao, ordem, tipo, tema, minutos, designado_id, ajudante_id, nome_externo")
      .eq("congregacao_id", congregacaoId)
      .gte("semana", inicioHistorico)
      .lte("semana", ate)
      .order("ordem")
      .overrideTypes<ParteSemana[], { merge: false }>(),
    supabase
      .from("semanas_reuniao")
      .select("semana, evento")
      .eq("congregacao_id", congregacaoId)
      .gte("semana", de)
      .lte("semana", ate)
      .overrideTypes<{ semana: string; evento: Evento }[], { merge: false }>(),
    supabase
      .from("saidas_campo")
      .select("id, dirigente_fixo_id, dia_semana, horario")
      .eq("congregacao_id", congregacaoId)
      .order("dia_semana")
      .order("horario")
      .overrideTypes<{ id: number; dirigente_fixo_id: string | null; dia_semana: number; horario: string }[], { merge: false }>(),
    supabase
      .from("designacoes_campo")
      .select("saida_id, semana, dirigente_id")
      .eq("congregacao_id", congregacaoId)
      .gte("semana", inicioHistorico)
      .lte("semana", ate)
      .overrideTypes<{ saida_id: number; semana: string; dirigente_id: string | null }[], { merge: false }>(),
  ]);
  const erro = partesRes.error ?? semanasRes.error ?? saidasRes.error ?? campoRes.error;
  if (erro) throw new Error(`Erro ao carregar as designações: ${erro.message}`);

  const partes = partesRes.data ?? [];
  const saidas = saidasRes.data ?? [];
  const eventos = new Map((semanasRes.data ?? []).map((s) => [s.semana, s.evento]));

  const historico: Registro[] = [
    ...historicoDePartes(partes.filter((p) => p.semana < de)),
    ...(campoRes.data ?? [])
      .filter((c) => c.semana < de && c.dirigente_id)
      .map((c) => ({ semana: c.semana, reuniao: "campo" as const, categoria: "campo", pessoa: c.dirigente_id!, minutos: 0 })),
  ];

  const semanas: SemanaSorteio[] = Array.from({ length: n }, (_, i) => {
    const semana = deslocarSemana(de, i);
    const evento = eventos.get(semana) ?? "normal";
    const visita = evento === "visita_superintendente";
    const daSemana = partes.filter((p) => p.semana === semana);
    const meio = daSemana.filter((p) => p.reuniao === "meio_semana" && p.secao !== "apoio");
    const fim = daSemana.filter((p) => p.reuniao === "fim_semana" && p.secao !== "apoio");
    const apoio: Record<string, string> = {};
    const contagem: Record<string, number> = {};
    for (const p of daSemana.filter((x) => x.secao === "apoio" && x.designado_id)) {
      const chave = `${p.reuniao}:${p.tipo}`;
      const vaga = contagem[chave] ?? 0;
      contagem[chave] = vaga + 1;
      apoio[`${chave}:${vaga}`] = p.designado_id!;
    }
    const campo: Record<number, string | null> = {};
    for (const s of saidas.filter((x) => !x.dirigente_fixo_id)) {
      campo[s.id] = (campoRes.data ?? []).find((c) => c.saida_id === s.id && c.semana === semana)?.dirigente_id ?? null;
    }
    return {
      semana,
      evento,
      meio: meio.length ? meio : estruturaMeioPadrao(visita),
      fim: fim.length ? fim : estruturaFimPadrao(visita),
      apoio,
      campo,
    };
  });

  return (
    <Sorteio
      key={`${de}-${n}`}
      de={de}
      n={n}
      atual={atual}
      areas={areas}
      pessoas={base.pessoas}
      semanas={semanas}
      montadas={semanas.map((s) => partes.some((p) => p.semana === s.semana && p.reuniao === "meio_semana" && p.secao !== "apoio"))}
      historico={historico}
      saidas={saidas}
    />
  );
}
