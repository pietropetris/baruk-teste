"use client";

import { useActionState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, Save, TriangleAlert } from "lucide-react";
import type { DesignacaoState } from "./actions";

export type OpcaoPessoa = { id: string; nome: string; detalhe?: string };

const inicial: DesignacaoState = { status: "idle" };

/**
 * Escolha de quem exerce uma função (secretário, SS, superintendente de um
 * grupo). Se o banco pedir confirmação para acumular funções, mostra a
 * pergunta e reenvia com "acumular".
 */
export function Designacao({
  id,
  rotulo,
  acao,
  ocultos,
  atualId,
  opcoes,
  nenhum,
}: {
  id: string;
  rotulo: string;
  acao: (prev: DesignacaoState, formData: FormData) => Promise<DesignacaoState>;
  /** Campos fixos enviados junto (ex.: a função ou o grupo). */
  ocultos: Record<string, string>;
  atualId: string | null;
  opcoes: OpcaoPessoa[];
  /** Texto da opção vazia; sem ele, é obrigatório escolher alguém. */
  nenhum?: string;
}) {
  const [state, formAction, pending] = useActionState(acao, inicial);
  // O React limpa o formulário após cada envio: a chave recria o campo com a
  // escolha que precisa continuar (erro ou confirmação) ou com o valor salvo.
  const manter = state.status === "erro" || state.status === "confirmar";
  const valor = manter ? (state.valor ?? "") : (atualId ?? "");

  return (
    <form action={formAction} className="space-y-2">
      {Object.entries(ocultos).map(([nome, v]) => (
        <input key={nome} type="hidden" name={nome} value={v} />
      ))}
      <label htmlFor={id} className="label text-xs font-semibold">
        {rotulo}
      </label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <select
          key={`${state.status}-${valor}`}
          id={id}
          name="pessoa_id"
          defaultValue={valor}
          required={!nenhum}
          className="input h-12 rounded-xl px-4 text-base"
        >
          {nenhum ? <option value="">{nenhum}</option> : !atualId && <option value="">Escolha…</option>}
          {opcoes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.detalhe ? `${o.nome} (${o.detalhe})` : o.nome}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-primaria-700 bg-white px-5 text-base font-bold text-primaria-900 transition hover:bg-primaria-50 disabled:opacity-60"
        >
          {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          Salvar
        </button>
      </div>

      {state.status === "confirmar" && (
        <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
          <p className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {state.mensagem}
          </p>
          <button type="submit" name="acumular" value="1" disabled={pending} className="btn-primary">
            Confirmar e acumular
          </button>
        </div>
      )}
      {(state.status === "erro" || state.status === "sucesso") && (
        <p
          role={state.status === "erro" ? "alert" : "status"}
          className={`flex items-center gap-1.5 text-sm ${state.status === "erro" ? "text-red-700" : "text-emerald-700"}`}
        >
          {state.status === "erro" ? (
            <CircleAlert className="size-4 shrink-0" />
          ) : (
            <CircleCheck className="size-4 shrink-0" />
          )}
          {state.mensagem}
        </p>
      )}
    </form>
  );
}
