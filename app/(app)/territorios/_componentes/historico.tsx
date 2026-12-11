"use client";

import { useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";
import { NOMES_DIAS } from "@/lib/designacoes/semana";
import { carregarHistorico, type TrabalhoHistorico } from "../actions";

// Histórico de um território (migração 034). Quem só vê recebe "feito em
// [data]" por quadra/parte, sem nome (o banco já manda só isso); quem cuida
// dos territórios recebe o registro completo: dirigente, saída, casas, motivo
// de ter mudado de território e também os trabalhos não concluídos.

const dataBr = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

export function Historico({ territorio, versao }: { territorio: string; versao: number }) {
  const [linhas, setLinhas] = useState<TrabalhoHistorico[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const r = await carregarHistorico(territorio);
      if (!ativo) return;
      setErro(r.erro ?? null);
      setLinhas(r.linhas ?? []);
    })();
    return () => {
      ativo = false;
    };
  }, [territorio, versao]);

  const completo = (linhas ?? []).some((l) => l.dirigente !== null || l.diferente !== null);
  const visiveis = aberto ? (linhas ?? []) : (linhas ?? []).slice(0, 5);

  return (
    <div className="space-y-2 border-t border-slate-200 pt-3">
      <p className="flex items-center gap-2 text-sm text-slate-700">
        <History className="size-4 text-slate-400" />
        {linhas === null ? (
          <span className="flex items-center gap-1.5 text-slate-500">
            <Loader2 className="size-3.5 animate-spin" /> Carregando o histórico…
          </span>
        ) : linhas.length === 0 ? (
          <span className="text-slate-500">Ainda sem trabalho registrado.</span>
        ) : (
          <span>Histórico</span>
        )}
      </p>
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      {visiveis.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-sm">
          {visiveis.map((l, i) => (
            <li key={`${l.data}-${i}`} className="space-y-0.5 px-3 py-2">
              <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="font-medium text-slate-800">{l.unidade}</span>
                <span className="text-xs text-slate-500">
                  {l.concluida ? "Feito em " : "Parcial em "}
                  {dataBr(l.data)}
                </span>
              </p>
              {completo && (
                <p className="text-xs text-slate-500">
                  {l.dirigente ?? "Sem dirigente"}
                  {l.saida_dia != null && l.saida_horario
                    ? ` · ${NOMES_DIAS[l.saida_dia]} ${l.saida_horario.slice(0, 5)}`
                    : ""}
                  {l.feitas != null && ` · ${l.feitas} feitas, ${l.nao_encontradas ?? 0} não encontradas`}
                </p>
              )}
              {l.diferente && l.motivo && (
                <p className="text-xs text-amber-700">Trabalhou outro território: {l.motivo}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {linhas && linhas.length > 5 && (
        <button
          type="button"
          onClick={() => setAberto((a) => !a)}
          className="text-xs font-medium text-primaria-700 hover:underline"
        >
          {aberto ? "Ver menos" : `Ver todos (${linhas.length})`}
        </button>
      )}
    </div>
  );
}
