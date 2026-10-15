"use client";

import { useState } from "react";
import { FileDown } from "lucide-react";
import { ExportarS21, type PessoaExportavel } from "./exportar-s21";

/** Botão "Exportar S-21" da lista de registros, que abre o painel de exportação. */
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
      <ExportarS21
        anoMinimo={anoMinimo}
        anoAtual={anoAtual}
        pessoas={pessoas}
        onFechar={() => setAberto(false)}
      />
    );
  }
  return (
    <button type="button" onClick={() => setAberto(true)} className="btn-secondary">
      <FileDown className="size-4" />
      Exportar S-21
    </button>
  );
}
