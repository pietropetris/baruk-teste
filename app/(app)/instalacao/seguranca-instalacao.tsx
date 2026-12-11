"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, ShieldCheck } from "lucide-react";
import { desligarExigir2FA, redefinir2FACoordenador } from "./actions";

/** Saída de emergência do 2FA (migração 045): desligar a exigência e redefinir o coordenador. */
export function SegurancaInstalacao({
  congregacao,
  exigido,
  temCoordenador,
}: {
  congregacao: number;
  exigido: boolean;
  temCoordenador: boolean;
}) {
  const [mensagem, setMensagem] = useState<{
    ok: boolean;
    texto: string;
  } | null>(null);
  const [pendente, iniciar] = useTransition();

  function desligar() {
    if (!confirm("Desligar a exigência do segundo fator nesta congregação? O coordenador pode ligar de novo.")) return;
    setMensagem(null);
    iniciar(async () => {
      const r = await desligarExigir2FA(congregacao);
      setMensagem(r.ok ? { ok: true, texto: "Exigência desligada." } : { ok: false, texto: r.mensagem });
    });
  }

  function redefinir() {
    if (!confirm("Remover o app autenticador do coordenador? Ele cadastrará outro no próximo acesso.")) return;
    setMensagem(null);
    iniciar(async () => {
      const r = await redefinir2FACoordenador(congregacao);
      setMensagem(r.ok ? { ok: true, texto: "2FA do coordenador redefinido." } : { ok: false, texto: r.mensagem });
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-3 text-sm">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-primaria-800">
            <ShieldCheck className="size-5" />
          </span>
          <div>
            <p className="text-xs text-slate-500">Segundo fator dos anciãos</p>
            <p className="font-medium text-slate-900">{exigido ? "Exigido" : "Não exigido"}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {exigido && (
            <button type="button" onClick={desligar} disabled={pendente} className="btn-secondary px-3 py-1.5 text-xs">
              Desligar a exigência
            </button>
          )}
          {temCoordenador && (
            <button type="button" onClick={redefinir} disabled={pendente} className="btn-secondary px-3 py-1.5 text-xs">
              Redefinir o 2FA do coordenador
            </button>
          )}
        </div>
      </div>
      {mensagem && (
        <p
          role="status"
          className={`flex items-start gap-1.5 text-xs ${mensagem.ok ? "text-primaria-700" : "text-red-700"}`}
        >
          {mensagem.ok ? (
            <CircleCheck className="mt-0.5 size-3.5 shrink-0" />
          ) : (
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
          )}
          {mensagem.texto}
        </p>
      )}
      <p className="text-xs text-slate-500">
        Use só se o coordenador perdeu o celular e os códigos de recuperação. Se ele já cadastrou um app ou passkey,
        redefinir é o que o libera. O administrador não vê dados da congregação.
      </p>
    </div>
  );
}
