"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({
  href,
  title,
  children,
}: {
  href: string;
  title?: string;
  children: React.ReactNode;
}) {
  const ativo = usePathname().startsWith(href);

  return (
    <Link
      href={href}
      title={title}
      aria-current={ativo ? "page" : undefined}
      className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition ${
        ativo
          ? "bg-primaria-50 text-primaria-700"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      {children}
    </Link>
  );
}
