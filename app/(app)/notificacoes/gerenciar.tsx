"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, CircleAlert, CircleCheck, LoaderCircle, Mail, Send, Smartphone } from "lucide-react";
import { AVISOS, HORAS, type ChaveAviso, type EscolhaAviso, type EscolhasAvisos } from "@/lib/notificacoes/avisos";
import { removerInscricao, salvarEscolhas, salvarInscricao, salvarPreferenciaEmail, testarNotificacao } from "./actions";

// Ativação das notificações pela própria pessoa: neste aparelho (Web Push) e
// por e-mail. A permissão do navegador só é pedida depois de um toque.

type EstadoAparelho =
  | "carregando"
  | "sem-suporte"
  | "iphone-instalar" // iPhone/iPad: só funciona com o Baruk instalado na tela de início
  | "bloqueado" // a pessoa negou a permissão no navegador
  | "inativo"
  | "ativo";

type Aviso = { tipo: "ok" | "erro"; texto: string } | null;

/** Chave pública VAPID (base64 URL) no formato que o navegador pede. */
function chaveParaBytes(base64: string): Uint8Array<ArrayBuffer> {
  const preenchido = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bruto = atob(preenchido);
  const bytes = new Uint8Array(new ArrayBuffer(bruto.length));
  for (let i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

/** Nome curto do aparelho, para a pessoa reconhecer ("Android · Chrome"). */
function descreverAparelho(): string {
  const ua = navigator.userAgent;
  const sistema = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad/i.test(ua)
      ? "iPhone/iPad"
      : /Windows/i.test(ua)
        ? "Windows"
        : /Mac OS/i.test(ua)
          ? "Mac"
          : "Computador";
  const navegador = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Navegador";
  return `${sistema} · ${navegador}`;
}

async function registrar() {
  return navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
}

export function GerenciarNotificacoes({
  chavePublica,
  emailDisponivel,
  emailLogin,
  emailAtivo: emailInicial,
  escolhas: escolhasIniciais,
  secretario,
}: {
  /** null = Web Push não configurado nesta instalação. */
  chavePublica: string | null;
  emailDisponivel: boolean;
  emailLogin: string | null;
  emailAtivo: boolean;
  /** Quais avisos a pessoa quer e a que horas. */
  escolhas: EscolhasAvisos;
  secretario: boolean;
}) {
  const [estado, setEstado] = useState<EstadoAparelho>("carregando");
  const [inscricao, setInscricao] = useState<PushSubscription | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [emailAtivo, setEmailAtivo] = useState(emailInicial);
  const [escolhas, setEscolhas] = useState(escolhasIniciais);

  useEffect(() => {
    if (!chavePublica) return;
    let cancelado = false;
    (async () => {
      const suporte = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      const instalado = window.matchMedia("(display-mode: standalone)").matches;
      let novo: EstadoAparelho;
      let atual: PushSubscription | null = null;
      if (!suporte) novo = ios && !instalado ? "iphone-instalar" : "sem-suporte";
      else if (Notification.permission === "denied") novo = "bloqueado";
      else {
        const registro = await registrar();
        atual = await registro.pushManager.getSubscription();
        novo = atual ? "ativo" : "inativo";
      }
      if (!cancelado) {
        setInscricao(atual);
        setEstado(novo);
      }
    })().catch(() => !cancelado && setEstado("sem-suporte"));
    return () => {
      cancelado = true;
    };
  }, [chavePublica]);

  async function ativar() {
    if (!chavePublica) return;
    setOcupado(true);
    setAviso(null);
    try {
      const registro = await registrar();
      await navigator.serviceWorker.ready;
      const nova = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: chaveParaBytes(chavePublica),
      });
      const r = await salvarInscricao(JSON.parse(JSON.stringify(nova)), descreverAparelho());
      if (!r.ok) {
        await nova.unsubscribe();
        setAviso({ tipo: "erro", texto: r.mensagem });
        return;
      }
      setInscricao(nova);
      setEstado("ativo");
      const teste = await testarNotificacao(nova.endpoint);
      setAviso(
        teste.ok
          ? { tipo: "ok", texto: "Ativado! Enviamos uma notificação de teste para este aparelho." }
          : { tipo: "erro", texto: teste.mensagem },
      );
    } catch {
      if (Notification.permission === "denied") setEstado("bloqueado");
      else setAviso({ tipo: "erro", texto: "Não foi possível ativar neste aparelho." });
    } finally {
      setOcupado(false);
    }
  }

  async function desativar() {
    if (!inscricao) return;
    setOcupado(true);
    setAviso(null);
    const endpoint = inscricao.endpoint;
    await inscricao.unsubscribe().catch(() => {});
    const r = await removerInscricao(endpoint);
    setInscricao(null);
    setEstado("inativo");
    setAviso(r.ok ? { tipo: "ok", texto: "Notificações desativadas neste aparelho." } : { tipo: "erro", texto: r.mensagem });
    setOcupado(false);
  }

  async function testar() {
    if (!inscricao) return;
    setOcupado(true);
    const r = await testarNotificacao(inscricao.endpoint);
    setAviso(r.ok ? { tipo: "ok", texto: "Notificação de teste enviada." } : { tipo: "erro", texto: r.mensagem });
    setOcupado(false);
  }

  /** Muda um aviso (ligado/desligado ou horário) e grava na hora. */
  async function alterarEscolha(chave: ChaveAviso, mudanca: Partial<EscolhaAviso>) {
    const anteriores = escolhas;
    const novas = { ...escolhas, [chave]: { ...escolhas[chave], ...mudanca } };
    setEscolhas(novas);
    setAviso(null);
    const r = await salvarEscolhas(novas);
    if (!r.ok) {
      setEscolhas(anteriores);
      setAviso({ tipo: "erro", texto: r.mensagem });
    }
  }

  async function alternarEmail(ativo: boolean) {
    setEmailAtivo(ativo);
    const r = await salvarPreferenciaEmail(ativo);
    if (!r.ok) {
      setEmailAtivo(!ativo);
      setAviso({ tipo: "erro", texto: r.mensagem });
    }
  }

  return (
    <div className="space-y-5">
      <section className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <p className="font-medium text-slate-900">O que você recebe</p>
          <p className="text-xs text-slate-500">
            Escolha os avisos e o horário de cada um (horário de Brasília). Quem já enviou o
            relatório não recebe nada.
          </p>
        </div>
        <ul className="divide-y divide-slate-100">
          {AVISOS.filter((a) => !a.secretario || secretario).map((a) => {
            const e = escolhas[a.chave];
            return (
              <li key={a.chave} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6">
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={e.ativo}
                    onChange={(ev) => alterarEscolha(a.chave, { ativo: ev.target.checked })}
                    className="mt-0.5 size-4 shrink-0 accent-primaria-600"
                  />
                  <span>
                    <span className={`block font-medium ${e.ativo ? "text-slate-900" : "text-slate-500"}`}>
                      {a.rotulo}
                    </span>
                    <span className="block text-slate-500">{a.descricao}</span>
                  </span>
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  às
                  <select
                    value={e.hora}
                    disabled={!e.ativo}
                    onChange={(ev) => alterarEscolha(a.chave, { hora: Number(ev.target.value) })}
                    aria-label={`Horário: ${a.rotulo}`}
                    className="input w-auto py-1.5"
                  >
                    {HORAS.map((h) => (
                      <option key={h} value={h}>
                        {h}h
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      {chavePublica && (
        <section className="card space-y-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 size-5 shrink-0 text-primaria-600" />
            <div className="text-sm">
              <p className="font-medium text-slate-900">Neste aparelho</p>
              <p className="text-slate-500">
                Notificação no celular ou computador, mesmo com o Baruk fechado. Ative em cada aparelho
                que você usa.
              </p>
            </div>
          </div>

          {estado === "carregando" && <div className="skeleton h-10 w-48" />}
          {estado === "sem-suporte" && (
            <p className="text-sm text-slate-600">
              Este navegador não recebe notificações. No celular, use o Chrome (Android) ou o Baruk
              instalado na tela de início (iPhone).
            </p>
          )}
          {estado === "iphone-instalar" && (
            <p className="text-sm text-slate-600">
              No iPhone, as notificações só funcionam com o Baruk instalado: toque em Compartilhar →
              &ldquo;Adicionar à Tela de Início&rdquo;, abra o Baruk pelo ícone e volte a esta página.
            </p>
          )}
          {estado === "bloqueado" && (
            <p className="flex items-start gap-2 text-sm text-amber-800">
              <BellOff className="mt-0.5 size-4 shrink-0" />
              As notificações estão bloqueadas para o Baruk neste navegador. Libere nas configurações
              do site (ícone ao lado do endereço) e recarregue a página.
            </p>
          )}
          {estado === "inativo" && (
            <button type="button" onClick={ativar} disabled={ocupado} className="btn-primary">
              {ocupado ? <LoaderCircle className="size-4 animate-spin" /> : <Bell className="size-4" />}
              Ativar neste aparelho
            </button>
          )}
          {estado === "ativo" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <CircleCheck className="size-4" />
                Ativado neste aparelho
              </span>
              <button type="button" onClick={testar} disabled={ocupado} className="btn-secondary py-2">
                <Send className="size-4" />
                Enviar teste
              </button>
              <button type="button" onClick={desativar} disabled={ocupado} className="btn-secondary py-2">
                <BellOff className="size-4" />
                Desativar
              </button>
            </div>
          )}
          {estado === "ativo" && (
            <p className="text-xs text-slate-500">
              Chegou sem som? O som e a vibração são escolhidos no celular. No Android:
              Configurações → Apps → Chrome (ou Baruk) → Notificações → o site do Baruk → Padrão.
              No iPhone: Ajustes → Notificações → Baruk.
            </p>
          )}
        </section>
      )}

      {emailDisponivel && (
        <section className="card p-5 sm:p-6">
          <label className="flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={emailAtivo}
              onChange={(e) => alternarEmail(e.target.checked)}
              className="mt-1 size-4 accent-primaria-600"
            />
            <span>
              <span className="flex items-center gap-2 font-medium text-slate-900">
                <Mail className="size-4 text-primaria-600" />
                Receber os lembretes por e-mail
              </span>
              <span className="block text-slate-500">
                {emailLogin ? `Enviados para ${emailLogin}.` : "Enviados para o e-mail do seu login."}
              </span>
            </span>
          </label>
        </section>
      )}

      {aviso && (
        <p
          role={aviso.tipo === "erro" ? "alert" : "status"}
          className={`flex items-center gap-2 text-sm ${aviso.tipo === "erro" ? "text-red-700" : "text-emerald-700"}`}
        >
          {aviso.tipo === "erro" ? <CircleAlert className="size-4 shrink-0" /> : <CircleCheck className="size-4 shrink-0" />}
          {aviso.texto}
        </p>
      )}
    </div>
  );
}
