"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Dices, Info, LoaderCircle, Save } from "lucide-react";
import { horaCurta } from "@/lib/designacoes/campo";
import { deslocarSemana, NOMES_DIAS, rotuloSemana } from "@/lib/designacoes/semana";
import { sortear, type AreaSorteio, type Registro, type SemanaSorteio } from "@/lib/designacoes/sorteio";
import { VAGAS_APOIO } from "@/lib/designacoes/sugestao";
import { ROTULO_EVENTO, ROTULO_PARTE, semReuniao, type Parte, type PessoaDesignavel } from "@/lib/designacoes/tipos";
import { Interruptor } from "../../_visao/interruptor";
import { salvarApoio, salvarDirigentes, salvarReuniao } from "../actions";
import { nomeDe } from "./escolher-pessoa";

const ROTULO_AREA: Record<AreaSorteio, string> = {
  meio_semana: "Meio de semana",
  fim_semana: "Fim de semana (presidente e leitor)",
  indicadores: "Indicadores e som",
  campo: "Reuniões de campo",
};

type Saida = { id: number; dirigente_fixo_id: string | null; dia_semana: number; horario: string };

/**
 * Sorteio: escolhe as semanas e o que sortear, mostra a prévia (o que mudou
 * fica destacado) e grava semana por semana com as mesmas funções da edição
 * manual, que conferem as regras no banco. O discurso público fica manual.
 */
export function Sorteio({
  de,
  n,
  atual,
  areas,
  pessoas,
  semanas,
  montadas,
  historico,
  saidas,
}: {
  de: string;
  n: number;
  atual: string;
  /** Áreas que o login pode sortear. */
  areas: AreaSorteio[];
  pessoas: PessoaDesignavel[];
  semanas: SemanaSorteio[];
  /** Semanas cujo meio de semana já foi montado (as outras usam a estrutura padrão). */
  montadas: boolean[];
  historico: Registro[];
  saidas: Saida[];
}) {
  const router = useRouter();
  const [escolhidas, setEscolhidas] = useState<Set<AreaSorteio>>(new Set(areas));
  const [manter, setManter] = useState(true);
  const [incluirIrmas, setIncluirIrmas] = useState(false);
  const [proposta, setProposta] = useState<SemanaSorteio[] | null>(null);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string }[] | null>(null);
  const [salvando, iniciar] = useTransition();
  const nome = (id: string | null | undefined) => nomeDe(pessoas, id);

  function fazerSorteio() {
    setResultado(null);
    setProposta(
      sortear({
        pessoas,
        semanas,
        historico,
        saidas,
        opcoes: { areas: escolhidas, manter, incluirIrmas },
      }),
    );
  }

  function salvar() {
    if (!proposta) return;
    iniciar(async () => {
      const mensagens: { ok: boolean; texto: string }[] = [];
      for (const s of proposta) {
        if (semReuniao(s.evento)) continue;
        const rotulo = rotuloSemana(s.semana);
        const passos: [string, () => Promise<{ ok: boolean; mensagem?: string }>][] = [];
        const linhas = (partes: Parte[]) =>
          partes.map(({ secao, tipo, minutos, designado_id, ajudante_id, tema, nome_externo }) => ({
            secao,
            tipo,
            minutos,
            designado_id,
            ajudante_id,
            tema,
            nome_externo,
          }));
        if (escolhidas.has("meio_semana")) passos.push(["meio de semana", () => salvarReuniao(s.semana, "meio_semana", linhas(s.meio))]);
        if (escolhidas.has("fim_semana")) passos.push(["fim de semana", () => salvarReuniao(s.semana, "fim_semana", linhas(s.fim))]);
        if (escolhidas.has("indicadores")) {
          passos.push([
            "indicadores e som",
            () =>
              salvarApoio(
                s.semana,
                Object.entries(s.apoio).map(([chave, id]) => {
                  const [reuniao, tipo] = chave.split(":");
                  return { reuniao, tipo, designado_id: id };
                }),
              ),
          ]);
        }
        if (escolhidas.has("campo") && Object.keys(s.campo).length) {
          passos.push([
            "campo",
            () =>
              salvarDirigentes(
                s.semana,
                Object.entries(s.campo).map(([saida, id]) => ({ saida_id: Number(saida), dirigente_id: id })),
              ),
          ]);
        }
        const falhas: string[] = [];
        for (const [area, passo] of passos) {
          const r = await passo();
          if (!r.ok) falhas.push(`${area}: ${r.mensagem}`);
        }
        mensagens.push(
          falhas.length ? { ok: false, texto: `${rotulo} — ${falhas.join("; ")}` } : { ok: true, texto: `${rotulo} — salva.` },
        );
      }
      setResultado(mensagens);
      if (mensagens.every((m) => m.ok)) setProposta(null);
      router.refresh();
    });
  }

  const opcoesSemanas = Array.from({ length: 13 }, (_, i) => deslocarSemana(atual, i));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Sorteio das designações</h1>
        <p className="mt-1 text-sm text-slate-500">
          Distribui as designações entre quem pode fazer cada parte, equilibrando por quem fez há mais tempo e misturando
          os pares do ministério. Nada é salvo antes de você conferir.
        </p>
      </div>

      <section className="card space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1.5">
            <span className="label">A partir da semana</span>
            <select
              value={de}
              onChange={(e) => router.push(`/designacoes/sorteio?de=${e.target.value}&n=${n}`)}
              className="input px-2.5 py-1.5"
            >
              {(opcoesSemanas.includes(de) ? opcoesSemanas : [de, ...opcoesSemanas]).map((s) => (
                <option key={s} value={s}>
                  Semana de {rotuloSemana(s)}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="label">Quantas semanas</span>
            <select
              value={n}
              onChange={(e) => router.push(`/designacoes/sorteio?de=${de}&n=${e.target.value}`)}
              className="input px-2.5 py-1.5"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
        </div>

        <fieldset className="space-y-2">
          <legend className="label">O que sortear</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {areas.map((a) => (
              <label key={a} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={escolhidas.has(a)}
                  onChange={(e) =>
                    setEscolhidas((atuais) => {
                      const novo = new Set(atuais);
                      if (e.target.checked) novo.add(a);
                      else novo.delete(a);
                      return novo;
                    })
                  }
                  className="size-4 accent-primaria-600"
                />
                {ROTULO_AREA[a]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-2.5">
          <label className="flex items-center gap-3 text-sm text-slate-700">
            <Interruptor ligado={manter} aoMudar={setManter} rotulo="Manter o que já foi designado" />
            Manter o que já foi designado (sorteia só os vazios)
          </label>
          {escolhidas.has("indicadores") && (
            <label className="flex items-center gap-3 text-sm text-slate-700">
              <Interruptor ligado={incluirIrmas} aoMudar={setIncluirIrmas} rotulo="Incluir irmãs no som e no microfone" />
              Incluir irmãs no som e no microfone
            </label>
          )}
        </div>

        {escolhidas.has("meio_semana") && montadas.some((m) => !m) && (
          <p className="flex items-start gap-2 rounded-lg border border-primaria-100 bg-primaria-50/60 px-3 py-2.5 text-sm text-primaria-800">
            <Info className="mt-0.5 size-4 shrink-0" />
            Semanas do meio de semana ainda não montadas usam a estrutura padrão (3 partes no ministério, 2 em Nossa vida
            cristã). Para seguir a apostila, monte as partes da semana antes (sem nomes) e depois sorteie.
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={fazerSorteio} disabled={escolhidas.size === 0 || salvando} className="btn-primary">
            <Dices className="size-4" />
            {proposta ? "Sortear de novo" : "Sortear"}
          </button>
          {proposta && (
            <button type="button" onClick={salvar} disabled={salvando} className="btn-secondary">
              {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
              {salvando ? "Salvando…" : `Salvar ${proposta.filter((s) => !semReuniao(s.evento)).length} semana(s)`}
            </button>
          )}
        </div>

        {resultado && (
          <ul className="space-y-1 text-sm">
            {resultado.map((r) => (
              <li key={r.texto} className={`flex items-start gap-1.5 ${r.ok ? "text-emerald-700" : "text-red-700"}`}>
                {r.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
                {r.texto}
              </li>
            ))}
          </ul>
        )}
      </section>

      {proposta?.map((s, i) => {
        const antes = semanas[i];
        if (semReuniao(s.evento)) {
          return (
            <section key={s.semana} className="card px-4 py-3 text-sm text-slate-500 sm:px-5">
              <span className="font-medium text-slate-700">{rotuloSemana(s.semana)}</span> — {ROTULO_EVENTO[s.evento]}: sem
              reuniões.
            </section>
          );
        }
        const novo = (atual: string | null | undefined, anterior: string | null | undefined) =>
          atual && atual !== anterior ? "font-semibold text-primaria-700" : "text-slate-900";
        const linhaParte = (p: Parte, j: number, anteriores: Parte[]) => {
          if (p.tipo === "discurso_publico" || p.tipo === "discurso_superintendente") return null;
          const a = anteriores[j];
          return (
            <li key={`${p.tipo}-${j}`} className="flex flex-wrap justify-between gap-x-3 py-1">
              <span className="text-slate-600">
                {p.tipo === "personalizada" && p.tema ? p.tema : ROTULO_PARTE[p.tipo]}
                {p.minutos ? <span className="text-slate-400"> · {p.minutos} min</span> : null}
              </span>
              <span>
                <span className={novo(p.designado_id, a?.designado_id)}>{nome(p.designado_id) ?? "—"}</span>
                {p.ajudante_id && (
                  <span className={novo(p.ajudante_id, a?.ajudante_id)}>
                    {p.tipo === "estudo_biblico" ? " · leitor: " : " / "}
                    {nome(p.ajudante_id)}
                  </span>
                )}
              </span>
            </li>
          );
        };
        return (
          <section key={s.semana} className="card space-y-3 p-4 sm:p-5">
            <h2 className="font-semibold">
              {rotuloSemana(s.semana)}
              {s.evento !== "normal" && <span className="ml-2 text-sm font-normal text-slate-500">{ROTULO_EVENTO[s.evento]}</span>}
            </h2>
            <div className="grid gap-4 text-sm lg:grid-cols-2">
              {escolhidas.has("meio_semana") && (
                <div>
                  <h3 className="text-xs font-semibold tracking-wide text-primaria-700 uppercase">Meio de semana</h3>
                  <ul className="divide-y divide-slate-100">{s.meio.map((p, j) => linhaParte(p, j, antes.meio))}</ul>
                </div>
              )}
              <div className="space-y-4">
                {escolhidas.has("fim_semana") && (
                  <div>
                    <h3 className="text-xs font-semibold tracking-wide text-primaria-700 uppercase">Fim de semana</h3>
                    <ul className="divide-y divide-slate-100">{s.fim.map((p, j) => linhaParte(p, j, antes.fim))}</ul>
                  </div>
                )}
                {escolhidas.has("indicadores") && (
                  <div>
                    <h3 className="text-xs font-semibold tracking-wide text-primaria-700 uppercase">Indicadores e som</h3>
                    {(["meio_semana", "fim_semana"] as const).map((r) => (
                      <p key={r} className="py-1">
                        <span className="text-slate-600">{r === "meio_semana" ? "Meio: " : "Fim: "}</span>
                        {VAGAS_APOIO.map((v, k) => {
                          const chave = `${r}:${v.tipo}:${v.vaga}`;
                          return (
                            <span key={chave} className={novo(s.apoio[chave], antes.apoio[chave])}>
                              {k > 0 ? ", " : ""}
                              {nome(s.apoio[chave]) ?? "—"}
                            </span>
                          );
                        })}
                      </p>
                    ))}
                  </div>
                )}
                {escolhidas.has("campo") && saidas.some((x) => !x.dirigente_fixo_id) && (
                  <div>
                    <h3 className="text-xs font-semibold tracking-wide text-primaria-700 uppercase">Campo</h3>
                    <ul>
                      {saidas
                        .filter((x) => !x.dirigente_fixo_id)
                        .map((x) => (
                          <li key={x.id} className="flex justify-between gap-3 py-1">
                            <span className="text-slate-600">
                              {NOMES_DIAS[x.dia_semana]} · {horaCurta(x.horario)}
                            </span>
                            <span className={novo(s.campo[x.id], antes.campo[x.id])}>{nome(s.campo[x.id]) ?? "—"}</span>
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      })}
      {proposta && <p className="text-xs text-slate-500">Em verde: o que o sorteio mudou. O discurso público não é sorteado.</p>}
    </div>
  );
}
