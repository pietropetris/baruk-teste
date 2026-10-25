"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CircleAlert, LoaderCircle, Save, ShieldCheck } from "lucide-react";
import {
  ROTULO_ESPERANCA,
  ROTULO_FUNCAO,
  ROTULO_SERVICO,
  ROTULO_SEXO,
  servicoIntegral,
  type DadosS21,
  type Designacao,
  type Esperanca,
  type Grupo,
  type Pessoa,
  type ServicoIntegral,
  type Sexo,
} from "@/lib/types";
import { CampoData } from "../../_visao/campo-data";
import { salvarPessoa, type PessoaState } from "./actions";

const initialState: PessoaState = {};

const DESIGNACOES: { valor: Designacao; rotulo: string }[] = [
  { valor: "publicador", rotulo: "Publicador" },
  { valor: "servo_ministerial", rotulo: "Servo ministerial" },
  { valor: "anciao", rotulo: "Ancião" },
];

const INTEGRAIS: ServicoIntegral[] = ["pioneiro_regular", "pioneiro_especial", "missionario_campo"];

export type PessoaEditavel = Pick<
  Pessoa,
  | "id"
  | "nome"
  | "designacao"
  | "grupo_id"
  | "pioneiro_regular"
  | "pioneiro_especial"
  | "missionario_campo"
  | "funcoes"
  | "ativo"
> &
  DadosS21;

export function PessoaForm({
  pessoa,
  grupos,
}: {
  /** Sem pessoa: cadastro novo. */
  pessoa?: PessoaEditavel;
  grupos: Pick<Grupo, "id" | "nome">[];
}) {
  const [state, formAction, pending] = useActionState(salvarPessoa, initialState);
  // Após um erro, o formulário volta com o que foi enviado (não com o cadastro salvo).
  const v = state.valores;
  // Remonta os campos quando volta um erro, para aplicarem os valores enviados.
  const chave = v ? JSON.stringify(v) : "inicial";

  return (
    <form action={formAction} className="space-y-6" key={chave}>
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

        <CampoData
          id="data_nascimento"
          name="data_nascimento"
          rotulo="Data de nascimento"
          valorInicial={v ? v.data_nascimento : pessoa?.data_nascimento}
          opcional
        />
        <CampoData
          id="data_batismo"
          name="data_batismo"
          rotulo="Data de batismo"
          valorInicial={v ? v.data_batismo : pessoa?.data_batismo}
          opcional
        />

        <Escolha<Sexo>
          nome="sexo"
          rotulo="Sexo"
          opcoes={["masculino", "feminino"]}
          rotulos={ROTULO_SEXO}
          valor={v ? v.sexo : pessoa?.sexo}
          obrigatorio
        />
        <Escolha<Esperanca>
          nome="esperanca"
          rotulo="Esperança"
          opcoes={["outras_ovelhas", "ungido"]}
          rotulos={ROTULO_ESPERANCA}
          valor={v ? v.esperanca : (pessoa?.esperanca ?? "outras_ovelhas")}
        />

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

        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="servico_integral" className="label">
            Serviço de tempo integral
          </label>
          <select
            id="servico_integral"
            name="servico_integral"
            defaultValue={v ? v.servico_integral : ((pessoa && servicoIntegral(pessoa)) ?? "")}
            className="input"
          >
            <option value="">Nenhum</option>
            {INTEGRAIS.map((t) => (
              <option key={t} value={t}>
                {ROTULO_SERVICO[t]}
              </option>
            ))}
          </select>
          <p className="text-xs text-slate-500">
            Relatam horas todos os meses. Pioneiro auxiliar é marcado no relatório de cada mês.
          </p>
        </div>
      </div>

      {pessoa && pessoa.funcoes.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-violet-100 bg-violet-50/60 px-3 py-2.5 text-sm text-violet-800">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          {pessoa.funcoes.map((f) => ROTULO_FUNCAO[f]).join(" · ")} da congregação. Funções
          designadas pelo coordenador, na Administração.
        </p>
      )}

      {pessoa && (
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm transition select-none hover:bg-slate-50 has-checked:border-primaria-300 has-checked:bg-primaria-50/60">
          <input
            type="checkbox"
            name="ativo"
            defaultChecked={v?.ativo ?? pessoa.ativo}
            className="mt-0.5 size-4 accent-primaria-600"
          />
          <span>
            <span className="font-medium text-slate-900">Ativo na congregação</span>
            <span className="block text-xs text-slate-500">
              Desmarque se a pessoa se mudou. O cadastro fica desativado e o histórico é preservado.
            </span>
          </span>
        </label>
      )}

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

/** Duas opções lado a lado (ex.: Homem / Mulher). */
function Escolha<T extends string>({
  nome,
  rotulo,
  opcoes,
  rotulos,
  valor,
  obrigatorio,
}: {
  nome: string;
  rotulo: string;
  opcoes: T[];
  rotulos: Record<T, string>;
  valor?: T | "" | null;
  obrigatorio?: boolean;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="label">{rotulo}</legend>
      <div className="grid grid-cols-2 gap-2">
        {opcoes.map((o) => (
          <label
            key={o}
            className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 transition select-none hover:bg-slate-50 has-focus-visible:ring-2 has-focus-visible:ring-primaria-500/30 has-checked:border-primaria-400 has-checked:bg-primaria-50 has-checked:text-primaria-800"
          >
            <input
              type="radio"
              name={nome}
              value={o}
              defaultChecked={valor === o}
              required={obrigatorio}
              className="sr-only"
            />
            {rotulos[o]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
