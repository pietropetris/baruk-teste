"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, ShieldCheck } from "lucide-react";
import { Interruptor } from "../_visao/interruptor";
import { TituloCartao } from "./titulo";
import { definirExigir2FA, redefinir2FA } from "./actions";

export type AncioSeguranca = {
  id: string;
  nome: string;
  cadastrado: boolean;
  voce: boolean;
};

/** Exigência do segundo fator e a situação de cada ancião com acesso. */
export function SegurancaForm({ exigido, anciaos }: { exigido: boolean; anciaos: AncioSeguranca[] }) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const [redefinindo, setRedefinindo] = useState<string | null>(null);
  const faltam = anciaos.filter((a) => !a.cadastrado);

  function alternar(valor: boolean) {
    setErro(null);
    if (valor && faltam.length > 0) {
      const nomes = faltam.map((a) => a.nome).join(", ");
      if (
        !confirm(
          `Ainda não cadastraram o app: ${nomes}.\n\nEles só poderão usar o Baruk depois de cadastrar. Exigir agora?`,
        )
      )
        return;
    }
    iniciar(async () => {
      const r = await definirExigir2FA(valor);
      if (!r.ok) setErro(r.mensagem);
    });
  }

  function redefinir(a: AncioSeguranca) {
    if (!confirm(`Remover o app autenticador de ${a.nome}? Ele cadastrará outro no próximo acesso.`)) return;
    setErro(null);
    setRedefinindo(a.id);
    iniciar(async () => {
      const r = await redefinir2FA(a.id);
      if (!r.ok) setErro(r.mensagem);
      setRedefinindo(null);
    });
  }

  return (
    <section className="card space-y-4 rounded-3xl p-5 sm:p-6">
      <div>
        <TituloCartao icone={ShieldCheck}>Verificação em duas etapas dos anciãos</TituloCartao>
        <p className="mt-3 text-sm text-slate-500">
          Os dados da congregação ficam protegidos por senha e, com a exigência ligada, também por um código de app
          autenticador (Google Authenticator, Microsoft Authenticator, Authy, 1Password, Bitwarden…). Sem o código, o
          ancião vê o app como um publicador comum.
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-2xl bg-slate-100 p-4">
        <label htmlFor="exigir-2fa" className="min-w-0 flex-1 cursor-pointer text-sm">
          <span className="block text-base font-bold text-slate-900">Exigir o segundo fator dos anciãos</span>
          <span className="block text-slate-500">
            Ligue depois que os anciãos cadastrarem o app (veja abaixo). Você precisa já ter confirmado o seu código
            nesta sessão.
          </span>
        </label>
        <Interruptor id="exigir-2fa" ligado={exigido} aoMudar={alternar} />
      </div>
      {pendente && !redefinindo && <LoaderCircle className="size-4 animate-spin text-slate-400" />}
      {erro && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          {erro}
        </p>
      )}

      {anciaos.length === 0 ? (
        <p className="text-sm text-slate-500">Nenhum ancião com acesso ao app ainda.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200">
          {anciaos.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-3.5 text-base">
              <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
                {a.nome}
                {a.voce && <span className="ml-1.5 text-xs font-normal text-slate-500">(você)</span>}
              </span>
              {a.cadastrado ? (
                <span className="flex items-center gap-1 text-xs font-medium text-primaria-700">
                  <CircleCheck className="size-3.5" /> App cadastrado
                </span>
              ) : (
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  Falta cadastrar
                </span>
              )}
              {a.cadastrado && !a.voce && (
                <button
                  type="button"
                  onClick={() => redefinir(a)}
                  disabled={pendente}
                  className="shrink-0 text-xs font-medium text-slate-500 hover:text-red-600 hover:underline"
                >
                  {redefinindo === a.id ? "Redefinindo…" : "Redefinir"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
