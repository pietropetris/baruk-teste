"use client";

import { useActionState, useState } from "react";
import { CalendarDays, CalendarPlus, CircleAlert, LoaderCircle, Pencil, Trash2, X } from "lucide-react";
import { CampoData } from "../../../_visao/campo-data";
import { TIPOS_EVENTO, horaCurta, nomeDoEvento, quandoDoEvento, type Evento } from "@/lib/eventos";
import { excluirEvento, salvarEvento, type EventoState } from "./actions";

// Lista de eventos da congregação e, para o secretário, o formulário de
// cadastro e edição (data, hora e tipo).

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function partesDaData(data: string) {
  const [, m, d] = data.split("-").map(Number);
  return { dia: d, mes: MESES[m - 1] };
}

export function AgendaEventos({ eventos, hoje, podeEditar }: { eventos: Evento[]; hoje: string; podeEditar: boolean }) {
  // null = fechado; 0 = novo; outro número = id do evento em edição.
  const [editando, setEditando] = useState<number | null>(null);
  const [excluindo, setExcluindo] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function excluir(e: Evento) {
    if (!window.confirm(`Excluir “${nomeDoEvento(e)}”?`)) return;
    setExcluindo(e.id);
    setErro(null);
    const r = await excluirEvento(e.id);
    if (!r.ok) setErro(r.mensagem);
    setExcluindo(null);
  }

  return (
    // Sem overflow-hidden: o calendário do campo de data abre por cima da borda do card.
    <section className="card rounded-3xl">
      <div className="flex items-center gap-3 px-6 py-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold">Próximos eventos</h2>
          <p className="mt-1 text-base text-slate-500">Os eventos da congregação, em ordem de data.</p>
        </div>
        {podeEditar && editando === null && (
          <button
            type="button"
            onClick={() => setEditando(0)}
            className="btn-primary h-12 shrink-0 rounded-xl px-5 text-base font-bold"
          >
            <CalendarPlus className="size-5" />
            <span className="hidden sm:inline">Novo evento</span>
            <span className="sr-only sm:hidden">Novo evento</span>
          </button>
        )}
      </div>

      {podeEditar && editando === 0 && (
        <div className="border-t border-slate-200 bg-slate-50/60 px-5 py-4 sm:px-6">
          <FormularioEvento aoFechar={() => setEditando(null)} />
        </div>
      )}

      {erro && (
        <p
          role="alert"
          className="flex items-center gap-2 border-t border-slate-200 px-5 py-3 text-sm text-red-700 sm:px-6"
        >
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}

      {eventos.length === 0 ? (
        <div className="flex flex-col items-center gap-4 border-t border-slate-200 px-6 py-12 text-center text-base text-slate-500">
          <CalendarDays className="size-10 text-slate-400" />
          <p>
            Nenhum evento marcado.
            {podeEditar ? " Use “Novo evento” para adicionar o primeiro." : ""}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-200 border-t border-slate-200">
          {eventos.map((e) => {
            const p = partesDaData(e.data);
            if (podeEditar && editando === e.id) {
              return (
                <li key={e.id} className="bg-slate-50/60 px-5 py-4 last:rounded-b-2xl sm:px-6">
                  <FormularioEvento evento={e} aoFechar={() => setEditando(null)} />
                </li>
              );
            }
            return (
              <li key={e.id} className="flex items-start gap-3 px-5 py-3.5 sm:px-6">
                <span className="flex w-12 shrink-0 flex-col items-center rounded-lg bg-primaria-50 py-1.5 text-primaria-700">
                  <span className="text-lg leading-none font-semibold">{p.dia}</span>
                  <span className="text-[11px] uppercase">{p.mes}</span>
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                    {nomeDoEvento(e)}
                    {e.data === hoje && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-800">
                        hoje
                      </span>
                    )}
                  </span>
                  <span className="block text-slate-500">{quandoDoEvento(e)}</span>
                  {e.observacao && <span className="block text-slate-600">{e.observacao}</span>}
                </span>
                {podeEditar && (
                  <span className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => setEditando(e.id)}
                      aria-label={`Editar ${nomeDoEvento(e)}`}
                      className="rounded-md p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => excluir(e)}
                      disabled={excluindo === e.id}
                      aria-label={`Excluir ${nomeDoEvento(e)}`}
                      className="rounded-md p-2 text-slate-400 transition hover:bg-slate-100 hover:text-red-600"
                    >
                      {excluindo === e.id ? (
                        <LoaderCircle className="size-4 animate-spin" />
                      ) : (
                        <Trash2 className="size-4" />
                      )}
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const inicial: EventoState = { status: "idle" };

function FormularioEvento({ evento, aoFechar }: { evento?: Evento; aoFechar: () => void }) {
  const [state, formAction, pending] = useActionState(async (anterior: EventoState, dados: FormData) => {
    const r = await salvarEvento(anterior, dados);
    if (r.status === "sucesso") aoFechar();
    return r;
  }, inicial);
  const v = state.status === "erro" ? state.valores : undefined;
  const sufixo = evento?.id ?? "novo";
  const [tipo, setTipo] = useState<string>(v?.tipo ?? evento?.tipo ?? "");

  return (
    <form action={formAction} className="space-y-4">
      {evento && <input type="hidden" name="id" value={evento.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`tipo-${sufixo}`} className="label">
            Tipo de evento
          </label>
          <select
            id={`tipo-${sufixo}`}
            name="tipo"
            required
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            className="input"
          >
            <option value="" disabled>
              Escolha…
            </option>
            {TIPOS_EVENTO.map((t) => (
              <option key={t.tipo} value={t.tipo}>
                {t.rotulo}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`titulo-${sufixo}`} className="label">
            Nome {tipo !== "outro" && <span className="font-normal text-slate-500">(opcional)</span>}
          </label>
          <input
            id={`titulo-${sufixo}`}
            name="titulo"
            required={tipo === "outro"}
            maxLength={120}
            defaultValue={v?.titulo ?? evento?.titulo ?? ""}
            className="input"
          />
        </div>
        <CampoData
          id={`data-${sufixo}`}
          name="data"
          rotulo="Data de início"
          semDica
          valorInicial={v?.data ?? evento?.data}
          permitirFuturo
        />
        <div>
          <label htmlFor={`hora-${sufixo}`} className="label">
            Hora de início
          </label>
          <input
            id={`hora-${sufixo}`}
            name="hora"
            type="time"
            defaultValue={v?.hora ?? (evento?.hora ? horaCurta(evento.hora) : "")}
            className="input"
          />
        </div>
        <CampoData
          id={`data-fim-${sufixo}`}
          name="data_fim"
          rotulo="Data de término"
          semDica
          valorInicial={v?.dataFim ?? evento?.data_fim}
          opcional
          permitirFuturo
        />
        <div>
          <label htmlFor={`hora-fim-${sufixo}`} className="label">
            Hora de término
          </label>
          <input
            id={`hora-fim-${sufixo}`}
            name="hora_fim"
            type="time"
            defaultValue={v?.horaFim ?? (evento?.hora_fim ? horaCurta(evento.hora_fim) : "")}
            className="input"
          />
        </div>
      </div>
      <div>
        <label htmlFor={`obs-${sufixo}`} className="label">
          Observação <span className="font-normal text-slate-500">(opcional)</span>
        </label>
        <input
          id={`obs-${sufixo}`}
          name="observacao"
          maxLength={300}
          placeholder="Local, o que levar…"
          defaultValue={v?.observacao ?? evento?.observacao ?? ""}
          className="input"
        />
      </div>

      {state.status === "erro" && (
        <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {state.mensagem}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending && <LoaderCircle className="size-4 animate-spin" />}
          {evento ? "Salvar alterações" : "Adicionar evento"}
        </button>
        <button type="button" onClick={aoFechar} disabled={pending} className="btn-secondary">
          <X className="size-4" />
          Cancelar
        </button>
      </div>
    </form>
  );
}
