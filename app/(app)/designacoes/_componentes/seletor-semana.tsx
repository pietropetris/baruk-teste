"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Rows3 } from "lucide-react";
import { deslocarSemana, rotuloSemana, segundaDe, somarDias } from "@/lib/designacoes/semana";

// Seletor de semana das designações: ‹ Semana de 3 – 9 de nov. de 2026 ›, o
// botão de múltiplas semanas (quem edita) e o calendário para pular direto
// para uma semana. A lista de várias semanas usa ?semanas=4, 8, 12…

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const DIAS = ["S", "T", "Q", "Q", "S", "S", "D"];
const NOMES_DIAS = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

const botao =
  "flex size-9 shrink-0 items-center justify-center rounded-lg text-primaria-600 transition hover:bg-primaria-50";

export function SeletorSemana({
  caminho,
  semana,
  semanas,
  podeMultiplas,
}: {
  caminho: string;
  semana: string;
  /** Quantas semanas a lista mostra (1 = uma semana só). */
  semanas: number;
  podeMultiplas: boolean;
}) {
  const multiplas = semanas > 1;
  const sufixo = multiplas ? `&semanas=${semanas}` : "";
  const ir = (s: string) => `${caminho}?semana=${s}${sufixo}`;

  return (
    <div className="flex w-full flex-wrap items-center gap-2 sm:w-fit sm:flex-nowrap">
      <div className="card flex w-full items-center justify-between gap-1 p-1 sm:w-fit">
        <Link href={ir(deslocarSemana(semana, -1))} className={botao} aria-label="Semana anterior">
          <ChevronLeft className="size-5" />
        </Link>
        <span className="min-w-48 px-2 text-center text-sm font-medium">Semana de {rotuloSemana(semana)}</span>
        <Link href={ir(deslocarSemana(semana, 1))} className={botao} aria-label="Próxima semana">
          <ChevronRight className="size-5" />
        </Link>
      </div>
      {podeMultiplas && (
        <Link
          href={multiplas ? `${caminho}?semana=${semana}` : `${caminho}?semana=${semana}&semanas=4`}
          className="btn-secondary h-11 shrink-0 gap-1.5 px-3 text-sm"
        >
          <Rows3 className="size-4" />
          {multiplas ? "Voltar a uma semana" : "Montar/editar múltiplas semanas"}
        </Link>
      )}
      <CalendarioSemana caminho={caminho} semana={semana} sufixo={sufixo} />
    </div>
  );
}

function CalendarioSemana({ caminho, semana, sufixo }: { caminho: string; semana: string; sufixo: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [visivel, setVisivel] = useState({ ano: Number(semana.slice(0, 4)), mes: Number(semana.slice(5, 7)) - 1 });
  const raiz = useRef<HTMLDivElement>(null);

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
    setVisivel({ ano: Number(semana.slice(0, 4)), mes: Number(semana.slice(5, 7)) - 1 });
    setAberto((a) => !a);
  }

  function mudarMes(delta: number) {
    setVisivel(({ ano, mes }) => {
      const d = new Date(Date.UTC(ano, mes + delta, 1));
      return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() };
    });
  }

  function escolher(dia: string) {
    setAberto(false);
    router.push(`${caminho}?semana=${segundaDe(dia)}${sufixo}`);
  }

  const primeiro = `${visivel.ano}-${String(visivel.mes + 1).padStart(2, "0")}-01`;
  const inicioGrade = segundaDe(primeiro);
  const diasNoMes = new Date(Date.UTC(visivel.ano, visivel.mes + 1, 0)).getUTCDate();
  const ultimo = `${visivel.ano}-${String(visivel.mes + 1).padStart(2, "0")}-${String(diasNoMes).padStart(2, "0")}`;
  const linhas = Math.ceil((((new Date(ultimo).getTime() - new Date(inicioGrade).getTime()) / 86_400_000) + 1) / 7);
  const anoBase = Number(semana.slice(0, 4));
  const anos = Array.from({ length: 13 }, (_, i) => anoBase - 3 + i);
  const fimSelecionada = somarDias(semana, 6);

  return (
    <div ref={raiz} className="relative">
      <button
        type="button"
        onClick={abrir}
        aria-label="Escolher a semana no calendário"
        aria-expanded={aberto}
        className="card flex size-11 items-center justify-center text-primaria-600 transition hover:bg-primaria-50"
      >
        <CalendarDays className="size-5" />
      </button>

      {aberto && (
        <div
          role="dialog"
          aria-label="Calendário: escolher a semana"
          className="absolute top-full right-0 z-30 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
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
              aria-label="Próximo mês"
              className="flex size-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-xs font-medium text-slate-500">
            {DIAS.map((d, i) => (
              <abbr key={i} title={NOMES_DIAS[i]} className="py-1 no-underline">
                {d}
              </abbr>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-0.5 text-center text-sm">
            {Array.from({ length: linhas * 7 }, (_, i) => {
              const dia = somarDias(inicioGrade, i);
              const doMes = Number(dia.slice(5, 7)) - 1 === visivel.mes;
              const naSemana = dia >= semana && dia <= fimSelecionada;
              return (
                <button
                  key={dia}
                  type="button"
                  onClick={() => escolher(dia)}
                  aria-label={`Semana de ${rotuloSemana(segundaDe(dia))}`}
                  className={`flex h-9 items-center justify-center tabular-nums transition ${
                    naSemana
                      ? `bg-primaria-600 font-semibold text-white ${i % 7 === 0 ? "rounded-l-full" : ""} ${i % 7 === 6 ? "rounded-r-full" : ""}`
                      : doMes
                        ? "text-slate-700 hover:bg-primaria-50"
                        : "text-slate-300 hover:bg-primaria-50"
                  }`}
                >
                  {Number(dia.slice(8, 10))}
                </button>
              );
            })}
          </div>
          <p className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-500">Toque num dia para abrir a semana dele.</p>
        </div>
      )}
    </div>
  );
}
