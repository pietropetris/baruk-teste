import type { AreaSorteio } from "@/lib/designacoes/sorteio";

// Lê a fala "o que sortear" do Sorteio das designações. Função pura, sem IA:
// funciona com qualquer motor de transcrição (lib/voz/motores.ts).

export type PedidoSorteio = {
  /** Áreas citadas (vazio = a pessoa não citou nenhuma). */
  areas: AreaSorteio[];
  /** "manter o que já foi designado" (true) ou "refazer tudo" (false); undefined = não citou. */
  manter?: boolean;
  /** "incluir irmãs" (true) ou "sem irmãs" (false); undefined = não citou. */
  incluirIrmas?: boolean;
  /** "próximas 4 semanas": quantas semanas, a partir da primeira da lista. */
  semanas?: number;
};

const NUMEROS: Record<string, number> = {
  uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6,
  sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
};

const normalizar = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Entende, por exemplo: "meio de semana e fim de semana, próximas quatro semanas, incluir irmãs". */
export function interpretarSorteio(fala: string): PedidoSorteio {
  const t = ` ${normalizar(fala)} `;
  const areas: AreaSorteio[] = [];
  const tem = (...padroes: RegExp[]) => padroes.some((p) => p.test(t));

  // "tudo" = as quatro áreas.
  if (tem(/ tudo /, / todas as areas /)) areas.push("meio_semana", "fim_semana", "indicadores", "campo");
  else {
    if (tem(/ meio de semana /, / meio da semana /, / vida e ministerio /, / quinta /, / quarta /)) areas.push("meio_semana");
    if (tem(/ fim de semana /, / final de semana /, / presidente /, / leitor /, / domingo /, / sabado /)) areas.push("fim_semana");
    if (tem(/ indicador/, / som /, / microfone/, / apoio /)) areas.push("indicadores");
    if (tem(/ campo /, / saidas? de campo /, / dirigentes? /)) areas.push("campo");
  }

  const pedido: PedidoSorteio = { areas };

  if (tem(/ sem irmas /, / nao incluir irmas /, / sem as irmas /)) pedido.incluirIrmas = false;
  else if (tem(/ irmas /)) pedido.incluirIrmas = true;

  if (tem(/ refazer /, / refaca /, / sortear tudo de novo /, / do zero /, / nao manter /, / sem manter /, / apagar /)) pedido.manter = false;
  else if (tem(/ manter /, / mantenha /, / so os vazios /, / apenas os vazios /, / preencher os vazios /)) pedido.manter = true;

  const quantas = /(?:proximas?|seguintes?|proximos?) (\d{1,2}|[a-z]+) semanas?/.exec(t) ?? /(\d{1,2}|[a-z]+) semanas? /.exec(t);
  if (quantas) {
    const n = /^\d+$/.test(quantas[1]) ? Number(quantas[1]) : NUMEROS[quantas[1]];
    if (n >= 1 && n <= 12) pedido.semanas = n;
  } else if (tem(/ proxima semana /, / essa semana /, / esta semana /)) {
    pedido.semanas = 1;
  } else if (tem(/ mes /)) {
    pedido.semanas = 4;
  }

  return pedido;
}
