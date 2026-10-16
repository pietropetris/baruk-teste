"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookUser,
  CalendarCheck,
  ClipboardList,
  EllipsisVertical,
  Network,
  UserRound,
  type LucideIcon,
} from "lucide-react";

type Aba = { href: string; rotulo: string; icone: LucideIcon; exato?: boolean };

const PRINCIPAIS: Aba[] = [
  { href: "/secretario", rotulo: "Relatórios", icone: ClipboardList, exato: true },
  { href: "/secretario/reunioes", rotulo: "Reuniões", icone: CalendarCheck },
  { href: "/secretario/registros", rotulo: "Registros", icone: BookUser },
];

/** No celular, ficam no menu "Mais" (⋮) da barra inferior. */
const SECUNDARIAS: Aba[] = [
  { href: "/secretario/pessoas", rotulo: "Pessoas", icone: UserRound },
  { href: "/secretario/grupos", rotulo: "Grupos", icone: Network },
];

const ativa = (pathname: string | null, a: Aba) =>
  pathname !== null && (a.exato ? pathname === a.href : pathname.startsWith(a.href));

/** Abas da área do secretário, com a aba atual destacada. */
export function AbasSecretario() {
  return <Abas pathname={usePathname()} />;
}

/**
 * Abas sem destaque: usadas enquanto o endereço ainda não está disponível
 * (pré-renderização), dentro do fallback do <Suspense>.
 */
export function AbasSecretarioEstaticas() {
  return <Abas pathname={null} />;
}

/** Abas no topo (a partir de "sm") e barra inferior fixa no celular. */
function Abas({ pathname }: { pathname: string | null }) {
  return (
    <>
      <AbasTopo pathname={pathname} />
      <BarraInferior pathname={pathname} />
    </>
  );
}

/**
 * Abas no topo. A linha inferior é uma sombra interna (não borda) para não
 * gerar rolagem vertical.
 */
function AbasTopo({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Área do secretário"
      className="hidden gap-1 shadow-[inset_0_-1px_0_var(--color-slate-200)] sm:flex"
    >
      {[...PRINCIPAIS, ...SECUNDARIAS].map((a) => {
        const atual = ativa(pathname, a);
        const Icone = a.icone;
        return (
          <Link
            key={a.href}
            href={a.href}
            aria-current={atual ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition ${
              atual
                ? "border-primaria-600 text-primaria-700"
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
 * Barra inferior do celular: três abas principais e "Mais" (Pessoas, Grupos).
 * `m-0`: o layout usa space-y-6, cuja margem empurraria a barra fixa para cima.
 */
function BarraInferior({ pathname }: { pathname: string | null }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const maisAtivo = SECUNDARIAS.some((a) => ativa(pathname, a));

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
      aria-label="Área do secretário"
      className="fixed inset-x-0 bottom-0 z-20 m-0 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      <div className="flex">
        {PRINCIPAIS.map((a) => {
          const atual = ativa(pathname, a);
          const Icone = a.icone;
          return (
            <Link
              key={a.href}
              href={a.href}
              aria-current={atual ? "page" : undefined}
              className={`${ITEM_BARRA} ${atual ? "text-primaria-700" : "text-slate-500"}`}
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

        <div ref={raiz} className="relative flex flex-1">
          <button
            type="button"
            onClick={() => setAberto((a) => !a)}
            aria-haspopup="menu"
            aria-expanded={aberto}
            className={`${ITEM_BARRA} ${maisAtivo || aberto ? "text-primaria-700" : "text-slate-500"}`}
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
              className="absolute right-2 bottom-full mb-2 w-44 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
            >
              {SECUNDARIAS.map((a) => {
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
                      atual ? "text-primaria-700" : "text-slate-700"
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
      </div>
    </nav>
  );
}
