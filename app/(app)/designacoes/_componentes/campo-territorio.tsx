"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { CircleAlert, LoaderCircle, Map as IconeMapa, Save, Trash2 } from "lucide-react";
import type { Local } from "@/lib/designacoes/campo";
import { rotuloUnidade, type TerritorioDaSaida, type TerritorioOpcao } from "@/lib/territorios/tipos";
import { designarTerritorio, removerDesignacaoTerritorio } from "../actions";

// Território de uma saída de campo (migração 033): todos veem a unidade
// designada; quem designa escolhe à mão ou deixa na sequência; o dirigente
// segue para registrar o que trabalhou.

export function CampoTerritorio({
  semana,
  saidaId,
  local,
  info,
  opcoes,
  podeDesignar,
  souDirigente,
}: {
  semana: string;
  saidaId: number;
  local: Local;
  info: TerritorioDaSaida | undefined;
  opcoes: TerritorioOpcao[];
  podeDesignar: boolean;
  souDirigente: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [territorio, setTerritorio] = useState("");
  const [divisao, setDivisao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  if (!info && !podeDesignar) return null;

  const doTipo = opcoes.filter((o) => o.tipo === local);
  const escolhido = doTipo.find((o) => o.id === territorio);

  function aplicar() {
    setErro(null);
    iniciar(async () => {
      const r = await designarTerritorio(semana, saidaId, territorio || null, divisao || null);
      if (r.ok) setAberto(false);
      else setErro(r.mensagem);
    });
  }

  function remover() {
    setErro(null);
    iniciar(async () => {
      const r = await removerDesignacaoTerritorio(semana, saidaId);
      if (r.ok) setAberto(false);
      else setErro(r.mensagem);
    });
  }

  return (
    <div className="basis-full space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="flex items-center gap-1.5">
          <IconeMapa className="size-3.5 text-slate-400" />
          {info ? (
            <span className="font-medium text-slate-800">
              {rotuloUnidade(info.territorio_numero, info.territorio_nome, info.divisao_nome)}
            </span>
          ) : (
            <span className="text-slate-400">Território a designar</span>
          )}
        </span>
        {info?.trabalhado && (
          <span className={`text-xs ${info.diferente ? "text-amber-700" : "text-primaria-700"}`}>
            {info.diferente ? "Trabalhou outro território" : "Trabalhado"}
          </span>
        )}
        {info && souDirigente && !info.trabalhado && (
          <Link href="/campo-territorio" className="text-xs font-medium text-primaria-700 hover:underline">
            Registrar trabalho
          </Link>
        )}
        {info && souDirigente && info.trabalhado && (
          <Link href="/campo-territorio" className="text-xs font-medium text-primaria-700 hover:underline">
            Ver ou alterar
          </Link>
        )}
        {podeDesignar && !aberto && (
          <button
            type="button"
            onClick={() => {
              setTerritorio("");
              setDivisao("");
              setErro(null);
              setAberto(true);
            }}
            className="rounded-lg bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-800 transition hover:bg-amber-200"
          >
            {info ? "Alterar" : "Designar"}
          </button>
        )}
      </div>

      {podeDesignar && aberto && (
        <div className="space-y-3 rounded-xl border border-primaria-200 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="label">Território</span>
              <select
                value={territorio}
                onChange={(e) => {
                  setTerritorio(e.target.value);
                  setDivisao("");
                }}
                className="input px-2.5 py-1.5"
              >
                <option value="">Automático (próximo da sequência)</option>
                {doTipo.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.numero}
                    {o.nome ? ` · ${o.nome}` : ""}
                  </option>
                ))}
              </select>
            </label>
            {escolhido && escolhido.divisoes.length > 0 && (
              <label className="space-y-1">
                <span className="label">{escolhido.tipo === "rural" ? "Parte" : "Quadra"}</span>
                <select value={divisao} onChange={(e) => setDivisao(e.target.value)} className="input px-2.5 py-1.5">
                  <option value="">Território inteiro</option>
                  {escolhido.divisoes.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={aplicar} disabled={pendente} className="btn-primary py-1.5">
              {pendente ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
              Designar
            </button>
            {info && (
              <button type="button" onClick={remover} disabled={pendente} className="btn-secondary py-1.5">
                <Trash2 className="size-4" />
                Remover
              </button>
            )}
            <button type="button" onClick={() => setAberto(false)} disabled={pendente} className="btn-secondary py-1.5">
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
    </div>
  );
}
