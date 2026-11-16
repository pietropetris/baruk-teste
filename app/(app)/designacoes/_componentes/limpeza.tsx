"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Brush, CircleAlert, LoaderCircle, Play, Plus, Trash2, X } from "lucide-react";
import { grupoDaSemana, ordenarGrupos, type GrupoLimpeza } from "@/lib/designacoes/limpeza";
import { deslocarSemana, rotuloSemana } from "@/lib/designacoes/semana";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import {
  criarGrupoLimpeza,
  definirExcecaoLimpeza,
  definirInicioLimpeza,
  excluirGrupoLimpeza,
  moverMembroLimpeza,
  removerMembroLimpeza,
  renomearGrupoLimpeza,
  trocarOrdemLimpeza,
  type Resultado,
} from "../actions";

// Limpeza do Salão: grupo da semana (rodízio ou exceção), as próximas
// semanas e, para quem edita (editores e SS), os grupos — uma pessoa fica em
// um grupo só (o banco garante) — e a semana em que o rodízio começa.

const PROXIMAS = 8;

export function Limpeza({
  semana,
  grupos,
  membros,
  inicio,
  excecoes,
  pessoas,
  podeEditar,
}: {
  semana: string;
  grupos: GrupoLimpeza[];
  /** Grupo de cada pessoa. */
  membros: Record<string, number>;
  inicio: string | null;
  /** Exceções por semana: [semana, grupo]. */
  excecoes: [string, number][];
  pessoas: PessoaDesignavel[];
  podeEditar: boolean;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const ordem = ordenarGrupos(grupos);
  const mapaExcecoes = new Map(excecoes);
  const daSemana = grupoDaSemana(ordem, inicio, mapaExcecoes, semana);
  const pelaOrdem = grupoDaSemana(ordem, inicio, new Map(), semana).grupo;
  const membrosDe = (grupo: number) =>
    pessoas.filter((p) => membros[p.id] === grupo).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const executar = (acao: () => Promise<Resultado>) =>
    iniciar(async () => {
      setErro(null);
      const r = await acao();
      if (!r.ok) setErro(r.mensagem);
    });

  const avisoErro = erro && (
    <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
      <CircleAlert className="size-4 shrink-0" />
      {erro}
    </p>
  );

  return (
    <div className="space-y-5">
      <section className="card space-y-3 p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Brush className="size-4 text-primaria-600" />
          Grupo desta semana
        </h2>
        {daSemana.grupo ? (
          <div>
            <p className="text-lg font-semibold">
              {daSemana.grupo.nome}
              {daSemana.excecao && <span className="ml-2 text-xs font-normal text-slate-500">fora do rodízio</span>}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {membrosDe(daSemana.grupo.id).map((p) => p.nome).join(", ") || "Grupo sem pessoas."}
            </p>
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            {ordem.length === 0 ? "Nenhum grupo de limpeza criado." : "O rodízio ainda não começou."}
          </p>
        )}
      </section>

      {ordem.length > 0 && inicio && (
        <section className="card overflow-hidden">
          <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold sm:px-5">Próximas semanas</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {Array.from({ length: PROXIMAS }, (_, i) => deslocarSemana(semana, i + 1)).map((s) => {
              const g = grupoDaSemana(ordem, inicio, mapaExcecoes, s);
              return (
                <li key={s} className="flex items-baseline justify-between gap-3 px-4 py-2 sm:px-5">
                  <span className="text-slate-600">{rotuloSemana(s)}</span>
                  <span className="font-medium text-slate-900">
                    {g.grupo?.nome ?? "—"}
                    {g.excecao && <span className="ml-1.5 text-xs font-normal text-slate-500">fora do rodízio</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {podeEditar && ordem.length > 0 && (
        <section className="card p-4 sm:p-5">
          <label className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-600">Nesta semana:</span>
            <select
              value={daSemana.excecao && daSemana.grupo ? String(daSemana.grupo.id) : ""}
              disabled={ocupado}
              onChange={(e) => executar(() => definirExcecaoLimpeza(semana, e.target.value ? Number(e.target.value) : null))}
              className="input w-auto px-2.5 py-1.5"
            >
              <option value="">Pelo rodízio{pelaOrdem ? ` (${pelaOrdem.nome})` : ""}</option>
              {ordem.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nome}
                </option>
              ))}
            </select>
          </label>
        </section>
      )}
      {podeEditar && (
        <Grupos
          semana={semana}
          ordem={ordem}
          inicio={inicio}
          membrosDe={membrosDe}
          membros={membros}
          pessoas={pessoas}
          ocupado={ocupado}
          executar={executar}
          erro={avisoErro}
        />
      )}
      {!podeEditar && ordem.length > 0 && (
        <section className="card divide-y divide-slate-100">
          {ordem.map((g) => (
            <div key={g.id} className="px-4 py-3 text-sm sm:px-5">
              <p className="font-medium">{g.nome}</p>
              <p className="text-slate-600">{membrosDe(g.id).map((p) => p.nome).join(", ") || "Sem pessoas."}</p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function Grupos({
  semana,
  ordem,
  inicio,
  membrosDe,
  membros,
  pessoas,
  ocupado,
  executar,
  erro,
}: {
  semana: string;
  ordem: GrupoLimpeza[];
  inicio: string | null;
  membrosDe: (grupo: number) => PessoaDesignavel[];
  membros: Record<string, number>;
  pessoas: PessoaDesignavel[];
  ocupado: boolean;
  executar: (acao: () => Promise<Resultado>) => void;
  erro: React.ReactNode;
}) {
  const [novo, setNovo] = useState("");
  const nomeGrupo = (id: number | undefined) => ordem.find((g) => g.id === id)?.nome;
  const ativos = pessoas.filter((p) => p.ativo);

  return (
    <section className="card space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="font-semibold">Grupos de limpeza</h2>
        <p className="mt-1 text-sm text-slate-500">
          Cada pessoa fica em um grupo só. O rodízio segue a ordem abaixo, um grupo por semana, e se repete sozinho.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primaria-100 bg-primaria-50/50 px-3 py-2.5 text-sm text-primaria-800">
        <span className="min-w-0 flex-1">
          {inicio && ordem.length
            ? `O rodízio começou com ${ordem[0].nome} na semana de ${rotuloSemana(inicio)}.`
            : "Escolha a semana em que o primeiro grupo limpa."}
        </span>
        {ordem.length > 0 && inicio !== semana && (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => executar(() => definirInicioLimpeza(semana))}
            className="btn-secondary py-1.5"
          >
            <Play className="size-4" />
            Começar nesta semana com {ordem[0].nome}
          </button>
        )}
      </div>

      <ul className="space-y-3">
        {ordem.map((g, i) => (
          <li key={g.id} className="space-y-2.5 rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primaria-50 text-xs font-semibold text-primaria-700">
                {i + 1}
              </span>
              <input
                defaultValue={g.nome}
                maxLength={60}
                aria-label="Nome do grupo"
                onBlur={(e) => {
                  const nome = e.target.value.trim();
                  if (nome && nome !== g.nome) executar(() => renomearGrupoLimpeza(g.id, nome));
                }}
                className="input min-w-0 flex-1 px-2.5 py-1.5 font-medium"
              />
              <span className="flex">
                <BotaoIcone
                  rotulo="Subir no rodízio"
                  desativado={ocupado || i === 0}
                  onClick={() => executar(() => trocarOrdemLimpeza(g.id, ordem[i - 1].id))}
                >
                  <ArrowUp className="size-4" />
                </BotaoIcone>
                <BotaoIcone
                  rotulo="Descer no rodízio"
                  desativado={ocupado || i === ordem.length - 1}
                  onClick={() => executar(() => trocarOrdemLimpeza(g.id, ordem[i + 1].id))}
                >
                  <ArrowDown className="size-4" />
                </BotaoIcone>
                <BotaoIcone
                  rotulo={`Excluir ${g.nome}`}
                  perigo
                  desativado={ocupado}
                  onClick={() => {
                    if (confirm(`Excluir ${g.nome}? As pessoas dele ficam sem grupo.`)) {
                      executar(() => excluirGrupoLimpeza(g.id));
                    }
                  }}
                >
                  <Trash2 className="size-4" />
                </BotaoIcone>
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {membrosDe(g.id).map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pr-1 pl-2.5 text-xs font-medium text-slate-700"
                >
                  {p.nome}
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => executar(() => removerMembroLimpeza(p.id))}
                    aria-label={`Tirar ${p.nome} do grupo`}
                    className="flex size-5 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              <select
                value=""
                disabled={ocupado}
                onChange={(e) => {
                  const id = e.target.value;
                  if (id) executar(() => moverMembroLimpeza(id, g.id));
                }}
                aria-label={`Incluir pessoa em ${g.nome}`}
                className="input w-auto px-2 py-1 text-xs"
              >
                <option value="">+ Incluir pessoa</option>
                {ativos
                  .filter((p) => membros[p.id] !== g.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                      {membros[p.id] ? ` (sai de ${nomeGrupo(membros[p.id])})` : ""}
                    </option>
                  ))}
              </select>
            </div>
          </li>
        ))}
      </ul>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!novo.trim()) return;
          executar(async () => {
            const r = await criarGrupoLimpeza(novo);
            if (r.ok) setNovo("");
            return r;
          });
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <input
          value={novo}
          onChange={(e) => setNovo(e.target.value)}
          maxLength={60}
          placeholder={`Grupo ${ordem.length + 1}`}
          aria-label="Nome do grupo novo"
          className="input w-full px-2.5 py-1.5 sm:w-56"
        />
        <button type="submit" disabled={ocupado || !novo.trim()} className="btn-secondary py-1.5">
          {ocupado ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Criar grupo
        </button>
      </form>
      {erro}
    </section>
  );
}

function BotaoIcone({
  rotulo,
  onClick,
  desativado,
  perigo,
  children,
}: {
  rotulo: string;
  onClick: () => void;
  desativado?: boolean;
  perigo?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={desativado}
      aria-label={rotulo}
      title={rotulo}
      className={`flex size-8 items-center justify-center rounded-full text-slate-400 transition disabled:opacity-30 ${
        perigo ? "hover:bg-red-50 hover:text-red-600" : "hover:bg-slate-100 hover:text-slate-700"
      }`}
    >
      {children}
    </button>
  );
}
