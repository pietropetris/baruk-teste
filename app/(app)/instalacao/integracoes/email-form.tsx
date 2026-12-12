"use client";

import { useActionState, useState, useTransition } from "react";
import { CircleAlert, CircleCheck, ExternalLink, LoaderCircle, Send, Trash2 } from "lucide-react";
import { PROVEDORES_EMAIL, type ProvedorEmail } from "@/lib/integracoes/provedores-email";
import { removerEmail, salvarEmail, type EmailState } from "./actions";

const inicial: EmailState = { status: "idle" };

/** Cardápio de provedores + formulário: testa enviando um e-mail ao administrador e guarda cifrado. */
export function EmailForm({
  origem,
  podeGuardar,
  guardadoIlegivel,
}: {
  /** De onde vem o SMTP em uso hoje. */
  origem: "painel" | "ambiente" | "nenhum";
  podeGuardar: boolean;
  guardadoIlegivel: boolean;
}) {
  const [aberto, setAberto] = useState(origem === "nenhum");
  const [provedor, setProvedor] = useState<ProvedorEmail>(PROVEDORES_EMAIL[0]);
  const [state, formAction, pending] = useActionState(async (prev: EmailState, fd: FormData) => {
    const r = await salvarEmail(prev, fd);
    if (r.status === "sucesso") setAberto(false);
    return r;
  }, inicial);
  const [removendo, iniciar] = useTransition();
  const [aviso, setAviso] = useState<EmailState | null>(null);
  const v = state.status === "erro" ? state.valores : undefined;

  if (!podeGuardar) {
    return (
      <p className="rounded-2xl bg-slate-200/60 p-3 text-xs text-slate-600">
        Para guardar o e-mail por aqui, a instalação precisa da variável <code>INSTALACAO_SEGREDO</code> (ela também
        cifra o que fica no banco). Sem ela, use as variáveis <code>SMTP_*</code> da hospedagem.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {guardadoIlegivel && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          Há um e-mail guardado que não abre (a senha de instalação mudou). Informe os dados de novo.
        </p>
      )}
      {(state.status === "sucesso" || aviso) && (
        <p
          role="status"
          className={`flex items-start gap-1.5 text-sm ${(aviso ?? state).status === "erro" ? "text-red-700" : "text-emerald-700"}`}
        >
          {(aviso ?? state).status === "erro" ? (
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CircleCheck className="mt-0.5 size-4 shrink-0" />
          )}
          {(aviso ?? state).mensagem}
        </p>
      )}

      {!aberto ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setAberto(true)} className="btn-secondary px-3 py-1.5 text-xs">
            {origem === "nenhum" ? "Configurar e-mail" : "Trocar configuração"}
          </button>
          {origem === "painel" && (
            <button
              type="button"
              disabled={removendo}
              onClick={() => {
                if (!confirm("Remover o e-mail guardado? Valem as variáveis SMTP_* do ambiente, se houver.")) return;
                setAviso(null);
                iniciar(async () => setAviso(await removerEmail()));
              }}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <Trash2 className="size-3.5" />
              Remover
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div role="radiogroup" aria-label="Provedor de e-mail" className="grid gap-2 sm:grid-cols-2">
            {PROVEDORES_EMAIL.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={provedor.id === p.id}
                onClick={() => setProvedor(p)}
                className={`rounded-2xl border-2 p-3 text-left transition ${
                  provedor.id === p.id ? "border-primaria-700 bg-primaria-50" : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <span className="block text-sm font-bold text-slate-900">{p.nome}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{p.resumo}</span>
              </button>
            ))}
          </div>

          <div className="space-y-2 rounded-2xl bg-slate-200/60 p-4 text-sm text-slate-700">
            <ol className="list-decimal space-y-1 pl-5">
              {provedor.passos.map((passo) => (
                <li key={passo}>{passo}</li>
              ))}
            </ol>
            {provedor.aviso && <p className="text-xs text-slate-600">{provedor.aviso}</p>}
            {provedor.link && (
              <a
                href={provedor.link.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-primaria-700 hover:underline"
              >
                {provedor.link.texto}
                <ExternalLink className="size-3" />
              </a>
            )}
          </div>

          <form key={provedor.id} action={formAction} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
              <div className="space-y-1.5">
                <label htmlFor="smtp-servidor" className="label">
                  Servidor
                </label>
                <input
                  id="smtp-servidor"
                  name="servidor"
                  required
                  autoComplete="off"
                  defaultValue={v?.servidor ?? provedor.servidor}
                  readOnly={provedor.id !== "outro"}
                  className="input read-only:bg-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="smtp-porta" className="label">
                  Porta
                </label>
                <input
                  id="smtp-porta"
                  name="porta"
                  inputMode="numeric"
                  required
                  defaultValue={v?.porta ?? provedor.porta}
                  readOnly={provedor.id !== "outro"}
                  className="input read-only:bg-slate-100"
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="smtp-usuario" className="label">
                  {provedor.rotuloUsuario}
                </label>
                <input
                  id="smtp-usuario"
                  name="usuario"
                  required
                  autoComplete="off"
                  defaultValue={v?.usuario ?? provedor.usuario}
                  readOnly={Boolean(provedor.usuario)}
                  className="input read-only:bg-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="smtp-senha" className="label">
                  {provedor.rotuloSenha}
                </label>
                <input id="smtp-senha" name="senha" type="password" required autoComplete="new-password" className="input" />
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="smtp-remetente" className="label">
                Remetente
              </label>
              <input
                id="smtp-remetente"
                name="remetente"
                required
                autoComplete="off"
                placeholder="Baruk <voce@exemplo.com>"
                defaultValue={v?.remetente}
                className="input"
              />
            </div>
            {state.status === "erro" && (
              <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                {state.mensagem}
              </p>
            )}
            <p className="text-xs text-slate-500">
              Ao salvar, o Baruk envia um e-mail de teste para o seu endereço de administrador e só guarda se o servidor
              aceitar. A senha fica cifrada no banco e não volta para a tela.
            </p>
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={pending} className="btn-primary">
                {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
                Testar e salvar
              </button>
              {origem !== "nenhum" && (
                <button type="button" onClick={() => setAberto(false)} disabled={pending} className="btn-secondary">
                  Fechar
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
