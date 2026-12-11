"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const DIAS_SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];
const NOMES_DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const ANO_MINIMO = 1900;

/** "1985-03-15" → "15/03/1985" */
function isoParaTexto(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

/** "15/03/1985" → "1985-03-15" (null se incompleta ou inexistente, ex.: 31/02). */
function textoParaIso(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!m) return null;
  const [, d, mes, a] = m.map(Number);
  const data = new Date(Date.UTC(a, mes - 1, d));
  if (data.getUTCFullYear() !== a || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== d) {
    return null;
  }
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** "2026-10-20" → "Terça-feira, 20 de outubro de 2026". */
function porExtensoIso(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const texto = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(a, m - 1, d)));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Mantém só dígitos e insere as barras: "15031985" → "15/03/1985". */
function mascarar(valor: string): string {
  const n = valor.replace(/\D/g, "").slice(0, 8);
  if (n.length <= 2) return n;
  if (n.length <= 4) return `${n.slice(0, 2)}/${n.slice(2)}`;
  return `${n.slice(0, 2)}/${n.slice(2, 4)}/${n.slice(4)}`;
}

function hojeIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Data no formato brasileiro (dd/mm/aaaa) com calendário em português.
 * O input nativo de data segue o idioma do navegador; este não.
 * Envia ao formulário a data em ISO ("YYYY-MM-DD") no campo `name`;
 * texto incompleto é enviado como inválido para o servidor recusar.
 * `porExtenso`: fora da digitação, mostra a data escrita ("Terça-feira, 20
 * de outubro de 2026"); ao tocar no campo, volta para dd/mm/aaaa.
 */
export function CampoData({
  id,
  name,
  rotulo,
  valorInicial,
  opcional,
  permitirFuturo = false,
  porExtenso = false,
  semDica = false,
  aoMudar,
}: {
  id: string;
  name: string;
  rotulo: string;
  /** Data em ISO ("YYYY-MM-DD"). */
  valorInicial?: string | null;
  opcional?: boolean;
  permitirFuturo?: boolean;
  porExtenso?: boolean;
  /** Sem o "(dd/mm/aaaa)" cinza ao lado do rótulo (o campo já mostra o formato). */
  semDica?: boolean;
  /** Avisa a data (ISO) quando fica completa e válida; nulo enquanto incompleta. */
  aoMudar?: (iso: string | null) => void;
}) {
  const [texto, setTexto] = useState(isoParaTexto(valorInicial));
  const [digitando, setDigitando] = useState(false);
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const idDica = useId();

  const iso = textoParaIso(texto);
  const aoMudarRef = useRef(aoMudar);
  useEffect(() => {
    aoMudarRef.current = aoMudar;
  });
  useEffect(() => {
    aoMudarRef.current?.(iso);
  }, [iso]);
  const hoje = hojeIso();
  const invalida = texto !== "" && (iso === null || (!permitirFuturo && iso > hoje));
  const mostrarExtenso = porExtenso && !digitando && iso !== null && !invalida;

  // Mês exibido no calendário: o da data escolhida ou o atual.
  const base = iso ?? hoje;
  const [visivel, setVisivel] = useState({
    ano: Number(base.slice(0, 4)),
    mes: Number(base.slice(5, 7)) - 1,
  });

  useEffect(() => {
    if (!aberto) return;
    function fora(e: PointerEvent) {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") setAberto(false);
    }
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  function abrir() {
    const ref = iso ?? hoje;
    setVisivel({
      ano: Number(ref.slice(0, 4)),
      mes: Number(ref.slice(5, 7)) - 1,
    });
    setAberto((a) => !a);
  }

  function escolher(dataIso: string) {
    setTexto(isoParaTexto(dataIso));
    setAberto(false);
  }

  function mudarMes(delta: number) {
    setVisivel(({ ano, mes }) => {
      const d = new Date(Date.UTC(ano, mes + delta, 1));
      return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() };
    });
  }

  const anoMaximo = Number(hoje.slice(0, 4)) + (permitirFuturo ? 10 : 0);
  const anos = Array.from({ length: anoMaximo - ANO_MINIMO + 1 }, (_, i) => anoMaximo - i);
  const primeiroDiaSemana = new Date(Date.UTC(visivel.ano, visivel.mes, 1)).getUTCDay();
  const diasNoMes = new Date(Date.UTC(visivel.ano, visivel.mes + 1, 0)).getUTCDate();
  const proximoBloqueado =
    !permitirFuturo && `${visivel.ano}-${String(visivel.mes + 1).padStart(2, "0")}` >= hoje.slice(0, 7);

  return (
    <div ref={raiz} className="relative space-y-1.5">
      <label htmlFor={id} className="label">
        {rotulo}{" "}
        {!porExtenso && !semDica && (
          <span className="font-normal text-slate-400">(dd/mm/aaaa{opcional ? ", opcional" : ""})</span>
        )}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="dd/mm/aaaa"
          value={mostrarExtenso ? porExtensoIso(iso) : texto}
          onFocus={() => setDigitando(true)}
          onBlur={() => setDigitando(false)}
          onChange={(e) => setTexto(mascarar(e.target.value))}
          aria-invalid={invalida || undefined}
          aria-describedby={invalida ? idDica : undefined}
          className={`input pr-10 ${mostrarExtenso ? "" : "tabular-nums"} ${invalida ? "border-red-300 focus:border-red-400 focus:ring-red-500/15" : ""}`}
        />
        <button
          type="button"
          onClick={abrir}
          aria-label="Abrir calendário"
          aria-expanded={aberto}
          className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
        >
          <CalendarDays className="size-4" />
        </button>
      </div>
      {/* Valor enviado ao servidor: ISO, vazio, ou um marcador inválido. */}
      <input type="hidden" name={name} value={iso ?? (texto ? "invalida" : "")} />
      {invalida && (
        <p id={idDica} className="text-xs text-red-600">
          {iso === null ? "Data incompleta ou inexistente." : "A data não pode ser futura."}
        </p>
      )}

      {aberto && (
        <div
          role="dialog"
          aria-label={`Calendário: ${rotulo}`}
          className="absolute top-full left-0 z-30 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
        >
          <div className="mb-2 flex items-center gap-1">
            <button
              type="button"
              onClick={() => mudarMes(-1)}
              aria-label="Mês anterior"
              className="flex size-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
            >
              <ChevronLeft className="size-4" />
            </button>
            <select
              value={visivel.mes}
              onChange={(e) => setVisivel((v) => ({ ...v, mes: Number(e.target.value) }))}
              aria-label="Mês"
              className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-1 text-sm font-semibold capitalize hover:bg-slate-50"
            >
              {MESES.map((m, i) => (
                <option key={m} value={i}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={visivel.ano}
              onChange={(e) => setVisivel((v) => ({ ...v, ano: Number(e.target.value) }))}
              aria-label="Ano"
              className="rounded-md bg-transparent px-1 py-1 text-sm font-semibold hover:bg-slate-50"
            >
              {anos.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => mudarMes(1)}
              disabled={proximoBloqueado}
              aria-label="Próximo mês"
              className="flex size-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 disabled:opacity-30 disabled:hover:bg-transparent"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-xs font-medium text-slate-500">
            {DIAS_SEMANA.map((d, i) => (
              <abbr key={i} title={NOMES_DIAS[i]} className="py-1 no-underline">
                {d}
              </abbr>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-sm">
            {Array.from({ length: primeiroDiaSemana }, (_, i) => (
              <span key={`v${i}`} />
            ))}
            {Array.from({ length: diasNoMes }, (_, i) => {
              const dia = i + 1;
              const dataIso = `${visivel.ano}-${String(visivel.mes + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
              const selecionado = dataIso === iso;
              const ehHoje = dataIso === hoje;
              const bloqueado = !permitirFuturo && dataIso > hoje;
              return (
                <button
                  key={dia}
                  type="button"
                  disabled={bloqueado}
                  onClick={() => escolher(dataIso)}
                  aria-label={`${dia} de ${MESES[visivel.mes]} de ${visivel.ano}`}
                  aria-pressed={selecionado}
                  className={`flex size-9 items-center justify-center rounded-full tabular-nums transition disabled:cursor-not-allowed disabled:text-slate-300 ${
                    selecionado
                      ? "bg-primaria-600 font-semibold text-white"
                      : ehHoje
                        ? "font-semibold text-primaria-700 ring-1 ring-primaria-300 hover:bg-primaria-50"
                        : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {dia}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm font-medium">
            <button
              type="button"
              onClick={() => {
                setTexto("");
                setAberto(false);
              }}
              className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100"
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={() => escolher(hoje)}
              className="rounded-md px-2 py-1 text-primaria-600 hover:bg-primaria-50"
            >
              Hoje
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
