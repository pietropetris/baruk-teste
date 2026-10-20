"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, LoaderCircle, Mic, Square } from "lucide-react";
import type { InterpretacaoRelatorio } from "@/lib/ia/relatorio-falado";
import { interpretarRelatorioFalado } from "./voz-actions";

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

/** Silêncio que encerra a gravação (o navegador para antes; aqui ele religa). */
const SILENCIO_MS = 8_000;
/** Tempo máximo de gravação (ex.: outras pessoas falando por perto). */
const MAXIMO_MS = 120_000;
const BARRAS = 28;

type Fase = "parado" | "ouvindo" | "interpretando";

const MENSAGEM_ERRO: Record<string, string> = {
  "not-allowed": "O navegador não deixou usar o microfone. Permita o acesso ao microfone para este site.",
  "service-not-allowed": "O navegador não deixou usar o reconhecimento de fala.",
  "audio-capture": "Nenhum microfone encontrado.",
  network: "O reconhecimento de fala precisa de internet.",
};

/**
 * "Falar o relatório": ouve até a pessoa tocar em Parar (ou 8 s de silêncio),
 * e a IA preenche o formulário direto. Quem envia é a pessoa.
 */
export function MicrofoneRelatorio({
  mes,
  onInterpretado,
}: {
  mes: string;
  onInterpretado: (r: InterpretacaoRelatorio) => void;
}) {
  const [suporte, setSuporte] = useState(false);
  const [fase, setFase] = useState<Fase>("parado");
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [alturas, setAlturas] = useState<number[]>(() => Array(BARRAS).fill(0.08));

  // Estado da gravação fora do React (os eventos do navegador leem o atual).
  const rec = useRef<Reconhecimento | null>(null);
  const ouvindo = useRef(false);
  const acumulado = useRef("");
  const sessao = useRef("");
  const inicio = useRef(0);
  const ultimaFala = useRef(0);
  const nivel = useRef(0);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só no navegador
    setSuporte(construtorReconhecimento() !== null);
    return () => {
      ouvindo.current = false;
      rec.current?.stop();
    };
  }, []);

  // Ondas: sobem a cada trecho reconhecido e baixam no silêncio; também
  // encerra pelo silêncio ou pelo tempo máximo.
  useEffect(() => {
    if (fase !== "ouvindo") return;
    const relogio = setInterval(() => {
      const agora = Date.now();
      if (agora - ultimaFala.current > SILENCIO_MS || agora - inicio.current > MAXIMO_MS) parar();
      nivel.current *= 0.82;
      const n = Math.max(nivel.current, 0.06);
      setAlturas((a) => [...a.slice(1), Math.min(1, n * (0.45 + Math.random() * 0.75))]);
    }, 90);
    return () => clearInterval(relogio);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- parar só lê refs
  }, [fase]);

  if (!suporte) return null;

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
      ouvindo.current = false;
      setErro(MENSAGEM_ERRO[e.error] ?? "Não foi possível ouvir. Tente de novo.");
    };
    r.onend = () => {
      acumulado.current = juntar(acumulado.current, sessao.current);
      sessao.current = "";
      rec.current = null;
      const agora = Date.now();
      // O navegador encerra após uma pausa curta: religa enquanto a pessoa não parar.
      if (ouvindo.current && agora - ultimaFala.current <= SILENCIO_MS && agora - inicio.current <= MAXIMO_MS) {
        setTimeout(() => {
          if (ouvindo.current) abrirSessao();
        }, 120);
        return;
      }
      ouvindo.current = false;
      void terminar(acumulado.current);
    };
    rec.current = r;
    try {
      r.start();
    } catch {
      ouvindo.current = false;
      setFase("parado");
      setErro("Não foi possível ligar o microfone.");
    }
  }

  function falar() {
    acumulado.current = "";
    inicio.current = Date.now();
    ultimaFala.current = Date.now();
    nivel.current = 0;
    ouvindo.current = true;
    setTexto("");
    setErro(null);
    setAlturas(Array(BARRAS).fill(0.08));
    setFase("ouvindo");
    abrirSessao();
  }

  function parar() {
    if (!ouvindo.current) return;
    ouvindo.current = false;
    if (rec.current) rec.current.stop();
    else void terminar(acumulado.current);
  }

  async function terminar(fala: string) {
    if (!fala.trim()) {
      setFase("parado");
      setErro((e) => e ?? "Não ouvi nada. Toque em Falar o relatório e fale perto do celular.");
      return;
    }
    setFase("interpretando");
    const r = await interpretarRelatorioFalado(fala, mes);
    setFase("parado");
    if (r.status === "erro") {
      setErro(r.mensagem);
      return;
    }
    setTexto("");
    onInterpretado(r.interpretacao);
  }

  if (fase === "parado") {
    return (
      <div className="space-y-2">
        <button type="button" onClick={falar} className="btn-secondary w-full sm:w-auto">
          <Mic className="size-4 text-primaria-600" />
          Falar o relatório
        </button>
        {erro && (
          <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
            <CircleAlert className="size-4 shrink-0" />
            {erro}
          </p>
        )}
      </div>
    );
  }

  if (fase === "interpretando") {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-primaria-200 bg-primaria-50/50 p-4 text-sm font-medium text-primaria-800">
        <LoaderCircle className="size-4 shrink-0 animate-spin" />
        Preenchendo o relatório…
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-primaria-200 bg-primaria-50/50 p-4">
      <div className="flex items-center gap-3">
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
        <button type="button" onClick={parar} className="btn-primary shrink-0 py-2">
          <Square className="size-4" />
          Parar
        </button>
      </div>
      <p className="text-sm text-primaria-800">
        Ouvindo… diga se participou, horas, estudos e o que quiser comentar.
      </p>
      {texto && <p className="text-sm text-slate-600 italic">“{texto}”</p>}
      <p className="text-xs text-slate-500">
        A fala é transcrita pelo navegador (serviço do Google ou da Apple) e o texto é lido pela IA do Baruk.
      </p>
    </div>
  );
}
