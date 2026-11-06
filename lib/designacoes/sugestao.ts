import { apta, type Parte, type PessoaDesignavel, type Reuniao, type TipoParte } from "./tipos";

// Sugestão de indicadores, som e microfone volante. Prioridade: quem não tem
// parte naquela reunião; depois quem tem menos partes e menos minutos (na
// reunião e na semana); depois quem fez apoio menos vezes nas últimas
// semanas. Irmãs só no som e no microfone, com "Incluir irmãs", e depois dos
// irmãos igualmente disponíveis.

export type TipoApoio = Extract<TipoParte, "indicador" | "som" | "microfone">;

export const VAGAS_APOIO: { tipo: TipoApoio; vaga: number }[] = [
  { tipo: "indicador", vaga: 0 },
  { tipo: "indicador", vaga: 1 },
  { tipo: "som", vaga: 0 },
  { tipo: "microfone", vaga: 0 },
];

/** Chave de uma vaga: "meio_semana:indicador:0". */
export const chaveVaga = (reuniao: Reuniao, tipo: TipoApoio, vaga: number) => `${reuniao}:${tipo}:${vaga}`;

export type Carga = { partes: number; minutos: number };

/** O presidente fica na tribuna a reunião inteira: conta como a duração dela. */
const MINUTOS_PRESIDENTE = 105;

/** Partes e minutos de cada pessoa nas partes dadas (designado ou ajudante). */
export function cargas(partes: Parte[]): Map<string, Carga> {
  const mapa = new Map<string, Carga>();
  const somar = (id: string | null, minutos: number) => {
    if (!id) return;
    const c = mapa.get(id) ?? { partes: 0, minutos: 0 };
    c.partes += 1;
    c.minutos += minutos;
    mapa.set(id, c);
  };
  for (const p of partes) {
    if (p.secao === "apoio") continue;
    somar(p.designado_id, p.tipo === "presidente" ? MINUTOS_PRESIDENTE : (p.minutos ?? 0));
    somar(p.ajudante_id, p.minutos ?? 0);
  }
  return mapa;
}

export const regraApoio = (tipo: TipoApoio, incluirIrmas: boolean) =>
  tipo === "indicador" || !incluirIrmas ? ("homem_batizado" as const) : ("batizado" as const);

/**
 * Candidatos de uma vaga, do mais indicado ao menos. `ocupados` = quem já
 * está em outra vaga de apoio da mesma reunião.
 */
export function candidatos({
  pessoas,
  reuniao,
  tipo,
  incluirIrmas,
  partesSemana,
  ocupados,
  apoioRecente,
}: {
  pessoas: PessoaDesignavel[];
  reuniao: Reuniao;
  tipo: TipoApoio;
  incluirIrmas: boolean;
  partesSemana: Parte[];
  ocupados: Set<string>;
  /** Vezes em apoio nas últimas semanas, por pessoa. */
  apoioRecente: Map<string, number>;
}): PessoaDesignavel[] {
  const naReuniao = cargas(partesSemana.filter((p) => p.reuniao === reuniao));
  const naSemana = cargas(partesSemana);
  const zero: Carga = { partes: 0, minutos: 0 };
  const regra = regraApoio(tipo, incluirIrmas);

  return pessoas
    .filter((p) => apta(p, regra) && !ocupados.has(p.id))
    .map((p) => ({ p, r: naReuniao.get(p.id) ?? zero, s: naSemana.get(p.id) ?? zero }))
    .sort(
      (a, b) =>
        Number(a.r.partes > 0) - Number(b.r.partes > 0) ||
        Number(!a.p.homem) - Number(!b.p.homem) ||
        a.r.partes - b.r.partes ||
        a.r.minutos - b.r.minutos ||
        a.s.partes - b.s.partes ||
        a.s.minutos - b.s.minutos ||
        (apoioRecente.get(a.p.id) ?? 0) - (apoioRecente.get(b.p.id) ?? 0) ||
        a.p.nome.localeCompare(b.p.nome, "pt-BR"),
    )
    .map((x) => x.p);
}

/**
 * Preenche as vagas vazias das reuniões dadas com os candidatos mais
 * indicados (as já escolhidas ficam como estão).
 */
export function sugerirApoio({
  atual,
  reunioes,
  ...resto
}: {
  atual: Record<string, string>;
  reunioes: Reuniao[];
  pessoas: PessoaDesignavel[];
  incluirIrmas: boolean;
  partesSemana: Parte[];
  apoioRecente: Map<string, number>;
}): Record<string, string> {
  const novo = { ...atual };
  for (const reuniao of reunioes) {
    const ocupados = new Set(
      VAGAS_APOIO.map((v) => novo[chaveVaga(reuniao, v.tipo, v.vaga)]).filter((id): id is string => Boolean(id)),
    );
    for (const v of VAGAS_APOIO) {
      const chave = chaveVaga(reuniao, v.tipo, v.vaga);
      if (novo[chave]) continue;
      const [primeiro] = candidatos({ ...resto, reuniao, tipo: v.tipo, ocupados });
      if (primeiro) {
        novo[chave] = primeiro.id;
        ocupados.add(primeiro.id);
      }
    }
  }
  return novo;
}
