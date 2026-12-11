"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { usarRecuperacao, verificarCodigo, type EstadoCodigo } from "./actions";
import { EntrarComPasskey } from "./passkey";

const inicial: EstadoCodigo = {};

/**
 * Confirma o acesso: passkey (se houver) e/ou código do app autenticador (se houver);
 * "perdi o celular" usa um código de recuperação.
 */
export function FormCodigo({ fatorPasskey, temApp }: { fatorPasskey: string | null; temApp: boolean }) {
  const roteador = useRouter();
  const [recuperando, setRecuperando] = useState(false);
  const [estado, acao, pendente] = useActionState(recuperando ? usarRecuperacao : verificarCodigo, inicial);
  const mostrarCodigo = recuperando || temApp;

  return (
    <div className="space-y-4">
      {!recuperando && fatorPasskey && (
        <EntrarComPasskey
          fatorId={fatorPasskey}
          aoEntrar={() => {
            roteador.replace("/");
            roteador.refresh();
          }}
        />
      )}
      {!recuperando && fatorPasskey && temApp && (
        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          ou
          <span className="h-px flex-1 bg-slate-200" />
        </div>
      )}

      {mostrarCodigo && (
        <form action={acao} className="space-y-4" key={recuperando ? "recuperacao" : "codigo"}>
          <p className="text-sm text-slate-600">
            {recuperando
              ? "Digite um dos seus códigos de recuperação. Ele vale uma vez e remove o app e as passkeys antigos; em seguida você cadastra outro."
              : "Abra o app autenticador e digite o código de 6 números do Baruk."}
          </p>
          <div className="space-y-1.5">
            <label htmlFor="codigo" className="label">
              {recuperando ? "Código de recuperação" : "Código de 6 números"}
            </label>
            <input
              id="codigo"
              name="codigo"
              inputMode={recuperando ? "text" : "numeric"}
              autoComplete={recuperando ? "off" : "one-time-code"}
              autoFocus={!fatorPasskey}
              maxLength={recuperando ? 20 : 7}
              className={`input text-center text-lg tracking-widest ${recuperando ? "uppercase" : ""}`}
              placeholder={recuperando ? "ABCD-EFGH-JKLM" : "000000"}
              required
            />
          </div>
          {estado.erro && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              {estado.erro}
            </p>
          )}
          <button
            type="submit"
            disabled={pendente}
            className={`${fatorPasskey && !recuperando ? "btn-secondary" : "btn-primary"} w-full`}
          >
            {pendente && <LoaderCircle className="size-4 animate-spin" />}
            {recuperando ? "Usar código de recuperação" : "Entrar com o código"}
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={() => setRecuperando((r) => !r)}
        className="block w-full text-center text-sm font-medium text-primaria-700 hover:underline"
      >
        {recuperando ? "Voltar" : "Perdi o celular ou o app"}
      </button>
    </div>
  );
}
