"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Mic,
  MessageCircleQuestion,
  Square,
  X,
} from "lucide-react";
import { gravarDiario, lerDiario, novoId, pedirArmazenamentoPersistente, EVENTO_DIARIO } from "@/lib/diario";
import { entregarAssistencia, entregarRelatorioFalado } from "@/lib/comandos/entrega";
import type { Execucao, RespostaAssistente } from "@/lib/comandos/tipos";
import { formatarDia } from "@/lib/mes";
import { AVISO_PRIVACIDADE_VOZ, OndasVoz, useCapturaVoz } from "../_visao/captura-voz";
import { interpretarPedido } from "./actions";

/** Pedidos são curtos: encerra com menos silêncio que o relatório. */
const SILENCIO_MS = 4_000;
const MAXIMO_MS = 45_000;

type Estado =
  | { fase: "fechado" }
  | { fase: "ouvindo" }
  | { fase: "pensando"; fala: string }
  | { fase: "resposta"; resposta: RespostaAssistente }
  | { fase: "executando"; mensagem: string }
  | {
      fase: "feito";
      mensagem: string;
      link?: { href: string; rotulo: string };
    };

/**
 * Assistente de voz: microfone flutuante no canto inferior direito. A pessoa
 * pede ("abre as reuniões", "registra duas horas hoje") e o Baruk abre o
 * lugar certo ou executa. Grava ou baixa só depois de "Confirmar".
 */
export function AssistenteVoz({ exemplos }: { exemplos: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [estado, setEstado] = useState<Estado>({ fase: "fechado" });
  // Pergunta do assistente que a próxima fala responde.
  const conversa = useRef<{ fala: string; pergunta: string } | null>(null);
  /** Fala completa do pedido atual (com a resposta à pergunta, se houve). */
  const falaPedido = useRef("");
  const voz = useCapturaVoz({
    silencioMs: SILENCIO_MS,
    maximoMs: MAXIMO_MS,
    onTerminar: entender,
  });

  const aberto = estado.fase !== "fechado";

  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fechar só usa setters e refs
  }, [aberto]);

  // Mensagem de concluído some sozinha.
  useEffect(() => {
    if (estado.fase !== "feito") return;
    const t = setTimeout(() => setEstado({ fase: "fechado" }), estado.link ? 8_000 : 3_500);
    return () => clearTimeout(t);
  }, [estado]);

  if (!voz.suporte) return null;

  function ouvir() {
    setEstado({ fase: "ouvindo" });
    voz.falar();
  }

  function fechar() {
    voz.cancelar();
    conversa.current = null;
    setEstado({ fase: "fechado" });
  }

  async function entender(fala: string, erro: string | null) {
    if (!fala) {
      setEstado({
        fase: "resposta",
        resposta: {
          tipo: "erro",
          mensagem: erro ?? "Não ouvi nada. Toque no microfone e fale de novo.",
        },
      });
      return;
    }
    const anterior = conversa.current;
    conversa.current = null;
    falaPedido.current = anterior ? `${anterior.fala} ${fala}` : fala;
    setEstado({ fase: "pensando", fala });
    let resposta: RespostaAssistente;
    try {
      resposta = await interpretarPedido(fala, anterior ?? undefined);
    } catch {
      resposta = {
        tipo: "erro",
        mensagem: "Sem conexão. O assistente precisa de internet.",
      };
    }
    mostrar(resposta);
  }

  function mostrar(resposta: RespostaAssistente) {
    if (resposta.tipo === "pergunta") {
      conversa.current = { fala: falaPedido.current, pergunta: resposta.texto };
    }
    // Diário do publicador: só no mês marcado como pioneiro auxiliar (marca deste aparelho).
    if (resposta.tipo === "confirmar" && resposta.execucao.tipo === "diario" && resposta.execucao.exigeAuxiliar) {
      const { pessoaId, lancamento } = resposta.execucao;
      if (!lerDiario(pessoaId).auxiliar.includes(lancamento.data.slice(0, 7))) {
        resposta = {
          tipo: "erro",
          mensagem: "Para registrar horas, marque “Estou de pioneiro auxiliar” no mês, em Registrar horas.",
          link: { href: "/horas", rotulo: "Abrir Registrar horas" },
        };
      }
    }
    if (resposta.tipo === "executar") {
      void executar(resposta.execucao, resposta.mensagem);
      return;
    }
    setEstado({ fase: "resposta", resposta });
  }

  async function executar(e: Execucao, mensagem: string) {
    switch (e.tipo) {
      case "navegar":
        router.push(e.href);
        setEstado({ fase: "feito", mensagem });
        return;
      case "relatorio":
        entregarRelatorioFalado(e.mes, falaPedido.current);
        router.push(e.href);
        setEstado({ fase: "feito", mensagem });
        return;
      case "assistencia":
        entregarAssistencia(e.dados);
        router.push(e.href);
        setEstado({ fase: "feito", mensagem });
        return;
      case "diario": {
        const diario = lerDiario(e.pessoaId);
        const { data, minutos, ldc, nota } = e.lancamento;
        const ok = gravarDiario(e.pessoaId, {
          ...diario,
          lancamentos: [
            ...diario.lancamentos,
            {
              id: novoId(),
              data,
              minutos,
              ldc,
              nota: nota || undefined,
              criadoEm: new Date().toISOString(),
            },
          ],
        });
        if (!ok) {
          setEstado({
            fase: "resposta",
            resposta: {
              tipo: "erro",
              mensagem: "O navegador não deixou salvar neste aparelho.",
            },
          });
          return;
        }
        pedirArmazenamentoPersistente();
        window.dispatchEvent(new Event(EVENTO_DIARIO));
        setEstado({
          fase: "feito",
          mensagem: `Registrado no diário (${formatarDia(data)}).`,
          link: pathname === "/horas" ? undefined : { href: "/horas", rotulo: "Ver em Registrar horas" },
        });
        return;
      }
      case "baixar": {
        setEstado({ fase: "executando", mensagem: "Gerando o arquivo…" });
        try {
          const resposta = await fetch(e.href);
          if (!resposta.ok) {
            const texto = resposta.headers.get("Content-Type")?.startsWith("text/plain") ? await resposta.text() : "";
            setEstado({
              fase: "resposta",
              resposta: {
                tipo: "erro",
                mensagem: texto || "Não foi possível gerar o arquivo.",
              },
            });
            return;
          }
          baixar(await resposta.blob(), nomeDoArquivo(resposta.headers.get("Content-Disposition")));
          setEstado({ fase: "feito", mensagem: "Arquivo baixado." });
        } catch {
          setEstado({
            fase: "resposta",
            resposta: { tipo: "erro", mensagem: "Sem conexão. Tente de novo." },
          });
        }
        return;
      }
    }
  }

  return (
    <div
      // No celular, acima da barra de abas fixa do rodapé, em qualquer área que tenha uma
      // (a barra se marca com data-barra-abas).
      className="pointer-events-none fixed right-4 bottom-4 z-30 flex flex-col items-end gap-3 sm:right-6 sm:bottom-6 max-sm:[body:has([data-barra-abas])_&]:bottom-[calc(5.5rem+env(safe-area-inset-bottom))]"
    >
      {aberto && (
        <div
          role="dialog"
          aria-label="Assistente de voz"
          className="pointer-events-auto w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Assistente</p>
            <button
              type="button"
              onClick={fechar}
              aria-label="Fechar assistente"
              className="-m-1 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="size-4" />
            </button>
          </div>
          <Painel
            estado={estado}
            voz={voz}
            exemplos={exemplos}
            perguntando={conversa.current !== null}
            onOuvir={ouvir}
            onFechar={fechar}
            onMostrar={mostrar}
            onExecutar={(e) => void executar(e, "")}
          />
        </div>
      )}

      <button
        type="button"
        onClick={() => (voz.ouvindo ? voz.parar() : ouvir())}
        aria-label={voz.ouvindo ? "Parar de ouvir" : "Assistente de voz"}
        aria-pressed={voz.ouvindo}
        title={voz.ouvindo ? "Parar" : "Assistente de voz"}
        className={`pointer-events-auto flex size-14 items-center justify-center rounded-full shadow-lg ring-4 transition focus-visible:outline-none ${
          voz.ouvindo
            ? "bg-red-600 text-white ring-red-500/25 hover:bg-red-700"
            : "bg-primaria-600 text-dourado ring-primaria-600/15 hover:bg-primaria-700"
        }`}
      >
        {voz.ouvindo ? <Square className="size-5" /> : <Mic className="size-6" />}
      </button>
    </div>
  );
}

function Painel({
  estado,
  voz,
  exemplos,
  perguntando,
  onOuvir,
  onFechar,
  onMostrar,
  onExecutar,
}: {
  estado: Estado;
  voz: ReturnType<typeof useCapturaVoz>;
  exemplos: string[];
  perguntando: boolean;
  onOuvir: () => void;
  onFechar: () => void;
  onMostrar: (r: RespostaAssistente) => void;
  onExecutar: (e: Execucao) => void;
}) {
  if (estado.fase === "ouvindo" || voz.ouvindo) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <OndasVoz alturas={voz.alturas} />
        </div>
        {voz.texto ? (
          <p className="text-sm text-slate-700 italic">“{voz.texto}”</p>
        ) : (
          <div className="text-sm text-slate-600">
            <p>{perguntando ? "Ouvindo sua resposta…" : "Ouvindo… diga o que precisa. Por exemplo:"}</p>
            {!perguntando && (
              <ul className="mt-1 space-y-0.5 text-slate-500">
                {exemplos.map((e) => (
                  <li key={e}>“{e}”</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p className="text-[11px] leading-snug text-slate-400">{AVISO_PRIVACIDADE_VOZ}</p>
      </div>
    );
  }

  if (estado.fase === "pensando" || estado.fase === "executando") {
    return (
      <div className="space-y-2">
        {estado.fase === "pensando" && <p className="text-sm text-slate-500 italic">“{estado.fala}”</p>}
        <p className="flex items-center gap-2 text-sm font-medium text-primaria-800">
          <LoaderCircle className="size-4 shrink-0 animate-spin" />
          {estado.fase === "pensando" ? "Entendendo o pedido…" : estado.mensagem}
        </p>
      </div>
    );
  }

  if (estado.fase === "feito") {
    return (
      <div className="space-y-2">
        <p role="status" className="flex items-start gap-2 text-sm font-medium text-emerald-700">
          <CircleCheck className="mt-0.5 size-4 shrink-0" />
          {estado.mensagem}
        </p>
        {estado.link && (
          <Link
            href={estado.link.href}
            onClick={onFechar}
            className="inline-flex items-center gap-1 text-sm font-medium text-primaria-700 underline"
          >
            {estado.link.rotulo}
          </Link>
        )}
      </div>
    );
  }

  if (estado.fase !== "resposta") return null;
  const r = estado.resposta;

  const falarDeNovo = (rotulo = "Falar de novo") => (
    <button type="button" onClick={onOuvir} className="btn-secondary py-1.5">
      <Mic className="size-4 text-primaria-600" />
      {rotulo}
    </button>
  );

  switch (r.tipo) {
    case "confirmar":
      return (
        <div className="space-y-3">
          <p className="font-medium text-slate-900">{r.titulo}</p>
          {r.detalhes.length > 0 && (
            <ul className="space-y-0.5 text-sm text-slate-600">
              {r.detalhes.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onExecutar(r.execucao)} className="btn-primary py-1.5">
              <Check className="size-4" />
              {r.botao}
            </button>
            <button type="button" onClick={onFechar} className="btn-secondary py-1.5">
              Cancelar
            </button>
          </div>
        </div>
      );

    case "escolher":
      return (
        <div className="space-y-2">
          <p className="font-medium text-slate-900">{r.pergunta}</p>
          <ul className="-mx-1 divide-y divide-slate-200">
            {r.opcoes.map((o) => (
              <li key={o.rotulo + (o.detalhe ?? "")}>
                <button
                  type="button"
                  onClick={() => onMostrar(o.resposta)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-sm transition hover:bg-slate-50"
                >
                  <span>
                    <span className="font-medium text-slate-900">{o.rotulo}</span>
                    {o.detalhe && <span className="block text-xs text-slate-500">{o.detalhe}</span>}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-slate-400" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      );

    case "pergunta":
      return (
        <div className="space-y-3">
          <p className="flex items-start gap-2 text-sm text-slate-800">
            <MessageCircleQuestion className="mt-0.5 size-4 shrink-0 text-primaria-600" />
            {r.texto}
          </p>
          {falarDeNovo("Responder")}
        </div>
      );

    case "erro":
      return (
        <div className="space-y-3">
          <p role="alert" className="flex items-start gap-2 text-sm text-red-700">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            {r.mensagem}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {falarDeNovo()}
            {r.link && (
              <Link href={r.link.href} onClick={onFechar} className="text-sm font-medium text-primaria-700 underline">
                {r.link.rotulo}
              </Link>
            )}
          </div>
        </div>
      );

    case "executar":
      return null;
  }
}

/** Nome do arquivo do cabeçalho Content-Disposition (UTF-8 primeiro). */
function nomeDoArquivo(cabecalho: string | null): string {
  const utf8 = cabecalho?.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      // Cai no nome simples.
    }
  }
  return cabecalho?.match(/filename="([^"]+)"/i)?.[1] ?? "arquivo.pdf";
}

function baixar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
