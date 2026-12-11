"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, LoaderCircle, Smartphone } from "lucide-react";
import { codigosAposPasskey, confirmarCadastro, iniciarCadastro, type DadosCadastro } from "./actions";
import { CodigosDeRecuperacao } from "./codigos";
import { CadastrarPasskey } from "./passkey";

/**
 * Cadastro do segundo fator: passkey (biometria ou senha do aparelho, a opção mais
 * prática) ou app autenticador (QR code ou chave). Termina mostrando os códigos de recuperação.
 */
export function Cadastro({ destino = "/", permitirApp = true }: { destino?: string; permitirApp?: boolean }) {
  const roteador = useRouter();
  const [dados, setDados] = useState<DadosCadastro | null>(null);
  const [codigos, setCodigos] = useState<string[] | null>(null);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const concluir = () => {
    roteador.replace(destino);
    roteador.refresh();
  };

  function comecarApp() {
    setErro(null);
    iniciar(async () => {
      const r = await iniciarCadastro();
      if ("erro" in r) setErro(r.erro);
      else setDados(r);
    });
  }

  function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!dados) return;
    setErro(null);
    iniciar(async () => {
      const r = await confirmarCadastro(dados.fatorId, codigo.replace(/\s/g, ""));
      if ("erro" in r) setErro(r.erro);
      else mostrarCodigos(r.codigos);
    });
  }

  function mostrarCodigos(lista: string[]) {
    // Já tinha códigos de um fator anterior: nada novo a guardar.
    if (lista.length === 0) concluir();
    else setCodigos(lista);
  }

  function depoisDaPasskey() {
    iniciar(async () => {
      const r = await codigosAposPasskey();
      if ("erro" in r) setErro(r.erro);
      else mostrarCodigos(r.codigos);
    });
  }

  if (codigos) {
    return <CodigosDeRecuperacao codigos={codigos} rotuloConfirmar="Concluir" aoConfirmar={concluir} />;
  }

  const aviso = erro && (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      {erro}
    </p>
  );

  if (!dados) {
    return (
      <div className="space-y-4">
        <p className="text-base text-slate-600">
          A verificação em duas etapas protege a sua conta além da senha. Escolha como confirmar:
        </p>
        <CadastrarPasskey destaque aoCadastrar={depoisDaPasskey} />
        {permitirApp && (
          <>
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span className="h-px flex-1 bg-slate-200" />
              ou
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <button
              type="button"
              onClick={comecarApp}
              disabled={pendente}
              className="btn-secondary h-12 w-full rounded-xl border-2 border-primaria-700 text-base font-bold text-primaria-900"
            >
              {pendente ? <LoaderCircle className="size-4 animate-spin" /> : <Smartphone className="size-4" />}
              Usar um app autenticador (código de 6 números)
            </button>
            <p className="text-xs text-slate-500">
              Serve o app que você já usa (Google Authenticator, Microsoft Authenticator, Authy, 1Password, Bitwarden,
              Proton Authenticator…).
            </p>
          </>
        )}
        {aviso}
      </div>
    );
  }

  return (
    <form onSubmit={confirmar} className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
        <li>No app autenticador, adicione uma conta e leia o QR code (ou digite a chave).</li>
        <li>Digite aqui o código de 6 números que o app mostrar.</li>
      </ol>
      {/* eslint-disable-next-line @next/next/no-img-element -- QR code em data URL */}
      <img
        src={dados.qr}
        alt="QR code do app autenticador"
        className="mx-auto size-44 rounded-lg border border-slate-200 bg-white p-2"
      />
      <div className="space-y-1 text-center text-xs text-slate-500">
        <p>Ou digite esta chave no app:</p>
        <p className="font-mono text-sm break-all text-slate-900 select-all">{dados.segredo}</p>
        <a href={dados.uri} className="inline-block font-medium text-primaria-700 hover:underline">
          Abrir no app autenticador (neste celular)
        </a>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="codigo" className="label">
          Código de 6 números
        </label>
        <input
          id="codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          className="input text-center text-lg tracking-widest"
          placeholder="000000"
          required
        />
      </div>
      {aviso}
      <button type="submit" disabled={pendente} className="btn-primary w-full">
        {pendente && <LoaderCircle className="size-4 animate-spin" />}
        Confirmar
      </button>
    </form>
  );
}
