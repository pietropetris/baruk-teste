"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookUser, ClipboardList, Network, UserRound } from "lucide-react";

const ABAS = [
  { href: "/secretario", rotulo: "Relatórios", icone: ClipboardList, exato: true },
  { href: "/secretario/registros", rotulo: "Registros", icone: BookUser },
  { href: "/secretario/pessoas", rotulo: "Pessoas da Congregação", icone: UserRound },
  { href: "/secretario/grupos", rotulo: "Grupos de Campo", icone: Network },
] as const;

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

/**
 * "Relatórios" inclui o lançamento de relatórios. A linha inferior é uma sombra
 * interna (não borda) para a rolagem horizontal no celular não gerar rolagem vertical.
 */
function Abas({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Área do secretário"
      className="-mx-4 flex gap-1 overflow-x-auto px-4 shadow-[inset_0_-1px_0_var(--color-slate-200)] sm:mx-0 sm:px-0"
    >
      {ABAS.map(({ href, rotulo, icone: Icone, ...a }) => {
        const ativo =
          pathname !== null &&
          ("exato" in a
            ? pathname === href || pathname.startsWith("/secretario/relatorio")
            : pathname.startsWith(href));
        return (
          <Link
            key={href}
            href={href}
            aria-current={ativo ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition ${
              ativo
                ? "border-indigo-600 text-indigo-700"
                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
            }`}
          >
            <Icone className="size-4" />
            {rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
