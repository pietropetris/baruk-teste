"use client";

import { useState } from "react";
import {
  Book,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Gem,
  Lightbulb,
  MapPin,
  MessageCircle,
  Mic,
  Newspaper,
  Package,
  Plus,
  Sprout,
  Star,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { TipoParte } from "@/lib/designacoes/tipos";
import { LinhaMarcavel } from "../../_visao/linha-marcavel";

/** Ícone de cada tipo de parte. */
export const ICONE_PARTE: Record<TipoParte, LucideIcon> = {
  presidente: User,
  tesouros: Package,
  joias: Gem,
  leitura: Book,
  iniciando_conversas: MessageCircle,
  cultivando_interesse: Sprout,
  fazendo_discipulos: Users,
  explicando_crencas: Lightbulb,
  discurso: Mic,
  consideracao: Lightbulb,
  necessidades_locais: MapPin,
  boletim_cg: Newspaper,
  personalizada: Star,
  estudo_biblico: BookOpen,
  discurso_superintendente: Mic,
  oracao_final: User,
  discurso_publico: Mic,
  leitor_sentinela: BookOpen,
  indicador: User,
  som: User,
  microfone: Mic,
};

/** Cores das seções da reunião do meio de semana (barra, tinta do ícone). */
export const COR_SECAO = {
  tesouros: {
    barra: "bg-[#2F6F73]",
    tinta: "bg-[#2F6F73]/15 text-[#2F6F73]",
    linha: "bg-[#2F6F73]/30",
  },
  ministerio: {
    barra: "bg-[#8A5A00]",
    tinta: "bg-[#8A5A00]/15 text-[#8A5A00]",
    linha: "bg-[#8A5A00]/30",
  },
  vida_crista: {
    barra: "bg-[#9B2C3C]",
    tinta: "bg-[#9B2C3C]/15 text-[#9B2C3C]",
    linha: "bg-[#9B2C3C]/30",
  },
  neutra: {
    barra: "bg-primaria-600",
    tinta: "bg-primaria-100 text-primaria-700",
    linha: "bg-primaria-200",
  },
} as const;
export type CorSecao = keyof typeof COR_SECAO;

/** Botão da direita do cartão: "+" âmbar (falta designar) ou seta (já designada). Só para quem edita. */
function Acao({ designada, aoEditar, rotulo }: { designada: boolean; aoEditar?: () => void; rotulo: string }) {
  if (!aoEditar) return null;
  return designada ? (
    <button
      type="button"
      onClick={aoEditar}
      aria-label={`Alterar: ${rotulo}`}
      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
    >
      <ChevronRight className="size-5" />
    </button>
  ) : (
    <button
      type="button"
      onClick={aoEditar}
      aria-label={`Designar: ${rotulo}`}
      className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800 transition hover:bg-amber-200"
    >
      <Plus className="size-5" />
    </button>
  );
}

/** "A designar" em âmbar, como no resto da tela. */
export const ADesignar = () => <span className="font-semibold text-amber-700">A designar</span>;

/**
 * Cartão de uma parte: ícone à esquerda (ligado ao próximo por uma linha, dentro da seção), título e,
 * embaixo, "10 min · Nome" (ou "A designar"). À direita, "+" ou seta para quem edita.
 */
export function CartaoParte({
  icone: Icone,
  cor,
  titulo,
  minutos,
  nome,
  segundo,
  prefixoSegundo = "/",
  detalhe,
  primeira,
  ultima,
  aoEditar,
}: {
  icone: LucideIcon;
  cor: CorSecao;
  titulo: string;
  minutos?: number | null;
  nome: string | null;
  segundo?: string | null;
  prefixoSegundo?: string;
  detalhe?: string;
  /** Primeira da seção: sem a linha para a parte anterior. */
  primeira?: boolean;
  /** Última da seção: sem a linha para a parte seguinte. */
  ultima?: boolean;
  aoEditar?: () => void;
}) {
  const c = COR_SECAO[cor];
  return (
    <li className="flex items-stretch gap-3">
      {/* O ícone fica no centro vertical do cartão; a linha liga com o ícone de cima e o de baixo. */}
      <span className="relative flex w-10 shrink-0 items-center justify-center">
        {!primeira && (
          <span
            aria-hidden
            className={`absolute -top-3 bottom-[calc(50%+1.25rem)] left-1/2 w-px -translate-x-1/2 ${c.linha}`}
          />
        )}
        <span className={`relative flex size-10 items-center justify-center rounded-xl ${c.tinta}`}>
          <Icone className="size-5" />
        </span>
        {!ultima && (
          <span
            aria-hidden
            className={`absolute top-[calc(50%+1.25rem)] bottom-0 left-1/2 w-px -translate-x-1/2 ${c.linha}`}
          />
        )}
      </span>
      <LinhaMarcavel
        como="div"
        className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl bg-white px-4 py-3 shadow-sm"
      >
        <div className="min-w-0 flex-1">
          <p className="text-base leading-snug font-semibold text-slate-900">{titulo}</p>
          <p className="mt-0.5 text-sm leading-relaxed text-slate-500">
            {minutos ? <span>{minutos} min · </span> : null}
            {nome ? (
              <span className="font-semibold text-slate-900">
                {nome}
                {segundo && (
                  <span className="font-normal text-slate-500">
                    {" "}
                    {prefixoSegundo} {segundo}
                  </span>
                )}
              </span>
            ) : (
              <ADesignar />
            )}
          </p>
          {detalhe && <p className="mt-0.5 text-xs text-slate-500">{detalhe}</p>}
        </div>
        <Acao designada={Boolean(nome)} aoEditar={aoEditar} rotulo={titulo} />
      </LinhaMarcavel>
    </li>
  );
}

/** Linha de um papel só (Presidente, Oração final): o nome na mesma linha do papel. */
export function LinhaPapel({
  icone: Icone,
  rotulo,
  nome,
  aoEditar,
}: {
  icone: LucideIcon;
  rotulo: string;
  nome: string | null;
  aoEditar?: () => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-primaria-700">
        <Icone className="size-5" />
      </span>
      <LinhaMarcavel
        como="div"
        className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl bg-white px-4 py-3 shadow-sm"
      >
        <p className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-base">
          <span className="font-semibold text-slate-900">{rotulo}</span>
          {nome ? <span className="min-w-0 truncate font-semibold text-slate-700">{nome}</span> : <ADesignar />}
        </p>
        <Acao designada={Boolean(nome)} aoEditar={aoEditar} rotulo={rotulo} />
      </LinhaMarcavel>
    </div>
  );
}

/** Barra colorida de uma seção (título e total de minutos); toca para recolher ou abrir as partes. */
export function SecaoColorida({
  cor,
  titulo,
  minutos,
  children,
}: {
  cor: CorSecao;
  titulo: string;
  minutos?: number;
  children: React.ReactNode;
}) {
  const [aberta, setAberta] = useState(true);
  return (
    <section className="space-y-3">
      <button
        type="button"
        onClick={() => setAberta((a) => !a)}
        aria-expanded={aberta}
        className={`flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-white ${COR_SECAO[cor].barra}`}
      >
        <span className="text-sm font-bold tracking-wide uppercase">{titulo}</span>
        <span className="flex shrink-0 items-center gap-2 text-sm font-bold">
          {minutos ? <span>{minutos} min</span> : null}
          <ChevronDown className={`size-5 transition-transform ${aberta ? "" : "-rotate-90"}`} />
        </span>
      </button>
      {aberta && <ul className="space-y-3">{children}</ul>}
    </section>
  );
}
