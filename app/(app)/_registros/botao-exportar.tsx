"use client";

import { createContext, useContext, useState } from "react";
import Link from "next/link";
import { FileDown, FileUp } from "lucide-react";
import { ExportarRegistros, type PessoaExportavel } from "./exportar-registros";

const Contexto = createContext<{
  aberto: boolean;
  alternar: () => void;
  fechar: () => void;
} | null>(null);

/** Guarda se o painel de exportação está aberto: o botão fica no cabeçalho e o painel, abaixo das listas. */
export function ExportarProvider({ children }: { children: React.ReactNode }) {
  const [aberto, setAberto] = useState(false);
  return (
    <Contexto.Provider
      value={{
        aberto,
        alternar: () => setAberto((a) => !a),
        fechar: () => setAberto(false),
      }}
    >
      {children}
    </Contexto.Provider>
  );
}

function useExportar() {
  const c = useContext(Contexto);
  if (!c) throw new Error("Use dentro de ExportarProvider.");
  return c;
}

const BOTAO =
  "inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-primaria-700 px-5 text-base font-bold text-primaria-900 transition hover:bg-primaria-50 sm:flex-none";

/** Botões "Exportar" (abre o painel de exportação) e "Importar" (página de importação), no cabeçalho da lista. */
export function BotaoExportar() {
  const { aberto, alternar } = useExportar();
  return (
    <div className="flex gap-3">
      <button
        type="button"
        onClick={alternar}
        aria-expanded={aberto}
        className={`${BOTAO} ${aberto ? "bg-primaria-100" : "bg-white"}`}
      >
        <FileUp className="size-5" />
        Exportar
      </button>
      <Link href="/secretario/registros/importar" className={`${BOTAO} bg-white`}>
        <FileDown className="size-5" />
        Importar
      </Link>
    </div>
  );
}

/** Painel "Exportar registros": abaixo das listas no desktop; em tela cheia no celular e no tablet. */
export function PainelExportar({
  anoMinimo,
  anoAtual,
  pessoas,
}: {
  anoMinimo: number;
  anoAtual: number;
  pessoas: PessoaExportavel[];
}) {
  const { aberto, fechar } = useExportar();
  if (!aberto) return null;
  return <ExportarRegistros telaCheia anoMinimo={anoMinimo} anoAtual={anoAtual} pessoas={pessoas} onFechar={fechar} />;
}
