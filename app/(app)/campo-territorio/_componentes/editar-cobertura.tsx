"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, ClipboardCheck, Loader2, Undo2, X } from "lucide-react";
import { DIAS, dataBR } from "@/lib/territorios/analise";
import { CampoData } from "../../_visao/campo-data";
import {
  desfazerCobertura,
  listarCobertura,
  marcarCobertura,
  type CoberturaUnidade,
  type TerritorioLista,
} from "../actions";

/**
 * Superintendente de serviço e servo de territórios: informam, a qualquer hora, que uma quadra
 * foi feita (sempre com data e hora) ou desfazem uma cobertura. O banco confere quem pode.
 */
export function EditarCobertura({ territorios }: { territorios: TerritorioLista[] }) {
  const [aberto, setAberto] = useState(false);
  const [territorio, setTerritorio] = useState<string | null>(null);
  const [unidades, setUnidades] = useState<CoberturaUnidade[] | null>(null);
  const [marcando, setMarcando] = useState<string | null>(null);
  const [desfazendo, setDesfazendo] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<{
    ok: boolean;
    texto: string;
  } | null>(null);
  const [trabalhando, iniciar] = useTransition();

  const chave = (u: CoberturaUnidade) => u.divisao_id ?? "inteiro";

  function carregar(id: string) {
    iniciar(async () => {
      const r = await listarCobertura(id);
      if (r.erro) setMensagem({ ok: false, texto: r.erro });
      setUnidades(r.unidades ?? null);
    });
  }

  function escolher(id: string) {
    setTerritorio(id);
    setUnidades(null);
    setMarcando(null);
    setDesfazendo(null);
    setMensagem(null);
    carregar(id);
  }

  function aoMarcar(e: React.FormEvent<HTMLFormElement>, u: CoberturaUnidade) {
    e.preventDefault();
    if (!territorio) return;
    const f = new FormData(e.currentTarget);
    const data = String(f.get("data") ?? "");
    const hora = String(f.get("hora") ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      setMensagem({
        ok: false,
        texto: "Informe a data completa (dd/mm/aaaa).",
      });
      return;
    }
    setMensagem(null);
    iniciar(async () => {
      const r = await marcarCobertura(territorio, u.divisao_id, data, hora);
      setMensagem({ ok: r.ok, texto: r.mensagem });
      if (r.ok) {
        setMarcando(null);
        const l = await listarCobertura(territorio);
        setUnidades(l.unidades ?? null);
      }
    });
  }

  function aoDesfazer(u: CoberturaUnidade) {
    if (!territorio || !u.atividade_id) return;
    const id = u.atividade_id;
    iniciar(async () => {
      const r = await desfazerCobertura(id);
      setMensagem({ ok: r.ok, texto: r.mensagem });
      setDesfazendo(null);
      const l = await listarCobertura(territorio);
      setUnidades(l.unidades ?? null);
    });
  }

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="flex w-full items-center gap-3 rounded-2xl border-2 border-transparent bg-white p-4 text-left shadow-sm transition hover:border-primaria-300 focus-visible:outline-2 focus-visible:outline-primaria-600 sm:p-5"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primaria-100 text-primaria-700">
          <ClipboardCheck className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-base font-semibold text-slate-900">Editar a cobertura dos territórios</span>
          <span className="block text-xs text-slate-500">Informe ou desfaça quadras feitas, sempre com a data.</span>
        </span>
      </button>
    );
  }

  return (
    <section
      className="space-y-4 rounded-2xl border border-primaria-200 bg-white p-4 sm:p-5"
      aria-label="Editar a cobertura dos territórios"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Editar a cobertura dos territórios</h2>
          <p className="text-xs text-slate-500">
            Marcar uma quadra como feita exige a data (e a hora). As casas da quadra entram como feitas. Só o
            superintendente de serviço e o servo de territórios fazem isso.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAberto(false)}
          aria-label="Fechar"
          className="rounded p-1 text-slate-400 hover:text-slate-700"
        >
          <X className="size-5" />
        </button>
      </div>

      <ul className="flex flex-wrap gap-2" aria-label="Escolha um território">
        {territorios.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => escolher(t.id)}
              aria-pressed={territorio === t.id}
              title={t.nome ?? undefined}
              className={`min-w-12 rounded-xl border px-3 py-2 text-sm font-semibold tabular-nums transition ${
                territorio === t.id
                  ? "border-primaria-600 bg-primaria-50 text-primaria-800 ring-1 ring-primaria-600"
                  : "border-slate-200 bg-white text-slate-700 hover:border-primaria-300"
              }`}
            >
              {t.numero}
            </button>
          </li>
        ))}
      </ul>

      {mensagem && (
        <p
          role="alert"
          className={`flex items-start gap-1.5 text-sm ${mensagem.ok ? "text-primaria-700" : "text-red-700"}`}
        >
          {mensagem.ok ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
          )}
          {mensagem.texto}
        </p>
      )}
      {trabalhando && !unidades && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Carregando…
        </p>
      )}

      {unidades && (
        <ul className="divide-y divide-slate-200">
          {unidades.map((u) => {
            const k = chave(u);
            const nome = u.divisao_nome ?? "Território inteiro";
            return (
              <li key={k} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{nome}</p>
                    <p className="text-xs text-slate-500">
                      {u.atividade_id && u.data_local ? (
                        <>
                          Última cobertura: {dataBR(u.data_local)} (
                          {DIAS[((new Date(`${u.data_local}T12:00:00Z`).getUTCDay() + 6) % 7) + 1]}) ·{" "}
                          {u.manual ? "informada" : "pelo campo"} · {u.no_ciclo ? "neste ciclo" : "ciclo anterior"}
                        </>
                      ) : (
                        "Sem cobertura registrada"
                      )}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {u.atividade_id && (
                      <button
                        type="button"
                        onClick={() => setDesfazendo(desfazendo === k ? null : k)}
                        className="btn-secondary py-1.5 text-sm"
                      >
                        <Undo2 className="size-4" />
                        Desfazer
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setMarcando(marcando === k ? null : k)}
                      className="btn-primary py-1.5 text-sm"
                    >
                      <CircleCheck className="size-4" />
                      Marcar como feita
                    </button>
                  </div>
                </div>

                {desfazendo === k && u.atividade_id && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    <span>Desfazer a última cobertura de {nome}? A quadra volta a ficar pendente neste ciclo.</span>
                    <button
                      type="button"
                      onClick={() => aoDesfazer(u)}
                      disabled={trabalhando}
                      className="btn-primary py-1.5 text-sm"
                    >
                      Confirmar
                    </button>
                  </div>
                )}

                {marcando === k && (
                  <form
                    onSubmit={(e) => aoMarcar(e, u)}
                    className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                  >
                    <div className="w-44">
                      <CampoData id={`cob-data-${k}`} name="data" rotulo="Data da cobertura" semDica />
                    </div>
                    <label className="space-y-1 text-sm">
                      <span className="label">Hora</span>
                      <input type="time" name="hora" defaultValue="09:00" required className="input w-32" />
                    </label>
                    <button type="submit" disabled={trabalhando} className="btn-primary">
                      {trabalhando ? <Loader2 className="size-4 animate-spin" /> : <CircleCheck className="size-4" />}
                      Registrar
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
