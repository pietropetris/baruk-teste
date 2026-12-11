"use client";

import { useState } from "react";
import {
  BookUser,
  CalendarDays,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Clock,
  Landmark,
  LoaderCircle,
  Plus,
  X,
  type LucideIcon,
} from "lucide-react";
import { TituloCartao } from "../../_administracao/titulo";
import { Interruptor } from "../../_visao/interruptor";
import {
  HORAS_LEMBRETE,
  INTERVALO_HORAS,
  MAX_EXTRAS,
  ROTULO_INSISTENCIA,
  definicaoLembrete,
  diasDoLembrete,
  rotuloDia,
  type ConfigLembrete,
  type Horario,
  type Insistencia,
  type Papel,
  type TipoLembrete,
} from "@/lib/notificacoes/funcoes";
import { formatarDataHora } from "@/lib/mes";
import { responderLembrete, salvarLembreteFuncao } from "./actions";

// Lembretes das funções (migrações 022 e 023), na aba Funções da área
// Lembretes: cada lembrete com o seu horário, repetições e "continuar me
// lembrando". Grava a cada mudança.

export type ItemLembrete = {
  tipo: TipoLembrete;
  papel: Papel;
  /** Assunto do grupo na tela ("Contas", "Publicações"). */
  assunto: string;
  config: ConfigLembrete;
  /** Ciclo em andamento (semana, mês ou trimestre). */
  ciclo: { referencia: string; rotulo: string };
  /** Já teve aviso neste ciclo e a pessoa ainda não respondeu "Já fiz". */
  pendente: boolean;
  concluidoEm: string | null;
};

/** Os lembretes agrupados por assunto, um card por assunto. */
const ICONE_ASSUNTO: Record<string, LucideIcon> = {
  Contas: CalendarDays,
  Secretaria: BookUser,
  Publicações: Landmark,
};

export function GruposLembretes({ itens }: { itens: ItemLembrete[] }) {
  const assuntos = [...new Set(itens.map((i) => i.assunto))];
  return (
    <>
      {assuntos.map((assunto) => (
        <section key={assunto} className="card overflow-hidden rounded-3xl">
          <div className="px-6 py-5">
            <TituloCartao icone={ICONE_ASSUNTO[assunto] ?? CalendarDays}>{assunto}</TituloCartao>
          </div>
          <div className="divide-y divide-slate-200 border-t border-slate-200">
            {itens
              .filter((i) => i.assunto === assunto)
              .map((item) => (
                <Lembrete key={item.tipo} item={item} />
              ))}
          </div>
        </section>
      ))}
    </>
  );
}

function Lembrete({ item }: { item: ItemLembrete }) {
  const def = definicaoLembrete(item.tipo);
  const [config, setConfig] = useState(item.config);
  const [repeticoes, setRepeticoes] = useState(item.config.extras.length > 0);
  const [erro, setErro] = useState<string | null>(null);
  const [respondendo, setRespondendo] = useState(false);
  const [aberto, setAberto] = useState(false);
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
    alterar({
      extras: config.extras.map((h, j) => (j === i ? { ...h, ...mudanca } : h)),
    });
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
    <div className="space-y-4 px-6 py-5">
      <div className="flex items-start gap-4">
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer text-base">
          <span
            className={`flex flex-wrap items-center gap-2 text-lg font-bold ${config.ativo ? "text-slate-900" : "text-slate-500"}`}
          >
            {def.rotulo}
            <span className="rounded-md bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">
              {def.frequencia}
            </span>
          </span>
          <span className="block text-slate-500">
            {config.ativo
              ? resumo(item.tipo, config)
              : item.papel === "simples"
                ? "Um aviso por mês, no dia e horário que você escolher."
                : def.descricao}
          </span>
        </label>
        <Interruptor id={id} ligado={config.ativo} aoMudar={(ativo) => alterar({ ativo })} />
      </div>

      {config.ativo && (
        <>
          {item.pendente && (
            <div className="space-y-3 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50 px-4 py-4 text-base text-amber-900">
              <p className="flex items-start gap-2">
                <Clock className="mt-0.5 size-4 shrink-0" />
                Lembrete {item.ciclo.rotulo} pendente.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => responder("feito")}
                  disabled={respondendo}
                  className="btn-primary h-12 rounded-xl px-5 text-base font-bold"
                >
                  {respondendo ? <LoaderCircle className="size-4 animate-spin" /> : <CircleCheck className="size-4" />}
                  {def.feito}
                </button>
                {config.insistir && (
                  <button
                    type="button"
                    onClick={() => responder("adiar")}
                    disabled={respondendo}
                    className="btn-secondary h-12 rounded-xl px-5 text-base font-bold"
                  >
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

          <button
            type="button"
            onClick={() => setAberto((a) => !a)}
            aria-expanded={aberto}
            aria-controls={`${id}-ajustes`}
            className="flex items-center gap-1.5 text-base font-bold text-slate-600 hover:text-slate-900"
          >
            Ajustar horários
            <ChevronDown className={`size-4 transition ${aberto ? "rotate-180" : ""}`} />
          </button>
        </>
      )}

      {config.ativo && aberto && (
        <div id={`${id}-ajustes`} className="space-y-3">
          <Horarios
            tipo={item.tipo}
            rotulo="Lembrete"
            horario={{ dia: config.dia, hora: config.hora }}
            dias={diasPrincipais}
            aoMudar={(h) => alterar(h)}
          />

          {item.tipo === "pedido_anual" && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <span className="w-full text-xs font-medium text-slate-500 sm:w-24">Mês do pedido</span>
              <select
                value={config.mes ?? 9}
                onChange={(e) => alterar({ mes: Number(e.target.value) })}
                aria-label="Mês do pedido anual"
                className="input h-12 w-auto rounded-xl px-4 text-base"
              >
                {NOMES_MESES.map((nome, i) => (
                  <option key={nome} value={i + 1}>
                    {nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          {completo && (
            <div className="space-y-3 rounded-lg bg-slate-50/80 px-3 py-3">
              <div className="flex items-center gap-3">
                <label
                  htmlFor={`${id}-repeticoes`}
                  className="min-w-0 flex-1 cursor-pointer text-sm font-medium text-slate-800"
                >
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
                      onClick={() =>
                        alterar({
                          extras: [...config.extras, novaRepeticao(config)],
                        })
                      }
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
                <label
                  htmlFor={`${id}-insistir`}
                  className="min-w-0 flex-1 cursor-pointer text-sm font-medium text-slate-800"
                >
                  Continuar me lembrando até {def.ate}
                </label>
                <Interruptor
                  id={`${id}-insistir`}
                  ligado={config.insistir}
                  aoMudar={(insistir) => alterar({ insistir })}
                />
              </div>
              {config.insistir && (
                <div className="space-y-2">
                  <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                    Insistência
                    <select
                      value={config.insistencia}
                      onChange={(e) => alterar({ insistencia: e.target.value as Insistencia })}
                      className="input h-12 w-auto rounded-xl px-4 text-base"
                    >
                      {(Object.keys(INTERVALO_HORAS) as Insistencia[]).map((n) => (
                        <option key={n} value={n}>
                          {ROTULO_INSISTENCIA[n]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-xs text-slate-500">
                    O aviso traz os botões &ldquo;{def.feitoCurto}&rdquo; e &ldquo;Me lembre de novo&rdquo; (no iPhone,
                    use os botões aqui). Sem resposta, ele volta no intervalo escolhido, nunca entre 21h e 8h. Ao
                    responder &ldquo;{def.feitoCurto}&rdquo;, só volta no próximo{" "}
                    {item.tipo === "deposito"
                      ? "horário da semana seguinte"
                      : item.tipo === "auditoria"
                        ? "trimestre"
                        : "mês"}
                    .
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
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

/** Linha de resumo do lembrete ligado ("Segunda-feira às 9h · 2 repetições"). */
const NOMES_MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

function resumo(tipo: TipoLembrete, c: ConfigLembrete): string {
  const dia = c.mes ? `Dia ${c.dia} de ${NOMES_MESES[c.mes - 1]}` : rotuloDia(tipo, c.dia);
  const partes = [`${dia} às ${c.hora}h`];
  if (c.extras.length > 0) partes.push(`${c.extras.length} ${c.extras.length === 1 ? "repetição" : "repetições"}`);
  if (c.insistir) partes.push("insiste até você responder");
  return partes.join(" · ");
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
          className="input h-12 w-auto rounded-xl px-4 text-base"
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
        className="input h-12 w-auto rounded-xl px-4 text-base"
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
