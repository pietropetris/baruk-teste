"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CircleAlert, LoaderCircle, Save, ShieldCheck } from "lucide-react";
import { ROTULO_FUNCAO, type Designacao, type Grupo, type Pessoa } from "@/lib/types";
import { salvarPessoa, type PessoaState } from "./actions";

const initialState: PessoaState = {};

const DESIGNACOES: { valor: Designacao; rotulo: string }[] = [
  { valor: "publicador", rotulo: "Publicador" },
  { valor: "servo_ministerial", rotulo: "Servo ministerial" },
  { valor: "anciao", rotulo: "Ancião" },
];

export function PessoaForm({
  pessoa,
  grupos,
}: {
  /** Sem pessoa: cadastro novo. */
  pessoa?: Pick<
    Pessoa,
    "id" | "nome" | "designacao" | "grupo_id" | "pioneiro_regular" | "funcoes" | "ativo"
  >;
  grupos: Pick<Grupo, "id" | "nome">[];
}) {
  const [state, formAction, pending] = useActionState(salvarPessoa, initialState);
  // Após um erro, o formulário volta com o que foi enviado (não com o cadastro salvo).
  const v = state.valores;

  return (
    <form action={formAction} className="space-y-6">
      {pessoa && <input type="hidden" name="id" value={pessoa.id} />}

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="nome" className="label">
            Nome completo
          </label>
          <input
            id="nome"
            name="nome"
            required
            minLength={2}
            maxLength={120}
            defaultValue={v?.nome ?? pessoa?.nome}
            autoComplete="off"
            className="input"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="designacao" className="label">
            Designação
          </label>
          <select
            id="designacao"
            name="designacao"
            defaultValue={v?.designacao ?? pessoa?.designacao ?? "publicador"}
            className="input"
          >
            {DESIGNACOES.map((d) => (
              <option key={d.valor} value={d.valor}>
                {d.rotulo}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="grupo_id" className="label">
            Grupo de campo
          </label>
          <select
            id="grupo_id"
            name="grupo_id"
            defaultValue={
              v ? (v.grupo_id ?? "") : (pessoa?.grupo_id ?? (grupos.length === 1 ? grupos[0].id : ""))
            }
            className="input"
          >
            <option value="">Sem grupo</option>
            {grupos.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nome}
              </option>
            ))}
          </select>
        </div>
      </div>

      {pessoa && pessoa.funcoes.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-violet-100 bg-violet-50/60 px-3 py-2.5 text-sm text-violet-800">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          {pessoa.funcoes.map((f) => ROTULO_FUNCAO[f]).join(" · ")} da congregação. Funções
          definidas pelo administrador.
        </p>
      )}

      <fieldset className="space-y-3">
        <legend className="label mb-2">Condições</legend>
        <Opcao
          nome="pioneiro_regular"
          rotulo="Pioneiro regular"
          ajuda="Relata horas todos os meses. Pioneiro auxiliar é marcado no relatório de cada mês."
          marcado={v?.pioneiro_regular ?? pessoa?.pioneiro_regular}
        />
        {pessoa && (
          <Opcao
            nome="ativo"
            rotulo="Ativo na congregação"
            ajuda="Desmarque se a pessoa se mudou ou deixou de relatar. O histórico é preservado."
            marcado={v?.ativo ?? pessoa.ativo}
          />
        )}
      </fieldset>

      {state.erro && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          {state.erro}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          {pending ? "Salvando…" : pessoa ? "Salvar alterações" : "Cadastrar"}
        </button>
        <Link href="/secretario/pessoas" className="btn-secondary">
          Cancelar
        </Link>
      </div>
    </form>
  );
}

function Opcao({
  nome,
  rotulo,
  ajuda,
  marcado,
}: {
  nome: string;
  rotulo: string;
  ajuda: string;
  marcado?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm transition select-none hover:bg-slate-50 has-checked:border-indigo-300 has-checked:bg-indigo-50/60">
      <input
        type="checkbox"
        name={nome}
        defaultChecked={marcado}
        className="mt-0.5 size-4 accent-indigo-600"
      />
      <span>
        <span className="font-medium text-slate-900">{rotulo}</span>
        <span className="block text-xs text-slate-500">{ajuda}</span>
      </span>
    </label>
  );
}
