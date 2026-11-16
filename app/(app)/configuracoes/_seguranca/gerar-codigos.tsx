"use client";

import { useState, useTransition } from "react";
import { CircleAlert, KeyRound, LoaderCircle } from "lucide-react";
import { gerarNovosCodigos } from "@/app/2fa/actions";
import { CodigosDeRecuperacao } from "@/app/2fa/codigos";

/** Códigos de recuperação: quantos restam e gerar um conjunto novo (o anterior deixa de valer). */
export function GerarCodigos({ restantes }: { restantes: number }) {
  const [codigos, setCodigos] = useState<string[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  if (codigos) {
    return <CodigosDeRecuperacao codigos={codigos} rotuloConfirmar="Fechar" aoConfirmar={() => setCodigos(null)} />;
  }

  function gerar() {
    if (restantes > 0 && !confirm("Os códigos atuais deixarão de valer. Gerar novos?")) return;
    setErro(null);
    iniciar(async () => {
      const r = await gerarNovosCodigos();
      if ("erro" in r) setErro(r.erro);
      else setCodigos(r.codigos);
    });
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-600">
        Códigos de recuperação: {restantes > 0 ? `${restantes} sem usar.` : "nenhum disponível."}
      </p>
      <button type="button" onClick={gerar} disabled={pendente} className="btn-secondary w-fit">
        {pendente ? <LoaderCircle className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
        Gerar novos códigos de recuperação
      </button>
      {erro && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}
