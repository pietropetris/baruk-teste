"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({
  href,
  ativoEm,
  title,
  children,
}: {
  href: string;
  /** Caminhos que deixam o item ativo (padrão: o próprio href). */
  ativoEm?: string[];
  title?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const ativo = (ativoEm ?? [href]).some((c) => pathname.startsWith(c));

  return (
    <Link
      href={href}
      title={title}
      aria-current={ativo ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-center leading-tight font-medium transition ${
        ativo
          ? "bg-primaria-100 text-primaria-700 ring-1 ring-primaria-200 [&_svg]:text-primaria-500"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      {children}
    </Link>
  );
}
