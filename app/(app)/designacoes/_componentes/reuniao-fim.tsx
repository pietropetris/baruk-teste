"use client";

import { useEditando } from "./edicao-semana";
import { useState, useTransition } from "react";
import Link from "next/link";
import { BookOpen, CircleAlert, LoaderCircle, Mic, PencilLine, Save, Sparkles, User } from "lucide-react";
import type { Parte, PessoaDesignavel } from "@/lib/designacoes/tipos";
import { salvarReuniao } from "../actions";
import { EscolherPessoa, nomeDe } from "./escolher-pessoa";
import { CartaoParte, LinhaPapel } from "./reuniao-visual";

// Reunião do fim de semana: presidente, discurso público (orador da
// congregação ou de fora, com tema) e Estudo de A Sentinela (60 min, com
// leitor). Na visita do superintendente de circuito, ele faz o discurso
// público (o tema continua editável), o estudo tem 30 min e não tem leitor,
// e depois dele há mais um discurso do superintendente (30 min).
// Presidente, orador da congregação e leitor: irmãos batizados (o banco
// confere em salvar_reuniao).

type Valores = {
  presidente: string | null;
  orador: string | null;
  oradorExterno: string;
  externo: boolean;
  tema: string;
  leitor: string | null;
};

function deParte(partes: Parte[]): Valores {
  const de = (tipo: Parte["tipo"]) => partes.find((p) => p.tipo === tipo);
  const discurso = de("discurso_publico");
  return {
    presidente: de("presidente")?.designado_id ?? null,
    orador: discurso?.designado_id ?? null,
    oradorExterno: discurso?.nome_externo ?? "",
    externo: Boolean(discurso?.nome_externo && !discurso?.designado_id),
    tema: discurso?.tema ?? "",
    leitor: de("leitor_sentinela")?.designado_id ?? null,
  };
}

export function ReuniaoFim({
  semana,
  partes,
  pessoas,
  podeEditar,
  varias = false,
  visita,
  superintendente,
}: {
  semana: string;
  partes: Parte[];
  pessoas: PessoaDesignavel[];
  podeEditar: boolean;
  /** Lista de várias semanas: o botão de editar fica no próprio card. */
  varias?: boolean;
  visita: boolean;
  superintendente: string | null;
}) {
  const salvas = partes.filter((p) => p.reuniao === "fim_semana" && p.secao !== "apoio");
  const [editando, setEditando] = useEditando();
  const [v, setV] = useState<Valores>(() => deParte(salvas));
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const nomeSuper = superintendente ?? "Superintendente de circuito";

  function salvar() {
    setErro(null);
    iniciar(async () => {
      const discurso = visita
        ? { designado_id: null, nome_externo: nomeSuper }
        : v.externo
          ? { designado_id: null, nome_externo: v.oradorExterno }
          : { designado_id: v.orador, nome_externo: null };
      const r = await salvarReuniao(semana, "fim_semana", [
        { secao: "abertura", tipo: "presidente", designado_id: v.presidente },
        {
          secao: "publica",
          tipo: "discurso_publico",
          tema: v.tema,
          ...discurso,
        },
        visita
          ? { secao: "sentinela", tipo: "discurso_superintendente" }
          : {
              secao: "sentinela",
              tipo: "leitor_sentinela",
              designado_id: v.leitor,
            },
      ]);
      if (r.ok) setEditando(false);
      else setErro(r.mensagem);
    });
  }

  if (!editando) {
    const s = deParte(salvas);
    const orador = visita ? nomeSuper : s.externo ? s.oradorExterno : nomeDe(pessoas, s.orador);
    const abrirEdicao = podeEditar
      ? () => {
          setV(deParte(salvas));
          setEditando(true);
        }
      : undefined;
    const faltam = !s.presidente || (!visita && !s.leitor) || !orador;
    return (
      <section className="space-y-4">
        {salvas.length === 0 ? (
          <p className="card px-5 py-8 text-center text-sm text-slate-500">
            Ainda não há designações para esta semana.
          </p>
        ) : (
          <div className="space-y-6">
            <LinhaPapel icone={User} rotulo="Presidente" nome={nomeDe(pessoas, s.presidente)} aoEditar={abrirEdicao} />
            <ul className="space-y-3">
              <CartaoParte
                icone={Mic}
                cor="neutra"
                titulo="Discurso público"
                minutos={30}
                nome={orador}
                primeira
                detalhe={
                  [s.tema ? `“${s.tema}”` : null, !visita && s.externo ? "de outra congregação" : null]
                    .filter(Boolean)
                    .join(" · ") || undefined
                }
                aoEditar={visita ? undefined : abrirEdicao}
              />
              <CartaoParte
                icone={BookOpen}
                cor="neutra"
                titulo="Estudo de A Sentinela"
                minutos={visita ? 30 : 60}
                nome={visita ? "Sem leitor nesta semana" : nomeDe(pessoas, s.leitor)}
                prefixoSegundo=""
                ultima={!visita}
                aoEditar={visita ? undefined : abrirEdicao}
              />
              {visita && (
                <CartaoParte
                  icone={Mic}
                  cor="neutra"
                  titulo="Discurso do superintendente de circuito"
                  minutos={30}
                  nome={nomeSuper}
                  ultima
                />
              )}
            </ul>
            {abrirEdicao && faltam && (
              <Link href="/designacoes/sorteio" className="btn-primary h-12 w-full lg:hidden">
                <Sparkles className="size-4" />
                Sugerir quem falta
              </Link>
            )}
          </div>
        )}
        {podeEditar && (salvas.length === 0 || varias) && (
          <div className="px-1 py-1">
            <button
              type="button"
              onClick={() => {
                setV(deParte(salvas));
                setEditando(true);
              }}
              className="btn-secondary"
            >
              <PencilLine className="size-4" />
              {salvas.length ? "Editar designações" : "Montar designações"}
            </button>
          </div>
        )}
      </section>
    );
  }

  const linha = "flex flex-wrap items-center gap-2";
  const rotulo = "w-full text-sm font-medium text-slate-700 sm:w-56";
  return (
    <section className="card overflow-hidden ring-2 ring-primaria-200">
      <div className="space-y-4 p-4 sm:p-5">
        <div className={linha}>
          <span className={rotulo}>Presidente</span>
          <EscolherPessoa
            pessoas={pessoas}
            regra="homem_batizado"
            valor={v.presidente}
            aoMudar={(id) => setV({ ...v, presidente: id })}
            rotulo="Presidente"
            className="w-full sm:w-64"
          />
        </div>

        <div className="space-y-2 rounded-xl border border-slate-200 p-3">
          <p className="text-sm font-medium text-slate-700">Discurso público · 30 min</p>
          <div className={linha}>
            <span className={rotulo}>Orador</span>
            {visita ? (
              <span className="text-sm text-slate-600">{nomeSuper}</span>
            ) : (
              <>
                <select
                  value={v.externo ? "externo" : "local"}
                  onChange={(e) => setV({ ...v, externo: e.target.value === "externo" })}
                  aria-label="De onde é o orador"
                  className="input w-full px-2.5 py-1.5 sm:w-48"
                >
                  <option value="local">Da congregação</option>
                  <option value="externo">De outra congregação</option>
                </select>
                {v.externo ? (
                  <input
                    value={v.oradorExterno}
                    onChange={(e) => setV({ ...v, oradorExterno: e.target.value })}
                    maxLength={120}
                    placeholder="Nome do orador"
                    aria-label="Nome do orador"
                    className="input w-full px-2.5 py-1.5 sm:w-64"
                  />
                ) : (
                  <EscolherPessoa
                    pessoas={pessoas}
                    regra="homem_batizado"
                    valor={v.orador}
                    aoMudar={(id) => setV({ ...v, orador: id })}
                    rotulo="Orador"
                    className="w-full sm:w-64"
                  />
                )}
              </>
            )}
          </div>
          <div className={linha}>
            <span className={rotulo}>Tema</span>
            <input
              value={v.tema}
              onChange={(e) => setV({ ...v, tema: e.target.value })}
              maxLength={200}
              placeholder="Tema do discurso"
              aria-label="Tema do discurso público"
              className="input min-w-0 flex-1 px-2.5 py-1.5"
            />
          </div>
        </div>

        <div className={linha}>
          <span className={rotulo}>Leitor de A Sentinela</span>
          {visita ? (
            <span className="text-sm text-slate-500">Na visita, o estudo tem 30 min e não tem leitor.</span>
          ) : (
            <EscolherPessoa
              pessoas={pessoas}
              regra="homem_batizado"
              valor={v.leitor}
              aoMudar={(id) => setV({ ...v, leitor: id })}
              rotulo="Leitor de A Sentinela"
              className="w-full sm:w-64"
            />
          )}
        </div>
        {visita && (
          <p className="text-sm text-slate-600">Depois do estudo: discurso do superintendente de circuito (30 min).</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 bg-slate-50/60 px-4 py-3 sm:px-5">
        <button type="button" onClick={salvar} disabled={salvando} className="btn-primary">
          {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
          {salvando ? "Salvando…" : "Salvar"}
        </button>
        <button
          type="button"
          onClick={() => {
            setV(deParte(salvas));
            setEditando(false);
          }}
          disabled={salvando}
          className="btn-secondary"
        >
          Cancelar
        </button>
        {erro && (
          <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
            <CircleAlert className="size-4 shrink-0" />
            {erro}
          </p>
        )}
      </div>
    </section>
  );
}
