"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookUser,
  CalendarRange,
  ChevronDown,
  ClipboardPen,
  LogOut,
  Map as IconeMapa,
  Server,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { LogoPena } from "@/app/logo-pena";
import { sair } from "@/app/auth/actions";
import type { Aba } from "./_visao/abas-area";
import { ABAS_MEU_RELATORIO } from "./(meu)/abas";
import type { ServoComArea } from "@/lib/notificacoes/funcoes";
import { AREAS_SERVO } from "@/lib/notificacoes/funcoes";
import { abasDoSecretario } from "./secretario/abas";
import { ICONE_AREA } from "./_servos/icones";
import { ABAS_ADMINISTRACAO } from "./administracao/abas";
import { abasDesignacoes } from "./designacoes/abas";

/** O que o login atual pode ver (calculado no servidor, em layout.tsx). */
export type MenuLateral = {
  congregacao: { nome: string; numero: number } | null;
  usuario: string;
  temCadastro: boolean;
  secretario: boolean;
  /**
   * Coordenador ("completa", com Acessos) ou SS ("funcoes") que não é
   * secretário (o secretário vê a administração em Pessoas).
   */
  administracao: "completa" | "funcoes" | null;
  adminInstalacao: boolean;
  superintendente: boolean;
  registros: "todos" | "grupo" | "proprio";
  /** Áreas próprias dos lembretes dos servos (Contas, Publicações; para o secretário, abas). */
  areasServo: ServoComArea[];
  /** Monta designações (aba Sorteio). */
  sorteioDesignacoes: boolean;
  /** Territórios: comissão de serviço e servo de territórios (migração 028). */
  territorios: boolean;
};

type Item = { rotulo: string; icone: LucideIcon } & ({ href: string } | { subitens: Aba[] });

function itensDoMenu(m: MenuLateral): Item[] {
  const itens: Item[] = [];
  if (m.temCadastro) itens.push({ rotulo: "Meu Relatório", icone: ClipboardPen, subitens: ABAS_MEU_RELATORIO });
  if (m.temCadastro && !m.secretario) {
    itens.push({
      rotulo: m.registros === "proprio" ? "Meu Registro" : "Registros",
      icone: BookUser,
      href: "/registros",
    });
  }
  if (m.temCadastro) itens.push({ rotulo: "Designações", icone: CalendarRange, subitens: abasDesignacoes(m.sorteioDesignacoes) });
  if (m.territorios) itens.push({ rotulo: "Territórios", icone: IconeMapa, href: "/territorios" });
  if (m.superintendente) itens.push({ rotulo: "Meu Grupo", icone: UsersRound, href: "/grupo" });
  if (m.secretario) {
    itens.push({ rotulo: "Visão Congregacional", icone: Users, subitens: abasDoSecretario(m.areasServo) });
  } else {
    for (const a of AREAS_SERVO.filter((a) => m.areasServo.includes(a.servo))) {
      itens.push({ rotulo: a.rotulo, icone: ICONE_AREA[a.servo], href: a.href });
    }
  }
  if (m.administracao === "completa") {
    itens.push({ rotulo: "Administração", icone: ShieldCheck, subitens: ABAS_ADMINISTRACAO });
  } else if (m.administracao === "funcoes") {
    itens.push({ rotulo: "Administração", icone: ShieldCheck, href: "/administracao" });
  }
  if (m.adminInstalacao) itens.push({ rotulo: "Instalação", icone: Server, href: "/instalacao" });
  return itens;
}

const ativo = (pathname: string, href: string, exato?: boolean) =>
  exato ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

const ITEM = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition";
const NORMAL = "text-slate-600 hover:bg-slate-100 hover:text-slate-900";
const NORMAL_BASE = "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900";
const ATUAL = "bg-primaria-100 text-primaria-700 [&_svg]:text-primaria-500";

/**
 * Barra lateral do desktop (a partir de "lg"): Baruk e a congregação no topo,
 * as áreas no meio (as que têm abas abrem e fecham) e, na base, o usuário,
 * as configurações (com as notificações) e Sair. No celular e no tablet fica o cabeçalho.
 */
export function BarraLateral({ menu }: { menu: MenuLateral }) {
  const pathname = usePathname();
  const itens = itensDoMenu(menu);
  // Aberto/fechado escolhido pela pessoa; sem escolha, abre o grupo da página atual.
  const [escolha, setEscolha] = useState<Record<string, boolean>>({});

  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
      {/* Topo no verde primário; a pena tem a altura do bloco de textos ao lado. */}
      <Link href="/" className="flex items-center gap-2.5 bg-primaria-600 px-4 py-4">
        <LogoPena className={`shrink-0 text-dourado ${menu.congregacao ? "size-12" : "size-8"}`} />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="font-semibold text-white">Baruk</span>
          {menu.congregacao && (
            <>
              <span className="truncate text-xs text-primaria-100">{menu.congregacao.nome}</span>
              <span className="text-[11px] text-primaria-300">Nº {menu.congregacao.numero}</span>
            </>
          )}
        </span>
      </Link>

      <nav aria-label="Menu principal" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {itens.map((item) => {
          const Icone = item.icone;
          if ("href" in item) {
            const atual = ativo(pathname, item.href);
            return (
              <Link
                key={item.rotulo}
                href={item.href}
                aria-current={atual ? "page" : undefined}
                className={`${ITEM} ${atual ? ATUAL : NORMAL}`}
              >
                <Icone className="size-4 shrink-0" />
                {item.rotulo}
              </Link>
            );
          }

          const grupoAtual = item.subitens.some((s) => ativo(pathname, s.href, s.exato));
          const aberto = escolha[item.rotulo] ?? grupoAtual;
          const id = `submenu-${item.rotulo.replace(/\s+/g, "-").toLowerCase()}`;
          return (
            <div key={item.rotulo}>
              <button
                type="button"
                aria-expanded={aberto}
                aria-controls={id}
                onClick={() => setEscolha((e) => ({ ...e, [item.rotulo]: !aberto }))}
                className={`${ITEM} ${grupoAtual ? "text-primaria-700 [&_svg]:text-primaria-500" : NORMAL}`}
              >
                <Icone className="size-4 shrink-0" />
                <span className="flex-1 text-left">{item.rotulo}</span>
                <ChevronDown className={`size-4 shrink-0 transition ${aberto ? "rotate-180" : ""}`} />
              </button>
              {aberto && (
                <ul id={id} className="mt-1 mb-2 ml-5 space-y-0.5 border-l border-slate-200 pl-2">
                  {item.subitens.map((s) => {
                    const atual = ativo(pathname, s.href, s.exato);
                    const IconeSub = s.icone;
                    return (
                      <li key={s.href}>
                        <Link
                          href={s.href}
                          aria-current={atual ? "page" : undefined}
                          className={`${ITEM} py-1.5 ${atual ? ATUAL : NORMAL}`}
                        >
                          <IconeSub className="size-4 shrink-0" />
                          {s.rotulo}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      {/* Base um pouco mais escura, para separar a conta do menu. */}
      <div className="space-y-1 border-t border-slate-200 bg-slate-100/70 px-3 py-4">
        <p className="flex items-center gap-2.5 px-3 pb-2 text-sm font-medium text-slate-900">
          <UserRound className="size-4 shrink-0 text-slate-400" />
          <span className={`truncate ${menu.temCadastro || menu.adminInstalacao ? "" : "text-amber-600"}`}>
            {menu.usuario}
          </span>
        </p>
        <Link
          href="/configuracoes"
          aria-current={ativo(pathname, "/configuracoes") ? "page" : undefined}
          className={`${ITEM} ${ativo(pathname, "/configuracoes") ? ATUAL : NORMAL_BASE}`}
        >
          <Settings className="size-4 shrink-0" />
          Configurações
        </Link>
        <form action={sair}>
          <button type="submit" className={`${ITEM} ${NORMAL_BASE}`}>
            <LogOut className="size-4 shrink-0" />
            Sair
          </button>
        </form>
      </div>
    </aside>
  );
}
