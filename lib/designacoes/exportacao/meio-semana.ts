import { ROTULO_EVENTO, ROTULO_PARTE, ROTULO_SECAO, semReuniao, type Secao } from "../tipos";
import { caber, espacado, icone, largura, linha, prepararIcones, retangulo, texto } from "./desenho";
import type { IconeExportacao } from "./icones";
import { intervaloSemana, MODELO, type Fontes } from "./modelo";
import type { ParteExportada, SemanaExportada } from "./tipos";

// Uma reunião do meio de semana dentro de um retângulo da folha: título da
// semana, presidente e oração, as três seções numeradas e indicadores e som.
// Só sai o que está cadastrado (nada de texto de publicações).

const C = MODELO.cores;

const ALT = { cabecalho: 42, presidente: 30, secao: 22, linha: 16, espaco: 6, apoio: 36 };

type Linha = { numero: number; titulo: string; minutos: number | null; nome: string | null; ajudante: string | null; leitor: boolean };
type SecaoPlano = { chave: Secao; titulo: string; icone: IconeExportacao; cor: string; linhas: Linha[] };

const SECOES: { chave: Secao; icone: IconeExportacao; cor: string }[] = [
  { chave: "tesouros", icone: "tesouros", cor: C.verdeMedio },
  { chave: "ministerio", icone: "ministerio", cor: C.douradoEscuro },
  { chave: "vida_crista", icone: "vidaCrista", cor: C.vinho },
];

/** Ícones (nome + cor) que o desenho usa, para carregar antes. */
export const ICONES_MEIO: { nome: IconeExportacao; cor: string }[] = [
  ...SECOES.map((s) => ({ nome: s.icone, cor: s.cor })),
  { nome: "presidente", cor: C.verdeMedio },
  { nome: "oracao", cor: C.verdeMedio },
  { nome: "indicador", cor: C.verdeMedio },
  { nome: "som", cor: C.verdeMedio },
  { nome: "microfone", cor: C.verdeMedio },
  { nome: "estrela", cor: C.douradoEscuro },
];

export const prepararMeio = () => prepararIcones(ICONES_MEIO);

function montarPlano(s: SemanaExportada) {
  const partes = [...s.partes].sort((a, b) => a.ordem - b.ordem);
  const deTipo = (t: ParteExportada["tipo"]) => partes.find((p) => p.tipo === t);
  let n = 0;
  const secoes: SecaoPlano[] = SECOES.map((sec) => ({
    chave: sec.chave,
    titulo: ROTULO_SECAO[sec.chave] ?? "",
    icone: sec.icone,
    cor: sec.cor,
    linhas: partes
      .filter((p) => p.secao === sec.chave)
      .map((p) => {
        n += 1;
        const personalizada = p.tipo === "personalizada" && p.tema;
        const doSuperintendente = p.tipo === "discurso_superintendente";
        return {
          numero: n,
          titulo: personalizada ? (p.tema as string) : ROTULO_PARTE[p.tipo],
          minutos: p.minutos,
          nome: p.designado ?? (doSuperintendente ? s.superintendente : null),
          ajudante: p.ajudante,
          leitor: p.tipo === "estudo_biblico",
        };
      }),
  })).filter((sec) => sec.linhas.length > 0);

  const nomes = (t: ParteExportada["tipo"]) => partes.filter((p) => p.tipo === t).map((p) => p.designado);
  return {
    secoes,
    presidente: deTipo("presidente")?.designado ?? null,
    oracao: deTipo("oracao_final")?.designado ?? null,
    indicadores: nomes("indicador"),
    som: nomes("som"),
    microfone: nomes("microfone"),
  };
}

function alturaNatural(s: SemanaExportada): number {
  if (semReuniao(s.evento)) return ALT.cabecalho + 60;
  const p = montarPlano(s);
  const corpo = p.secoes.reduce((t, sec) => t + ALT.secao + sec.linhas.length * ALT.linha + ALT.espaco, 0);
  return ALT.cabecalho + ALT.presidente + corpo + ALT.apoio;
}

/** Desenha a reunião em (x, y) com `w` de largura, encolhendo se passar de `hMax`. */
export function desenharMeio(
  ctx: CanvasRenderingContext2D,
  fontes: Fontes,
  s: SemanaExportada,
  x: number,
  y: number,
  w: number,
  hMax: number,
) {
  const f = Math.min(1, hMax / alturaNatural(s));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(f, f);
  const W = w / f;

  const corpo = fontes.corpo;
  const titulo = fontes.titulo;

  // Cabeçalho da semana ------------------------------------------------------
  retangulo(ctx, 0, 0, W, 34, { preencher: C.marfim, raio: 2 });
  retangulo(ctx, 0, 0, 3, 34, { preencher: C.verde });
  texto(ctx, intervaloSemana(s.semana), 13, 17, { familia: titulo, tamanho: 17, peso: 700, cor: C.verde });
  espacado(ctx, "Reunião do meio de semana", 13, 28, { familia: corpo, tamanho: 5.8, peso: 600, cor: C.suave }, 1.3);

  const rotulos: string[] = [];
  if (s.evento === "visita_superintendente") rotulos.push("Visita do superintendente");
  if (s.evento === "reuniao_especial") rotulos.push(`Semana Especial${s.horario ? ` · ${s.horario}` : ""}`);
  if (semReuniao(s.evento)) rotulos.push(ROTULO_EVENTO[s.evento]);
  let bx = W - 8;
  for (const r of rotulos.reverse()) {
    const largRotulo =
      largura(ctx, r.toUpperCase(), { familia: corpo, tamanho: 6, peso: 600, cor: C.douradoEscuro }) + (r.length - 1) * 1.1 + 28;
    retangulo(ctx, bx - largRotulo, 11, largRotulo, 12.5, { contorno: C.douradoEscuro, espessura: 0.6, raio: 6 });
    icone(ctx, "estrela", C.douradoEscuro, bx - largRotulo + 6, 13.6, 7.5);
    espacado(ctx, r, bx - 8, 19.6, { familia: corpo, tamanho: 6, peso: 600, cor: C.douradoEscuro }, 1.1, "right");
    bx -= largRotulo + 5;
  }

  let cy = ALT.cabecalho;

  // Sem reunião ---------------------------------------------------------------
  if (semReuniao(s.evento)) {
    linha(ctx, 0, cy + 24, W, cy + 24, C.linha, 0.5);
    texto(
      ctx,
      `${ROTULO_EVENTO[s.evento]}: não há reuniões na congregação nesta semana.`,
      W / 2,
      cy + 14,
      { familia: titulo, tamanho: 9.5, cor: C.suave, italico: true },
      { alinhar: "center", max: W - 20 },
    );
    ctx.restore();
    return;
  }

  const plano = montarPlano(s);

  // Presidente e oração final ---------------------------------------------------
  const metade = W / 2;
  const duplo: [string, IconeExportacao, string | null, number][] = [
    ["Presidente", "presidente", plano.presidente, 0],
    ["Oração final", "oracao", plano.oracao, metade],
  ];
  for (const [rotulo, ic, nome, dx] of duplo) {
    icone(ctx, ic, C.verdeMedio, dx + 2, cy + 9, 11);
    espacado(ctx, rotulo, dx + 18, cy + 11, { familia: corpo, tamanho: 5.8, peso: 600, cor: C.suave }, 1.2);
    if (nome) texto(ctx, nome, dx + 18, cy + 23, { familia: corpo, tamanho: 10, peso: 600, cor: C.texto }, { max: metade - 26 });
    else texto(ctx, "A designar", dx + 18, cy + 23, { familia: corpo, tamanho: 9, cor: C.apagado, italico: true });
  }
  cy += ALT.presidente;
  linha(ctx, 0, cy - 2, W, cy - 2, C.linha, 0.5);

  // Seções -----------------------------------------------------------------------
  const colMinutos = W * 0.5;
  const colNome = W * 0.5 + 36;
  for (const sec of plano.secoes) {
    icone(ctx, sec.icone, sec.cor, 0, cy + 5, 10);
    const larg = espacado(ctx, sec.titulo, 14, cy + 13, { familia: corpo, tamanho: 6.6, peso: 700, cor: sec.cor }, 1.1);
    linha(ctx, 14 + larg + 8, cy + 10, W, cy + 10, sec.cor, 0.6);
    cy += ALT.secao;

    sec.linhas.forEach((l, i) => {
      const yb = cy + 11.5;
      texto(ctx, String(l.numero), 8, yb, { familia: corpo, tamanho: 7.6, peso: 700, cor: C.douradoEscuro }, { alinhar: "right" });
      texto(ctx, l.titulo, 16, yb, { familia: corpo, tamanho: 9.2, cor: C.texto }, { max: colMinutos - 22 });
      if (l.minutos) texto(ctx, `${l.minutos} min`, colMinutos, yb, { familia: corpo, tamanho: 7.6, cor: C.suave });

      const larguraNome = W - 2 - colNome;
      if (!l.nome) {
        texto(ctx, "A designar", colNome, yb, { familia: corpo, tamanho: 9, cor: C.apagado, italico: true });
      } else if (l.ajudante) {
        const principal = l.nome;
        const estilo = { familia: corpo, tamanho: 9.2, peso: 600 as const, cor: C.texto };
        const maxPrincipal = larguraNome * 0.55;
        const usado = texto(ctx, principal, colNome, yb, estilo, { max: maxPrincipal });
        const resto = l.leitor ? `leitor: ${l.ajudante}` : `/ ${l.ajudante}`;
        texto(
          ctx,
          resto,
          colNome + usado + 4,
          yb,
          { familia: corpo, tamanho: 8.2, cor: C.suave },
          { max: larguraNome - usado - 4 },
        );
      } else {
        texto(ctx, l.nome, colNome, yb, { familia: corpo, tamanho: 9.2, peso: 600, cor: C.texto }, { max: larguraNome });
      }
      cy += ALT.linha;
      if (i < sec.linhas.length - 1) linha(ctx, 16, cy - 1.2, W, cy - 1.2, C.linha, 0.25, [1, 1.5]);
    });
    cy += ALT.espaco;
  }

  // Indicadores e som ---------------------------------------------------------------
  linha(ctx, 0, cy + 1, W, cy + 1, C.dourado, 0.8);
  const col = W / 3;
  const apoio: [string, IconeExportacao, (string | null)[]][] = [
    ["Indicadores", "indicador", plano.indicadores],
    ["Som", "som", plano.som],
    ["Microfone volante", "microfone", plano.microfone],
  ];
  apoio.forEach(([rotulo, ic, nomes], i) => {
    const cx = i * col + (i === 0 ? 0 : 6);
    icone(ctx, ic, C.verdeMedio, cx, cy + 10, 10);
    espacado(ctx, rotulo, cx + 14, cy + 17, { familia: corpo, tamanho: 5.8, peso: 600, cor: C.suave }, 1.1);
    const lista = nomes.filter(Boolean) as string[];
    const t = lista.length ? lista.join(", ") : "A designar";
    texto(
      ctx,
      caber(ctx, t, { familia: corpo, tamanho: 9, peso: 600, cor: C.texto }, col - 20),
      cx + 14,
      cy + 29,
      lista.length ? { familia: corpo, tamanho: 9, peso: 600, cor: C.texto } : { familia: corpo, tamanho: 8.6, cor: C.apagado, italico: true },
    );
  });

  ctx.restore();
}
