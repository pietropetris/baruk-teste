"use client";

import { useActionState, useRef } from "react";
import { CircleAlert, CircleCheck, KeyRound, LoaderCircle, Mail, MailCheck, RotateCw, Send, UserX } from "lucide-react";
import type { EstadoAcesso } from "@/lib/types";
import { LinkConvite } from "../../_visao/link-convite";
import { convidarPessoa, reenviarConvitePessoa, removerAcesso, type AcessoState } from "./acesso-actions";

const initialState: AcessoState = { status: "idle" };

export type { EstadoAcesso };

/** Painel "Acesso ao app" na ficha da pessoa. */
export function AcessoApp({
  pessoaId,
  nome,
  estado,
  bloqueioRemocao,
}: {
  pessoaId: string;
  nome: string;
  estado: EstadoAcesso;
  /** Motivo pelo qual o acesso não pode ser removido aqui (ex.: é o secretário). */
  bloqueioRemocao?: string;
}) {
  const [convite, convidarAction, convidando] = useActionState(convidarPessoa, initialState);
  const [remocao, removerAction, removendo] = useActionState(removerAcesso, initialState);
  const formRemocao = useRef<HTMLFormElement>(null);
  const [reenvio, reenviarAction, reenviando] = useActionState(reenviarConvitePessoa, initialState);
  const aviso = reenvio.status !== "idle" ? reenvio : remocao.status !== "idle" ? remocao : convite;

  function remover(pergunta: string) {
    if (confirm(pergunta)) formRemocao.current?.requestSubmit();
  }

  return (
    <div className="space-y-4 p-5 sm:px-6">
      <div className="flex items-start gap-3">
        {estado.tipo === "ativo" ? (
          <KeyRound className="mt-0.5 size-5 shrink-0 text-emerald-600" />
        ) : estado.tipo === "convite-pendente" ? (
          <MailCheck className="mt-0.5 size-5 shrink-0 text-amber-600" />
        ) : (
          <KeyRound className="mt-0.5 size-5 shrink-0 text-slate-400" />
        )}
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium text-slate-900">Acesso ao app</p>
          {estado.tipo === "ativo" && (
            <p className="text-slate-500">
              Entra com <span className="font-medium text-slate-700">{estado.email}</span>
              {estado.ultimoAcesso && <> · último acesso em {estado.ultimoAcesso}</>}
            </p>
          )}
          {estado.tipo === "convite-pendente" && (
            <p className="text-slate-500">
              Convite enviado para <span className="font-medium text-slate-700">{estado.email}</span>
              {estado.convidadoEm && <> em {estado.convidadoEm}</>}. Aguardando o primeiro acesso.
            </p>
          )}
          {estado.tipo === "sem-acesso" && (
            <p className="text-slate-500">
              Sem login. Convide para que {nome.split(" ")[0]} envie o próprio relatório.
            </p>
          )}
        </div>
      </div>

      {estado.tipo === "sem-acesso" && (
        <form action={convidarAction} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <input type="hidden" name="pessoa_id" value={pessoaId} />
          <div className="flex-1 space-y-1.5">
            <label htmlFor={`email-convite-${pessoaId}`} className="label">
              E-mail da pessoa
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <input
                id={`email-convite-${pessoaId}`}
                name="email"
                type="email"
                required
                autoComplete="off"
                placeholder="nome@exemplo.com"
                className="input pl-9"
              />
            </div>
          </div>
          <button type="submit" disabled={convidando} className="btn-primary">
            {convidando ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
            {convidando ? "Enviando…" : "Convidar para o app"}
          </button>
        </form>
      )}

      {estado.tipo === "convite-pendente" && (
        <form action={reenviarAction}>
          <input type="hidden" name="pessoa_id" value={pessoaId} />
          <button type="submit" disabled={reenviando} className="btn-secondary px-3 py-1.5 text-xs">
            {reenviando ? <LoaderCircle className="size-3.5 animate-spin" /> : <RotateCw className="size-3.5" />}
            Reenviar convite
          </button>
        </form>
      )}

      {estado.tipo !== "sem-acesso" && (
        <form ref={formRemocao} action={removerAction}>
          <input type="hidden" name="pessoa_id" value={pessoaId} />
          {bloqueioRemocao ? (
            <p className="text-xs text-slate-400">{bloqueioRemocao}</p>
          ) : (
            <button
              type="button"
              disabled={removendo}
              onClick={() =>
                remover(
                  estado.tipo === "convite-pendente"
                    ? "Cancelar o convite? O link enviado deixará de funcionar."
                    : `Remover o acesso de ${nome} ao app? O cadastro e os relatórios continuam.`,
                )
              }
              className="btn-danger px-3 py-1.5 text-xs"
            >
              {removendo ? <LoaderCircle className="size-3.5 animate-spin" /> : <UserX className="size-3.5" />}
              {estado.tipo === "convite-pendente" ? "Cancelar convite" : "Remover acesso"}
            </button>
          )}
        </form>
      )}

      {aviso.status !== "idle" && (
        <p
          role={aviso.status === "erro" ? "alert" : "status"}
          className={`flex items-center gap-1.5 text-sm ${
            aviso.status === "erro" ? "text-red-700" : "text-emerald-700"
          }`}
        >
          {aviso.status === "erro" ? (
            <CircleAlert className="size-4 shrink-0" />
          ) : (
            <CircleCheck className="size-4 shrink-0" />
          )}
          {aviso.mensagem}
        </p>
      )}
      {aviso.status === "sucesso" && aviso.link && <LinkConvite link={aviso.link} />}
    </div>
  );
}
