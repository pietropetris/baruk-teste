"use client";

import { useMemo, useRef, useState } from "react";
import { CircleCheck } from "lucide-react";
import { deslocarSemana, somarDias } from "@/lib/designacoes/semana";

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];
const ABREVIADOS = ["Jan.", "Fev.", "Mar.", "Abr.", "Mai.", "Jun.", "Jul.", "Ago.", "Set.", "Out.", "Nov.", "Dez."];
/** 4 linhas de 3 cards; "Carregar mais" soma outras 12 semanas. */
const POR_PAGINA = 12;
/** Tempo de toque parado para começar a arrastar no celular (antes disso, a página rola). */
const PRESSAO_MS = 350;

type Partes = {
  dias: string;
  mes: string;
  ano: string;
  fundo: React.CSSProperties;
};

/** Fundo claro nos meses de um tipo e levemente escuro nos do outro (como linhas de tabela). */
const CLARO = "var(--color-white)";
const ESCURO = "var(--color-slate-200)";
const corDoMes = (ano: number, mes: number) => ((ano * 12 + mes) % 2 === 0 ? CLARO : ESCURO);

/** "3–9", "de Novembro", "2026" (vira o mês: "29–5", "de Dez. e Jan." e fundo dividido; vira o ano: "2026/27"). */
function partesDoCard(semana: string): Partes {
  const [a1, m1, d1] = semana.split("-").map(Number);
  const [a2, m2, d2] = somarDias(semana, 6).split("-").map(Number);
  return {
    dias: `${d1}–${d2}`,
    mes: m1 === m2 ? `de ${MESES[m1 - 1]}` : `de ${ABREVIADOS[m1 - 1]} e ${ABREVIADOS[m2 - 1]}`,
    fundo:
      m1 === m2
        ? { backgroundColor: corDoMes(a1, m1) }
        : {
            backgroundImage: `linear-gradient(to right, ${corDoMes(a1, m1)} 50%, ${corDoMes(a2, m2)} 50%)`,
          },
    ano: a1 === a2 ? String(a1) : `${a1}/${String(a2).slice(2)}`,
  };
}

/**
 * Cards das semanas, a partir da atual, em 4 linhas de 3 (com "Carregar mais semanas" e "Limpar seleção").
 * Seleção múltipla: toque/clique alterna; Shift+clique escolhe o intervalo; no
 * mouse, segurar e arrastar escolhe várias; no celular e no tablet, segurar um
 * instante e arrastar (antes disso, o dedo rola a página).
 */
export function SorteioSemanas({
  atual,
  selecionadas,
  aoMudar,
  maximo,
  comDesignacoes = [],
}: {
  /** Semanas que já têm designações (cartão bege); as outras aparecem como vazias. */
  comDesignacoes?: string[];
  atual: string;
  selecionadas: Set<string>;
  aoMudar: (novas: Set<string>) => void;
  maximo: number;
}) {
  const [paginas, setPaginas] = useState(1);
  const montadas = useMemo(() => new Set(comDesignacoes), [comDesignacoes]);
  const ancora = useRef<number | null>(null);
  const arrasto = useRef<{
    de: number;
    base: Set<string>;
    adicionar: boolean;
    ativo: boolean;
    tipo: string;
    x: number;
    y: number;
  } | null>(null);
  const pressao = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const suprimirClique = useRef(false);
  // Depois da pressão longa, o dedo arrasta a seleção em vez de rolar a página.
  const bloqueio = useRef((e: TouchEvent) => {
    if (arrasto.current?.ativo) e.preventDefault();
  });

  const total = POR_PAGINA * paginas;
  const semanas = useMemo(() => Array.from({ length: total }, (_, i) => deslocarSemana(atual, i)), [atual, total]);

  function aplicar(base: Set<string>, de: number, ate: number, adicionar: boolean) {
    const novo = new Set(base);
    const [a, b] = de <= ate ? [de, ate] : [ate, de];
    let cortou = false;
    for (let i = a; i <= b; i++) {
      if (!adicionar) novo.delete(semanas[i]);
      else if (novo.size < maximo) novo.add(semanas[i]);
      else cortou = true;
    }
    setAviso(cortou ? `No máximo ${maximo} semanas por sorteio.` : null);
    aoMudar(novo);
  }

  const indiceDe = (alvo: EventTarget | Element | null) => {
    const el = (alvo as Element | null)?.closest?.("[data-i]") as HTMLElement | null;
    return el ? Number(el.dataset.i) : null;
  };

  function finalizar() {
    if (pressao.current) clearTimeout(pressao.current);
    pressao.current = null;
    arrasto.current = null;
    document.removeEventListener("touchmove", bloqueio.current);
  }
  function aoPressionar(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const i = indiceDe(e.target);
    if (i === null) return;
    const base = new Set(selecionadas);
    arrasto.current = {
      de: i,
      base,
      adicionar: !selecionadas.has(semanas[i]),
      ativo: false,
      tipo: e.pointerType,
      x: e.clientX,
      y: e.clientY,
    };
    if (e.pointerType !== "mouse") {
      pressao.current = setTimeout(() => {
        if (!arrasto.current) return;
        arrasto.current.ativo = true;
        document.addEventListener("touchmove", bloqueio.current, {
          passive: false,
        });
        navigator.vibrate?.(15);
        aplicar(arrasto.current.base, arrasto.current.de, arrasto.current.de, arrasto.current.adicionar);
      }, PRESSAO_MS);
    }
  }

  function aoMover(e: React.PointerEvent<HTMLDivElement>) {
    const a = arrasto.current;
    if (!a) return;
    if (a.tipo !== "mouse" && !a.ativo) {
      // Moveu antes da pressão longa: é rolagem, não seleção.
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > 8) finalizar();
      return;
    }
    const i = indiceDe(document.elementFromPoint(e.clientX, e.clientY));
    if (i === null) return;
    if (!a.ativo) {
      if (i === a.de) return;
      a.ativo = true; // mouse: começou a arrastar para outro card
    }
    aplicar(a.base, a.de, i, a.adicionar);
  }

  function aoSoltar(e: React.PointerEvent<HTMLDivElement>) {
    const a = arrasto.current;
    if (!a) return;
    const i = indiceDe(e.target);
    if (!a.ativo && i !== null && i === a.de) {
      // Toque ou clique simples (Shift: intervalo desde o último escolhido).
      if (e.shiftKey && ancora.current !== null) aplicar(a.base, ancora.current, i, a.adicionar);
      else aplicar(a.base, i, i, a.adicionar);
    }
    ancora.current = a.ativo ? ancora.current : i;
    finalizar();
    // O click que se segue ao pointerup não deve alternar de novo.
    suprimirClique.current = true;
    setTimeout(() => (suprimirClique.current = false), 0);
  }

  function aoClicar(e: React.MouseEvent<HTMLDivElement>) {
    // Teclado (Enter/Espaço no card): o clique chega sem ponteiro (detail 0).
    if (suprimirClique.current || e.detail !== 0) return;
    const i = indiceDe(e.target);
    if (i === null) return;
    aplicar(selecionadas, i, i, !selecionadas.has(semanas[i]));
    ancora.current = i;
  }

  return (
    <div className="space-y-5">
      {/* Legenda dos cartões. */}
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600" aria-label="Legenda">
        <li className="flex items-center gap-2">
          <span className="size-5 rounded-md border-2 border-primaria-600 bg-primaria-100" />
          Selecionada
        </li>
        <li className="flex items-center gap-2">
          <span className="size-5 rounded-md bg-dourado/25" />
          Com designações
        </li>
        <li className="flex items-center gap-2">
          <span className="size-5 rounded-md border border-slate-200 bg-white" />
          Vazia
        </li>
      </ul>
      <div
        role="group"
        aria-label="Semanas"
        onPointerDown={aoPressionar}
        onPointerMove={aoMover}
        onPointerUp={aoSoltar}
        onPointerCancel={finalizar}
        onClick={aoClicar}
        onContextMenu={(e) => e.preventDefault()}
        className="grid grid-cols-3 gap-2.5 select-none sm:gap-3"
      >
        {semanas.map((s, i) => {
          const p = partesDoCard(s);
          const marcada = selecionadas.has(s);
          return (
            <button
              key={s}
              type="button"
              data-i={i}
              aria-pressed={marcada}
              aria-label={`Semana ${p.dias} ${p.mes} ${p.ano}`}
              className={`relative rounded-2xl px-3 py-4 text-left text-slate-800 transition focus-visible:outline-2 focus-visible:outline-primaria-600 sm:px-4 sm:py-5 ${
                marcada
                  ? "border-2 border-primaria-600 bg-primaria-100"
                  : montadas.has(s)
                    ? "border-2 border-transparent bg-dourado/25 hover:border-primaria-300"
                    : "border-2 border-slate-200 bg-white hover:border-primaria-300"
              }`}
            >
              {marcada && (
                <CircleCheck className="pointer-events-none absolute top-2 right-2 size-5 fill-primaria-600 text-white" />
              )}
              <span className="pointer-events-none block text-2xl leading-tight font-bold tabular-nums sm:text-3xl">
                {p.dias}
              </span>
              <span className="pointer-events-none mt-1 block text-sm leading-tight">{p.mes.replace("de ", "")}</span>
              <span className="pointer-events-none mt-0.5 flex items-center gap-1.5 text-xs leading-tight text-slate-500 sm:text-sm">
                {montadas.has(s) ? (
                  <>
                    <span className="size-2 shrink-0 rounded-full bg-primaria-600" aria-hidden />
                    com designações
                  </>
                ) : (
                  "vazia"
                )}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setPaginas((n) => n + 1)} className="btn-secondary py-1.5 text-sm">
          Carregar mais semanas
        </button>
        <button
          type="button"
          onClick={() => {
            setAviso(null);
            ancora.current = null;
            aoMudar(new Set());
          }}
          disabled={selecionadas.size === 0}
          className="btn-secondary py-1.5 text-sm"
        >
          Limpar seleção
        </button>
        <p className="w-full text-xs text-slate-500 sm:ml-auto sm:w-auto" role="status">
          {aviso ??
            (selecionadas.size
              ? `${selecionadas.size} ${selecionadas.size === 1 ? "semana escolhida" : "semanas escolhidas"}`
              : "Toque nas semanas (Shift, ou segure e arraste, escolhe várias).")}
        </p>
      </div>
    </div>
  );
}
