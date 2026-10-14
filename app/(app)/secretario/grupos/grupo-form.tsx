"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  CircleAlert,
  EllipsisVertical,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Trash2,
  UserRound,
  Users,
} from "lucide-react";
import { excluirGrupo, salvarGrupo, type GrupoState } from "./actions";

const initialState: GrupoState = { status: "idle" };

export type OpcaoSuperintendente = { id: string; nome: string; designacao: string };

type GrupoEditavel = { id: number; nome: string; superintendente_id: string | null };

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
    <section className="card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{nomeExibido}</h2>
          {!editando && (
            <dl className="mt-2 space-y-1 text-sm text-slate-600">
              <div className="flex items-center gap-2">
                <dt className="sr-only">Superintendente</dt>
                <UserRound className="size-4 shrink-0 text-slate-400" />
                <dd>
                  {superintendente ?? <span className="text-slate-400">Sem superintendente</span>}
                </dd>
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
              { rotulo: "Editar", icone: Pencil, onSelect: () => setEditando(true) },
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
          <CamposGrupo
            grupo={grupo}
            opcoes={opcoes}
            onConcluir={() => setEditando(false)}
          />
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
      <button type="button" onClick={() => setAberto(true)} className="btn-secondary">
        <Plus className="size-4" />
        Criar grupo
      </button>
    );
  }

  return (
    <section className="card p-5 sm:p-6">
      <h2 className="mb-4 font-semibold">Novo grupo</h2>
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
  const [state, formAction, pending] = useActionState(
    async (prev: GrupoState, formData: FormData) => {
      const resultado = await salvarGrupo(prev, formData);
      if (resultado.status === "sucesso") onConcluir();
      return resultado;
    },
    initialState,
  );
  const sufixo = grupo ? `-${grupo.id}` : "-novo";

  return (
    <form action={formAction} className="space-y-4">
      {grupo && <input type="hidden" name="id" value={grupo.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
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
            className="input"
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
            className="input"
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

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : grupo ? (
            <Save className="size-4" />
          ) : (
            <Plus className="size-4" />
          )}
          {grupo ? "Salvar" : "Criar grupo"}
        </button>
        <button type="button" onClick={onConcluir} disabled={pending} className="btn-secondary">
          Cancelar
        </button>
      </div>
    </form>
  );
}

type ItemMenu = {
  rotulo: string;
  icone: typeof Pencil;
  onSelect: () => void;
  perigo?: boolean;
  desativado?: boolean;
  dica?: string;
};

/** Menu de três pontos. Fecha ao escolher, ao clicar fora ou com Esc. */
function MenuAcoes({ rotulo, itens }: { rotulo: string; itens: ItemMenu[] }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    function fora(e: PointerEvent) {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") setAberto(false);
    }
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  return (
    <div ref={raiz} className="relative -mt-1 -mr-2 shrink-0">
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label={rotulo}
        title="Mais ações"
        className="flex size-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
      >
        <EllipsisVertical className="size-5" />
      </button>
      {aberto && (
        <div
          role="menu"
          className="absolute top-full right-0 z-20 mt-1 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
        >
          {itens.map(({ rotulo: r, icone: Icone, onSelect, perigo, desativado, dica }) => (
            <button
              key={r}
              type="button"
              role="menuitem"
              disabled={desativado}
              title={dica}
              onClick={() => {
                setAberto(false);
                onSelect();
              }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${
                perigo
                  ? "text-red-700 hover:bg-red-50 disabled:hover:bg-transparent"
                  : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icone className="size-4" />
              <span>
                {r}
                {desativado && dica && (
                  <span className="block text-xs text-slate-400">{dica}</span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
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
