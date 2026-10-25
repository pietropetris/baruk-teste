"use client";

import { useActionState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, Send } from "lucide-react";
import { solicitarExclusao, type ExclusaoState } from "./actions";

const inicial: ExclusaoState = { status: "idle" };

const OPCOES = [
  {
    valor: "todos",
    rotulo: "Todos os meus dados",
    descricao: "Cadastro, relatórios, contatos e acesso ao app.",
  },
  {
    valor: "acesso",
    rotulo: "Só o meu acesso ao app",
    descricao: "O login e o e-mail. Os registros da congregação continuam.",
  },
];

/** Formulário do pedido de exclusão (vai para o administrador da instalação). */
export function FormularioExclusao() {
  const [state, formAction, pending] = useActionState(solicitarExclusao, inicial);
  const v = state.status === "erro" ? state.valores : undefined;

  if (state.status === "sucesso") {
    return (
      <p role="status" className="flex items-start gap-2 text-sm text-emerald-700">
        <CircleCheck className="mt-0.5 size-4 shrink-0" />
        {state.mensagem}
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-5">
      <fieldset className="space-y-2">
        <legend className="label mb-2">O que deve ser excluído?</legend>
        {OPCOES.map((o) => (
          <label
            key={`${o.valor}-${state.mensagem ?? ""}`}
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm transition select-none hover:bg-slate-50 has-checked:border-primaria-300 has-checked:bg-primaria-50/60"
          >
            <input
              type="radio"
              name="abrangencia"
              value={o.valor}
              required
              defaultChecked={v?.abrangencia === o.valor}
              className="mt-0.5 accent-primaria-600"
            />
            <span>
              <span className="block font-medium text-slate-900">{o.rotulo}</span>
              <span className="block text-slate-500">{o.descricao}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor="mensagem-exclusao" className="label">
          Mensagem <span className="font-normal text-slate-400">(opcional)</span>
        </label>
        <textarea
          key={`mensagem-${state.mensagem ?? ""}`}
          id="mensagem-exclusao"
          name="mensagem"
          rows={3}
          maxLength={1000}
          defaultValue={v?.mensagem}
          placeholder="Algo que o administrador deva saber?"
          className="input"
        />
      </div>

      <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-600 select-none">
        <input type="checkbox" name="ciente" value="1" required className="mt-0.5 accent-primaria-600" />
        Entendo que o pedido é analisado pela congregação e que dados que ela precise manter nos registros
        congregacionais podem ser mantidos.
      </label>

      {state.status === "erro" && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {state.mensagem}
        </p>
      )}

      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
        Enviar pedido
      </button>
    </form>
  );
}
