"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Upload, FileUp, X } from "lucide-react";

export type PessoaExportavel = { id: string; nome: string; ativo: boolean };

type Formato = "pdf" | "csv" | "json";

const FORMATOS: {
  valor: Formato;
  rotulo: string;
  descricao: string;
  botao: string;
}[] = [
  {
    valor: "pdf",
    rotulo: "S-21 (PDF)",
    descricao: "Registro de Publicador de Congregação, uma página por pessoa e ano de serviço.",
    botao: "Gerar PDF",
  },
  {
    valor: "csv",
    rotulo: "Planilha (CSV)",
    descricao: "Uma linha por pessoa e mês, pronta para abrir no Excel.",
    botao: "Baixar CSV",
  },
  {
    valor: "json",
    rotulo: "Baruk (JSON)",
    descricao:
      "Cadastro, relatórios e observações, para importar em outra instalação do Baruk (ex.: quem se muda de congregação).",
    botao: "Baixar JSON",
  },
];

export const CHIP =
  "flex cursor-pointer items-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition select-none hover:bg-slate-50 has-checked:border-primaria-700 has-checked:bg-primaria-100 has-checked:text-primaria-900 has-focus-visible:ring-2 has-focus-visible:ring-primaria-500/30";

const rotuloAno = (a: number) => `${a}–${a + 1}`;

/**
 * Painel "Exportar registros": escolhe o formato (S-21 em PDF, CSV ou JSON),
 * o período (anos de serviço) e as pessoas. Com `pessoaFixa`, exporta só o
 * registro dela (ficha); senão, todas as pessoas ativas ou uma seleção (lista
 * de registros).
 */
export function ExportarRegistros({
  anoMinimo,
  anoAtual,
  pessoas = [],
  pessoaFixa,
  onFechar,
  telaCheia = false,
}: {
  /** Ano de serviço mais antigo com relatórios (início do ano). */
  anoMinimo: number;
  anoAtual: number;
  pessoas?: PessoaExportavel[];
  pessoaFixa?: { id: string; nome: string };
  onFechar: () => void;
  /** Painel da lista: tela cheia no celular e no tablet, cartão com borda forte no desktop. */
  telaCheia?: boolean;
}) {
  const anos = useMemo(
    () => Array.from({ length: anoAtual - anoMinimo + 1 }, (_, i) => anoAtual - i),
    [anoMinimo, anoAtual],
  );
  const [formato, setFormato] = useState<Formato>("pdf");
  const [de, setDe] = useState(Math.max(anoMinimo, anoAtual - 1));
  const [ate, setAte] = useState(anoAtual);
  const [modo, setModo] = useState<"todas" | "selecionar">("todas");
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const id = useId();
  const raiz = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!telaCheia) return;
    if (window.matchMedia("(max-width: 1023px)").matches) {
      const anterior = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = anterior;
      };
    }
    raiz.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [telaCheia]);

  const opcao = FORMATOS.find((f) => f.valor === formato)!;
  const ativas = pessoas.filter((p) => p.ativo);
  const quantidade = pessoaFixa ? 1 : modo === "todas" ? ativas.length : selecionadas.size;
  const totalAnos = ate - de + 1;
  const paginas = quantidade * totalAnos;

  const pessoasParam = pessoaFixa ? pessoaFixa.id : modo === "todas" ? "todas" : [...selecionadas].join(",");
  const href = `/secretario/registros/exportar?formato=${formato}&pessoas=${pessoasParam}&de=${de}&ate=${ate}`;
  const pronto = quantidade > 0 && de <= ate;

  function alternar(idPessoa: string) {
    setSelecionadas((s) => {
      const nova = new Set(s);
      if (nova.has(idPessoa)) nova.delete(idPessoa);
      else nova.add(idPessoa);
      return nova;
    });
  }

  return (
    <section
      ref={raiz}
      aria-label="Exportar registros"
      className={
        telaCheia
          ? "fixed top-0 right-0 bottom-0 left-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-marfim px-4 pt-5 lg:static lg:z-auto lg:block lg:max-w-md lg:overflow-visible lg:rounded-3xl lg:border-2 lg:border-primaria-700 lg:bg-white lg:p-6"
          : "card space-y-5 border-2 border-primaria-700 p-6"
      }
    >
      <div className={telaCheia ? "space-y-5 pb-6" : "contents"}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              <FileUp className="size-5 text-primaria-700" />
              Exportar registros
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">{opcao.descricao}</p>
          </div>
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar"
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="size-4" />
          </button>
        </div>

        <fieldset className="space-y-2">
          <legend className="label font-semibold">Formato</legend>
          <div className="flex flex-wrap gap-2">
            {FORMATOS.map((f) => (
              <label key={f.valor} className={CHIP}>
                <input
                  type="radio"
                  name={`${id}-formato`}
                  checked={formato === f.valor}
                  onChange={() => setFormato(f.valor)}
                  className="sr-only"
                />
                {f.rotulo}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="label font-semibold">Anos de serviço</legend>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor={`${id}-de`} className="text-slate-600">
              De
            </label>
            <select
              id={`${id}-de`}
              value={de}
              onChange={(e) => {
                const v = Number(e.target.value);
                setDe(v);
                if (v > ate) setAte(v);
              }}
              className="input h-12 w-auto rounded-xl py-2"
            >
              {anos.map((a) => (
                <option key={a} value={a}>
                  {rotuloAno(a)}
                </option>
              ))}
            </select>
            <label htmlFor={`${id}-ate`} className="text-slate-600">
              até
            </label>
            <select
              id={`${id}-ate`}
              value={ate}
              onChange={(e) => {
                const v = Number(e.target.value);
                setAte(v);
                if (v < de) setDe(v);
              }}
              className="input h-12 w-auto rounded-xl py-2"
            >
              {anos.map((a) => (
                <option key={a} value={a}>
                  {rotuloAno(a)}
                </option>
              ))}
            </select>
          </div>
        </fieldset>

        {pessoaFixa ? (
          <p className="text-sm text-slate-600">
            Pessoa: <span className="font-medium text-slate-900">{pessoaFixa.nome}</span>
          </p>
        ) : (
          <fieldset className="space-y-3">
            <legend className="label font-semibold">Pessoas</legend>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["todas", `Todas as ativas (${ativas.length})`],
                  ["selecionar", "Selecionar pessoas"],
                ] as const
              ).map(([valor, rotulo]) => (
                <label key={valor} className={CHIP}>
                  <input
                    type="radio"
                    name={`${id}-modo`}
                    checked={modo === valor}
                    onChange={() => setModo(valor)}
                    className="sr-only"
                  />
                  {rotulo}
                </label>
              ))}
            </div>

            {modo === "selecionar" && (
              <div className="rounded-lg border border-slate-200">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <span className="text-slate-500">{selecionadas.size} selecionada(s)</span>
                  <span className="flex gap-3 font-medium">
                    <button
                      type="button"
                      onClick={() => setSelecionadas(new Set(pessoas.map((p) => p.id)))}
                      className="text-primaria-600 hover:underline"
                    >
                      Marcar todas
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelecionadas(new Set())}
                      className="text-slate-600 hover:underline"
                    >
                      Desmarcar
                    </button>
                  </span>
                </div>
                <ul className="grid max-h-72 gap-x-4 overflow-y-auto p-2 sm:grid-cols-2">
                  {pessoas.map((p) => (
                    <li key={p.id}>
                      <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={selecionadas.has(p.id)}
                          onChange={() => alternar(p.id)}
                          className="size-4 accent-primaria-600"
                        />
                        <span className={p.ativo ? "text-slate-800" : "text-slate-400"}>
                          {p.nome}
                          {!p.ativo && " (desativado)"}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </fieldset>
        )}
      </div>

      <div
        className={`flex items-center gap-3 ${
          telaCheia
            ? "sticky bottom-0 z-10 -mx-4 mt-auto border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:pb-0"
            : "flex-wrap border-t border-slate-200 pt-4"
        }`}
      >
        {pronto ? (
          <a
            href={href}
            download
            className={telaCheia ? "btn-primary h-12 flex-1 px-6 text-base font-bold lg:flex-none" : "btn-primary"}
          >
            <Upload className="size-4" />
            {opcao.botao}
          </a>
        ) : (
          <button
            type="button"
            disabled
            className={telaCheia ? "btn-primary h-12 flex-1 px-6 text-base font-bold lg:flex-none" : "btn-primary"}
          >
            <Upload className="size-4" />
            {opcao.botao}
          </button>
        )}
        <span className="text-sm text-slate-500">
          {formato === "pdf"
            ? `${paginas} ${paginas === 1 ? "página" : "páginas"}`
            : `${quantidade} ${quantidade === 1 ? "pessoa" : "pessoas"} · ${totalAnos} ${totalAnos === 1 ? "ano" : "anos"}`}
          {!pessoaFixa && quantidade === 0 && " · escolha ao menos uma pessoa"}
        </span>
      </div>
    </section>
  );
}
