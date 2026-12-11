import {
  Bell,
  BookUser,
  CalendarRange,
  ClipboardPen,
  Map as IconeMapa,
  Megaphone,
  Server,
  ShieldCheck,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import type { Aba } from "./_visao/abas-area";
import { ABAS_MEU_RELATORIO } from "./(meu)/abas";
import { abasDoSecretario } from "./secretario/abas";
import { ABAS_ADMINISTRACAO } from "./administracao/abas";
import { abasDesignacoes } from "./designacoes/abas";
import { abasTerritorios, type AcessoTerritorios } from "./territorios/abas";
import { ABAS_TP } from "./testemunho-publico/abas";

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
  /** Área Lembretes; null = escondida (sem cadastro ou sem canal de notificação). */
  lembretes: { funcoes: boolean; manutencao: boolean } | null;
  /** Monta designações (aba Sorteio). */
  sorteioDesignacoes: boolean;
  /** Área Territórios (abas Usar em campo, Análise e Editar); null = sem acesso. */
  territorios: AcessoTerritorios | null;
};

export type Item = { rotulo: string; icone: LucideIcon } & ({ href: string } | { subitens: Aba[] });

/** Itens do menu, na ordem; os de área com abas trazem os `subitens`. Usado pela barra lateral e pelo ⋮ do celular. */
export function itensDoMenu(m: MenuLateral): Item[] {
  const itens: Item[] = [];
  if (m.temCadastro)
    itens.push({
      rotulo: "Meu Relatório",
      icone: ClipboardPen,
      subitens: ABAS_MEU_RELATORIO,
    });
  if (m.temCadastro && !m.secretario) {
    itens.push({
      rotulo: m.registros === "proprio" ? "Meu Registro" : "Registros",
      icone: BookUser,
      href: "/registros",
    });
  }
  if (m.temCadastro)
    itens.push({
      rotulo: "Designações",
      icone: CalendarRange,
      subitens: abasDesignacoes(m.sorteioDesignacoes),
    });
  if (m.territorios) {
    const abas = abasTerritorios(m.territorios);
    if (abas.length) itens.push({ rotulo: "Territórios", icone: IconeMapa, subitens: abas });
  }
  if (m.temCadastro)
    itens.push({
      rotulo: "Testemunho público",
      icone: Megaphone,
      subitens: ABAS_TP,
    });
  if (m.superintendente) itens.push({ rotulo: "Meu Grupo", icone: UsersRound, href: "/grupo" });
  if (m.secretario)
    itens.push({
      rotulo: "Visão Congregacional",
      icone: Users,
      subitens: abasDoSecretario(),
    });
  if (m.lembretes) itens.push({ rotulo: "Lembretes", icone: Bell, href: "/lembretes" });
  if (m.administracao === "completa") {
    itens.push({
      rotulo: "Administração",
      icone: ShieldCheck,
      subitens: ABAS_ADMINISTRACAO,
    });
  } else if (m.administracao === "funcoes") {
    itens.push({
      rotulo: "Administração",
      icone: ShieldCheck,
      href: "/administracao",
    });
  }
  if (m.adminInstalacao) itens.push({ rotulo: "Instalação", icone: Server, href: "/instalacao" });
  return itens;
}

export const ativo = (pathname: string, href: string, exato?: boolean) =>
  exato ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

/** Endereço de um item (o das áreas com abas é o da primeira aba). */
export const hrefDoItem = (item: Item) => ("href" in item ? item.href : item.subitens[0].href);

/** O item está na página atual (ou, nas áreas com abas, em alguma de suas abas). */
export const itemAtual = (item: Item, pathname: string) =>
  "href" in item ? ativo(pathname, item.href) : item.subitens.some((s) => ativo(pathname, s.href, s.exato));
