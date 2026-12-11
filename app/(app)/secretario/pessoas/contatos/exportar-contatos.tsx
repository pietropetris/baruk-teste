"use client";

import { useId, useState } from "react";
import { FileUp, Upload, X } from "lucide-react";
import { CHIP } from "../../../_registros/exportar-registros";

type Formato = "pdf" | "csv" | "docx";

const FORMATOS: { valor: Formato; rotulo: string; botao: string }[] = [
  { valor: "pdf", rotulo: "PDF", botao: "Gerar PDF" },
  { valor: "csv", rotulo: "Tabela (CSV)", botao: "Baixar tabela" },
  { valor: "docx", rotulo: "Word", botao: "Baixar Word" },
];

/** Painel "Exportar lista" de contatos: pessoas, formato e contatos de emergência. */
export function ExportarContatos({
  pessoas,
  emergenciaInicial,
  onFechar,
}: {
  pessoas: { id: string; nome: string }[];
  emergenciaInicial: boolean;
  onFechar: () => void;
}) {
  const [formato, setFormato] = useState<Formato>("pdf");
  const [modo, setModo] = useState<"todas" | "selecionar">("todas");
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [emergencia, setEmergencia] = useState(emergenciaInicial);
  const id = useId();

  const opcao = FORMATOS.find((f) => f.valor === formato)!;
  const quantidade = modo === "todas" ? pessoas.length : selecionadas.size;
  const pessoasParam = modo === "todas" ? "todas" : [...selecionadas].join(",");
  const href = `/secretario/pessoas/contatos/exportar?formato=${formato}&pessoas=${pessoasParam}&emergencia=${emergencia ? 1 : 0}`;

  function alternar(idPessoa: string) {
    setSelecionadas((s) => {
      const nova = new Set(s);
      if (nova.has(idPessoa)) nova.delete(idPessoa);
      else nova.add(idPessoa);
      return nova;
    });
  }

  return (
    <section aria-label="Exportar lista" className="card space-y-5 border-2 border-primaria-700 p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <FileUp className="size-5 text-primaria-700" />
            Exportar lista
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Nome, telefone e endereço de cada pessoa, em ordem alfabética.
          </p>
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

      <fieldset className="space-y-3">
        <legend className="label font-semibold">Pessoas</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["todas", `Lista completa (${pessoas.length})`],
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
                    <span className="text-slate-800">{p.nome}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
      </fieldset>

      <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-slate-700 select-none">
        <input
          type="checkbox"
          checked={emergencia}
          onChange={(e) => setEmergencia(e.target.checked)}
          className="size-4 accent-primaria-600"
        />
        Incluir contatos de emergência
      </label>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4">
        {quantidade > 0 ? (
          <a href={href} download className="btn-primary">
            <Upload className="size-4" />
            {opcao.botao}
          </a>
        ) : (
          <button type="button" disabled className="btn-primary">
            <Upload className="size-4" />
            {opcao.botao}
          </button>
        )}
        <span className="text-sm text-slate-500">
          {quantidade} {quantidade === 1 ? "pessoa" : "pessoas"}
          {quantidade === 0 && " · escolha ao menos uma pessoa"}
        </span>
      </div>
    </section>
  );
}
