"use client";

import { useState, useTransition } from "react";
import { CircleAlert } from "lucide-react";
import { Interruptor } from "../_visao/interruptor";
import { definirComissaoServos } from "./actions";

/** O coordenador autoriza servos ministeriais como secretário ou superintendente de serviço (falta de anciãos). */
export function ComissaoServos({ ligado }: { ligado: boolean }) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  function alternar(valor: boolean) {
    setErro(null);
    iniciar(async () => {
      const r = await definirComissaoServos(valor);
      if (!r.ok) setErro(r.mensagem);
    });
  }

  return (
    <div className="space-y-2 rounded-2xl bg-slate-100 p-4">
      <div className="flex items-start gap-3">
        <label htmlFor="comissao-servos" className="min-w-0 flex-1 cursor-pointer text-sm">
          <span className="block text-base font-bold text-slate-900">
            Permitir servos ministeriais na comissão de serviço
          </span>
          <span className="block text-slate-500">
            Só para congregações com poucos anciãos: um servo ministerial pode ser designado secretário ou
            superintendente de serviço. O coordenador continua sendo ancião. O segundo fator vale para eles como para os
            anciãos.
          </span>
        </label>
        <Interruptor id="comissao-servos" ligado={ligado} aoMudar={alternar} />
      </div>
      {pendente && <p className="text-xs text-slate-500">Salvando…</p>}
      {erro && (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-red-700">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}
