"use client";

import { useActionState, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, Plus, Trash2, Undo2, Wrench } from "lucide-react";
import { CampoData } from "../../../_visao/campo-data";
import { formatarData } from "@/lib/mes";
import { concluirManutencao, criarManutencao, excluirManutencao, type ManutencaoState } from "../actions";

export type Manutencao = {
  id: string;
  origem: "congresso" | "personalizado";
  objeto: string;
  servico: string;
  vencimento: string;
  lembrar_em: string;
  concluido_em: string | null;
};

const inicial: ManutencaoState = { status: "idle" };

export function ListaManutencao({ itens, hoje }: { itens: Manutencao[]; hoje: string }) {
  const [novo, setNovo] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const pendentes = itens.filter((i) => !i.concluido_em);
  const concluidas = itens.filter((i) => i.concluido_em).reverse();

  async function agir(id: string, acao: () => ReturnType<typeof concluirManutencao>) {
    setOcupado(id);
    setErro(null);
    const r = await acao();
    if (!r.ok) setErro(r.mensagem);
    setOcupado(null);
  }

  return (
    <div className="space-y-5">
      <section className="card overflow-hidden">
        <div className="flex items-center gap-3 px-5 pt-5 pb-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-xl font-bold">
              <Wrench className="size-4 text-primaria-700" /> Manutenção do Salão
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Duas manutenções por congresso são criadas sozinhas: uma até 1 mês depois (aviso no dia seguinte) e outra
              6 meses depois (aviso 14 dias antes). Você também cria as suas.
            </p>
          </div>
          {!novo && (
            <button type="button" onClick={() => setNovo(true)} className="btn-primary shrink-0">
              <Plus className="size-4" />
              <span className="hidden sm:inline">Novo lembrete</span>
              <span className="sr-only sm:hidden">Novo lembrete</span>
            </button>
          )}
        </div>

        {novo && (
          <div className="border-t border-slate-200 bg-slate-50/60 px-5 py-4 sm:px-6">
            <Formulario aoFechar={() => setNovo(false)} />
          </div>
        )}

        {erro && (
          <p
            role="alert"
            className="flex items-center gap-2 border-t border-slate-200 px-5 py-3 text-sm text-red-700 sm:px-6"
          >
            <CircleAlert className="size-4 shrink-0" />
            {erro}
          </p>
        )}

        {pendentes.length === 0 ? (
          <p className="border-t border-slate-200 px-5 py-6 text-sm text-slate-500 sm:px-6">
            Nenhuma manutenção pendente. Os lembretes dos congressos aparecem aqui quando o secretário cadastra o
            congresso em Eventos.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 border-t border-slate-200">
            {pendentes.map((i) => (
              <Linha key={i.id} i={i} hoje={hoje} ocupado={ocupado === i.id} agir={agir} />
            ))}
          </ul>
        )}
      </section>

      {concluidas.length > 0 && (
        <section className="card overflow-hidden">
          <h2 className="px-5 pt-5 pb-3 font-semibold sm:px-6">Concluídas</h2>
          <ul className="divide-y divide-slate-200 border-t border-slate-200">
            {concluidas.map((i) => (
              <Linha key={i.id} i={i} hoje={hoje} ocupado={ocupado === i.id} agir={agir} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Linha({
  i,
  hoje,
  ocupado,
  agir,
}: {
  i: Manutencao;
  hoje: string;
  ocupado: boolean;
  agir: (id: string, acao: () => ReturnType<typeof concluirManutencao>) => void;
}) {
  const atrasada = !i.concluido_em && i.vencimento < hoje;
  return (
    <li className="flex items-start gap-3 px-5 py-3.5 sm:px-6">
      <span className="min-w-0 flex-1 text-sm">
        <span className={`block font-medium ${i.concluido_em ? "text-slate-500 line-through" : "text-slate-900"}`}>
          {i.objeto}
        </span>
        <span className="block text-slate-600">{i.servico}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
          <span className={atrasada ? "font-medium text-red-700" : ""}>
            Vence em {formatarData(i.vencimento)}
            {atrasada ? " (atrasada)" : ""}
          </span>
          <span>Lembrete em {formatarData(i.lembrar_em)}</span>
          {i.origem === "congresso" && <span className="rounded-full bg-slate-100 px-2 py-0.5">Congresso</span>}
        </span>
      </span>
      <span className="flex shrink-0 gap-1">
        <button
          type="button"
          disabled={ocupado}
          onClick={() => agir(i.id, () => concluirManutencao(i.id, !i.concluido_em))}
          aria-label={i.concluido_em ? `Reabrir ${i.objeto}` : `Concluir ${i.objeto}`}
          className="rounded-md p-2 text-slate-400 transition hover:bg-slate-100 hover:text-primaria-700"
        >
          {ocupado ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : i.concluido_em ? (
            <Undo2 className="size-4" />
          ) : (
            <CircleCheck className="size-4" />
          )}
        </button>
        {i.origem === "personalizado" && (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => {
              if (window.confirm(`Excluir “${i.objeto}”?`)) agir(i.id, () => excluirManutencao(i.id));
            }}
            aria-label={`Excluir ${i.objeto}`}
            className="rounded-md p-2 text-slate-400 transition hover:bg-slate-100 hover:text-red-600"
          >
            <Trash2 className="size-4" />
          </button>
        )}
      </span>
    </li>
  );
}

function Formulario({ aoFechar }: { aoFechar: () => void }) {
  const [state, formAction, pending] = useActionState(async (anterior: ManutencaoState, dados: FormData) => {
    const r = await criarManutencao(anterior, dados);
    if (r.status === "sucesso") aoFechar();
    return r;
  }, inicial);
  const v = state.status === "erro" ? state.valores : undefined;

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="man-objeto" className="label">
            Objeto / alvo
          </label>
          <input
            id="man-objeto"
            name="objeto"
            required
            maxLength={120}
            placeholder="Ar-condicionado, telhado, extintores…"
            defaultValue={v?.objeto ?? ""}
            className="input"
          />
        </div>
        <div>
          <label htmlFor="man-servico" className="label">
            Serviço
          </label>
          <input
            id="man-servico"
            name="servico"
            required
            maxLength={200}
            placeholder="Limpeza, revisão, troca…"
            defaultValue={v?.servico ?? ""}
            className="input"
          />
        </div>
        <CampoData
          id="man-vencimento"
          name="vencimento"
          rotulo="Vencimento"
          valorInicial={v?.vencimento}
          permitirFuturo
        />
        <CampoData
          id="man-lembrar"
          name="lembrar_em"
          rotulo="Data do lembrete"
          valorInicial={v?.lembrarEm}
          permitirFuturo
        />
      </div>
      {state.status === "erro" && (
        <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {state.mensagem}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending && <LoaderCircle className="size-4 animate-spin" />}
          Salvar
        </button>
        <button type="button" onClick={aoFechar} className="btn-secondary">
          Cancelar
        </button>
      </div>
    </form>
  );
}
