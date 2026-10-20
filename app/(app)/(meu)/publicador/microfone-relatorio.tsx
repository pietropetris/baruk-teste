"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, LoaderCircle, Mic, Square } from "lucide-react";
import type { InterpretacaoRelatorio } from "@/lib/ia/relatorio-falado";
import { EVENTO_ENTREGA, tomarRelatorioFalado } from "@/lib/comandos/entrega";
import { AVISO_PRIVACIDADE_VOZ, OndasVoz, useCapturaVoz } from "../../_visao/captura-voz";
import { interpretarRelatorioFalado } from "./voz-actions";

/** Silêncio que encerra a gravação. */
const SILENCIO_MS = 8_000;
/** Tempo máximo de gravação. */
const MAXIMO_MS = 120_000;

/**
 * "Falar o relatório": ouve até a pessoa tocar em Parar (ou 8 s de silêncio),
 * e a IA preenche o formulário direto. Quem envia é a pessoa. Também recebe
 * a fala do assistente flutuante ("fazer meu relatório…").
 */
export function MicrofoneRelatorio({
  mes,
  onInterpretado,
}: {
  mes: string;
  onInterpretado: (r: InterpretacaoRelatorio) => void;
}) {
  const [interpretando, setInterpretando] = useState(false);
  const voz = useCapturaVoz({ silencioMs: SILENCIO_MS, maximoMs: MAXIMO_MS, onTerminar: terminar });

  async function terminar(fala: string, erro: string | null = null) {
    if (!fala) {
      voz.setErro(erro ?? "Não ouvi nada. Toque em Falar o relatório e fale perto do celular.");
      return;
    }
    setInterpretando(true);
    const r = await interpretarRelatorioFalado(fala, mes);
    setInterpretando(false);
    if (r.status === "erro") {
      voz.setErro(r.mensagem);
      return;
    }
    onInterpretado(r.interpretacao);
  }

  // Fala entregue pelo assistente flutuante para este mês (ao abrir ou com a
  // tela já aberta). O evento chama a versão atual de `terminar`.
  const terminarAtual = useRef(terminar);
  useEffect(() => {
    terminarAtual.current = terminar;
  });
  useEffect(() => {
    const receber = () => {
      const fala = tomarRelatorioFalado(mes);
      if (fala) void terminarAtual.current(fala);
    };
    receber();
    window.addEventListener(EVENTO_ENTREGA, receber);
    return () => window.removeEventListener(EVENTO_ENTREGA, receber);
  }, [mes]);

  if (interpretando) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-primaria-200 bg-primaria-50/50 p-4 text-sm font-medium text-primaria-800">
        <LoaderCircle className="size-4 shrink-0 animate-spin" />
        Preenchendo o relatório…
      </div>
    );
  }

  if (!voz.suporte) return null;

  if (!voz.ouvindo) {
    return (
      <div className="space-y-2">
        <button type="button" onClick={voz.falar} className="btn-secondary w-full sm:w-auto">
          <Mic className="size-4 text-primaria-600" />
          Falar o relatório
        </button>
        {voz.erro && (
          <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
            <CircleAlert className="size-4 shrink-0" />
            {voz.erro}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-primaria-200 bg-primaria-50/50 p-4">
      <div className="flex items-center gap-3">
        <OndasVoz alturas={voz.alturas} />
        <button type="button" onClick={voz.parar} className="btn-primary shrink-0 py-2">
          <Square className="size-4" />
          Parar
        </button>
      </div>
      <p className="text-sm text-primaria-800">
        Ouvindo… diga se participou, horas, estudos e o que quiser comentar.
      </p>
      {voz.texto && <p className="text-sm text-slate-600 italic">“{voz.texto}”</p>}
      <p className="text-xs text-slate-500">{AVISO_PRIVACIDADE_VOZ}</p>
    </div>
  );
}
