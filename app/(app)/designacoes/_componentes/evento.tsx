"use client";

import { useState, useTransition } from "react";
import { CalendarX2, CircleAlert, LoaderCircle, Save, Star } from "lucide-react";
import { ROTULO_EVENTO, semReuniao, type Evento } from "@/lib/designacoes/tipos";
import { definirEvento } from "../actions";

const EVENTOS = Object.keys(ROTULO_EVENTO) as Evento[];

/**
 * O que muda a semana inteira: visita do superintendente de circuito,
 * assembleia, congresso ou reunião especial (as três últimas cancelam as duas
 * reuniões). Quem edita as reuniões escolhe aqui; os demais veem o aviso.
 */
export function EventoSemana({
  semana,
  evento,
  superintendente,
  podeEditar,
}: {
  semana: string;
  evento: Evento;
  superintendente: string | null;
  podeEditar: boolean;
}) {
  const [escolha, setEscolha] = useState(evento);
  const [nome, setNome] = useState(superintendente ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const mudou = escolha !== evento || (escolha === "visita_superintendente" && nome !== (superintendente ?? ""));

  const aviso =
    evento === "normal" ? null : (
      <p className="flex items-center gap-2 text-sm font-medium text-primaria-800">
        {semReuniao(evento) ? <CalendarX2 className="size-4 shrink-0" /> : <Star className="size-4 shrink-0" />}
        {ROTULO_EVENTO[evento]}
        {evento === "visita_superintendente" && superintendente ? ` (${superintendente})` : ""}
        {semReuniao(evento) ? ": não há reuniões na congregação nesta semana." : ""}
      </p>
    );

  if (!podeEditar) {
    return aviso ? <div className="rounded-xl border border-primaria-100 bg-primaria-50/60 px-4 py-3">{aviso}</div> : null;
  }

  return (
    <div className="card flex flex-wrap items-end gap-3 p-4">
      <label className="space-y-1.5">
        <span className="label">Esta semana</span>
        <select
          value={escolha}
          onChange={(e) => setEscolha(e.target.value as Evento)}
          className="input min-w-64 px-2.5 py-1.5"
        >
          {EVENTOS.map((e) => (
            <option key={e} value={e}>
              {ROTULO_EVENTO[e]}
            </option>
          ))}
        </select>
      </label>
      {escolha === "visita_superintendente" && (
        <label className="min-w-0 flex-1 space-y-1.5">
          <span className="label">Superintendente de circuito</span>
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            maxLength={120}
            placeholder="Nome"
            className="input px-2.5 py-1.5"
          />
        </label>
      )}
      {mudou && (
        <button
          type="button"
          disabled={salvando}
          onClick={() =>
            iniciar(async () => {
              setErro(null);
              const r = await definirEvento(semana, escolha, nome);
              if (!r.ok) setErro(r.mensagem);
            })
          }
          className="btn-primary py-1.5"
        >
          {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          Salvar
        </button>
      )}
      {semReuniao(escolha) && (
        <p className="basis-full text-xs text-slate-500">
          As reuniões de meio e de fim de semana ficam canceladas nesta semana.
        </p>
      )}
      {escolha === "visita_superintendente" && (
        <p className="basis-full text-xs text-slate-500">
          No meio de semana, o Estudo Bíblico de Congregação dá lugar ao discurso do superintendente. No fim de semana,
          ele faz o discurso público e, depois do Estudo de A Sentinela (30 min, sem leitor), mais um discurso.
        </p>
      )}
      {erro && (
        <p role="alert" className="flex basis-full items-center gap-1.5 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}
