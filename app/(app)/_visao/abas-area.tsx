"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { EllipsisVertical, type LucideIcon } from "lucide-react";

export type Aba = {
  href: string;
  rotulo: string;
  icone: LucideIcon;
  exato?: boolean;
  /** Outros endereços em que a aba também fica ativa (ex.: abas internas da mesma página). */
  tambem?: string[];
};

const ativa = (pathname: string | null, a: Aba) =>
  pathname !== null &&
  ((a.exato ? pathname === a.href : pathname.startsWith(a.href)) ||
    (a.tambem ?? []).some((p) => pathname.startsWith(p)));

/**
 * Abas de uma área (secretário, Meu relatório): no topo a partir de "sm" e
 * barra inferior fixa no celular. `secundarias` ficam no menu "Mais" (⋮) da
 * barra inferior. `pathname` nulo = sem destaque (pré-renderização).
 * O layout da área reserva espaço para a barra (pb-20 sm:pb-0).
 */
export function AbasArea({
  rotulo,
  principais,
  secundarias = [],
  pathname,
}: {
  rotulo: string;
  principais: Aba[];
  secundarias?: Aba[];
  pathname: string | null;
}) {
  return (
    <>
      <AbasTopo rotulo={rotulo} abas={[...principais, ...secundarias]} pathname={pathname} />
      <BarraInferior rotulo={rotulo} principais={principais} secundarias={secundarias} pathname={pathname} />
    </>
  );
}

/**
 * Abas no topo (de "sm" até "lg"; no desktop elas ficam na barra lateral).
 * A linha inferior é uma sombra interna (não borda) para não gerar rolagem vertical.
 */
function AbasTopo({ rotulo, abas, pathname }: { rotulo: string; abas: Aba[]; pathname: string | null }) {
  return (
    <nav
      aria-label={rotulo}
      className="hidden justify-center gap-1 shadow-[inset_0_-1px_0_var(--color-slate-200)] sm:flex lg:hidden"
    >
      {abas.map((a) => {
        const atual = ativa(pathname, a);
        const Icone = a.icone;
        return (
          <Link
            key={a.href}
            href={a.href}
            aria-current={atual ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition ${
              atual
                ? "border-primaria-500 text-primaria-700 [&_svg]:text-primaria-500"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
            }`}
          >
            <Icone className="size-4" />
            {a.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}

const ITEM_BARRA =
  "flex flex-1 flex-col items-center justify-center gap-1 pt-2 pb-1.5 text-[11px] font-medium transition";

/**
 * Barra inferior do celular: abas principais e, se houver secundárias, "Mais".
 * `m-0`: os layouts usam space-y-6, cuja margem empurraria a barra fixa para cima.
 */
function BarraInferior({
  rotulo,
  principais,
  secundarias,
  pathname,
}: {
  rotulo: string;
  principais: Aba[];
  secundarias: Aba[];
  pathname: string | null;
}) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const maisAtivo = secundarias.some((a) => ativa(pathname, a));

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

  return (
    <nav
      aria-label={rotulo}
      data-barra-abas
      className="fixed inset-x-0 bottom-0 z-20 m-0 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      <div className="flex">
        {principais.map((a) => {
          const atual = ativa(pathname, a);
          const Icone = a.icone;
          return (
            <Link
              key={a.href}
              href={a.href}
              aria-current={atual ? "page" : undefined}
              className={`${ITEM_BARRA} ${atual ? "text-primaria-700 [&_svg]:text-primaria-500" : "text-slate-500"}`}
            >
              <span
                className={`flex h-7 w-12 items-center justify-center rounded-full transition ${
                  atual ? "bg-primaria-100" : ""
                }`}
              >
                <Icone className="size-5" />
              </span>
              {a.rotulo}
            </Link>
          );
        })}

        {secundarias.length > 0 && (
          <div ref={raiz} className="relative flex flex-1">
            <button
              type="button"
              onClick={() => setAberto((a) => !a)}
              aria-haspopup="menu"
              aria-expanded={aberto}
              className={`${ITEM_BARRA} ${maisAtivo || aberto ? "text-primaria-700 [&_svg]:text-primaria-500" : "text-slate-500"}`}
            >
              <span
                className={`flex h-7 w-12 items-center justify-center rounded-full transition ${
                  maisAtivo ? "bg-primaria-100" : ""
                }`}
              >
                <EllipsisVertical className="size-5" />
              </span>
              Mais
            </button>
            {aberto && (
              <div
                role="menu"
                className="absolute right-2 bottom-full mb-2 w-44 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
              >
                {secundarias.map((a) => {
                  const atual = ativa(pathname, a);
                  const Icone = a.icone;
                  return (
                    <Link
                      key={a.href}
                      href={a.href}
                      role="menuitem"
                      aria-current={atual ? "page" : undefined}
                      onClick={() => setAberto(false)}
                      className={`flex items-center gap-2.5 px-4 py-3 text-sm font-medium transition hover:bg-slate-50 ${
                        atual ? "text-primaria-700 [&_svg]:text-primaria-500" : "text-slate-700"
                      }`}
                    >
                      <Icone className="size-4" />
                      {a.rotulo}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </nav>
  );
}
