"use client";

import { useState, useTransition } from "react";
import { CircleAlert, LoaderCircle, PencilLine, Save, ShoppingCart, Trash2, UserRound } from "lucide-react";
import {
  agruparEncontros,
  horaCurta,
  localNaSemana,
  ROTULO_LOCAL,
  type Local,
  type Saida,
} from "@/lib/designacoes/campo";
import { NOMES_DIAS } from "@/lib/designacoes/semana";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import { horaTP, resumoItens, type Equipamento, type PontoTP, type ProgramacaoTP } from "@/lib/tp/tipos";
import { CampoData } from "../../_visao/campo-data";
import { LinhaMarcavel } from "../../_visao/linha-marcavel";
import { Interruptor } from "../../_visao/interruptor";
import { excluirTurno, salvarTurno } from "../../campo/actions";
import { FormTpDaSaida, type RascunhoTP } from "../../campo/_componentes/form-tp-saida";
import { excluirSaida, salvarSaida, type SaidaEnviada } from "../actions";
import { EscolherPessoa, nomeDe } from "./escolher-pessoa";

/** Saída "de mentira" só para o formulário de TP em rascunho (a janela vem do formulário). */
const vazioSaida: Saida = {
  id: 0,
  dia_semana: 6,
  horario: "08:30",
  duracao_minutos: 120,
  local: "urbano",
  alternancia_inicio: null,
  alternancia_local: null,
  dirigente_fixo_id: null,
};

const vazia = (semana: string): SaidaEnviada => ({
  grupos: [],
  dia_semana: 6,
  horario: "08:30",
  duracao_minutos: 120,
  local: "urbano",
  alternancia_inicio: semana,
  alternancia_local: "urbano",
  dirigente_fixo_id: null,
  data: null,
  descricao: null,
  visita: false,
});

/** Saídas de campo (fixas e avulsas): criar, alterar e excluir. */
export function GerenciarSaidas({
  semana,
  saidas,
  grupos,
  pessoas,
  abrirNova = false,
  aoTerminar,
  tp,
  podeEditarSaidas = true,
}: {
  semana: string;
  saidas: Saida[];
  grupos: { id: number; nome: string }[];
  pessoas: PessoaDesignavel[];
  /** Abre direto o formulário de uma saída nova. */
  abrirNova?: boolean;
  /** Chamado quando a criação termina (salvou ou cancelou). */
  aoTerminar?: () => void;
  /** Falso: só vê as saídas e inclui testemunho público (sem alterar nem excluir as saídas). */
  podeEditarSaidas?: boolean;
  /** Testemunho público durante a saída; ausente = quem edita não designa testemunho público. */
  tp?: {
    pontos: PontoTP[];
    equipamentos: Equipamento[];
    turnos: ProgramacaoTP[];
    hoje: string;
  };
}) {
  const [form, setForm] = useState<SaidaEnviada | null>(abrirNova ? vazia(semana) : null);
  const [tpForm, setTpForm] = useState<{
    chave: string;
    turno?: ProgramacaoTP;
  } | null>(null);
  // Testemunho público incluído enquanto a saída ainda é criada ou alterada (gravado junto com ela).
  const [rascunhos, setRascunhos] = useState<RascunhoTP[]>([]);
  const [novoRascunho, setNovoRascunho] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  function editar(s: Saida) {
    setErro(null);
    const irmas = s.encontro_id ? saidas.filter((x) => x.encontro_id === s.encontro_id) : [s];
    setForm({
      id: s.id,
      grupos: irmas.flatMap((x) => (x.grupo_id ? [x.grupo_id] : [])),
      dia_semana: s.dia_semana,
      horario: horaCurta(s.horario),
      duracao_minutos: s.duracao_minutos ?? 120,
      local: s.local,
      // Na alternada, o formulário pergunta o local desta semana.
      alternancia_inicio: semana,
      alternancia_local: s.local === "alternado" ? localNaSemana(s, semana) : "urbano",
      dirigente_fixo_id: s.encontro_id ? (s.encontro_dirigente_fixo_id ?? null) : s.dirigente_fixo_id,
      data: s.data ?? null,
      descricao: s.descricao ?? null,
      visita: s.visita ?? false,
    });
  }

  const executar = (acao: () => Promise<{ ok: boolean; mensagem?: string }>) =>
    iniciar(async () => {
      setErro(null);
      const r = await acao();
      if (r.ok) {
        setForm(null);
        aoTerminar?.();
      } else setErro(r.mensagem ?? "Não foi possível salvar.");
    });

  /** Salva a saída e, em seguida, os períodos de TP incluídos no formulário. */
  function salvarSaidaComTp(f: SaidaEnviada) {
    iniciar(async () => {
      setErro(null);
      const r = await salvarSaida(f);
      if (!r.ok) return setErro(r.mensagem);
      const id = r.id;
      const falhas: string[] = [];
      const restantes: RascunhoTP[] = [];
      for (const d of rascunhos) {
        if (id === undefined) break;
        const t = await salvarTurno({
          ponto: d.ponto,
          itens: d.itens,
          fixo: !f.data,
          data: null,
          dia: f.dia_semana,
          inicio: d.inicio,
          fim: d.fim,
          desde: !f.data && tp ? tp.hoje : null,
          ate: null,
          saida: id,
          semanaSaida: null,
          pessoas: d.pessoas,
        });
        if (!t.ok) {
          falhas.push(`${d.inicio}–${d.fim}: ${t.mensagem}`);
          restantes.push(d);
        }
      }
      if (falhas.length === 0) {
        setRascunhos([]);
        setNovoRascunho(false);
        setForm(null);
        aoTerminar?.();
        return;
      }
      // A saída já foi salva: o formulário passa a alterá-la (sem duplicar) e guarda só o que falhou.
      setForm({ ...f, id });
      setRascunhos(restantes);
      setErro(`A saída foi salva, mas o testemunho público não: ${falhas.join(" · ")}`);
    });
  }

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold tracking-widest text-primaria-700/80 uppercase">Saídas de campo</h2>

      {!form && (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm">
          {saidas.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">Nenhuma saída cadastrada.</li>}
          {agruparEncontros([
            ...saidas.filter((x) => !x.data),
            ...saidas.filter((x) => x.data).sort((a, b) => (a.data ?? "").localeCompare(b.data ?? "")),
          ]).map((enc) => {
            const s = enc.saidas[0];
            const nomes = enc.saidas.flatMap((x) => {
              const n = grupos.find((g) => g.id === x.grupo_id)?.nome;
              return n ? [n] : [];
            });
            const fixoDaSaida = s.encontro_id ? s.encontro_dirigente_fixo_id : s.dirigente_fixo_id;
            return (
              <LinhaMarcavel
                key={enc.chave}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 text-sm"
              >
                <span>
                  <span className="font-medium">
                    {s.data ? `${s.data.split("-").reverse().join("/")} · ` : ""}
                    {NOMES_DIAS[s.dia_semana]} · {horaCurta(s.horario)}
                  </span>{" "}
                  {s.data && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                      {s.visita ? "Visita · " : ""}Avulsa
                      {s.descricao ? ` · ${s.descricao}` : ""}
                    </span>
                  )}{" "}
                  <span className="text-slate-500">
                    · {s.local === "alternado" ? "Urbano e rural, alternando" : ROTULO_LOCAL[s.local]}
                  </span>
                  {nomes.length > 0 && (
                    <span className="block text-xs text-primaria-700">
                      {nomes.length > 1 ? "Grupos" : "Grupo"}: {nomes.join(", ")}
                    </span>
                  )}
                  {fixoDaSaida && (
                    <span className="flex items-center gap-1 text-xs text-slate-500">
                      <UserRound className="size-3" />
                      Dirigente fixo: {nomeDe(pessoas, fixoDaSaida)}
                    </span>
                  )}
                </span>
                {podeEditarSaidas && (
                  <span className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => editar(s)}
                      aria-label="Alterar saída"
                      className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <PencilLine className="size-4" />
                    </button>
                    <button
                      type="button"
                      disabled={salvando}
                      onClick={() => {
                        const quais =
                          enc.saidas.length > 1
                            ? `a saída de ${NOMES_DIAS[s.dia_semana].toLowerCase()} às ${horaCurta(s.horario)} (de todos os grupos)`
                            : `a saída de ${NOMES_DIAS[s.dia_semana].toLowerCase()} às ${horaCurta(s.horario)}`;
                        if (confirm(`Excluir ${quais}?`)) {
                          executar(async () => {
                            for (const x of enc.saidas) {
                              const resposta = await excluirSaida(x.id);
                              if (!resposta.ok) return resposta;
                            }
                            return { ok: true };
                          });
                        }
                      }}
                      aria-label="Excluir saída"
                      className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </span>
                )}
                {tp && (
                  <TpDaSaida
                    saida={s}
                    irmas={enc.saidas}
                    tp={tp}
                    pessoas={pessoas}
                    tpForm={tpForm}
                    setTpForm={setTpForm}
                    chave={enc.chave}
                    salvando={salvando}
                    executar={executar}
                  />
                )}
              </LinhaMarcavel>
            );
          })}
        </ul>
      )}

      {form && (
        <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-primaria-200">
          <div
            className="flex w-fit flex-wrap rounded-lg border border-slate-200 p-0.5 text-sm"
            role="group"
            aria-label="Tipo de saída"
          >
            {([false, true] as const).map((avulsa) => (
              <button
                key={String(avulsa)}
                type="button"
                aria-pressed={(form.data !== null && form.data !== undefined) === avulsa}
                onClick={() =>
                  setForm({
                    ...form,
                    data: avulsa ? (form.data ?? "") : null,
                    descricao: avulsa ? form.descricao : null,
                    visita: avulsa ? form.visita : false,
                    local: avulsa && form.local === "alternado" ? "urbano" : form.local,
                  })
                }
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  (form.data !== null && form.data !== undefined) === avulsa
                    ? "bg-primaria-600 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {avulsa ? "Avulsa (uma data)" : "Fixa, toda semana"}
              </button>
            ))}
          </div>
          {form.data !== null && form.data !== undefined && (
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoData
                id="saida-data"
                name="data"
                rotulo="Data da saída"
                valorInicial={form.data || null}
                permitirFuturo
                semDica
                aoMudar={(iso) => setForm((f) => (f ? { ...f, data: iso ?? "" } : f))}
              />
              <label className="space-y-1.5">
                <span className="label">
                  Ocasião <span className="font-normal text-slate-400">(opcional)</span>
                </span>
                <input
                  value={form.descricao ?? ""}
                  onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                  maxLength={80}
                  placeholder="Campanha, evento…"
                  className="input px-2.5 py-1.5"
                />
              </label>
              <label className="flex items-center gap-3 text-sm text-slate-700 sm:col-span-2">
                <Interruptor
                  ligado={Boolean(form.visita)}
                  aoMudar={(v) => setForm({ ...form, visita: v })}
                  rotulo="Programação da visita do superintendente"
                />
                Programação da visita do superintendente
              </label>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            {!(form.data !== null && form.data !== undefined) && (
              <label className="space-y-1.5">
                <span className="label">Dia</span>
                <select
                  value={form.dia_semana}
                  onChange={(e) => setForm({ ...form, dia_semana: Number(e.target.value) })}
                  className="input px-2.5 py-1.5"
                >
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                    <option key={d} value={d}>
                      {NOMES_DIAS[d]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="space-y-1.5">
              <span className="label">Horário da saída</span>
              <input
                type="time"
                value={form.horario}
                onChange={(e) => setForm({ ...form, horario: e.target.value })}
                className="input px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1.5">
              <span className="label">Duração</span>
              <select
                value={form.duracao_minutos}
                onChange={(e) => setForm({ ...form, duracao_minutos: Number(e.target.value) })}
                className="input px-2.5 py-1.5"
              >
                {[60, 90, 120, 150, 180, 240].map((m) => (
                  <option key={m} value={m}>
                    {m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`}
                  </option>
                ))}
                {![60, 90, 120, 150, 180, 240].includes(form.duracao_minutos) && (
                  <option value={form.duracao_minutos}>{form.duracao_minutos} min</option>
                )}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="label">Local de pregação</span>
              <select
                value={form.local}
                onChange={(e) =>
                  setForm({
                    ...form,
                    local: e.target.value as SaidaEnviada["local"],
                  })
                }
                className="input px-2.5 py-1.5"
              >
                <option value="urbano">Urbano</option>
                <option value="rural">Rural</option>
                {!form.data && <option value="alternado">Alternado (urbano e rural)</option>}
              </select>
            </label>
          </div>
          {form.local === "alternado" && (
            <label className="block space-y-1.5">
              <span className="label">Nesta semana o local é</span>
              <select
                value={form.alternancia_local ?? "urbano"}
                onChange={(e) =>
                  setForm({
                    ...form,
                    alternancia_inicio: semana,
                    alternancia_local: e.target.value as Local,
                  })
                }
                className="input px-2.5 py-1.5 sm:w-64"
              >
                <option value="urbano">Urbano (na semana seguinte, rural)</option>
                <option value="rural">Rural (na semana seguinte, urbano)</option>
              </select>
            </label>
          )}
          {grupos.length > 0 && (
            <div className="space-y-1.5">
              <span className="label">
                Grupos de campo <span className="font-normal text-slate-400">(opcional)</span>
              </span>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Grupos de campo da saída">
                {grupos.map((g) => {
                  const marcado = (form.grupos ?? []).includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={marcado}
                      onClick={() =>
                        setForm({
                          ...form,
                          grupos: marcado
                            ? (form.grupos ?? []).filter((x) => x !== g.id)
                            : [...(form.grupos ?? []), g.id],
                        })
                      }
                      className={`rounded-full border px-3 py-1 text-sm font-medium transition ${
                        marcado
                          ? "border-primaria-600 bg-primaria-50 text-primaria-800"
                          : "border-slate-200 bg-white text-slate-600 hover:border-primaria-300"
                      }`}
                    >
                      {g.nome}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500">
                Sem grupo: a congregação toda. Vários grupos: é a mesma saída, e cada grupo tem o seu dirigente e o seu
                território.
              </p>
            </div>
          )}
          <label className="block space-y-1.5">
            <span className="label">
              {(form.grupos ?? []).length > 1 ? "Dirigente da saída (fixo)" : "Dirigente fixo"}{" "}
              <span className="font-normal text-slate-400">(opcional)</span>
            </span>
            <EscolherPessoa
              pessoas={pessoas}
              regra="dirigente_campo"
              valor={form.dirigente_fixo_id}
              aoMudar={(id) => setForm({ ...form, dirigente_fixo_id: id })}
              rotulo="Dirigente fixo"
              vazio="Sem dirigente fixo (designar por semana)"
              className="sm:w-80"
            />
          </label>
          {tp && (
            <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/30 p-3">
              <span className="label">
                Testemunho público durante a saída <span className="font-normal text-slate-400">(opcional)</span>
              </span>
              {rascunhos.length > 0 && (
                <ul className="space-y-1">
                  {rascunhos.map((d, k) => {
                    return (
                      <li key={k} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span>
                          <span className="font-semibold text-sky-800 tabular-nums">
                            {d.inicio}–{d.fim}
                          </span>{" "}
                          {tp.pontos.find((p) => p.id === d.ponto)?.nome} · {resumoItens(d.itens)}
                          {d.pessoas.length > 0 && ` · ${d.pessoas.map((id) => nomeDe(pessoas, id)).join(" e ")}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setRascunhos((l) => l.filter((_, i) => i !== k))}
                          aria-label="Tirar este testemunho público"
                          className="flex size-7 items-center justify-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {novoRascunho ? (
                <FormTpDaSaida
                  key={rascunhos.length}
                  saida={{
                    ...vazioSaida,
                    dia_semana: form.dia_semana,
                    horario: form.horario,
                    duracao_minutos: form.duracao_minutos,
                    data: form.data || null,
                  }}
                  pontos={tp.pontos}
                  equipamentos={tp.equipamentos}
                  pessoas={pessoas}
                  hoje={tp.hoje}
                  aoFechar={() => setNovoRascunho(false)}
                  aoConfirmar={(r) => {
                    setRascunhos((l) => [...l, r]);
                    setNovoRascunho(false);
                  }}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setNovoRascunho(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-primaria-50"
                >
                  <ShoppingCart className="size-3.5" />
                  Incluir testemunho público na saída
                </button>
              )}
              <p className="text-xs text-slate-500">
                Os períodos são gravados junto com a saída, dentro do horário dela, de 15 em 15 minutos.
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={salvando}
              onClick={() => (tp && rascunhos.length > 0 ? salvarSaidaComTp(form) : executar(() => salvarSaida(form)))}
              className="btn-primary"
            >
              {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
              Salvar saída
            </button>
            <button
              type="button"
              disabled={salvando}
              onClick={() => {
                setForm(null);
                setRascunhos([]);
                setNovoRascunho(false);
                aoTerminar?.();
              }}
              className="btn-secondary"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {erro && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </section>
  );
}

/** Testemunho público durante a saída: lista os períodos e permite adicionar, alterar e excluir. */
function TpDaSaida({
  saida,
  irmas,
  tp,
  pessoas,
  tpForm,
  setTpForm,
  chave,
  salvando,
  executar,
}: {
  saida: Saida;
  irmas: Saida[];
  tp: {
    pontos: PontoTP[];
    equipamentos: Equipamento[];
    turnos: ProgramacaoTP[];
    hoje: string;
  };
  pessoas: PessoaDesignavel[];
  tpForm: { chave: string; turno?: ProgramacaoTP } | null;
  setTpForm: (v: { chave: string; turno?: ProgramacaoTP } | null) => void;
  chave: string;
  salvando: boolean;
  executar: (acao: () => Promise<{ ok: boolean; mensagem?: string }>) => void;
}) {
  const ids = irmas.map((x) => x.id);
  const periodos = tp.turnos.filter((t) => t.saida_id !== null && ids.includes(t.saida_id));
  // O período fica ligado à linha de menor id do encontro (a que não some ao mudar os grupos).
  const ancora = irmas.reduce((a, b) => (b.id < a.id ? b : a), saida);
  const aberto = tpForm?.chave === chave;
  return (
    <div className="basis-full space-y-2 border-t border-slate-200 pt-2">
      {periodos.length > 0 && (
        <ul className="space-y-1">
          {periodos.map((t) => {
            return (
              <li key={t.turno_id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-semibold text-sky-800 tabular-nums">
                    {horaTP(t.inicio)}–{horaTP(t.fim)}
                  </span>
                  <span className="text-slate-700">{t.ponto_nome}</span>
                  <span className="flex items-center gap-1 text-slate-500">
                    <ShoppingCart className="size-3" />
                    {resumoItens(t.itens)}
                  </span>
                  <span className={t.pessoas.length ? "text-slate-700" : "text-slate-400"}>
                    {t.pessoas.length ? t.pessoas.map((p) => p.nome).join(" e ") : "a designar"}
                  </span>
                </span>
                <span className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setTpForm({ chave, turno: t })}
                    aria-label="Alterar testemunho público"
                    className="flex size-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <PencilLine className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={salvando}
                    onClick={() => {
                      if (confirm("Excluir este período de testemunho público?"))
                        executar(() => excluirTurno(t.turno_id));
                    }}
                    aria-label="Excluir testemunho público"
                    className="flex size-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {aberto ? (
        <FormTpDaSaida
          key={tpForm.turno?.turno_id ?? "novo"}
          saida={ancora}
          turno={tpForm.turno}
          pontos={tp.pontos}
          equipamentos={tp.equipamentos}
          pessoas={pessoas}
          hoje={tp.hoje}
          aoFechar={() => setTpForm(null)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setTpForm({ chave })}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-primaria-50"
        >
          <ShoppingCart className="size-3.5" />
          Incluir testemunho público na saída
        </button>
      )}
    </div>
  );
}
