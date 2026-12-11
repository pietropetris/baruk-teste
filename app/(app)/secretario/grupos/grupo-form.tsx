"use client";

import { useActionState, useRef, useState } from "react";
import { CircleAlert, LoaderCircle, Pencil, Plus, Save, Trash2, UserRound, Users, Network } from "lucide-react";
import { MenuAcoes } from "../../_visao/menu-acoes";
import { excluirGrupo, salvarGrupo, type GrupoState } from "./actions";

const initialState: GrupoState = { status: "idle" };

export type OpcaoSuperintendente = {
  id: string;
  nome: string;
  designacao: string;
};

type GrupoEditavel = {
  id: number;
  nome: string;
  superintendente_id: string | null;
};

/**
 * Card de um grupo: só exibição por padrão. Editar e Excluir ficam no menu ⋮
 * para evitar alterações acidentais.
 */
export function GrupoCard({
  grupo,
  nomeExibido,
  superintendente,
  ativos,
  membros,
  opcoes,
}: {
  grupo: GrupoEditavel;
  /** Nome como aparece nos relatórios (ex.: "Grupo Rio do Campo" quando é o único). */
  nomeExibido: string;
  superintendente: string | null;
  ativos: number;
  /** Total de pessoas no grupo, inclusive inativas (bloqueia a exclusão). */
  membros: number;
  opcoes: OpcaoSuperintendente[];
}) {
  const [editando, setEditando] = useState(false);
  const [exclusao, excluirAction, excluindo] = useActionState(excluirGrupo, initialState);
  const formExclusao = useRef<HTMLFormElement>(null);

  function excluir() {
    if (membros > 0) return;
    if (confirm(`Excluir o grupo "${nomeExibido}"?`)) formExclusao.current?.requestSubmit();
  }

  return (
    <section className="card rounded-3xl p-5">
      <div className="flex items-start justify-between gap-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-primaria-800">
          <Network className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold">{nomeExibido}</h2>
          {!editando && (
            <dl className="mt-2 space-y-1.5 text-sm text-slate-600">
              <div className="flex items-center gap-2">
                <dt className="sr-only">Superintendente</dt>
                <UserRound className="size-4 shrink-0 text-slate-400" />
                <dd>{superintendente ?? <span className="text-slate-400">Sem superintendente</span>}</dd>
              </div>
              <div className="flex items-center gap-2">
                <dt className="sr-only">Publicadores</dt>
                <Users className="size-4 shrink-0 text-slate-400" />
                <dd>
                  {ativos} {ativos === 1 ? "publicador ativo" : "publicadores ativos"}
                </dd>
              </div>
            </dl>
          )}
        </div>

        {!editando && (
          <MenuAcoes
            rotulo={`Ações do ${nomeExibido}`}
            itens={[
              {
                rotulo: "Editar",
                icone: Pencil,
                onSelect: () => setEditando(true),
              },
              {
                rotulo: "Excluir",
                icone: Trash2,
                perigo: true,
                desativado: membros > 0 || excluindo,
                dica: membros > 0 ? "Mova os publicadores antes de excluir" : undefined,
                onSelect: excluir,
              },
            ]}
          />
        )}
      </div>

      <form ref={formExclusao} action={excluirAction} className="hidden">
        <input type="hidden" name="id" value={grupo.id} />
      </form>
      {exclusao.status === "erro" && <Erro mensagem={exclusao.mensagem} />}

      {editando && (
        <div className="mt-4">
          <CamposGrupo grupo={grupo} opcoes={opcoes} onConcluir={() => setEditando(false)} />
        </div>
      )}
    </section>
  );
}

/** Botão "Criar grupo" que expande o formulário de criação. */
export function NovoGrupo({ opcoes }: { opcoes: OpcaoSuperintendente[] }) {
  const [aberto, setAberto] = useState(false);

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-slate-300 text-base font-bold text-slate-800 transition hover:bg-slate-50"
      >
        <Plus className="size-5" />
        Criar grupo
      </button>
    );
  }

  return (
    <section className="card rounded-3xl p-5">
      <h2 className="mb-4 text-xl font-bold">Novo grupo</h2>
      <CamposGrupo opcoes={opcoes} onConcluir={() => setAberto(false)} />
    </section>
  );
}

/** Formulário de nome e superintendente (criação sem `grupo`, edição com). */
function CamposGrupo({
  grupo,
  opcoes,
  onConcluir,
}: {
  grupo?: GrupoEditavel;
  opcoes: OpcaoSuperintendente[];
  /** Chamado ao salvar com sucesso ou cancelar. */
  onConcluir: () => void;
}) {
  const [state, formAction, pending] = useActionState(async (prev: GrupoState, formData: FormData) => {
    const resultado = await salvarGrupo(prev, formData);
    if (resultado.status === "sucesso") onConcluir();
    return resultado;
  }, initialState);
  const sufixo = grupo ? `-${grupo.id}` : "-novo";

  return (
    <form action={formAction} className="space-y-4">
      {grupo && <input type="hidden" name="id" value={grupo.id} />}
      <div className="grid gap-4">
        <div className="space-y-1.5">
          <label htmlFor={`nome${sufixo}`} className="label">
            Nome do grupo
          </label>
          <input
            id={`nome${sufixo}`}
            name="nome"
            required
            maxLength={60}
            defaultValue={grupo?.nome}
            placeholder="Ex.: Grupo Centro"
            autoFocus
            className="input h-12 rounded-xl px-4 text-base"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`superintendente${sufixo}`} className="label">
            Superintendente
          </label>
          <select
            id={`superintendente${sufixo}`}
            name="superintendente_id"
            defaultValue={grupo?.superintendente_id ?? ""}
            className="input h-12 rounded-xl px-4 text-base"
          >
            <option value="">Nenhum</option>
            {opcoes.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome} ({o.designacao})
              </option>
            ))}
          </select>
        </div>
      </div>

      {state.status === "erro" && <Erro mensagem={state.mensagem} />}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primaria-600 text-base font-bold text-white transition hover:bg-primaria-500 disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : grupo ? (
            <Save className="size-4" />
          ) : (
            <Plus className="size-4" />
          )}
          {grupo ? "Salvar" : "Criar grupo"}
        </button>
        <button
          type="button"
          onClick={onConcluir}
          disabled={pending}
          className="flex h-12 flex-1 items-center justify-center rounded-xl border-2 border-primaria-700 bg-white text-base font-bold text-primaria-900 transition hover:bg-primaria-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

function Erro({ mensagem }: { mensagem?: string }) {
  return (
    <p role="alert" className="mt-3 flex items-center gap-1.5 text-sm text-red-700">
      <CircleAlert className="size-4 shrink-0" />
      {mensagem}
    </p>
  );
}
