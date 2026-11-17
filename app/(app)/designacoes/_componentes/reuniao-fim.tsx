"use client";

import { useEditando } from "./edicao-semana";
import { useState, useTransition } from "react";
import { CircleAlert, LoaderCircle, PencilLine, Save } from "lucide-react";
import type { Parte, PessoaDesignavel } from "@/lib/designacoes/tipos";
import { salvarReuniao } from "../actions";
import { EscolherPessoa, nomeDe } from "./escolher-pessoa";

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
        { secao: "publica", tipo: "discurso_publico", tema: v.tema, ...discurso },
        visita
          ? { secao: "sentinela", tipo: "discurso_superintendente" }
          : { secao: "sentinela", tipo: "leitor_sentinela", designado_id: v.leitor },
      ]);
      if (r.ok) setEditando(false);
      else setErro(r.mensagem);
    });
  }

  if (!editando) {
    const s = deParte(salvas);
    const orador = visita ? nomeSuper : s.externo ? s.oradorExterno : nomeDe(pessoas, s.orador);
    return (
      <section className="card overflow-hidden">
        {salvas.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">Ainda não há designações para esta semana.</p>
        ) : (
          <ul className="divide-y divide-slate-100 pb-2">
            <Item rotulo="Presidente" nome={nomeDe(pessoas, s.presidente)} />
            <Item
              rotulo="Discurso público · 30 min"
              nome={orador}
              detalhe={s.tema ? `“${s.tema}”` : undefined}
              extra={!visita && s.externo ? "de outra congregação" : undefined}
            />
            <Item
              rotulo={`Estudo de A Sentinela · ${visita ? 30 : 60} min`}
              nome={visita ? "Sem leitor nesta semana" : nomeDe(pessoas, s.leitor)}
              prefixo={visita ? undefined : "Leitor:"}
              neutro={visita}
            />
            {visita && <Item rotulo="Discurso do superintendente de circuito · 30 min" nome={nomeSuper} />}
          </ul>
        )}
        {podeEditar && (salvas.length === 0 || varias) && (
          <div className="border-t border-slate-100 px-4 py-3 sm:px-5">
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
        <button type="button" onClick={() => {
            setV(deParte(salvas));
            setEditando(false);
          }} disabled={salvando} className="btn-secondary">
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

function Item({
  rotulo,
  nome,
  detalhe,
  extra,
  prefixo,
  neutro,
}: {
  rotulo: string;
  nome: string | null;
  detalhe?: string;
  extra?: string;
  prefixo?: string;
  neutro?: boolean;
}) {
  // Destaque da linha: hover no computador; no celular, ao tocar (toque de novo tira).
  const [marcada, setMarcada] = useState(false);
  return (
    <li
      onClick={() => setMarcada((m) => !m)}
      className={`flex cursor-pointer flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3 transition-colors hover:bg-primaria-50 sm:px-5 ${
        marcada ? "bg-primaria-100/70" : ""
      }`}
    >
      <span className="text-sm text-slate-700">
        {rotulo}
        {detalhe && <span className="block text-slate-500">{detalhe}</span>}
      </span>
      <span className={`text-sm ${nome && !neutro ? "font-medium text-slate-900" : "text-slate-400"}`}>
        {prefixo && nome && !neutro ? <span className="font-normal text-slate-500">{prefixo} </span> : null}
        {nome ?? "A designar"}
        {extra && <span className="block text-right text-xs font-normal text-slate-500">{extra}</span>}
      </span>
    </li>
  );
}
