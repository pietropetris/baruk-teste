"use client";

import Link from "next/link";
import { LinhaMarcavel } from "../../_visao/linha-marcavel";
import { useState, useTransition } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarRange,
  CircleAlert,
  EllipsisVertical,
  LoaderCircle,
  Play,
  Plus,
  Trash2,
  Users,
  X,
} from "lucide-react";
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
// Layout: o card verde "Grupo desta semana" (no celular, no alto; no desktop, à direita), as abas
// "Pelo rodízio / Escolher grupo" e os grupos em cartões.

const PROXIMAS = 8;
const TITULO = "text-sm font-semibold tracking-widest text-primaria-700/80 uppercase";

export function Limpeza({
  semana,
  grupos,
  membros,
  inicio,
  excecoes,
  pessoas,
  podeEditar,
  linkVariasSemanas,
}: {
  /** Endereço de "Montar várias semanas" (só para quem edita, na visão de uma semana). */
  linkVariasSemanas?: string;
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
  const [escolhendo, setEscolhendo] = useState(daSemana.excecao);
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

  const podeComecar = podeEditar && ordem.length > 0 && !inicio;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-8">
      {/* Card verde: o grupo da semana (ou o rodízio ainda por começar). */}
      <div className="space-y-4 lg:col-start-2 lg:row-start-1">
        <section className="rounded-3xl bg-primaria-600 p-6 text-white shadow-sm" aria-label="Grupo desta semana">
          <p className="text-sm font-semibold tracking-widest text-white/80 uppercase">Grupo desta semana</p>
          {daSemana.grupo ? (
            <>
              <p className="mt-2 text-3xl font-semibold tracking-tight">{daSemana.grupo.nome}</p>
              {daSemana.excecao && <p className="mt-1 text-sm text-white/80">fora do rodízio</p>}
              <p className="mt-3 text-base leading-relaxed text-white/90">
                {membrosDe(daSemana.grupo.id)
                  .map((p) => p.nome)
                  .join(", ") || "Grupo sem pessoas."}
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 text-3xl leading-tight font-semibold tracking-tight">
                {ordem.length === 0 ? "Nenhum grupo de limpeza criado" : "Rodízio ainda não começou"}
              </p>
              {ordem.length > 0 && (
                <p className="mt-3 text-base text-white/90">Escolha a semana em que o primeiro grupo limpa.</p>
              )}
              {podeComecar && (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => executar(() => definirInicioLimpeza(semana))}
                  className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-center text-base font-semibold text-primaria-800 transition hover:bg-primaria-50 disabled:opacity-60"
                >
                  <Play className="size-4 shrink-0 fill-current" />
                  Começar nesta semana com {ordem[0].nome}
                </button>
              )}
            </>
          )}
        </section>
        {/* Desktop: "Montar várias semanas" logo abaixo do card verde (no celular fica no fim da página). */}
        {linkVariasSemanas && (
          <Link
            href={linkVariasSemanas}
            className="hidden h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-5 text-base font-semibold text-slate-900 shadow-sm transition hover:bg-primaria-50 lg:inline-flex"
          >
            <CalendarRange className="size-4" />
            Montar várias semanas
          </Link>
        )}
      </div>

      <div className="space-y-6 lg:col-start-1 lg:row-start-1">
        {podeEditar && ordem.length > 0 && (
          <section className="space-y-3" aria-label="Nesta semana">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="hidden text-base text-slate-500 lg:inline">Nesta semana</span>
              <div
                role="tablist"
                aria-label="Grupo desta semana"
                className="flex w-full gap-1 rounded-2xl bg-slate-200/60 p-1 lg:w-auto lg:min-w-80"
              >
                {[
                  { chave: false, rotulo: "Pelo rodízio" },
                  { chave: true, rotulo: "Escolher grupo" },
                ].map((a) => (
                  <button
                    key={String(a.chave)}
                    type="button"
                    role="tab"
                    aria-selected={escolhendo === a.chave}
                    disabled={ocupado}
                    onClick={() => {
                      setEscolhendo(a.chave);
                      if (!a.chave && daSemana.excecao) executar(() => definirExcecaoLimpeza(semana, null));
                    }}
                    className={`flex-1 rounded-xl px-4 py-2.5 text-base font-semibold transition ${
                      escolhendo === a.chave
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {a.rotulo}
                  </button>
                ))}
              </div>
            </div>
            {escolhendo && (
              <select
                value={daSemana.excecao && daSemana.grupo ? String(daSemana.grupo.id) : ""}
                disabled={ocupado}
                aria-label="Grupo desta semana"
                onChange={(e) =>
                  executar(() => definirExcecaoLimpeza(semana, e.target.value ? Number(e.target.value) : null))
                }
                className="input h-12 w-full px-3 text-base lg:w-80"
              >
                <option value="">
                  Escolha o grupo
                  {pelaOrdem ? ` (pelo rodízio: ${pelaOrdem.nome})` : ""}
                </option>
                {ordem.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nome}
                  </option>
                ))}
              </select>
            )}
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
          <section className="space-y-3">
            <h2 className={TITULO}>Grupos · ordem do rodízio</h2>
            <ul className="space-y-3">
              {ordem.map((g) => (
                <LinhaMarcavel key={g.id} className="flex items-start gap-3 rounded-2xl bg-white p-4 shadow-sm">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-primaria-700">
                    <Users className="size-6" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-lg font-bold">{g.nome}</p>
                    <p className="text-sm text-slate-600">
                      {membrosDe(g.id)
                        .map((p) => p.nome)
                        .join(", ") || "Sem pessoas."}
                    </p>
                  </div>
                </LinhaMarcavel>
              ))}
            </ul>
          </section>
        )}

        {ordem.length > 0 && inicio && (
          <section className="space-y-3">
            <h2 className={TITULO}>Próximas semanas</h2>
            <ul className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white text-base shadow-sm">
              {Array.from({ length: PROXIMAS }, (_, i) => deslocarSemana(semana, i + 1)).map((s) => {
                const g = grupoDaSemana(ordem, inicio, mapaExcecoes, s);
                return (
                  <LinhaMarcavel key={s} className="flex items-baseline justify-between gap-3 px-4 py-3.5 sm:px-5">
                    <span className="text-slate-600">{rotuloSemana(s)}</span>
                    <span className="font-semibold text-slate-900">
                      {g.grupo?.nome ?? "—"}
                      {g.excecao && <span className="ml-1.5 text-xs font-normal text-slate-500">fora do rodízio</span>}
                    </span>
                  </LinhaMarcavel>
                );
              })}
            </ul>
          </section>
        )}
      </div>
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
  // Celular: ⋮ abre as ações do grupo (subir, descer, excluir).
  const [menu, setMenu] = useState<number | null>(null);
  const nomeGrupo = (id: number | undefined) => ordem.find((g) => g.id === id)?.nome;
  const ativos = pessoas.filter((p) => p.ativo);

  return (
    <section className="space-y-4">
      <div>
        <h2 className={TITULO}>Grupos de limpeza · ordem do rodízio</h2>
        <p className="mt-2 text-base text-slate-500">
          Cada pessoa fica em um grupo só. O rodízio segue a ordem abaixo, um grupo por semana, e se repete sozinho.
        </p>
      </div>

      {inicio && ordem.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-primaria-50/70 px-4 py-3 text-sm text-primaria-800">
          <span className="min-w-0 flex-1">
            O rodízio começou com {ordem[0].nome} na semana de {rotuloSemana(inicio)}.
          </span>
          {inicio !== semana && (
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
      )}

      <ul className="space-y-3">
        {ordem.map((g, i) => (
          <li key={g.id} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-primaria-700">
                <Users className="size-6" />
              </span>
              <input
                defaultValue={g.nome}
                maxLength={60}
                aria-label="Nome do grupo"
                onBlur={(e) => {
                  const nome = e.target.value.trim();
                  if (nome && nome !== g.nome) executar(() => renomearGrupoLimpeza(g.id, nome));
                }}
                className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-xl font-bold text-slate-900 hover:border-slate-200 focus:border-primaria-500 focus:outline-none"
              />
              <span className="hidden sm:flex">
                <Acoes g={g} i={i} ordem={ordem} ocupado={ocupado} executar={executar} />
              </span>
              <button
                type="button"
                onClick={() => setMenu((m) => (m === g.id ? null : g.id))}
                aria-label="Ações do grupo"
                aria-expanded={menu === g.id}
                className="flex size-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 sm:hidden"
              >
                <EllipsisVertical className="size-5" />
              </button>
            </div>
            {menu === g.id && (
              <div className="flex justify-end sm:hidden">
                <Acoes g={g} i={i} ordem={ordem} ocupado={ocupado} executar={executar} />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {membrosDe(g.id).map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-2 rounded-xl bg-dourado/25 py-2 pr-2 pl-3.5 text-base font-medium text-slate-800"
                >
                  {p.nome}
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => executar(() => removerMembroLimpeza(p.id))}
                    aria-label={`Tirar ${p.nome} do grupo`}
                    className="flex size-6 items-center justify-center rounded-full text-slate-500 hover:bg-black/5 hover:text-slate-800"
                  >
                    <X className="size-4" />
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
                className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-transparent px-3.5 py-2 text-base font-medium text-slate-600 hover:border-primaria-400"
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
        className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 p-4"
      >
        <input
          value={novo}
          onChange={(e) => setNovo(e.target.value)}
          maxLength={60}
          placeholder={ordem.length === 0 ? "Nome do primeiro grupo" : "Nome do próximo grupo"}
          aria-label="Nome do grupo novo"
          className="input h-12 min-w-0 flex-1 px-3 text-base"
        />
        <button type="submit" disabled={ocupado || !novo.trim()} className="btn-primary h-12 gap-2 px-5 text-base">
          {ocupado ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Criar grupo
        </button>
      </form>
      {erro}
    </section>
  );
}

/** Subir, descer e excluir um grupo. */
function Acoes({
  g,
  i,
  ordem,
  ocupado,
  executar,
}: {
  g: GrupoLimpeza;
  i: number;
  ordem: GrupoLimpeza[];
  ocupado: boolean;
  executar: (acao: () => Promise<Resultado>) => void;
}) {
  return (
    <span className="flex">
      <BotaoIcone
        rotulo="Subir no rodízio"
        desativado={ocupado || i === 0}
        onClick={() => executar(() => trocarOrdemLimpeza(g.id, ordem[i - 1].id))}
      >
        <ArrowUp className="size-5" />
      </BotaoIcone>
      <BotaoIcone
        rotulo="Descer no rodízio"
        desativado={ocupado || i === ordem.length - 1}
        onClick={() => executar(() => trocarOrdemLimpeza(g.id, ordem[i + 1].id))}
      >
        <ArrowDown className="size-5" />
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
        <Trash2 className="size-5" />
      </BotaoIcone>
    </span>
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
      className={`flex size-10 items-center justify-center rounded-full transition disabled:opacity-30 ${
        perigo
          ? "text-red-700/80 hover:bg-red-50 hover:text-red-700"
          : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      }`}
    >
      {children}
    </button>
  );
}
