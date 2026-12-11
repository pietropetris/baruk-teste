"use client";

import { useEffect, useRef, useState } from "react";
import { motorDeVoz } from "@/lib/voz/motores";
import type { Escuta } from "@/lib/voz/tipos";

// Captura de voz comum ao microfone de Meu relatório, ao assistente flutuante
// e a Registrar horas: um motor de transcrição (hoje o reconhecimento de fala
// do navegador; ver lib/voz/) transcreve; quem usa decide o que fazer com o texto.

const BARRAS = 28;
const ALTURAS_PARADO = () => Array<number>(BARRAS).fill(0.08);

export type OpcoesCaptura = {
  /** Silêncio que encerra a gravação (o navegador para antes; o motor religa). */
  silencioMs: number;
  /** Tempo máximo de gravação (ex.: outras pessoas falando por perto). */
  maximoMs: number;
  /** Recebe a fala completa ao parar (texto vazio = não ouviu nada) e o erro do microfone, se houve. */
  onTerminar: (fala: string, erro: string | null) => void;
};

/**
 * Ouve até `parar()`, o silêncio ou o tempo máximo, juntando os trechos.
 * `alturas` anima as ondas.
 */
export function useCapturaVoz({ silencioMs, maximoMs, onTerminar }: OpcoesCaptura) {
  const [suporte, setSuporte] = useState(false);
  const [ouvindo, setOuvindo] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [alturas, setAlturas] = useState<number[]>(ALTURAS_PARADO);

  // Estado da gravação fora do React (os eventos do motor leem o atual).
  const escuta = useRef<Escuta | null>(null);
  const inicio = useRef(0);
  const ultimaFala = useRef(0);
  const nivel = useRef(0);
  const terminar = useRef(onTerminar);
  useEffect(() => {
    terminar.current = onTerminar;
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só no navegador
    setSuporte(motorDeVoz().disponivel());
    return () => escuta.current?.cancelar();
  }, []);

  function parar() {
    escuta.current?.parar();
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
  }, [ouvindo, silencioMs, maximoMs]);

  function falar() {
    inicio.current = Date.now();
    ultimaFala.current = Date.now();
    nivel.current = 0;
    setTexto("");
    setErro(null);
    setAlturas(ALTURAS_PARADO());
    setOuvindo(true);
    escuta.current = motorDeVoz().iniciar(
      { idioma: "pt-BR", silencioMs, maximoMs },
      {
        onTexto: (acumulado) => {
          ultimaFala.current = Date.now();
          nivel.current = 1;
          setTexto(acumulado);
        },
        onFim: (fala, erroDoMotor) => {
          escuta.current = null;
          setOuvindo(false);
          if (erroDoMotor) setErro(erroDoMotor);
          terminar.current(fala, erroDoMotor);
        },
      },
    );
  }

  /** Cancela sem entregar a fala (ex.: fechar o painel). */
  function cancelar() {
    escuta.current?.cancelar();
    escuta.current = null;
    setOuvindo(false);
  }

  return {
    suporte,
    ouvindo,
    texto,
    erro,
    setErro,
    alturas,
    falar,
    parar,
    cancelar,
  };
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
