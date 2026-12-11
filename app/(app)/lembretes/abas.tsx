"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Aba = { href: string; rotulo: string; exato?: boolean };

/** Funções (rotulada "Contas") só existe para quem tem lembretes de função; Manutenção, para o Contato de Manutenção. */
function abas(funcoes: boolean, manutencao: boolean): Aba[] {
  return [
    { href: "/lembretes", rotulo: "Relatório", exato: true },
    ...(funcoes ? [{ href: "/lembretes/funcoes", rotulo: "Contas" }] : []),
    ...(manutencao ? [{ href: "/lembretes/manutencao", rotulo: "Manutenção" }] : []),
    { href: "/lembretes/designacoes", rotulo: "Designações" },
    { href: "/lembretes/eventos", rotulo: "Eventos" },
    { href: "/lembretes/silencio", rotulo: "Silêncio" },
    { href: "/lembretes/historico", rotulo: "Enviados" },
  ];
}

/** Abas da área em pílulas (rolam na horizontal quando não cabem, no celular). */
function Pilulas({
  funcoes,
  manutencao,
  pathname,
}: {
  funcoes: boolean;
  manutencao: boolean;
  pathname: string | null;
}) {
  return (
    <nav
      aria-label="Lembretes"
      className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <div className="flex w-max gap-1 rounded-2xl bg-slate-200/70 p-1.5">
        {abas(funcoes, manutencao).map((a) => {
          const atual = pathname !== null && (a.exato ? pathname === a.href : pathname.startsWith(a.href));
          return (
            <Link
              key={a.href}
              href={a.href}
              aria-current={atual ? "page" : undefined}
              className={`rounded-xl px-5 py-2.5 text-base font-semibold whitespace-nowrap transition ${
                atual ? "bg-white text-primaria-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {a.rotulo}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function AbasLembretes({ funcoes, manutencao }: { funcoes: boolean; manutencao: boolean }) {
  return <Pilulas funcoes={funcoes} manutencao={manutencao} pathname={usePathname()} />;
}

/** Sem destaque, para o fallback do <Suspense> (pré-renderização). */
export function AbasLembretesEstaticas() {
  return <Pilulas funcoes={false} manutencao={false} pathname={null} />;
}
