"use client";

import { useEffect, useRef, useState } from "react";

// Captura de voz comum ao microfone de Meu relatório e ao assistente
// flutuante: o reconhecimento de fala do navegador transcreve; quem usa
// decide o que fazer com o texto.

// Reconhecimento de fala do navegador (Chrome/Android, Safari/iPhone). O
// TypeScript não traz os tipos; só o que é usado aqui.
type ResultadoFala = { 0: { transcript: string }; isFinal: boolean };
type EventoFala = { results: ArrayLike<ResultadoFala> };
type Reconhecimento = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: EventoFala) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type ConstrutorReconhecimento = new () => Reconhecimento;

function construtorReconhecimento(): ConstrutorReconhecimento | null {
  const w = window as unknown as { SpeechRecognition?: ConstrutorReconhecimento; webkitSpeechRecognition?: ConstrutorReconhecimento };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Junta os resultados de uma sessão. No Android cada resultado novo às vezes
 * repete o anterior por inteiro; nesse caso, o novo substitui o antigo.
 */
function juntarFala(resultados: ArrayLike<ResultadoFala>): string {
  const partes: string[] = [];
  for (let i = 0; i < resultados.length; i++) {
    const t = resultados[i][0].transcript.trim();
    if (!t) continue;
    const ultima = partes[partes.length - 1];
    if (ultima && t.toLowerCase().startsWith(ultima.toLowerCase())) partes[partes.length - 1] = t;
    else partes.push(t);
  }
  return partes.join(" ");
}

const juntar = (a: string, b: string) => [a, b].filter(Boolean).join(" ");

const BARRAS = 28;
const ALTURAS_PARADO = () => Array<number>(BARRAS).fill(0.08);

const MENSAGEM_ERRO: Record<string, string> = {
  "not-allowed": "O navegador não deixou usar o microfone. Permita o acesso ao microfone para este site.",
  "service-not-allowed": "O navegador não deixou usar o reconhecimento de fala.",
  "audio-capture": "Nenhum microfone encontrado.",
  network: "O reconhecimento de fala precisa de internet.",
};

export type OpcoesCaptura = {
  /** Silêncio que encerra a gravação (o navegador para antes; aqui ele religa). */
  silencioMs: number;
  /** Tempo máximo de gravação (ex.: outras pessoas falando por perto). */
  maximoMs: number;
  /** Recebe a fala completa ao parar (texto vazio = não ouviu nada) e o erro do microfone, se houve. */
  onTerminar: (fala: string, erro: string | null) => void;
};

/**
 * Ouve até `parar()`, o silêncio ou o tempo máximo, religando o
 * reconhecimento nas pausas e juntando os trechos. `alturas` anima as ondas.
 */
export function useCapturaVoz({ silencioMs, maximoMs, onTerminar }: OpcoesCaptura) {
  const [suporte, setSuporte] = useState(false);
  const [ouvindo, setOuvindo] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [alturas, setAlturas] = useState<number[]>(ALTURAS_PARADO);

  // Estado da gravação fora do React (os eventos do navegador leem o atual).
  const rec = useRef<Reconhecimento | null>(null);
  const ativo = useRef(false);
  const acumulado = useRef("");
  const sessao = useRef("");
  const inicio = useRef(0);
  const ultimaFala = useRef(0);
  const nivel = useRef(0);
  /** Cancelado: termina sem entregar a fala. */
  const descartar = useRef(false);
  const erroAtual = useRef<string | null>(null);
  const terminar = useRef(onTerminar);
  useEffect(() => {
    terminar.current = onTerminar;
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só no navegador
    setSuporte(construtorReconhecimento() !== null);
    return () => {
      ativo.current = false;
      rec.current?.stop();
    };
  }, []);

  function finalizar() {
    ativo.current = false;
    setOuvindo(false);
    if (descartar.current) return;
    terminar.current(acumulado.current.trim(), erroAtual.current);
  }

  function falhar(mensagem: string) {
    ativo.current = false;
    erroAtual.current = mensagem;
    setErro(mensagem);
  }

  function parar() {
    if (!ativo.current) return;
    ativo.current = false;
    if (rec.current) rec.current.stop();
    else finalizar();
  }

  // Ondas: sobem a cada trecho reconhecido e baixam no silêncio; também
  // encerra pelo silêncio ou pelo tempo máximo.
  useEffect(() => {
    if (!ouvindo) return;
    const relogio = setInterval(() => {
      const agora = Date.now();
      if (agora - ultimaFala.current > silencioMs || agora - inicio.current > maximoMs) parar();
      nivel.current *= 0.82;
      const n = Math.max(nivel.current, 0.06);
      setAlturas((a) => [...a.slice(1), Math.min(1, n * (0.45 + Math.random() * 0.75))]);
    }, 90);
    return () => clearInterval(relogio);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- parar só lê refs
  }, [ouvindo, silencioMs, maximoMs]);

  function abrirSessao() {
    const Construtor = construtorReconhecimento();
    if (!Construtor) return;
    const r = new Construtor();
    r.lang = "pt-BR";
    r.continuous = true;
    r.interimResults = true;
    sessao.current = "";
    r.onresult = (e) => {
      sessao.current = juntarFala(e.results);
      ultimaFala.current = Date.now();
      nivel.current = 1;
      setTexto(juntar(acumulado.current, sessao.current));
    };
    r.onerror = (e) => {
      // Silêncio e cancelamento só encerram a sessão (que é religada).
      if (e.error === "no-speech" || e.error === "aborted") return;
      falhar(MENSAGEM_ERRO[e.error] ?? "Não foi possível ouvir. Tente de novo.");
    };
    r.onend = () => {
      acumulado.current = juntar(acumulado.current, sessao.current);
      sessao.current = "";
      rec.current = null;
      const agora = Date.now();
      // O navegador encerra após uma pausa curta: religa enquanto a pessoa não parar.
      if (ativo.current && agora - ultimaFala.current <= silencioMs && agora - inicio.current <= maximoMs) {
        setTimeout(() => {
          if (ativo.current) abrirSessao();
        }, 120);
        return;
      }
      finalizar();
    };
    rec.current = r;
    try {
      r.start();
    } catch {
      rec.current = null;
      falhar("Não foi possível ligar o microfone.");
      finalizar();
    }
  }

  function falar() {
    acumulado.current = "";
    inicio.current = Date.now();
    ultimaFala.current = Date.now();
    nivel.current = 0;
    ativo.current = true;
    descartar.current = false;
    erroAtual.current = null;
    setTexto("");
    setErro(null);
    setAlturas(ALTURAS_PARADO());
    setOuvindo(true);
    abrirSessao();
  }

  /** Cancela sem entregar a fala (ex.: fechar o painel). */
  function cancelar() {
    descartar.current = true;
    parar();
  }

  return { suporte, ouvindo, texto, erro, setErro, alturas, falar, parar, cancelar };
}

/** Ondas da gravação (ponto vermelho piscando + barras). */
export function OndasVoz({ alturas }: { alturas: number[] }) {
  return (
    <>
      <span className="relative flex size-2.5 shrink-0">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75" />
        <span className="relative inline-flex size-2.5 rounded-full bg-red-500" />
      </span>
      <div className="flex h-10 flex-1 items-center gap-[3px]" aria-hidden>
        {alturas.map((h, i) => (
          <span
            key={i}
            className="flex-1 rounded-full bg-primaria-500 transition-[height] duration-100"
            style={{ height: `${Math.round(8 + h * 92)}%` }}
          />
        ))}
      </div>
    </>
  );
}

export const AVISO_PRIVACIDADE_VOZ =
  "A fala é transcrita pelo navegador (serviço do Google ou da Apple) e o texto é lido pela IA do Baruk.";
