"use client";

import { useActionState, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, KeyRound, LoaderCircle, Plus, RotateCw, Send, TriangleAlert, UserCog } from "lucide-react";
import { LinkConvite } from "../_visao/link-convite";
import { criarCongregacao, definirCoordenador, reenviarConviteCoordenador, usarMeuLogin, type InstalacaoState } from "./actions";

const inicial: InstalacaoState = { status: "idle" };

/** Botão "Nova congregação" que expande o formulário. */
export function NovaCongregacao() {
  const [aberto, setAberto] = useState(false);
  const [state, formAction, pending] = useActionState(async (prev: InstalacaoState, fd: FormData) => {
    const r = await criarCongregacao(prev, fd);
    if (r.status === "sucesso") setAberto(false);
    return r;
  }, inicial);
  const v = state.status === "erro" ? state.valores : undefined;

  if (!aberto) {
    return (
      <div className="space-y-3">
        <button type="button" onClick={() => setAberto(true)} className="btn-secondary">
          <Plus className="size-4" />
          Nova congregação
        </button>
        {state.status === "sucesso" && <Aviso state={state} />}
      </div>
    );
  }

  return (
    <section className="card p-5 sm:p-6">
      <h2 className="mb-4 text-xl font-bold">Nova congregação</h2>
      <form action={formAction} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <div className="space-y-1.5">
            <label htmlFor="numero-congregacao" className="label">
              Número oficial
            </label>
            <input
              key={`numero-${state.mensagem}`}
              id="numero-congregacao"
              name="numero"
              inputMode="numeric"
              required
              defaultValue={v?.numero}
              className="input"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="nome-congregacao" className="label">
              Nome
            </label>
            <input
              key={`nome-${state.mensagem}`}
              id="nome-congregacao"
              name="nome"
              required
              maxLength={100}
              defaultValue={v?.nome}
              className="input"
            />
          </div>
        </div>
        <Aviso state={state} />
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={pending} className="btn-primary">
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Criar congregação
          </button>
          <button type="button" onClick={() => setAberto(false)} disabled={pending} className="btn-secondary">
            Fechar
          </button>
        </div>
      </form>
    </section>
  );
}

/** "Definir coordenador" de uma congregação: nome e, se preciso, e-mail do convite. */
export function DefinirCoordenador({
  congregacao,
  temCoordenador,
  nomeAtual,
  cabecalho,
}: {
  congregacao: number;
  temCoordenador: boolean;
  /** Já vem no formulário, para só informar o e-mail do convite. */
  nomeAtual?: string;
  /** Quem é o coordenador hoje; o botão de trocar fica ao lado. */
  cabecalho: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [state, formAction, pending] = useActionState(async (prev: InstalacaoState, fd: FormData) => {
    const r = await definirCoordenador(prev, fd);
    if (r.status === "sucesso") setAberto(false);
    return r;
  }, inicial);
  const v = state.valores;

  const linha = (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      {cabecalho}
      {!aberto && (
        <button type="button" onClick={() => setAberto(true)} className="btn-secondary px-3 py-1.5 text-xs">
          <UserCog className="size-3.5" />
          {temCoordenador ? "Trocar" : "Definir"}
        </button>
      )}
    </div>
  );

  if (!aberto) {
    return (
      <div className="space-y-3">
        {linha}
        {state.status === "sucesso" && <Aviso state={state} />}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {linha}
      <form action={formAction} className="space-y-4 rounded-2xl bg-slate-200/60 p-4">
        <input type="hidden" name="congregacao" value={congregacao} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor={`coordenador-nome-${congregacao}`} className="label">
              Nome completo
            </label>
            <input
              key={`nome-${state.status}-${state.mensagem}`}
              id={`coordenador-nome-${congregacao}`}
              name="nome"
              required
              maxLength={120}
              defaultValue={v?.nome ?? nomeAtual}
              className="input"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor={`coordenador-email-${congregacao}`} className="label">
              E-mail para o convite
            </label>
            <input
              key={`email-${state.status}-${state.mensagem}`}
              id={`coordenador-email-${congregacao}`}
              name="email"
              type="email"
              autoComplete="off"
              placeholder="Se ainda não tem acesso"
              defaultValue={v?.email}
              className="input"
            />
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Se já houver um cadastro ativo com esse nome na congregação, ele é usado; senão, é criado um cadastro de
          ancião. O convite só é enviado a quem ainda não tem acesso. O coordenador anterior deixa a função.
        </p>

        {state.status === "confirmar" ? (
          <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
            <p className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              {state.mensagem}
            </p>
            <button type="submit" name="acumular" value="1" disabled={pending} className="btn-primary">
              Confirmar e acumular
            </button>
          </div>
        ) : (
          <Aviso state={state} />
        )}

        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={pending} className="btn-primary">
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
            Salvar
          </button>
          <button type="button" onClick={() => setAberto(false)} disabled={pending} className="btn-secondary">
            Fechar
          </button>
        </div>
      </form>
    </div>
  );
}

/** "Reenviar convite" do coordenador que ainda não entrou. */
export function ReenviarConvite({ congregacao }: { congregacao: number }) {
  const [state, formAction, pending] = useActionState(reenviarConviteCoordenador, inicial);
  return (
    <form action={formAction} className="mt-3 space-y-3">
      <input type="hidden" name="congregacao" value={congregacao} />
      <button type="submit" disabled={pending} className="btn-secondary px-3 py-1.5 text-xs">
        {pending ? <LoaderCircle className="size-3.5 animate-spin" /> : <RotateCw className="size-3.5" />}
        Reenviar convite
      </button>
      <Aviso state={state} />
    </form>
  );
}

/** Para o coordenador sem acesso: o administrador que é ele usa a própria conta. */
export function UsarMeuLogin({ congregacao }: { congregacao: number }) {
  const [state, formAction, pending] = useActionState(usarMeuLogin, inicial);
  return (
    <form action={formAction} className="mt-3 space-y-3">
      <input type="hidden" name="congregacao" value={congregacao} />
      <button type="submit" disabled={pending} className="btn-secondary px-3 py-1.5 text-xs">
        {pending ? <LoaderCircle className="size-3.5 animate-spin" /> : <KeyRound className="size-3.5" />}
        Sou eu: usar minha conta
      </button>
      <p className="text-xs text-slate-500">
        Se o coordenador é outra pessoa, toque em “Trocar” e informe o e-mail para enviar o convite.
      </p>
      <Aviso state={state} />
    </form>
  );
}

function Aviso({ state }: { state: InstalacaoState }) {
  if (state.status !== "erro" && state.status !== "sucesso") return null;
  const erro = state.status === "erro";
  return (
    <div className="space-y-3">
      <p
        role={erro ? "alert" : "status"}
        className={`flex items-start gap-1.5 text-sm ${erro ? "text-red-700" : "text-emerald-700"}`}
      >
        {erro ? <CircleAlert className="mt-0.5 size-4 shrink-0" /> : <CircleCheck className="mt-0.5 size-4 shrink-0" />}
        {state.mensagem}
      </p>
      {!erro && state.link && <LinkConvite link={state.link} />}
    </div>
  );
}
