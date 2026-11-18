import { regraApoio, VAGAS_APOIO, type TipoApoio } from "./sugestao";
import { semanasEntre } from "./semana";
import {
  apta,
  comAjudante,
  podemFazerPar,
  regraAjudante,
  regraDaParte,
  semReuniao,
  type Evento,
  type Parte,
  type PessoaDesignavel,
  type Regra,
  type Reuniao,
  type TipoParte,
} from "./tipos";

// Sorteio das designações (meio e fim de semana, indicadores e som, campo).
// Distribui por quem pode cada parte (as mesmas regras do banco) e equilibra
// por quem fez há mais tempo; mistura os pares do ministério (mesmo sexo ou
// mesma família, evitando repetir o par). Anciãos e servos que já têm parte
// quase toda semana ficam para depois nas partes de estudante; idosos ou
// limitados recebem poucas partes. O discurso público continua manual.
// Função pura: a tela mostra a prévia e só grava quando a pessoa confirma.

export type AreaSorteio = "meio_semana" | "fim_semana" | "indicadores" | "campo";

/** Uma designação já feita (histórico ou semana sorteada). */
export type Registro = {
  semana: string;
  categoria: string;
  reuniao: Reuniao | "campo";
  pessoa: string;
  /** Com quem fez a parte (ministério), para não repetir o par. */
  par?: string;
  minutos: number;
};

export type SaidaSorteio = { id: number; dirigente_fixo_id: string | null };

export type SemanaSorteio = {
  semana: string;
  evento: Evento;
  /** Estrutura da semana (salva ou a padrão) com os designados. */
  meio: Parte[];
  fim: Parte[];
  /** Apoio: chave "reuniao:tipo:vaga" → pessoa. */
  apoio: Record<string, string>;
  /** Dirigente por saída de campo (sem as de dirigente fixo). */
  campo: Record<number, string | null>;
};

export type OpcoesSorteio = {
  areas: Set<AreaSorteio>;
  /** true: só preenche o que está vazio; false: refaz tudo (menos o discurso público). */
  manter: boolean;
  /** Irmãs no som e no microfone. */
  incluirIrmas: boolean;
};

/** Semanas consideradas para "fez há pouco tempo". */
const JANELA = 8;
/** Semanas consideradas para não repetir o par do ministério. */
const JANELA_PARES = 26;

/** Categoria de recência de uma parte (pessoas alternam dentro dela). */
export function categoriaDa(reuniao: Reuniao, tipo: TipoParte, ajudante = false): string {
  if (tipo === "presidente") return `presidente_${reuniao}`;
  if (ajudante) return tipo === "estudo_biblico" ? "leitor_estudo" : "ajudante";
  if (["iniciando_conversas", "cultivando_interesse", "fazendo_discipulos", "explicando_crencas", "discurso"].includes(tipo)) {
    return "ministerio";
  }
  if (["consideracao", "necessidades_locais", "boletim_cg", "personalizada"].includes(tipo)) return "vida_crista";
  if (tipo === "indicador" || tipo === "som" || tipo === "microfone") return "apoio";
  return tipo;
}

/** Partes de estudante: nelas, anciãos e servos muito designados ficam para depois. */
const deEstudante = (categoria: string) => ["leitura", "ministerio", "ajudante", "leitor_estudo"].includes(categoria);

export function sortear({
  pessoas,
  semanas,
  historico,
  saidas,
  opcoes,
  aleatorio = Math.random,
}: {
  pessoas: PessoaDesignavel[];
  semanas: SemanaSorteio[];
  /** Designações anteriores à primeira semana sorteada. */
  historico: Registro[];
  saidas: SaidaSorteio[];
  opcoes: OpcoesSorteio;
  aleatorio?: () => number;
}): SemanaSorteio[] {
  const registros = [...historico];
  const resultado: SemanaSorteio[] = [];

  const ultima = (pessoa: string, categoria: string) => {
    let s: string | null = null;
    for (const r of registros) if (r.pessoa === pessoa && r.categoria === categoria && (!s || r.semana > s)) s = r.semana;
    return s;
  };
  const recentes = (pessoa: string, semana: string, semanasAtras: number, filtro?: (r: Registro) => boolean) =>
    registros.filter(
      (r) =>
        r.pessoa === pessoa &&
        r.semana < semana &&
        semanasEntre(r.semana, semana) <= semanasAtras &&
        (!filtro || filtro(r)),
    );
  const semanasComParte = (pessoa: string, semana: string) =>
    new Set(recentes(pessoa, semana, JANELA, (r) => r.reuniao !== "campo" && r.categoria !== "apoio").map((r) => r.semana))
      .size;
  const paresRecentes = (a: string, b: string, semana: string) =>
    recentes(a, semana, JANELA_PARES, (r) => r.par === b).length;

  /** Quanto maior, mais indicada a pessoa para a categoria nesta semana. */
  function pontos(p: PessoaDesignavel, categoria: string, semana: string): number {
    const u = ultima(p.id, categoria);
    let s = Math.min(u ? semanasEntre(u, semana) : 52, 52);
    s -= recentes(p.id, semana, JANELA, (r) => r.reuniao !== "campo").length * 1.5;
    if (p.limitado) s -= 15;
    if (deEstudante(categoria) && p.designacao !== "publicador" && semanasComParte(p.id, semana) >= 6) s -= 12;
    return s + aleatorio() * 3;
  }

  /**
   * Melhor pessoa para uma vaga. `ocupados`: já têm designação nesta
   * reunião (só entram se não houver mais ninguém).
   */
  function escolher(
    regra: Regra,
    categoria: string,
    semana: string,
    ocupados: Set<string>,
    extra: (p: PessoaDesignavel) => boolean = () => true,
    ajuste: (p: PessoaDesignavel) => number = () => 0,
  ): string | null {
    const aptas = pessoas.filter((p) => apta(p, regra) && extra(p));
    // Limitados: no máximo uma parte a cada 4 semanas.
    const disponiveis = aptas.filter((p) => !(p.limitado && recentes(p.id, semana, 4).length > 0));
    const livres = disponiveis.filter((p) => !ocupados.has(p.id));
    const lista = livres.length ? livres : disponiveis.length ? disponiveis : aptas;
    let melhor: { id: string; s: number } | null = null;
    for (const p of lista) {
      const s = pontos(p, categoria, semana) + ajuste(p);
      if (!melhor || s > melhor.s) melhor = { id: p.id, s };
    }
    return melhor?.id ?? null;
  }

  const registrar = (semana: string, reuniao: Reuniao | "campo", categoria: string, pessoa: string | null, minutos = 0, par?: string) => {
    if (pessoa) registros.push({ semana, reuniao, categoria, pessoa, minutos, par });
  };

  for (const original of [...semanas].sort((a, b) => a.semana.localeCompare(b.semana))) {
    const semana = original.semana;
    const s: SemanaSorteio = {
      ...original,
      meio: original.meio.map((p) => ({ ...p })),
      fim: original.fim.map((p) => ({ ...p })),
      apoio: { ...original.apoio },
      campo: { ...original.campo },
    };
    if (semReuniao(s.evento)) {
      resultado.push(s);
      continue;
    }

    // Reuniões ------------------------------------------------------------
    for (const [reuniao, partes, area] of [
      ["meio_semana", s.meio, "meio_semana"],
      ["fim_semana", s.fim, "fim_semana"],
    ] as const) {
      const sortear = opcoes.areas.has(area);
      const ocupados = new Set<string>();
      // O que fica (fora do sorteio, já designado com "manter", discurso público).
      for (const p of partes) {
        const fica = !sortear || opcoes.manter || p.tipo === "discurso_publico";
        if (!fica) {
          p.designado_id = null;
          p.ajudante_id = null;
        }
        if (p.designado_id) ocupados.add(p.designado_id);
        if (p.ajudante_id) ocupados.add(p.ajudante_id);
      }
      if (sortear) {
        // Mais restritas primeiro (anciãos, depois servos), estudantes por último.
        const ordem = [...partes].sort((a, b) => peso(reuniao, a.tipo) - peso(reuniao, b.tipo));
        for (const p of ordem) {
          if (p.tipo === "discurso_publico" || p.tipo === "discurso_superintendente") continue;
          if (!p.designado_id) {
            p.designado_id = escolher(regraDaParte(reuniao, p.tipo), categoriaDa(reuniao, p.tipo), semana, ocupados);
            if (p.designado_id) ocupados.add(p.designado_id);
          }
        }
        // Ajudantes (ministério) e leitor do estudo, depois dos designados.
        for (const p of ordem) {
          if (!(comAjudante(p.tipo) || p.tipo === "estudo_biblico") || p.ajudante_id) continue;
          const designado = pessoas.find((x) => x.id === p.designado_id);
          if (!designado && comAjudante(p.tipo)) continue;
          p.ajudante_id = escolher(
            regraAjudante(p.tipo),
            categoriaDa(reuniao, p.tipo, true),
            semana,
            ocupados,
            (x) => x.id !== p.designado_id && (!comAjudante(p.tipo) || podemFazerPar(designado!, x)),
            (x) => (designado ? -10 * paresRecentes(designado.id, x.id, semana) : 0),
          );
          if (p.ajudante_id) ocupados.add(p.ajudante_id);
        }
      }
      for (const p of partes) {
        const categoria = categoriaDa(reuniao, p.tipo);
        registrar(semana, reuniao, categoria, p.designado_id, p.minutos ?? 0, p.ajudante_id ?? undefined);
        registrar(semana, reuniao, categoriaDa(reuniao, p.tipo, true), p.ajudante_id, p.minutos ?? 0, p.designado_id ?? undefined);
      }
    }

    // Indicadores e som ------------------------------------------------------
    if (opcoes.areas.has("indicadores")) {
      for (const reuniao of ["meio_semana", "fim_semana"] as const) {
        const comParte = new Set(
          (reuniao === "meio_semana" ? s.meio : s.fim).flatMap((p) => [p.designado_id, p.ajudante_id]).filter(Boolean),
        );
        const chaves = VAGAS_APOIO.map((v) => ({ ...v, chave: `${reuniao}:${v.tipo}:${v.vaga}` }));
        if (!opcoes.manter) for (const v of chaves) delete s.apoio[v.chave];
        const noApoio = new Set(chaves.map((v) => s.apoio[v.chave]).filter(Boolean));
        for (const v of chaves) {
          if (s.apoio[v.chave]) continue;
          const escolhido = escolher(
            regraApoio(v.tipo as TipoApoio, opcoes.incluirIrmas),
            "apoio",
            semana,
            comParte as Set<string>,
            (x) => !noApoio.has(x.id),
            // Irmãs só quando faltam irmãos disponíveis.
            (x) => (x.homem ? 0 : -20),
          );
          if (escolhido) {
            s.apoio[v.chave] = escolhido;
            noApoio.add(escolhido);
          }
        }
        for (const v of chaves) registrar(semana, reuniao, "apoio", s.apoio[v.chave] ?? null);
      }
    }

    // Campo -------------------------------------------------------------------
    if (opcoes.areas.has("campo")) {
      const naSemana = new Set<string>();
      for (const saida of saidas) {
        if (saida.dirigente_fixo_id) continue;
        // Saída anulada na semana (visita, congresso, assembleia) ou avulsa de outra semana: fora do sorteio.
        if (!(saida.id in s.campo)) continue;
        if (!opcoes.manter) s.campo[saida.id] = null;
        if (!s.campo[saida.id]) {
          s.campo[saida.id] = escolher("dirigente_campo", "campo", semana, naSemana);
        }
        const d = s.campo[saida.id];
        if (d) naSemana.add(d);
        registrar(semana, "campo", "campo", d ?? null);
      }
    }

    resultado.push(s);
  }
  return resultado;
}

/** Ordem de preenchimento: quem tem menos candidatos vai primeiro. */
function peso(reuniao: Reuniao, tipo: TipoParte): number {
  const regra = regraDaParte(reuniao, tipo);
  return regra === "anciao" ? 0 : regra === "servo_anciao" ? 1 : regra === "homem_batizado" || regra === "dirigente_campo" ? 2 : regra === "homem" ? 3 : 4;
}

/** Histórico a partir das partes salvas (antes das semanas sorteadas). */
export function historicoDePartes(partes: (Parte & { semana: string })[]): Registro[] {
  const lista: Registro[] = [];
  for (const p of partes) {
    if (p.designado_id) {
      lista.push({
        semana: p.semana,
        reuniao: p.reuniao,
        categoria: categoriaDa(p.reuniao, p.tipo),
        pessoa: p.designado_id,
        par: p.ajudante_id ?? undefined,
        minutos: p.minutos ?? 0,
      });
    }
    if (p.ajudante_id) {
      lista.push({
        semana: p.semana,
        reuniao: p.reuniao,
        categoria: categoriaDa(p.reuniao, p.tipo, true),
        pessoa: p.ajudante_id,
        par: p.designado_id ?? undefined,
        minutos: p.minutos ?? 0,
      });
    }
  }
  return lista;
}
