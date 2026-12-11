"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import type { Imovel } from "../actions";

// Editor das unidades de um prédio (migração 041/042): blocos → andares →
// apartamentos, em cards compactos. No banco ficam só os rótulos (com bloco e
// andar); aqui a estrutura é remontada. A edição em bloco de texto é um link
// discreto, secundário. Sem nomes nem observações de moradores.

type Apto = { id: string | null; rotulo: string };
type Bloco = { nome: string; terreo: boolean; andares: Apto[][] };

export type ItemUnidade = {
  id: string | null;
  numero: string;
  bloco: string | null;
  andar: number | null;
};

const MAX_UNIDADES = 500;

/** Número do andar: com térreo, o primeiro é 0; sem térreo, o primeiro é 1. */
const numeroDoAndar = (b: Bloco, indice: number) => (b.terreo ? indice : indice + 1);

/** Rótulo sugerido: térreo "T1", "T2"…; andar 3, apto 2 → "302". */
const rotuloAuto = (andar: number, indice: number) =>
  andar === 0 ? `T${indice + 1}` : `${andar}${String(indice + 1).padStart(2, "0")}`;

const prefixo = (nome: string) => (nome.trim() ? `${nome.trim()}-` : "");

/** Remonta blocos e andares a partir das unidades já salvas. */
type UnidadeBase = {
  id: string | null;
  numero: string | null;
  bloco: string | null;
  andar: number | null;
};

function blocosDeUnidades(unidades: UnidadeBase[]): Bloco[] {
  const grupos = new Map<string, UnidadeBase[]>();
  for (const u of unidades) grupos.set(u.bloco ?? "", [...(grupos.get(u.bloco ?? "") ?? []), u]);
  return [...grupos.entries()].map(([nome, lista]) => {
    const terreo = lista.some((u) => u.andar === 0);
    const porAndar = new Map<number, UnidadeBase[]>();
    for (const u of lista) porAndar.set(u.andar ?? 1, [...(porAndar.get(u.andar ?? 1) ?? []), u]);
    const andares = [...porAndar.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, us]) =>
        us
          .sort((a, b) =>
            (a.numero ?? "").localeCompare(b.numero ?? "", "pt-BR", {
              numeric: true,
            }),
          )
          .map((u) => ({
            id: u.id,
            rotulo:
              nome && (u.numero ?? "").startsWith(prefixo(nome))
                ? (u.numero ?? "").slice(prefixo(nome).length)
                : (u.numero ?? ""),
          })),
      );
    return { nome, terreo, andares };
  });
}

function itensDeBlocos(blocos: Bloco[]): ItemUnidade[] {
  return blocos.flatMap((b) =>
    b.andares.flatMap((aptos, i) =>
      aptos
        .filter((a) => a.rotulo.trim())
        .map((a) => ({
          id: a.id,
          numero: `${prefixo(b.nome)}${a.rotulo.trim()}`,
          bloco: b.nome.trim() || null,
          andar: numeroDoAndar(b, i),
        })),
    ),
  );
}

const textoDeItens = (itens: ItemUnidade[]) => itens.map((i) => i.numero).join("\n");

/** Linhas do texto → itens, mantendo id, bloco e andar das que já existiam. */
function itensDeTexto(texto: string, atuais: ItemUnidade[]): ItemUnidade[] {
  const porNumero = new Map(atuais.map((i) => [i.numero.toLowerCase(), i]));
  return texto
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((numero) => {
      const antigo = porNumero.get(numero.toLowerCase());
      return {
        id: antigo?.id ?? null,
        numero,
        bloco: antigo?.bloco ?? null,
        andar: antigo?.andar ?? null,
      };
    });
}

function duplicada(itens: ItemUnidade[]): string | null {
  const vistos = new Set<string>();
  for (const i of itens) {
    const k = i.numero.toLowerCase();
    if (vistos.has(k)) return i.numero;
    vistos.add(k);
  }
  return null;
}

export function EditorPredio({
  unidades,
  aoMudar,
}: {
  /** Unidades já salvas do prédio (vazio num prédio novo). */
  unidades: Imovel[];
  /** Itens a salvar e o aviso de problema (nulo = tudo certo); chamado a cada mudança. */
  aoMudar: (itens: ItemUnidade[], problema: string | null) => void;
}) {
  const [blocos, setBlocos] = useState<Bloco[]>(() => blocosDeUnidades(unidades));
  const [modoTexto, setModoTexto] = useState(false);
  const [texto, setTexto] = useState("");

  const itens = modoTexto ? itensDeTexto(texto, itensDeBlocos(blocosDeUnidades(unidades))) : itensDeBlocos(blocos);
  const repetida = duplicada(itens);
  const problema = repetida
    ? `A unidade “${repetida}” aparece mais de uma vez.`
    : itens.length > MAX_UNIDADES
      ? `Um prédio pode ter até ${MAX_UNIDADES} unidades.`
      : null;

  useEffect(() => {
    aoMudar(itens, problema);
    // itens muda a cada render; a chave é o conteúdo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(itens), problema]);

  function mudarBloco(i: number, f: (b: Bloco) => Bloco) {
    setBlocos((bs) => bs.map((b, k) => (k === i ? f(b) : b)));
  }

  function adicionarBloco() {
    setBlocos((bs) => [...bs, { nome: "", terreo: false, andares: [] }]);
  }

  function adicionarAndar(i: number) {
    mudarBloco(i, (b) => {
      const indice = b.andares.length;
      const qtd = b.andares.length > 0 ? b.andares[b.andares.length - 1].length : 4;
      const num = numeroDoAndar(b, indice);
      return {
        ...b,
        andares: [
          ...b.andares,
          Array.from({ length: qtd }, (_, j) => ({
            id: null,
            rotulo: rotuloAuto(num, j),
          })),
        ],
      };
    });
  }

  function adicionarApto(i: number, a: number) {
    mudarBloco(i, (b) => {
      const num = numeroDoAndar(b, a);
      return {
        ...b,
        andares: b.andares.map((aptos, k) =>
          k === a ? [...aptos, { id: null, rotulo: rotuloAuto(num, aptos.length) }] : aptos,
        ),
      };
    });
  }

  function alternarTerreo(i: number, valor: boolean) {
    mudarBloco(i, (b) => {
      const novo = { ...b, terreo: valor };
      // Quem ainda tem o rótulo sugerido acompanha a nova numeração dos andares.
      return {
        ...novo,
        andares: b.andares.map((aptos, k) =>
          aptos.map((x, j) =>
            x.rotulo === rotuloAuto(numeroDoAndar(b, k), j)
              ? { ...x, rotulo: rotuloAuto(numeroDoAndar(novo, k), j) }
              : x,
          ),
        ),
      };
    });
  }

  function abrirTexto() {
    setTexto(textoDeItens(itensDeBlocos(blocos)));
    setModoTexto(true);
  }

  function voltarAosCards() {
    setBlocos(blocosDeUnidades(itens));
    setModoTexto(false);
  }

  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-3">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium text-slate-800">Unidades do prédio</p>
        <span className="text-xs text-slate-500">
          {itens.length} {itens.length === 1 ? "unidade" : "unidades"}
        </span>
      </div>

      {modoTexto ? (
        <div className="space-y-2">
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={8}
            className="input font-mono text-sm"
            aria-label="Uma unidade por linha"
          />
          <p className="text-xs text-slate-500">Uma unidade por linha.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {blocos.length === 0 && <p className="text-xs text-slate-500">Nenhum bloco ainda. Comece adicionando um.</p>}
          {blocos.map((b, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5">
              <div className="flex items-center gap-2">
                <input
                  value={b.nome}
                  onChange={(e) => mudarBloco(i, (x) => ({ ...x, nome: e.target.value }))}
                  maxLength={12}
                  placeholder={blocos.length === 1 ? "Bloco (opcional)" : "Nome do bloco"}
                  aria-label="Nome do bloco"
                  className="w-full rounded-md border border-transparent bg-slate-50 px-2 py-1 text-sm font-medium focus:border-primaria-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setBlocos((bs) => bs.filter((_, k) => k !== i))}
                  className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                  aria-label="Remover bloco"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>

              {b.andares.map((aptos, a) => {
                const num = numeroDoAndar(b, a);
                return (
                  <div key={a} className="flex items-start gap-2">
                    <div className="w-16 shrink-0 pt-1.5 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{num === 0 ? "Térreo" : `${num}º andar`}</span>
                      {a === 0 && (
                        <label className="mt-0.5 flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={b.terreo}
                            onChange={(e) => alternarTerreo(i, e.target.checked)}
                            className="size-3"
                          />
                          Térreo
                        </label>
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      {aptos.map((x, j) => (
                        <span key={j} className="group relative">
                          <input
                            value={x.rotulo}
                            onChange={(e) =>
                              mudarBloco(i, (bl) => ({
                                ...bl,
                                andares: bl.andares.map((l, k) =>
                                  k === a ? l.map((y, m) => (m === j ? { ...y, rotulo: e.target.value } : y)) : l,
                                ),
                              }))
                            }
                            maxLength={20}
                            aria-label="Apartamento"
                            className="w-14 rounded-md border border-slate-200 px-1.5 py-1 text-center text-sm focus:border-primaria-600 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              mudarBloco(i, (bl) => ({
                                ...bl,
                                andares: bl.andares.map((l, k) => (k === a ? l.filter((_, m) => m !== j) : l)),
                              }))
                            }
                            className="absolute -top-1.5 -right-1.5 hidden rounded-full bg-slate-500 p-0.5 text-white group-hover:block group-focus-within:block"
                            aria-label="Remover apartamento"
                          >
                            <X className="size-2.5" />
                          </button>
                        </span>
                      ))}
                      <button
                        type="button"
                        onClick={() => adicionarApto(i, a)}
                        className="flex items-center gap-0.5 rounded-md px-1.5 py-1 text-xs font-medium text-primaria-700 hover:bg-primaria-50"
                      >
                        <Plus className="size-3" /> Adicionar apartamento
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        mudarBloco(i, (bl) => ({
                          ...bl,
                          andares: bl.andares.filter((_, k) => k !== a),
                        }))
                      }
                      className="shrink-0 rounded-md p-1 text-slate-300 hover:text-red-600"
                      aria-label="Remover andar"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => adicionarAndar(i)}
                className="flex items-center gap-1 text-sm font-medium text-primaria-700 hover:underline"
              >
                <Plus className="size-4" /> Adicionar andar
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={adicionarBloco}
            className="flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 py-2 text-sm font-medium text-primaria-700 hover:bg-white"
          >
            <Plus className="size-4" /> Adicionar bloco
          </button>
        </div>
      )}

      {problema && <p className="text-sm text-red-600">{problema}</p>}

      <p className="text-xs text-slate-400">
        {modoTexto ? (
          <button type="button" onClick={voltarAosCards} className="underline hover:text-slate-600">
            Voltar aos cards
          </button>
        ) : (
          <button type="button" onClick={abrirTexto} className="underline hover:text-slate-600">
            Editar como texto
          </button>
        )}
        {" · "}
        Unidade já trabalhada não pode ser removida.
      </p>
    </div>
  );
}
