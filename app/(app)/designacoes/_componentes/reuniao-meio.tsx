"use client";

import { useEditando } from "./edicao-semana";
import { useState, useTransition } from "react";
import Link from "next/link";
import { CircleAlert, LoaderCircle, PencilLine, Plus, Save, Sparkles, TriangleAlert, User, X } from "lucide-react";
import {
  comAjudante,
  podemFazerPar,
  LIMITES,
  regraAjudante,
  regraDaParte,
  ROTULO_PARTE,
  ROTULO_SECAO,
  TIPOS_MINISTERIO,
  TIPOS_VIDA_CRISTA,
  type Parte,
  type PessoaDesignavel,
  type Secao,
  type TipoParte,
} from "@/lib/designacoes/tipos";
import { estruturaMeioPadrao } from "@/lib/designacoes/modelos";
import { salvarReuniao } from "../actions";
import { EscolherPessoa, nomeDe } from "./escolher-pessoa";
import { CartaoParte, ICONE_PARTE, LinhaPapel, SecaoColorida } from "./reuniao-visual";

// Reunião do meio de semana: Tesouros (Tesouros 10, Joias 10, Leitura 4),
// Faça seu melhor no ministério (3 a 5 partes de 1 a 5 min, com ajudante,
// exceto o discurso), Nossa vida cristã (2 a 4 partes de 3 a 20 min e o
// Estudo Bíblico de Congregação, 30 min; na visita, o discurso do
// superintendente), presidente e oração final. As regras de quem pode cada
// parte também estão no banco (salvar_reuniao).

type Linha = {
  chave: string;
  secao: Secao;
  tipo: TipoParte;
  minutos: number | null;
  designado_id: string | null;
  ajudante_id: string | null;
  tema: string;
};

let contador = 0;
const nova = (secao: Secao, tipo: TipoParte, minutos: number | null = null): Linha => ({
  chave: `n${++contador}`,
  secao,
  tipo,
  minutos,
  designado_id: null,
  ajudante_id: null,
  tema: "",
});

/** Semana ainda não montada: a estrutura padrão (lib/designacoes/modelos.ts). */
const modelo = (visita: boolean): Linha[] => estruturaMeioPadrao(visita).map((p) => deParte(p));

const deParte = (p: Parte): Linha => ({
  chave: `p${p.id ?? ++contador}`,
  secao: p.secao,
  tipo: p.tipo,
  minutos: p.minutos,
  designado_id: p.designado_id,
  ajudante_id: p.ajudante_id,
  tema: p.tema ?? "",
});

const ehEstudo = (t: TipoParte) => t === "estudo_biblico" || t === "discurso_superintendente";

export function ReuniaoMeio({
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
  const salvas = partes.filter((p) => p.reuniao === "meio_semana" && p.secao !== "apoio");
  const inicial = () => (salvas.length ? salvas.map(deParte) : modelo(visita));
  const [editando, setEditando] = useEditando();
  const [linhas, setLinhas] = useState<Linha[]>(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  const alterar = (chave: string, mudanca: Partial<Linha>) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...mudanca } : l)));
  const doTipo = (secao: Secao) => linhas.filter((l) => l.secao === secao);
  const nMinisterio = doTipo("ministerio").length;
  const nVida = doTipo("vida_crista").filter((l) => !ehEstudo(l.tipo)).length;

  function adicionar(secao: "ministerio" | "vida_crista") {
    setLinhas((ls) => {
      const linha =
        secao === "ministerio" ? nova("ministerio", "iniciando_conversas", 3) : nova("vida_crista", "consideracao", 10);
      // Antes do estudo, em Nossa vida cristã; no fim do ministério.
      const ultima =
        secao === "ministerio"
          ? ls.findLastIndex((l) => l.secao === "ministerio")
          : ls.findIndex((l) => l.secao === "vida_crista" && ehEstudo(l.tipo)) - 1;
      return [...ls.slice(0, ultima + 1), linha, ...ls.slice(ultima + 1)];
    });
  }

  function salvar() {
    setErro(null);
    iniciar(async () => {
      const r = await salvarReuniao(
        semana,
        "meio_semana",
        linhas.map(({ secao, tipo, minutos, designado_id, ajudante_id, tema }) => ({
          secao,
          tipo,
          minutos,
          designado_id,
          ajudante_id: comAjudante(tipo) || tipo === "estudo_biblico" ? ajudante_id : null,
          tema: tipo === "personalizada" ? tema : null,
        })),
      );
      if (r.ok) setEditando(false);
      else setErro(r.mensagem);
    });
  }

  // Mesma pessoa em duas partes (aviso, não impede).
  const contagem = new Map<string, number>();
  for (const l of linhas) {
    for (const id of [l.designado_id, l.ajudante_id]) if (id) contagem.set(id, (contagem.get(id) ?? 0) + 1);
  }
  const repetidos = [...contagem].filter(([, n]) => n > 1).map(([id]) => nomeDe(pessoas, id));

  if (!editando) {
    const abrirEdicao = podeEditar
      ? () => {
          setLinhas(inicial());
          setEditando(true);
        }
      : undefined;
    return (
      <section className="space-y-4">
        {salvas.length === 0 ? (
          <p className="card px-5 py-8 text-center text-sm text-slate-500">
            Ainda não há designações para esta semana.
          </p>
        ) : (
          <Visao
            linhas={salvas.map(deParte)}
            pessoas={pessoas}
            superintendente={superintendente}
            aoEditar={abrirEdicao}
          />
        )}
        {podeEditar && (salvas.length === 0 || varias) && (
          <div className="px-1 py-1">
            <button
              type="button"
              onClick={() => {
                setLinhas(inicial());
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

  const campoMinutos = (l: Linha, [min, max]: readonly [number, number]) => (
    <select
      value={l.minutos ?? min}
      onChange={(e) => alterar(l.chave, { minutos: Number(e.target.value) })}
      aria-label={`Minutos de ${ROTULO_PARTE[l.tipo]}`}
      className="input w-24 px-2.5 py-1.5"
    >
      {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((m) => (
        <option key={m} value={m}>
          {m} min
        </option>
      ))}
    </select>
  );

  const pessoa = (l: Linha) => (
    <EscolherPessoa
      pessoas={pessoas}
      regra={regraDaParte("meio_semana", l.tipo)}
      valor={l.designado_id}
      aoMudar={(id) => alterar(l.chave, { designado_id: id })}
      rotulo={`Designado: ${ROTULO_PARTE[l.tipo]}`}
      className="w-full sm:w-56"
    />
  );
  const ajudante = (l: Linha, rotulo: string) => {
    // No ministério, o par é do mesmo sexo ou da mesma família (o banco também confere).
    const designado = pessoas.find((p) => p.id === l.designado_id);
    const pares = pessoas.filter(
      (p) =>
        p.id !== l.designado_id &&
        (!designado || !comAjudante(l.tipo) || podemFazerPar(designado, p) || p.id === l.ajudante_id),
    );
    return (
      <EscolherPessoa
        pessoas={pares}
        regra={regraAjudante(l.tipo)}
        valor={l.ajudante_id}
        aoMudar={(id) => alterar(l.chave, { ajudante_id: id })}
        rotulo={`${rotulo}: ${ROTULO_PARTE[l.tipo]}`}
        vazio={rotulo}
        className="w-full sm:w-56"
      />
    );
  };
  const remover = (l: Linha, pode: boolean) =>
    pode ? (
      <button
        type="button"
        onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}
        aria-label={`Tirar ${ROTULO_PARTE[l.tipo]}`}
        className="flex size-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
      >
        <X className="size-4" />
      </button>
    ) : (
      <span className="size-8 shrink-0" />
    );

  return (
    <section className="card overflow-hidden ring-2 ring-primaria-200">
      <div className="space-y-6 p-4 sm:p-5">
        <Grupo titulo={null}>
          {doTipo("abertura").map((l) => (
            <LinhaEdicao key={l.chave} rotulo="Presidente">
              {pessoa(l)}
            </LinhaEdicao>
          ))}
        </Grupo>

        <Grupo titulo={ROTULO_SECAO.tesouros!}>
          {doTipo("tesouros").map((l) => (
            <LinhaEdicao key={l.chave} rotulo={ROTULO_PARTE[l.tipo]} minutos={l.minutos}>
              {pessoa(l)}
            </LinhaEdicao>
          ))}
        </Grupo>

        <Grupo
          titulo={ROTULO_SECAO.ministerio!}
          acao={
            nMinisterio < LIMITES.ministerio.partes[1] && <BotaoAdicionar onClick={() => adicionar("ministerio")} />
          }
        >
          {doTipo("ministerio").map((l) => (
            <div key={l.chave} className="flex flex-wrap items-center gap-2">
              <select
                value={l.tipo}
                onChange={(e) => {
                  const tipo = e.target.value as TipoParte;
                  alterar(l.chave, {
                    tipo,
                    ajudante_id: comAjudante(tipo) ? l.ajudante_id : null,
                  });
                }}
                aria-label="Tipo da parte"
                className="input w-full px-2.5 py-1.5 sm:w-52"
              >
                {TIPOS_MINISTERIO.map((t) => (
                  <option key={t} value={t}>
                    {ROTULO_PARTE[t]}
                  </option>
                ))}
              </select>
              {campoMinutos(l, LIMITES.ministerio.minutos)}
              {pessoa(l)}
              {comAjudante(l.tipo) ? ajudante(l, "Ajudante") : <span className="hidden w-56 sm:block" />}
              {remover(l, nMinisterio > LIMITES.ministerio.partes[0])}
            </div>
          ))}
        </Grupo>

        <Grupo
          titulo={ROTULO_SECAO.vida_crista!}
          acao={nVida < LIMITES.vidaCrista.partes[1] && <BotaoAdicionar onClick={() => adicionar("vida_crista")} />}
        >
          {doTipo("vida_crista").map((l) =>
            ehEstudo(l.tipo) ? (
              <LinhaEdicao key={l.chave} rotulo={ROTULO_PARTE[l.tipo]} minutos={30}>
                {l.tipo === "discurso_superintendente" ? (
                  <span className="text-sm text-slate-600">{superintendente ?? "Superintendente de circuito"}</span>
                ) : (
                  <>
                    {pessoa(l)}
                    {ajudante(l, "Leitor")}
                  </>
                )}
              </LinhaEdicao>
            ) : (
              <div key={l.chave} className="flex flex-wrap items-center gap-2">
                <select
                  value={l.tipo}
                  onChange={(e) => alterar(l.chave, { tipo: e.target.value as TipoParte })}
                  aria-label="Tipo da parte"
                  className="input w-full px-2.5 py-1.5 sm:w-52"
                >
                  {TIPOS_VIDA_CRISTA.map((t) => (
                    <option key={t} value={t}>
                      {ROTULO_PARTE[t]}
                    </option>
                  ))}
                </select>
                {campoMinutos(l, LIMITES.vidaCrista.minutos)}
                {pessoa(l)}
                {l.tipo === "personalizada" ? (
                  <input
                    value={l.tema}
                    onChange={(e) => alterar(l.chave, { tema: e.target.value })}
                    maxLength={200}
                    placeholder="Tema da parte"
                    aria-label="Tema da parte personalizada"
                    className="input w-full px-2.5 py-1.5 sm:w-56"
                  />
                ) : (
                  <span className="hidden w-56 sm:block" />
                )}
                {remover(l, nVida > LIMITES.vidaCrista.partes[0])}
              </div>
            ),
          )}
        </Grupo>

        <Grupo titulo={null}>
          {doTipo("encerramento").map((l) => (
            <LinhaEdicao key={l.chave} rotulo="Oração final">
              {pessoa(l)}
            </LinhaEdicao>
          ))}
        </Grupo>

        {repetidos.length > 0 && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            Com mais de uma parte nesta reunião: {repetidos.join(", ")}.
          </p>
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
            setLinhas(inicial());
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

function Grupo({
  titulo,
  acao,
  children,
}: {
  titulo: string | null;
  acao?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2.5">
      {titulo && (
        <h3 className="flex items-center justify-between gap-2 text-xs font-semibold tracking-wide text-primaria-700 uppercase">
          {titulo}
          {acao}
        </h3>
      )}
      {children}
    </div>
  );
}

function LinhaEdicao({
  rotulo,
  minutos,
  children,
}: {
  rotulo: string;
  minutos?: number | null;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-full text-sm font-medium text-slate-700 sm:w-[19.5rem]">
        {rotulo}
        {minutos ? <span className="font-normal text-slate-400"> · {minutos} min</span> : null}
      </span>
      {children}
    </div>
  );
}

function BotaoAdicionar({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium tracking-normal text-primaria-600 normal-case transition hover:bg-primaria-50"
    >
      <Plus className="size-3.5" />
      Adicionar parte
    </button>
  );
}

/** Leitura: presidente, as três seções coloridas com as partes e a oração final, em cartões. */
function Visao({
  linhas,
  pessoas,
  superintendente,
  aoEditar,
}: {
  linhas: Linha[];
  pessoas: PessoaDesignavel[];
  superintendente: string | null;
  /** Quem edita: o "+" e a seta abrem a edição das designações. */
  aoEditar?: () => void;
}) {
  const nome = (id: string | null) => nomeDe(pessoas, id);
  const da = (secao: Secao) => linhas.filter((l) => l.secao === secao);
  const presidente = da("abertura")[0];
  const oracao = da("encerramento")[0];
  const faltam = linhas.some((l) => l.tipo !== "discurso_superintendente" && !l.designado_id);

  const cartoes = (secao: "tesouros" | "ministerio" | "vida_crista") => {
    const lista = da(secao);
    return lista.map((l, i) => {
      const titulo = l.tipo === "personalizada" && l.tema ? l.tema : ROTULO_PARTE[l.tipo];
      const principal =
        l.tipo === "discurso_superintendente"
          ? (superintendente ?? "Superintendente de circuito")
          : nome(l.designado_id);
      return (
        <CartaoParte
          key={l.chave}
          icone={ICONE_PARTE[l.tipo]}
          cor={secao}
          titulo={titulo}
          minutos={l.minutos}
          nome={principal}
          segundo={l.ajudante_id ? nome(l.ajudante_id) : null}
          prefixoSegundo={l.tipo === "estudo_biblico" ? "· leitor:" : "/"}
          primeira={i === 0}
          ultima={i === lista.length - 1}
          aoEditar={l.tipo === "discurso_superintendente" ? undefined : aoEditar}
        />
      );
    });
  };
  const total = (secao: Secao) => da(secao).reduce((soma, l) => soma + (l.minutos ?? 0), 0);

  return (
    <div className="space-y-6">
      {presidente && (
        <LinhaPapel icone={User} rotulo="Presidente" nome={nome(presidente.designado_id)} aoEditar={aoEditar} />
      )}
      {/* Desktop: Tesouros à esquerda; Faça seu melhor no ministério e Nossa vida cristã à direita. */}
      <div className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6 lg:space-y-0">
        <SecaoColorida cor="tesouros" titulo={ROTULO_SECAO.tesouros!} minutos={total("tesouros")}>
          {cartoes("tesouros")}
        </SecaoColorida>
        <div className="space-y-6">
          <SecaoColorida cor="ministerio" titulo={ROTULO_SECAO.ministerio!} minutos={total("ministerio")}>
            {cartoes("ministerio")}
          </SecaoColorida>
          <SecaoColorida cor="vida_crista" titulo={ROTULO_SECAO.vida_crista!} minutos={total("vida_crista")}>
            {cartoes("vida_crista")}
          </SecaoColorida>
        </div>
      </div>
      {oracao && <LinhaPapel icone={User} rotulo="Oração final" nome={nome(oracao.designado_id)} aoEditar={aoEditar} />}
      {aoEditar && faltam && (
        <Link href="/designacoes/sorteio" className="btn-primary h-12 w-full lg:hidden">
          <Sparkles className="size-4" />
          Sugerir quem falta
        </Link>
      )}
    </div>
  );
}
