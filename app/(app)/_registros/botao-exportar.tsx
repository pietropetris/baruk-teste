"use client";

import { useState } from "react";
import Link from "next/link";
import { FileDown, FileUp } from "lucide-react";
import { ExportarRegistros, type PessoaExportavel } from "./exportar-registros";

/**
 * Botões "Exportar" (abre o painel de exportação) e "Importar" (página de
 * importação) da lista de registros do secretário.
 */
export function BotaoExportar({
  anoMinimo,
  anoAtual,
  pessoas,
}: {
  anoMinimo: number;
  anoAtual: number;
  pessoas: PessoaExportavel[];
}) {
  const [aberto, setAberto] = useState(false);

  if (aberto) {
    return (
      <ExportarRegistros
        anoMinimo={anoMinimo}
        anoAtual={anoAtual}
        pessoas={pessoas}
        onFechar={() => setAberto(false)}
      />
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setAberto(true)} className="btn-secondary">
        <FileDown className="size-4" />
        Exportar
      </button>
      <Link href="/secretario/registros/importar" className="btn-secondary">
        <FileUp className="size-4" />
        Importar
      </Link>
    </div>
  );
}
