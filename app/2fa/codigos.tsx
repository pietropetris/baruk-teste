"use client";

import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";

/** Códigos de recuperação, mostrados uma única vez: copiar, baixar e confirmar que guardou. */
export function CodigosDeRecuperacao({
  codigos,
  rotuloConfirmar,
  aoConfirmar,
}: {
  codigos: string[];
  rotuloConfirmar: string;
  aoConfirmar: () => void;
}) {
  const [guardei, setGuardei] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const texto = codigos.join("\n");

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      // Sem permissão da área de transferência: a pessoa pode selecionar e copiar à mão.
    }
  }

  function baixar() {
    const url = URL.createObjectURL(
      new Blob([`Códigos de recuperação do Baruk (cada um vale uma vez)\n\n${texto}\n`], { type: "text/plain" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "baruk-codigos-de-recuperacao.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Se você perder o celular, cada código abaixo permite entrar <strong>uma vez</strong> e cadastrar um novo app.
        Guarde-os num lugar seguro (gerenciador de senhas ou papel guardado em casa). Eles não aparecem de novo.
      </p>
      <ul className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 font-mono text-sm text-slate-900 select-all">
        {codigos.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex gap-2">
        <button type="button" onClick={copiar} className="btn-secondary flex-1 py-1.5 text-sm">
          {copiado ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copiado ? "Copiado" : "Copiar"}
        </button>
        <button type="button" onClick={baixar} className="btn-secondary flex-1 py-1.5 text-sm">
          <Download className="size-4" />
          Baixar
        </button>
      </div>
      <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={guardei}
          onChange={(e) => setGuardei(e.target.checked)}
          className="mt-0.5 size-4"
        />
        Guardei os códigos em um lugar seguro.
      </label>
      <button type="button" onClick={aoConfirmar} disabled={!guardei} className="btn-primary w-full">
        {rotuloConfirmar}
      </button>
    </div>
  );
}
