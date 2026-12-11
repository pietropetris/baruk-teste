"use client";

import { useState } from "react";
import { CalendarX, CircleAlert, CircleCheck, LoaderCircle, Undo2 } from "lucide-react";
import { horaCurta } from "@/lib/designacoes/campo";
import { rotuloDia } from "@/lib/designacoes/semana";
import { desfazerSemCampo, registrarSemCampo } from "../actions";

// Atalho do dirigente: "Não houve campo" na saída dele, sem abrir o território
// (migração 040). Vale para a semana atual e a anterior.

export type SaidaDirigida = {
  saida_id: number;
  semana: string;
  dia_semana: number;
  horario: string;
  sem_campo: boolean;
  motivo: string | null;
  com_trabalho: boolean;
};

export function SemCampo({ saidas }: { saidas: SaidaDirigida[] }) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [motivo, setMotivo] = useState<Record<string, string>>({});
  const [aberto, setAberto] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<{
    ok: boolean;
    texto: string;
  } | null>(null);
  const chave = (s: SaidaDirigida) => `${s.saida_id}-${s.semana}`;

  // Quem já registrou trabalho não precisa deste atalho.
  const lista = saidas.filter((s) => !s.com_trabalho);
  if (lista.length === 0) return null;

  async function agir(s: SaidaDirigida, fazer: () => Promise<{ ok: boolean; mensagem: string }>) {
    setOcupado(chave(s));
    setMensagem(null);
    const r = await fazer();
    setMensagem({ ok: r.ok, texto: r.mensagem });
    if (r.ok) setAberto(null);
    setOcupado(null);
  }

  return (
    <section className="card overflow-hidden">
      <div className="px-4 pt-4 pb-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <CalendarX className="size-4 text-primaria-700" /> Saídas que você dirige
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Se a saída não aconteceu ou ninguém saiu, informe aqui: o território designado volta para a sequência.
        </p>
      </div>
      <ul className="divide-y divide-slate-200 border-t border-slate-200">
        {lista.map((s) => (
          <li key={chave(s)} className="space-y-2 px-4 py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-slate-900">
                {rotuloDia(s.semana, s.dia_semana)} · {horaCurta(s.horario)}
                {s.sem_campo && (
                  <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-800">
                    Não houve campo{s.motivo ? `: ${s.motivo}` : ""}
                  </span>
                )}
              </span>
              {s.sem_campo ? (
                <button
                  type="button"
                  disabled={ocupado === chave(s)}
                  onClick={() => agir(s, () => desfazerSemCampo(s.saida_id, s.semana))}
                  className="btn-secondary py-1.5"
                >
                  {ocupado === chave(s) ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Undo2 className="size-4" />
                  )}
                  Desfazer
                </button>
              ) : aberto === chave(s) ? null : (
                <button type="button" onClick={() => setAberto(chave(s))} className="btn-secondary py-1.5">
                  Não houve campo
                </button>
              )}
            </div>
            {aberto === chave(s) && !s.sem_campo && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={motivo[chave(s)] ?? ""}
                  onChange={(e) => setMotivo((m) => ({ ...m, [chave(s)]: e.target.value }))}
                  maxLength={200}
                  placeholder="Motivo (opcional): chuva, ninguém compareceu…"
                  aria-label="Motivo de não ter havido campo"
                  className="input min-w-0 flex-1"
                />
                <button
                  type="button"
                  disabled={ocupado === chave(s)}
                  onClick={() => agir(s, () => registrarSemCampo(s.saida_id, s.semana, motivo[chave(s)] ?? ""))}
                  className="btn-primary py-1.5"
                >
                  {ocupado === chave(s) && <LoaderCircle className="size-4 animate-spin" />}
                  Confirmar
                </button>
                <button type="button" onClick={() => setAberto(null)} className="btn-secondary py-1.5">
                  Cancelar
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {mensagem && (
        <p
          role="status"
          className={`flex items-start gap-1.5 border-t border-slate-200 px-4 py-3 text-sm ${mensagem.ok ? "text-primaria-700" : "text-red-700"}`}
        >
          {mensagem.ok ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
          )}
          {mensagem.texto}
        </p>
      )}
    </section>
  );
}
