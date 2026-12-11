"use client";

import { useState, useSyncExternalStore } from "react";
import { CircleAlert, Fingerprint, LoaderCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

// Passkey como segundo fator (biometria, PIN ou senha do aparelho), pelo fator
// WebAuthn do Supabase Auth (MFA). O recurso é experimental no cliente e precisa
// estar ligado no servidor de autenticação; sem isso o app avisa e mantém o app
// autenticador como alternativa.

/** O navegador sabe criar e usar passkeys? (falso no servidor, para não divergir da hidratação) */
export function useTemPasskey() {
  return useSyncExternalStore(
    () => () => {},
    () => typeof window.PublicKeyCredential !== "undefined",
    () => false,
  );
}

function mensagem(erro: { name?: string; message?: string; code?: string } | null): string {
  if (erro?.name === "NotAllowedError" || erro?.name === "AbortError")
    return "Cancelado. Toque no botão e confirme no aparelho.";
  if (erro?.name === "InvalidStateError") return "Este aparelho já tem uma passkey cadastrada para esta conta.";
  console.error("Erro de passkey:", erro?.name, erro?.code, erro?.message);
  return "Não foi possível usar a passkey. Ela pode não estar ativada neste servidor; use o app autenticador.";
}

/** Cadastra uma passkey nova (pede biometria/senha do aparelho). */
export function CadastrarPasskey({ aoCadastrar, destaque = false }: { aoCadastrar: () => void; destaque?: boolean }) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, setPendente] = useState(false);
  const temPasskey = useTemPasskey();
  if (!temPasskey) return null;

  async function cadastrar() {
    setErro(null);
    setPendente(true);
    const nome = `Passkey ${new Date().toLocaleDateString("pt-BR")} ${Math.random().toString(36).slice(2, 5)}`;
    const { error } = await createClient().auth.mfa.webauthn.register({
      friendlyName: nome,
      webauthn: {},
    });
    setPendente(false);
    if (error) setErro(mensagem(error));
    else aoCadastrar();
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={cadastrar}
        disabled={pendente}
        className={destaque ? "btn-primary w-full" : "btn-secondary w-full"}
      >
        {pendente ? <LoaderCircle className="size-4 animate-spin" /> : <Fingerprint className="size-4" />}
        Usar biometria ou senha do aparelho (passkey)
      </button>
      {erro && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}

/** Confirma o acesso com a passkey já cadastrada. */
export function EntrarComPasskey({ fatorId, aoEntrar }: { fatorId: string; aoEntrar: () => void }) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, setPendente] = useState(false);
  const temPasskey = useTemPasskey();
  if (!temPasskey) {
    return (
      <p className="text-sm text-slate-600">
        Este navegador não usa passkey. Use o app autenticador ou um código de recuperação.
      </p>
    );
  }

  async function entrar() {
    setErro(null);
    setPendente(true);
    const { error } = await createClient().auth.mfa.webauthn.authenticate({
      factorId: fatorId,
      webauthn: {},
    });
    setPendente(false);
    if (error) setErro(mensagem(error));
    else aoEntrar();
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={entrar} disabled={pendente} className="btn-primary w-full">
        {pendente ? <LoaderCircle className="size-4 animate-spin" /> : <Fingerprint className="size-4" />}
        Confirmar com biometria ou senha do aparelho
      </button>
      {erro && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}
