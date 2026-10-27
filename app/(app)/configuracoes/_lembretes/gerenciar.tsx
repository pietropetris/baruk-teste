"use client";

import { useState } from "react";
import Link from "next/link";
import { BellRing, ChevronRight, CircleAlert, CircleCheck, Clock, LoaderCircle, Plus, X } from "lucide-react";
import { Interruptor } from "../../_visao/interruptor";
import {
  AREAS_SERVO,
  HORAS_LEMBRETE,
  INTERVALO_HORAS,
  MAX_EXTRAS,
  ROTULO_INSISTENCIA,
  definicaoLembrete,
  diasDoLembrete,
  rotuloDia,
  type AreaServo,
  type ConfigLembrete,
  type Horario,
  type Insistencia,
  type Papel,
  type ServoComArea,
  type TipoLembrete,
} from "@/lib/notificacoes/funcoes";
import { formatarDataHora } from "@/lib/mes";
import { alternarAreaPropria, responderLembrete, salvarLembreteFuncao } from "./actions";

// Lembretes das funções (migrações 022 e 023): cada lembrete com o seu horário,
// repetições e "continuar me lembrando". Grava a cada mudança, como o card
// Notificações.

export type ItemLembrete = {
  tipo: TipoLembrete;
  papel: Papel;
  /** Servo dono do lembrete (pode ir para a área própria dele); null = fica sempre em Configurações. */
  grupo: ServoComArea | null;
  config: ConfigLembrete;
  /** Ciclo em andamento (semana, mês ou trimestre). */
  ciclo: { referencia: string; rotulo: string };
  /** Já teve aviso neste ciclo e a pessoa ainda não respondeu "Já fiz". */
  pendente: boolean;
  concluidoEm: string | null;
};

/**
 * Card de Configurações. Os lembretes do servo de contas e do servo de
 * publicações ficam num grupo com o interruptor "Mostrar numa área própria"
 * (só aqui, não na área); ligado, o grupo vira um link para a área.
 */
export function GerenciarLembretes({
  itens,
  areas,
  secretario,
}: {
  itens: ItemLembrete[];
  areas: ServoComArea[];
  /** Para o secretário, a área é uma aba da Visão Congregacional. */
  secretario: boolean;
}) {
  const grupos = AREAS_SERVO.filter((a) => itens.some((i) => i.grupo === a.servo));
  const outros = itens.filter((i) => i.grupo === null);

  return (
    <section id="lembretes" className="card scroll-mt-20 overflow-hidden">
      <div className="px-5 pt-5 sm:px-6">
        <h2 className="flex items-center gap-2 font-semibold">
          <BellRing className="size-4 text-primaria-600" />
          Lembretes da função
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Lembretes da sua função, separados dos lembretes do relatório. Chegam pelos canais ativados em
          Notificações (horário de Brasília).
        </p>
      </div>
      <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
        {grupos.map((area) => (
          <GrupoServo
            key={area.servo}
            area={area}
            itens={itens.filter((i) => i.grupo === area.servo)}
            ativa={areas.includes(area.servo)}
            href={secretario ? area.hrefSecretario : area.href}
            secretario={secretario}
          />
        ))}
        {outros.length > 0 && (
          <>
            {grupos.length > 0 && (
              <p className="bg-slate-50/60 px-5 py-3 text-sm font-medium text-slate-900 sm:px-6">Outras funções</p>
            )}
            <ListaLembretes itens={outros} />
          </>
        )}
      </div>
    </section>
  );
}

function GrupoServo({
  area,
  itens,
  ativa: ativaInicial,
  href,
  secretario,
}: {
  area: AreaServo;
  itens: ItemLembrete[];
  ativa: boolean;
  href: string;
  secretario: boolean;
}) {
  const [ativa, setAtiva] = useState(ativaInicial);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const id = `area-${area.servo}`;

  async function alternar(ligar: boolean) {
    setAtiva(ligar);
    setOcupado(true);
    setErro(null);
    const r = await alternarAreaPropria(area.servo, ligar);
    if (!r.ok) {
      setAtiva(!ligar);
      setErro(r.mensagem);
    }
    setOcupado(false);
  }

  return (
    <div>
      <div className="space-y-2 bg-slate-50/60 px-5 py-3 sm:px-6">
        <p className="text-sm font-medium text-slate-900">{area.titulo}</p>
        <div className="flex items-center gap-3">
          <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer text-sm text-slate-600">
            Mostrar numa área própria
            <span className="block text-xs text-slate-500">
              {secretario
                ? `Os lembretes saem daqui e ficam na aba ${area.rotulo} da Visão Congregacional.`
                : `Os lembretes saem daqui e ficam no item ${area.rotulo} do menu.`}
            </span>
          </label>
          {ocupado ? (
            <LoaderCircle className="size-5 shrink-0 animate-spin text-slate-400" />
          ) : (
            <Interruptor id={id} ligado={ativa} aoMudar={alternar} />
          )}
        </div>
        {erro && (
          <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
            <CircleAlert className="size-4 shrink-0" />
            {erro}
          </p>
        )}
      </div>
      {ativa ? (
        <Link
          href={href}
          className="flex items-center gap-3 border-t border-slate-100 px-5 py-3.5 text-sm font-medium text-primaria-700 transition hover:bg-slate-50 sm:px-6"
        >
          <span className="flex-1">
            Abrir {area.rotulo}
            {itens.some((i) => i.pendente && i.config.ativo) && (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-800">
                pendente
              </span>
            )}
          </span>
          <ChevronRight className="size-4 shrink-0 text-slate-300" />
        </Link>
      ) : (
        <div className="border-t border-slate-100">
          <ListaLembretes itens={itens} />
        </div>
      )}
    </div>
  );
}

/** Os lembretes, um abaixo do outro (card de Configurações e áreas próprias). */
export function ListaLembretes({ itens }: { itens: ItemLembrete[] }) {
  return (
    <div className="divide-y divide-slate-100">
      {itens.map((item) => (
        <Lembrete key={item.tipo} item={item} />
      ))}
    </div>
  );
}

function Lembrete({ item }: { item: ItemLembrete }) {
  const def = definicaoLembrete(item.tipo);
  const [config, setConfig] = useState(item.config);
  const [repeticoes, setRepeticoes] = useState(item.config.extras.length > 0);
  const [erro, setErro] = useState<string | null>(null);
  const [respondendo, setRespondendo] = useState(false);
  const completo = item.papel === "completo";
  const id = `lembrete-${item.tipo}`;
  const diasPrincipais = diasDoLembrete(item.tipo, true);

  async function alterar(mudanca: Partial<ConfigLembrete>) {
    const anterior = config;
    const nova = { ...config, ...mudanca };
    setConfig(nova);
    setErro(null);
    const r = await salvarLembreteFuncao(item.tipo, nova);
    if (!r.ok) {
      setConfig(anterior);
      setRepeticoes(anterior.extras.length > 0);
      setErro(r.mensagem);
    }
  }

  function alternarRepeticoes(ligar: boolean) {
    setRepeticoes(ligar);
    if (ligar && config.extras.length === 0) alterar({ extras: [novaRepeticao(config)] });
    if (!ligar && config.extras.length > 0) alterar({ extras: [] });
  }

  function mudarExtra(i: number, mudanca: Partial<Horario>) {
    alterar({ extras: config.extras.map((h, j) => (j === i ? { ...h, ...mudanca } : h)) });
  }

  function removerExtra(i: number) {
    const extras = config.extras.filter((_, j) => j !== i);
    if (extras.length === 0) setRepeticoes(false);
    alterar({ extras });
  }

  async function responder(resposta: "feito" | "adiar") {
    setRespondendo(true);
    setErro(null);
    const r = await responderLembrete(item.tipo, item.ciclo.referencia, resposta);
    if (!r.ok) setErro(r.mensagem);
    setRespondendo(false);
  }

  return (
    <div className="space-y-3 px-5 py-4 sm:px-6">
      <div className="flex items-start gap-3">
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer text-sm">
          <span className={`flex flex-wrap items-center gap-2 font-medium ${config.ativo ? "text-slate-900" : "text-slate-500"}`}>
            {def.rotulo}
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-600">
              {def.frequencia}
            </span>
          </span>
          <span className="block text-slate-500">
            {item.papel === "simples" ? "Um aviso por mês, no dia e horário que você escolher." : def.descricao}
          </span>
        </label>
        <Interruptor id={id} ligado={config.ativo} aoMudar={(ativo) => alterar({ ativo })} />
      </div>

      {config.ativo && (
        <>
          {item.pendente && (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
              <p className="flex items-start gap-2">
                <Clock className="mt-0.5 size-4 shrink-0" />
                Lembrete {item.ciclo.rotulo} pendente.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => responder("feito")} disabled={respondendo} className="btn-primary">
                  {respondendo ? <LoaderCircle className="size-4 animate-spin" /> : <CircleCheck className="size-4" />}
                  {def.feito}
                </button>
                {config.insistir && (
                  <button type="button" onClick={() => responder("adiar")} disabled={respondendo} className="btn-secondary">
                    Me lembre de novo
                  </button>
                )}
              </div>
            </div>
          )}
          {item.concluidoEm && (
            <p className="flex items-center gap-2 text-sm text-emerald-700">
              <CircleCheck className="size-4 shrink-0" />
              {def.concluido} ({item.ciclo.rotulo.replace(/^da |^de /, "")}) em {formatarDataHora(item.concluidoEm)}.
            </p>
          )}

          <Horarios
            tipo={item.tipo}
            rotulo="Lembrete"
            horario={{ dia: config.dia, hora: config.hora }}
            dias={diasPrincipais}
            aoMudar={(h) => alterar(h)}
          />

          {completo && (
            <div className="space-y-3 rounded-lg bg-slate-50/80 px-3 py-3">
              <div className="flex items-center gap-3">
                <label htmlFor={`${id}-repeticoes`} className="min-w-0 flex-1 cursor-pointer text-sm font-medium text-slate-800">
                  Adicionar repetições de lembrete
                </label>
                <Interruptor id={`${id}-repeticoes`} ligado={repeticoes} aoMudar={alternarRepeticoes} />
              </div>
              {repeticoes && (
                <div className="space-y-2">
                  {config.extras.map((h, i) => (
                    <Horarios
                      key={i}
                      tipo={item.tipo}
                      rotulo={`Repetição ${i + 1}`}
                      horario={h}
                      dias={diasDoLembrete(item.tipo, false)}
                      aoMudar={(m) => mudarExtra(i, m)}
                      aoRemover={() => removerExtra(i)}
                    />
                  ))}
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => alterar({ extras: [...config.extras, novaRepeticao(config)] })}
                      disabled={config.extras.length >= MAX_EXTRAS}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <Plus className="size-3.5" />
                      Adicionar horário
                    </button>
                    <span className="text-xs text-slate-500">
                      {config.extras.length} de {MAX_EXTRAS}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3 border-t border-slate-200/70 pt-3">
                <label htmlFor={`${id}-insistir`} className="min-w-0 flex-1 cursor-pointer text-sm font-medium text-slate-800">
                  Continuar me lembrando até {def.ate}
                </label>
                <Interruptor id={`${id}-insistir`} ligado={config.insistir} aoMudar={(insistir) => alterar({ insistir })} />
              </div>
              {config.insistir && (
                <div className="space-y-2">
                  <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                    Insistência
                    <select
                      value={config.insistencia}
                      onChange={(e) => alterar({ insistencia: e.target.value as Insistencia })}
                      className="input w-auto py-1.5"
                    >
                      {(Object.keys(INTERVALO_HORAS) as Insistencia[]).map((n) => (
                        <option key={n} value={n}>
                          {ROTULO_INSISTENCIA[n]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-xs text-slate-500">
                    O aviso traz os botões &ldquo;{def.feitoCurto}&rdquo; e &ldquo;Me lembre de novo&rdquo; (no
                    iPhone, use os botões aqui). Sem resposta, ele volta no intervalo escolhido, nunca entre 21h e
                    8h. Ao responder &ldquo;{def.feitoCurto}&rdquo;, só volta no próximo{" "}
                    {item.tipo === "deposito" ? "horário da semana seguinte" : item.tipo === "auditoria" ? "trimestre" : "mês"}.
                  </p>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {erro && (
        <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}

/** Nova repetição: mesmo dia do principal, três horas depois (até as 22h). */
function novaRepeticao(c: ConfigLembrete): Horario {
  return { dia: c.dia, hora: Math.min(22, c.hora + 3) };
}

function Horarios({
  tipo,
  rotulo,
  horario,
  dias,
  aoMudar,
  aoRemover,
}: {
  tipo: TipoLembrete;
  rotulo: string;
  horario: Horario;
  dias: number[];
  aoMudar: (h: Partial<Horario>) => void;
  aoRemover?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
      <span className="w-full text-xs font-medium text-slate-500 sm:w-24">{rotulo}</span>
      {dias.length > 1 ? (
        <select
          value={horario.dia}
          onChange={(e) => aoMudar({ dia: Number(e.target.value) })}
          aria-label={`${rotulo}: dia`}
          className="input w-auto py-1.5"
        >
          {dias.map((d) => (
            <option key={d} value={d}>
              {rotuloDia(tipo, d)}
            </option>
          ))}
        </select>
      ) : (
        <span className="text-slate-800">{rotuloDia(tipo, horario.dia)}</span>
      )}
      às
      <select
        value={horario.hora}
        onChange={(e) => aoMudar({ hora: Number(e.target.value) })}
        aria-label={`${rotulo}: horário`}
        className="input w-auto py-1.5"
      >
        {HORAS_LEMBRETE.map((h) => (
          <option key={h} value={h}>
            {h}h
          </option>
        ))}
      </select>
      {aoRemover && (
        <button
          type="button"
          onClick={aoRemover}
          aria-label={`Remover ${rotulo.toLowerCase()}`}
          className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
