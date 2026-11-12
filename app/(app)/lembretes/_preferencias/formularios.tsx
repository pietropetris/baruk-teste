"use client";

import { useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { Interruptor } from "../../_visao/interruptor";
import { DIAS_ANTES_EVENTO } from "@/lib/eventos";
import { HORAS } from "@/lib/notificacoes/avisos";
import {
  pausarAvisos,
  salvarAvisoDesignacoes,
  salvarAvisoEditor,
  salvarAvisoEventos,
  salvarAvisoVespera,
  salvarSilencio,
  type Resultado,
} from "./actions";

// Escolhas da própria pessoa na área Lembretes. Cada mudança grava na hora; se
// o banco recusar, volta ao valor anterior e mostra o erro.

/** Estado local com gravação otimista. */
function useEscolha<T extends object>(inicial: T, gravar: (v: T) => Promise<Resultado>) {
  const [valor, setValor] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  async function mudar(mudanca: Partial<T>) {
    const anterior = valor;
    const novo = { ...valor, ...mudanca };
    setValor(novo);
    setErro(null);
    const r = await gravar(novo);
    if (!r.ok) {
      setValor(anterior);
      setErro(r.mensagem);
    }
  }
  return { valor, mudar, erro };
}

function Erro({ mensagem }: { mensagem: string | null }) {
  if (!mensagem) return null;
  return (
    <p role="alert" className="flex items-center gap-2 px-5 pb-4 text-sm text-red-700 sm:px-6">
      <CircleAlert className="size-4 shrink-0" />
      {mensagem}
    </p>
  );
}

function SeletorHora({
  valor,
  aoMudar,
  rotulo,
  horas = HORAS,
}: {
  valor: number;
  aoMudar: (h: number) => void;
  rotulo: string;
  horas?: number[];
}) {
  return (
    <select value={valor} onChange={(e) => aoMudar(Number(e.target.value))} aria-label={rotulo} className="input w-auto py-1.5">
      {horas.map((h) => (
        <option key={h} value={h}>
          {h}h
        </option>
      ))}
    </select>
  );
}

const TODAS_AS_HORAS = Array.from({ length: 24 }, (_, i) => i);
const LINHA_AJUSTE =
  "flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-sm text-slate-600 sm:px-6";

export type EscolhaEventos = { ativo: boolean; diasAntes: number; hora: number };

export function AvisoEventos({ inicial }: { inicial: EscolhaEventos }) {
  const { valor, mudar, erro } = useEscolha(inicial, (v) => salvarAvisoEventos(v.ativo, v.diasAntes, v.hora));
  return (
    <>
      <div className="flex items-start gap-3 px-5 py-4 sm:px-6">
        <label htmlFor="avisar-eventos" className="min-w-0 flex-1 cursor-pointer text-sm">
          <span className="block font-medium text-slate-900">Avisar sobre os eventos</span>
          <span className="block text-slate-500">Um aviso por evento, no horário que você escolher.</span>
        </label>
        <Interruptor id="avisar-eventos" ligado={valor.ativo} aoMudar={(ativo) => mudar({ ativo })} />
      </div>
      {valor.ativo && (
        <div className={LINHA_AJUSTE}>
          <select
            value={valor.diasAntes}
            onChange={(e) => mudar({ diasAntes: Number(e.target.value) })}
            aria-label="Quando avisar"
            className="input w-auto py-1.5"
          >
            {DIAS_ANTES_EVENTO.map((d) => (
              <option key={d.valor} value={d.valor}>
                {d.rotulo}
              </option>
            ))}
          </select>
          às
          <SeletorHora valor={valor.hora} aoMudar={(hora) => mudar({ hora })} rotulo="Horário do aviso" />
        </div>
      )}
      <Erro mensagem={erro} />
    </>
  );
}

export type EscolhaDesignacoes = { ativo: boolean; dia: number; hora: number };

export function AvisoDesignacoes({ inicial }: { inicial: EscolhaDesignacoes }) {
  const { valor, mudar, erro } = useEscolha(inicial, (v) => salvarAvisoDesignacoes(v.ativo, v.dia, v.hora));
  return (
    <>
      <div className="flex items-start gap-3 px-5 py-4 sm:px-6">
        <label htmlFor="avisar-designacoes" className="min-w-0 flex-1 cursor-pointer text-sm">
          <span className="block font-medium text-slate-900">Resumo das minhas designações</span>
          <span className="block text-slate-500">
            Um aviso por semana, só se você tiver algo: partes das reuniões, indicador, som, saída de campo (se for o
            dirigente) e limpeza do Salão. Se alguma delas mudar depois do resumo, você recebe um aviso da mudança.
          </span>
        </label>
        <Interruptor id="avisar-designacoes" ligado={valor.ativo} aoMudar={(ativo) => mudar({ ativo })} />
      </div>
      {valor.ativo && (
        <div className={LINHA_AJUSTE}>
          <select
            value={valor.dia}
            onChange={(e) => mudar({ dia: Number(e.target.value) })}
            aria-label="Quando avisar"
            className="input w-auto py-1.5"
          >
            <option value={0}>No domingo (semana seguinte)</option>
            <option value={1}>Na segunda (semana atual)</option>
          </select>
          às
          <SeletorHora valor={valor.hora} aoMudar={(hora) => mudar({ hora })} rotulo="Horário do aviso" />
        </div>
      )}
      <Erro mensagem={erro} />
    </>
  );
}

export type EscolhaHorario = { ativo: boolean; hora: number };

/** Interruptor com horário, usado pelos avisos de véspera e do Editor de Designações. */
function AvisoComHorario({
  id,
  titulo,
  descricao,
  inicial,
  gravar,
}: {
  id: string;
  titulo: string;
  descricao: string;
  inicial: EscolhaHorario;
  gravar: (ativo: boolean, hora: number) => Promise<Resultado>;
}) {
  const { valor, mudar, erro } = useEscolha(inicial, (v) => gravar(v.ativo, v.hora));
  return (
    <>
      <div className="flex items-start gap-3 border-t border-slate-100 px-5 py-4 sm:px-6">
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer text-sm">
          <span className="block font-medium text-slate-900">{titulo}</span>
          <span className="block text-slate-500">{descricao}</span>
        </label>
        <Interruptor id={id} ligado={valor.ativo} aoMudar={(ativo) => mudar({ ativo })} />
      </div>
      {valor.ativo && (
        <div className={LINHA_AJUSTE}>
          Avisar às
          <SeletorHora valor={valor.hora} aoMudar={(hora) => mudar({ hora })} rotulo={`Horário: ${titulo}`} />
        </div>
      )}
      <Erro mensagem={erro} />
    </>
  );
}

export function AvisoVespera({ inicial }: { inicial: EscolhaHorario }) {
  return (
    <AvisoComHorario
      id="avisar-vespera"
      titulo="Lembretes da saída de campo"
      descricao="Para quem dirige a saída: um aviso na véspera, com o território, e outro depois da saída para registrar o que foi trabalhado."
      inicial={inicial}
      gravar={salvarAvisoVespera}
    />
  );
}

export function AvisoEditor({ inicial }: { inicial: EscolhaHorario }) {
  return (
    <AvisoComHorario
      id="avisar-editor"
      titulo="Semana seguinte sem montar"
      descricao="Para Editores de Designações: a partir de quinta-feira, se a semana seguinte ainda não tiver partes das reuniões."
      inicial={inicial}
      gravar={salvarAvisoEditor}
    />
  );
}

export type EscolhaSilencio = { ativo: boolean; inicio: number; fim: number };

export function HorarioSilencio({ inicial }: { inicial: EscolhaSilencio }) {
  const { valor, mudar, erro } = useEscolha(inicial, (v) => salvarSilencio(v.ativo, v.inicio, v.fim));
  return (
    <>
      <div className="flex items-start gap-3 px-5 py-4 sm:px-6">
        <label htmlFor="silencio-ativo" className="min-w-0 flex-1 cursor-pointer text-sm">
          <span className="block font-medium text-slate-900">Não perturbe</span>
          <span className="block text-slate-500">Nenhum aviso chega neste período, todos os dias.</span>
        </label>
        <Interruptor id="silencio-ativo" ligado={valor.ativo} aoMudar={(ativo) => mudar({ ativo })} />
      </div>
      {valor.ativo && (
        <div className={LINHA_AJUSTE}>
          Das
          <SeletorHora valor={valor.inicio} aoMudar={(inicio) => mudar({ inicio })} rotulo="Início do silêncio" horas={TODAS_AS_HORAS} />
          às
          <SeletorHora valor={valor.fim} aoMudar={(fim) => mudar({ fim })} rotulo="Fim do silêncio" horas={TODAS_AS_HORAS} />
        </div>
      )}
      <Erro mensagem={erro} />
    </>
  );
}

const PAUSAS = [
  { dias: 1, rotulo: "Hoje" },
  { dias: 7, rotulo: "1 semana" },
  { dias: 14, rotulo: "2 semanas" },
  { dias: 30, rotulo: "1 mês" },
];

/** Pausa total. `ate` = última data da pausa já gravada, em texto (dd/mm/aaaa), se houver. */
export function PausaAvisos({ ate }: { ate: string | null }) {
  const [pausado, setPausado] = useState<{ ate: string | null } | null>(ate ? { ate } : null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function pausar(dias: number | null) {
    setOcupado(true);
    setErro(null);
    const r = await pausarAvisos(dias);
    // A data exata vem do servidor na próxima abertura da página.
    if (r.ok) setPausado(dias === null ? null : { ate: null });
    else setErro(r.mensagem);
    setOcupado(false);
  }

  return (
    <div className="space-y-3 px-5 py-4 sm:px-6">
      <div className="text-sm">
        <p className="font-medium text-slate-900">Pausar todos os avisos</p>
        <p className="text-slate-500">
          {pausado ? (
            pausado.ate ? (
              <>
                Pausados até <strong className="text-slate-800">{pausado.ate}</strong>.
              </>
            ) : (
              "Pausados."
            )
          ) : (
            "Para as férias, uma viagem ou uma semana corrida."
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {PAUSAS.map((p) => (
          <button key={p.dias} type="button" disabled={ocupado} onClick={() => pausar(p.dias)} className="btn-secondary px-3 py-1.5 text-xs">
            {p.rotulo}
          </button>
        ))}
        {pausado && (
          <button type="button" disabled={ocupado} onClick={() => pausar(null)} className="btn-primary px-3 py-1.5 text-xs">
            <CircleCheck className="size-3.5" />
            Retomar agora
          </button>
        )}
        {ocupado && <LoaderCircle className="size-4 animate-spin text-slate-400" />}
      </div>
      {erro && (
        <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}
