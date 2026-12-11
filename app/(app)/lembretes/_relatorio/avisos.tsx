"use client";

import { useState } from "react";
import { CircleAlert } from "lucide-react";
import { Interruptor } from "../../_visao/interruptor";
import {
  HORAS,
  type ChaveAviso,
  type DefinicaoAviso,
  type EscolhaAviso,
  type EscolhasAvisos,
} from "@/lib/notificacoes/avisos";
import { salvarEscolhas } from "./actions";

/**
 * Avisos do relatório mensal, cada um com o seu horário (horário de Brasília).
 * Grava a cada mudança. No celular o horário vai para uma segunda linha; no
 * computador fica numa linha só, ao lado do interruptor.
 */
export function ListaAvisos({
  definicoes,
  escolhas: escolhasIniciais,
}: {
  /** Só os avisos que a pessoa pode receber (o resumo é do secretário). */
  definicoes: DefinicaoAviso[];
  escolhas: EscolhasAvisos;
}) {
  const [escolhas, setEscolhas] = useState(escolhasIniciais);
  const [erro, setErro] = useState<string | null>(null);

  async function alterar(chave: ChaveAviso, mudanca: Partial<EscolhaAviso>) {
    const anteriores = escolhas;
    const novas = { ...escolhas, [chave]: { ...escolhas[chave], ...mudanca } };
    setEscolhas(novas);
    setErro(null);
    const r = await salvarEscolhas(novas);
    if (!r.ok) {
      setEscolhas(anteriores);
      setErro(r.mensagem);
    }
  }

  return (
    <>
      <div className="divide-y divide-slate-200">
        {definicoes.map((a) => {
          const e = escolhas[a.chave];
          const id = `aviso-${a.chave}`;
          return (
            <div
              key={a.chave}
              className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-3 px-6 py-5 sm:grid-cols-[1fr_auto_auto]"
            >
              <label htmlFor={id} className="col-start-1 row-start-1 min-w-0 cursor-pointer">
                <span className={`block text-lg font-bold ${e.ativo ? "text-slate-900" : "text-slate-500"}`}>
                  {a.rotulo}
                </span>
                <span className="block text-base text-slate-500">{a.descricao}</span>
              </label>
              <label className="col-span-2 row-start-2 flex items-center gap-3 text-base text-slate-600 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                Enviar às
                <select
                  value={e.hora}
                  disabled={!e.ativo}
                  onChange={(ev) => alterar(a.chave, { hora: Number(ev.target.value) })}
                  className="input h-12 w-auto rounded-xl px-4 text-base"
                >
                  {HORAS.map((h) => (
                    <option key={h} value={h}>
                      {h}h
                    </option>
                  ))}
                </select>
              </label>
              <div className="col-start-2 row-start-1 sm:col-start-3">
                <Interruptor id={id} ligado={e.ativo} aoMudar={(ativo) => alterar(a.chave, { ativo })} />
              </div>
            </div>
          );
        })}
      </div>
      {erro && (
        <p
          role="alert"
          className="flex items-center gap-2 border-t border-slate-200 px-5 py-3 text-sm text-red-700 sm:px-6"
        >
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </>
  );
}
