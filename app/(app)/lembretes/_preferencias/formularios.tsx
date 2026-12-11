"use client";

import { useState } from "react";
import { Bell, CircleAlert, CircleCheck, CirclePause, LoaderCircle, Moon, Plus, X } from "lucide-react";
import { Interruptor } from "../../_visao/interruptor";
import { DIAS_ANTES_EVENTO, MAX_DIAS_ANTES_EVENTO, MAX_LEMBRETES_EVENTO } from "@/lib/eventos";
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
    <p role="alert" className="flex items-center gap-2 px-6 pb-4 text-sm text-red-700">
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
    <select
      value={valor}
      onChange={(e) => aoMudar(Number(e.target.value))}
      aria-label={rotulo}
      className="input h-12 w-auto rounded-xl px-4 text-base"
    >
      {horas.map((h) => (
        <option key={h} value={h}>
          {h}h
        </option>
      ))}
    </select>
  );
}

const TODAS_AS_HORAS = Array.from({ length: 24 }, (_, i) => i);
const LINHA_AJUSTE = "flex flex-wrap items-center gap-3 bg-slate-50 px-6 py-4 text-base text-slate-600";

export type LembreteEvento = { dias: number; hora: number };
export type EscolhaEventos = { ativo: boolean; lembretes: LembreteEvento[] };

/** Antecedência sugerida para um lembrete novo: a primeira da lista que ainda não foi usada. */
const SUGESTOES_LEMBRETE = [7, 30, 1, 14, 60, 2, 3, 90, 21, 0, 120, 150, 180];

/** Um lembrete: antecedência (lista pronta ou "Outro número de dias") e a hora do aviso. */
function LinhaLembrete({
  lembrete,
  podeRemover,
  aoMudar,
  aoRemover,
}: {
  lembrete: LembreteEvento;
  podeRemover: boolean;
  aoMudar: (mudanca: Partial<LembreteEvento>) => void;
  aoRemover: () => void;
}) {
  const { dias, hora } = lembrete;
  const pronta = DIAS_ANTES_EVENTO.some((d) => d.valor === dias);
  const [personalizando, setPersonalizando] = useState(!pronta);
  const [texto, setTexto] = useState(String(dias));
  const outro = personalizando || !pronta;

  function confirmar() {
    const n = Number(texto);
    if (Number.isInteger(n) && n >= 0 && n <= MAX_DIAS_ANTES_EVENTO) aoMudar({ dias: n });
    else setTexto(String(dias));
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <select
        value={outro ? "outro" : dias}
        onChange={(e) => {
          if (e.target.value === "outro") {
            setPersonalizando(true);
            setTexto(String(dias));
          } else {
            setPersonalizando(false);
            aoMudar({ dias: Number(e.target.value) });
          }
        }}
        aria-label="Quando avisar"
        className="input h-12 w-auto rounded-xl px-4 text-base"
      >
        {DIAS_ANTES_EVENTO.map((d) => (
          <option key={d.valor} value={d.valor}>
            {d.rotulo}
          </option>
        ))}
        <option value="outro">Outro número de dias…</option>
      </select>
      {outro && (
        <span className="flex items-center gap-1.5">
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_DIAS_ANTES_EVENTO}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onBlur={confirmar}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), confirmar())}
            aria-label="Dias antes do evento"
            className="input h-12 w-24 rounded-xl px-4 text-base"
          />
          dias antes
        </span>
      )}
      às
      <SeletorHora valor={hora} aoMudar={(h) => aoMudar({ hora: h })} rotulo="Horário deste lembrete" />
      {podeRemover && (
        <button
          type="button"
          onClick={aoRemover}
          aria-label="Remover este lembrete"
          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

export function AvisoEventos({ inicial }: { inicial: EscolhaEventos }) {
  const { valor, mudar, erro } = useEscolha(inicial, (v) => salvarAvisoEventos(v.ativo, v.lembretes));
  const [aviso, setAviso] = useState<string | null>(null);

  function trocar(indice: number, mudanca: Partial<LembreteEvento>) {
    if (mudanca.dias !== undefined && valor.lembretes.some((l, i) => i !== indice && l.dias === mudanca.dias)) {
      setAviso("Você já tem um lembrete com essa antecedência.");
      return;
    }
    setAviso(null);
    mudar({
      lembretes: valor.lembretes.map((l, i) => (i === indice ? { ...l, ...mudanca } : l)),
    });
  }

  function adicionar() {
    const dias = SUGESTOES_LEMBRETE.find((d) => !valor.lembretes.some((l) => l.dias === d));
    if (dias === undefined) return;
    setAviso(null);
    const hora = valor.lembretes[valor.lembretes.length - 1]?.hora ?? 18;
    mudar({ lembretes: [...valor.lembretes, { dias, hora }] });
  }

  return (
    <>
      <div className="flex items-start gap-4 px-6 py-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-primaria-800">
          <Bell className="size-5" />
        </span>
        <label htmlFor="avisar-eventos" className="min-w-0 flex-1 cursor-pointer text-base">
          <span className="block text-xl leading-10 font-bold text-slate-900">Avisar sobre os eventos</span>
          <span className="mt-1 block text-slate-500">
            Até {MAX_LEMBRETES_EVENTO} lembretes por evento, de “no dia” até 6 meses antes, cada um no horário que você
            escolher.
          </span>
        </label>
        <Interruptor id="avisar-eventos" ligado={valor.ativo} aoMudar={(ativo) => mudar({ ativo })} />
      </div>
      {valor.ativo && (
        <div className="space-y-3 bg-slate-50 px-6 py-4 text-base text-slate-600">
          {valor.lembretes.map((l, i) => (
            <LinhaLembrete
              key={`${i}-${valor.lembretes.length}`}
              lembrete={l}
              podeRemover={valor.lembretes.length > 1}
              aoMudar={(m) => trocar(i, m)}
              aoRemover={() => {
                setAviso(null);
                mudar({ lembretes: valor.lembretes.filter((_, k) => k !== i) });
              }}
            />
          ))}
          {valor.lembretes.length < MAX_LEMBRETES_EVENTO && (
            <button
              type="button"
              onClick={adicionar}
              className="flex items-center gap-2 text-base font-bold text-primaria-900 hover:underline"
            >
              <Plus className="size-4" /> Adicionar lembrete
            </button>
          )}
          {aviso && <p className="text-xs text-amber-700">{aviso}</p>}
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
      <div className="flex items-start gap-4 px-6 py-5">
        <label htmlFor="avisar-designacoes" className="min-w-0 flex-1 cursor-pointer text-base">
          <span className="block text-xl font-bold text-slate-900">Resumo das minhas designações</span>
          <span className="mt-1 block text-slate-500">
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
            className="input h-12 w-auto rounded-xl px-4 text-base"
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
      <div className="flex items-start gap-4 px-6 py-5">
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer text-base">
          <span className="block text-xl font-bold text-slate-900">{titulo}</span>
          <span className="mt-1 block text-slate-500">{descricao}</span>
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
      titulo="Semana seguinte sem designações"
      descricao="Para Editores de Designações: a partir de quinta-feira, se a semana seguinte ainda não tiver partes das reuniões. Também avisa, junto com o superintendente de serviço, no dia em que começa a semana da visita do superintendente, para montar a programação de campo."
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
      <div className="flex items-start gap-4 px-6 py-5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-slate-200/70 text-slate-600">
          <Moon className="size-5" />
        </span>
        <label htmlFor="silencio-ativo" className="min-w-0 flex-1 cursor-pointer text-base">
          <span className="block text-xl font-bold text-slate-900">Não perturbe</span>
          <span className="block text-slate-500">Nenhum aviso chega neste período, todos os dias.</span>
        </label>
        <Interruptor id="silencio-ativo" ligado={valor.ativo} aoMudar={(ativo) => mudar({ ativo })} />
      </div>
      {valor.ativo && (
        <div className={LINHA_AJUSTE}>
          Das
          <SeletorHora
            valor={valor.inicio}
            aoMudar={(inicio) => mudar({ inicio })}
            rotulo="Início do silêncio"
            horas={TODAS_AS_HORAS}
          />
          às
          <SeletorHora
            valor={valor.fim}
            aoMudar={(fim) => mudar({ fim })}
            rotulo="Fim do silêncio"
            horas={TODAS_AS_HORAS}
          />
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
    <div className="space-y-4 px-6 py-5">
      <div className="flex items-start gap-4">
        <CirclePause className="mt-1 size-6 shrink-0 text-slate-600" />
        <div className="text-base">
          <p className="text-xl font-bold text-slate-900">Pausar todos os avisos</p>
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
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {PAUSAS.map((p) => (
          <button
            key={p.dias}
            type="button"
            disabled={ocupado}
            onClick={() => pausar(p.dias)}
            className="inline-flex h-12 items-center rounded-xl border-2 border-slate-200 bg-white px-5 text-base font-bold text-slate-900 transition hover:bg-slate-50 disabled:opacity-60"
          >
            {p.rotulo}
          </button>
        ))}
        {pausado && (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => pausar(null)}
            className="btn-primary h-12 rounded-xl px-5 text-base font-bold"
          >
            <CircleCheck className="size-4" />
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
