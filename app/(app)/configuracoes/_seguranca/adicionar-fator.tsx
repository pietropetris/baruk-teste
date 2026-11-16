"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Cadastro } from "@/app/2fa/cadastro";

/** Mais uma forma de confirmar o acesso (outra passkey ou, se ainda não houver, o app autenticador). */
export function AdicionarFator({ temApp }: { temApp: boolean }) {
  const [aberto, setAberto] = useState(false);
  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="btn-secondary w-fit">
        <Plus className="size-4" />
        {temApp ? "Adicionar uma passkey" : "Adicionar passkey ou app autenticador"}
      </button>
    );
  }
  return (
    <div className="max-w-sm space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
      <Cadastro destino="/configuracoes" permitirApp={!temApp} />
      <button type="button" onClick={() => setAberto(false)} className="text-sm text-slate-500 hover:underline">
        Cancelar
      </button>
    </div>
  );
}
