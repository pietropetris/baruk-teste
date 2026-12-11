"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { CircleAlert, LoaderCircle, Save, ShieldCheck, UserPlus } from "lucide-react";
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

const CAMPO = "input h-12 rounded-xl px-4 text-base";

/** Seção do formulário: cartão no cadastro novo; bloco simples na edição (a página já tem o cartão). */
function Secao({ titulo, cartao, children }: { titulo: string; cartao: boolean; children: React.ReactNode }) {
  return (
    <section className={cartao ? "card p-5 sm:p-6" : ""}>
      <h2 className="text-xl font-bold text-slate-900">{titulo}</h2>
      <div className="mt-4 grid gap-5 sm:grid-cols-2">{children}</div>
    </section>
  );
}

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
  const novo = !pessoa;
  const [designacao, setDesignacao] = useState<Designacao>(v?.designacao ?? pessoa?.designacao ?? "publicador");
  const [grupoId, setGrupoId] = useState<string>(
    String(v ? (v.grupo_id ?? "") : (pessoa?.grupo_id ?? (grupos.length === 1 ? grupos[0].id : ""))),
  );
  const rotuloDesignacao = DESIGNACOES.find((d) => d.valor === designacao)?.rotulo;
  const nomeGrupo = grupos.find((g) => String(g.id) === grupoId)?.nome;

  return (
    <form
      action={formAction}
      className={novo ? "grid items-start gap-6 pb-28 lg:grid-cols-[minmax(0,1fr)_20rem] lg:pb-0" : "space-y-6"}
      key={chave}
    >
      {pessoa && <input type="hidden" name="id" value={pessoa.id} />}

      <div className="space-y-6">
        <Secao titulo="Dados pessoais" cartao={novo}>
          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="nome" className="label font-semibold">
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
              className={CAMPO}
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
        </Secao>

        <Secao titulo="Perfil" cartao={novo}>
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
        </Secao>

        <Secao titulo="Na congregação" cartao={novo}>
          <div className="space-y-1.5">
            <label htmlFor="designacao" className="label font-semibold">
              Designação
            </label>
            <select
              id="designacao"
              name="designacao"
              defaultValue={v?.designacao ?? pessoa?.designacao ?? "publicador"}
              onChange={(e) => setDesignacao(e.target.value as Designacao)}
              className={CAMPO}
            >
              {DESIGNACOES.map((d) => (
                <option key={d.valor} value={d.valor}>
                  {d.rotulo}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="grupo_id" className="label font-semibold">
              Grupo de campo
            </label>
            <select
              id="grupo_id"
              name="grupo_id"
              defaultValue={v ? (v.grupo_id ?? "") : (pessoa?.grupo_id ?? (grupos.length === 1 ? grupos[0].id : ""))}
              onChange={(e) => setGrupoId(e.target.value)}
              className={CAMPO}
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
            <label htmlFor="servico_integral" className="label font-semibold">
              Serviço de tempo integral
            </label>
            <select
              id="servico_integral"
              name="servico_integral"
              defaultValue={v ? v.servico_integral : ((pessoa && servicoIntegral(pessoa)) ?? "")}
              className={CAMPO}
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
        </Secao>
      </div>

      {pessoa && pessoa.funcoes.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-violet-100 bg-violet-50/60 px-3 py-2.5 text-sm text-violet-800">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          {pessoa.funcoes.map((f) => ROTULO_FUNCAO[f]).join(" · ")} da congregação. Funções designadas pelo coordenador,
          na Administração.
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

      {novo ? (
        <>
          {/* Desktop: painel escuro ao lado. */}
          <aside className="sticky top-6 hidden space-y-5 rounded-3xl bg-primaria-600 p-6 text-white lg:block">
            <span className="flex size-14 items-center justify-center rounded-full bg-white/15">
              <UserPlus className="size-6" />
            </span>
            <div>
              <p className="text-2xl font-bold">Nova pessoa</p>
              <p className="mt-1 text-sm text-white/80">{[rotuloDesignacao, nomeGrupo].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="space-y-3">
              <button
                type="submit"
                disabled={pending}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-white text-base font-bold text-primaria-900 transition hover:bg-primaria-50 disabled:opacity-60"
              >
                {pending ? <LoaderCircle className="size-5 animate-spin" /> : <Save className="size-5" />}
                {pending ? "Salvando…" : "Cadastrar"}
              </button>
              <Link
                href="/secretario/pessoas"
                className="flex h-12 w-full items-center justify-center rounded-xl border-2 border-white/40 text-base font-bold text-white transition hover:bg-white/10"
              >
                Cancelar
              </Link>
            </div>
          </aside>

          {/* Celular e tablet: barra fixa embaixo. */}
          <div className="fixed right-0 bottom-0 left-0 z-50 flex gap-3 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
            <button
              type="submit"
              disabled={pending}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primaria-600 text-base font-bold text-white transition hover:bg-primaria-500 disabled:opacity-60"
            >
              {pending ? <LoaderCircle className="size-5 animate-spin" /> : <Save className="size-5" />}
              {pending ? "Salvando…" : "Cadastrar"}
            </button>
            <Link
              href="/secretario/pessoas"
              className="flex h-12 flex-1 items-center justify-center rounded-xl border-2 border-primaria-700 bg-white text-base font-bold text-primaria-900 transition hover:bg-primaria-50"
            >
              Cancelar
            </Link>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={pending} className="btn-primary">
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
            {pending ? "Salvando…" : "Salvar alterações"}
          </button>
          <Link href="/secretario/pessoas" className="btn-secondary">
            Cancelar
          </Link>
        </div>
      )}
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
      <legend className="label font-semibold">{rotulo}</legend>
      <div className="grid grid-cols-2 gap-3">
        {opcoes.map((o) => (
          <label
            key={o}
            className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-3 text-base font-semibold text-slate-800 transition select-none hover:bg-slate-50 has-focus-visible:ring-2 has-focus-visible:ring-primaria-500/30 has-checked:border-primaria-700 has-checked:bg-primaria-100 has-checked:text-primaria-900"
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
