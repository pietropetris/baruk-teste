"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { EllipsisVertical, LogOut, Settings, UserRound } from "lucide-react";
import { sair } from "@/app/auth/actions";
import { ativo, hrefDoItem, itemAtual, itensDoMenu, type MenuLateral } from "./menu-itens";

const ICONE = "flex items-center rounded-md p-2 transition";
const ICONE_NORMAL = "text-slate-600 hover:bg-slate-100 hover:text-slate-900";
const ICONE_ATUAL = "bg-primaria-100 text-primaria-700 ring-1 ring-primaria-200 [&_svg]:text-primaria-500";

/**
 * Menu do cabeçalho no celular e no tablet (abaixo de "lg"; no computador é a
 * barra lateral): os ícones das áreas e, no fim, o ⋮ que abre a lista completa
 * com o nome de cada uma (e Configurações e Sair), para quem não reconhece os
 * ícones ou quando eles não cabem.
 */
export function MenuCelular({ menu }: { menu: MenuLateral }) {
  const pathname = usePathname();
  const itens = itensDoMenu(menu);
  // Guarda a página em que o menu foi aberto: ao navegar ele fecha sozinho.
  const [abertoEm, setAbertoEm] = useState<string | null>(null);
  const aberto = abertoEm === pathname;
  const raiz = useRef<HTMLDivElement>(null);
  const configAtual = ativo(pathname, "/configuracoes");

  // Fecha ao tocar fora e com Escape.
  useEffect(() => {
    if (!aberto) return;
    function fora(e: PointerEvent) {
      if (!raiz.current?.contains(e.target as Node)) setAbertoEm(null);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") setAbertoEm(null);
    }
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  return (
    <nav aria-label="Menu principal" className="flex items-center gap-0.5 sm:gap-1">
      {itens.map((item) => {
        const Icone = item.icone;
        const atual = itemAtual(item, pathname);
        return (
          <Link
            key={item.rotulo}
            href={hrefDoItem(item)}
            title={item.rotulo}
            aria-current={atual ? "page" : undefined}
            className={`${ICONE} ${atual ? ICONE_ATUAL : ICONE_NORMAL}`}
          >
            <Icone className="size-5" />
            <span className="sr-only">{item.rotulo}</span>
          </Link>
        );
      })}

      <Link
        href="/configuracoes"
        title="Configurações"
        aria-current={configAtual ? "page" : undefined}
        className={`${ICONE} ${configAtual ? ICONE_ATUAL : ICONE_NORMAL}`}
      >
        <Settings className="size-5" />
        <span className="sr-only">Configurações</span>
      </Link>

      <div ref={raiz} className="relative">
        <button
          type="button"
          onClick={() => setAbertoEm(aberto ? null : pathname)}
          aria-haspopup="menu"
          aria-expanded={aberto}
          title="Menu completo"
          className={`${ICONE} ${aberto ? ICONE_ATUAL : ICONE_NORMAL}`}
        >
          <EllipsisVertical className="size-5" />
          <span className="sr-only">Menu completo</span>
        </button>

        {aberto && (
          <div
            role="menu"
            className="absolute top-full right-0 z-30 mt-2 max-h-[calc(100dvh-5rem)] w-64 overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-lg"
          >
            <p className="flex items-center gap-2.5 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
              <UserRound className="size-4 shrink-0 text-slate-400" />
              <span className="min-w-0 text-sm leading-tight">
                <span
                  className={`block truncate font-medium ${menu.temCadastro || menu.adminInstalacao ? "text-slate-900" : "text-amber-600"}`}
                >
                  {menu.usuario}
                </span>
                {menu.congregacao && (
                  <span className="block truncate text-xs text-slate-500">
                    {menu.congregacao.nome} · Nº {menu.congregacao.numero}
                  </span>
                )}
              </span>
            </p>

            <ul className="py-1">
              {itens.map((item) => {
                const Icone = item.icone;
                const atual = itemAtual(item, pathname);
                return (
                  <li key={item.rotulo}>
                    <Link
                      href={hrefDoItem(item)}
                      role="menuitem"
                      aria-current={atual ? "page" : undefined}
                      className={`flex items-center gap-3 px-4 py-3 text-sm font-medium transition hover:bg-slate-50 ${
                        atual
                          ? "bg-primaria-50 text-primaria-700 [&_svg]:text-primaria-500"
                          : "text-slate-700 [&_svg]:text-slate-400"
                      }`}
                    >
                      <Icone className="size-5 shrink-0" />
                      {item.rotulo}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <ul className="border-t border-slate-200 py-1">
              <li>
                <Link
                  href="/configuracoes"
                  role="menuitem"
                  aria-current={configAtual ? "page" : undefined}
                  className={`flex items-center gap-3 px-4 py-3 text-sm font-medium transition hover:bg-slate-50 ${
                    configAtual
                      ? "bg-primaria-50 text-primaria-700 [&_svg]:text-primaria-500"
                      : "text-slate-700 [&_svg]:text-slate-400"
                  }`}
                >
                  <Settings className="size-5 shrink-0" />
                  Configurações
                </Link>
              </li>
              <li>
                <form action={sair}>
                  <button
                    type="submit"
                    role="menuitem"
                    className="flex w-full items-center gap-3 px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 [&_svg]:text-slate-400"
                  >
                    <LogOut className="size-5 shrink-0" />
                    Sair
                  </button>
                </form>
              </li>
            </ul>
          </div>
        )}
      </div>
    </nav>
  );
}
