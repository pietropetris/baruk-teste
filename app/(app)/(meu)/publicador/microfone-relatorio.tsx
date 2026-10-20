"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, LoaderCircle, Mic, RotateCcw, Square, WandSparkles, X } from "lucide-react";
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
 * Junta os resultados da fala. No Android cada resultado novo às vezes repete
 * o anterior por inteiro; nesse caso, o novo substitui o antigo.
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

type Fase = "parado" | "ouvindo" | "conferindo" | "interpretando";

const MENSAGEM_ERRO: Record<string, string> = {
  "not-allowed": "O navegador não deixou usar o microfone. Permita o acesso ao microfone para este site.",
  "service-not-allowed": "O navegador não deixou usar o reconhecimento de fala.",
  "no-speech": "Não ouvi nada. Toque em Falar e fale perto do celular.",
  "audio-capture": "Nenhum microfone encontrado.",
  network: "O reconhecimento de fala precisa de internet.",
};

/**
 * "Falar o relatório": o navegador transcreve, a pessoa confere o texto e a
 * IA preenche o formulário (quem envia é a pessoa, depois de conferir).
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
  const reconhecimento = useRef<Reconhecimento | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só no navegador
    setSuporte(construtorReconhecimento() !== null);
    return () => reconhecimento.current?.stop();
  }, []);

  if (!suporte) return null;

  function falar() {
    const Construtor = construtorReconhecimento();
    if (!Construtor) return;
    const rec = new Construtor();
    rec.lang = "pt-BR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => setTexto(juntarFala(e.results));
    rec.onerror = (e) => {
      if (e.error !== "aborted") setErro(MENSAGEM_ERRO[e.error] ?? "Não foi possível ouvir. Tente de novo.");
    };
    rec.onend = () => {
      reconhecimento.current = null;
      setFase((f) => (f === "ouvindo" ? "conferindo" : f));
    };
    reconhecimento.current = rec;
    setTexto("");
    setErro(null);
    setFase("ouvindo");
    try {
      rec.start();
    } catch {
      setFase("parado");
      setErro("Não foi possível ligar o microfone.");
    }
  }

  async function interpretar() {
    setFase("interpretando");
    setErro(null);
    const r = await interpretarRelatorioFalado(texto, mes);
    if (r.status === "erro") {
      setErro(r.mensagem);
      setFase("conferindo");
      return;
    }
    onInterpretado(r.interpretacao);
    setTexto("");
    setFase("parado");
  }

  if (fase === "parado") {
    return (
      <div className="space-y-2">
        <button type="button" onClick={falar} className="btn-secondary w-full sm:w-auto">
          <Mic className="size-4 text-primaria-600" />
          Falar o relatório
        </button>
        {erro && <Erro texto={erro} />}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-primaria-200 bg-primaria-50/50 p-4">
      {fase === "ouvindo" ? (
        <>
          <p className="flex items-center gap-2 text-sm font-medium text-primaria-800">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex size-2.5 rounded-full bg-red-500" />
            </span>
            Ouvindo… diga participação, horas, estudos e o que quiser comentar.
          </p>
          <p className="min-h-12 text-sm text-slate-700">{texto || <span className="text-slate-400">…</span>}</p>
          <button type="button" onClick={() => reconhecimento.current?.stop()} className="btn-primary">
            <Square className="size-4" />
            Parar
          </button>
        </>
      ) : (
        <>
          <label htmlFor="fala" className="block text-sm font-medium text-slate-700">
            O que você falou <span className="font-normal text-slate-400">(corrija se precisar)</span>
          </label>
          <textarea
            id="fala"
            rows={3}
            maxLength={2000}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            disabled={fase === "interpretando"}
            className="input resize-none"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={interpretar}
              disabled={fase === "interpretando" || !texto.trim()}
              className="btn-primary"
            >
              {fase === "interpretando" ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <WandSparkles className="size-4" />
              )}
              {fase === "interpretando" ? "Entendendo…" : "Preencher o formulário"}
            </button>
            <button type="button" onClick={falar} disabled={fase === "interpretando"} className="btn-secondary">
              <RotateCcw className="size-4" />
              Falar de novo
            </button>
            <button
              type="button"
              onClick={() => {
                setFase("parado");
                setTexto("");
                setErro(null);
              }}
              disabled={fase === "interpretando"}
              className="btn-secondary"
            >
              <X className="size-4" />
              Cancelar
            </button>
          </div>
        </>
      )}
      {erro && <Erro texto={erro} />}
      <p className="text-xs text-slate-500">
        A fala é transcrita pelo navegador (serviço do Google ou da Apple) e o texto é lido pela IA do Baruk.
        Nada é enviado ao secretário antes de você conferir e tocar em Enviar.
      </p>
    </div>
  );
}

function Erro({ texto }: { texto: string }) {
  return (
    <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
      <CircleAlert className="size-4 shrink-0" />
      {texto}
    </p>
  );
}
