"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  FileImage,
  FileText,
  LoaderCircle,
  Plus,
  Share,
  X,
} from "lucide-react";
import { carregarFontes } from "@/lib/designacoes/exportacao/desenho";
import {
  baixar,
  desenharFolhaMeio,
  empacotarJpegs,
  folhasMeio,
  gerarJpegsMeio,
  montarPdf,
  prepararMeioExportacao,
} from "@/lib/designacoes/exportacao/arquivos";
import { MODELO } from "@/lib/designacoes/exportacao/modelo";
import type { SemanaExportada } from "@/lib/designacoes/exportacao/tipos";
import { deslocarSemana, rotuloSemana } from "@/lib/designacoes/semana";
import { dadosExportacaoMeio } from "../actions";

// Exportar as reuniões do meio de semana em PDF ou JPEG: o usuário marca as
// semanas (duas por folha), vê a prévia da folha e baixa. O desenho é feito
// no navegador (lib/designacoes/exportacao); aqui ficam só os controles.

type Formato = "pdf" | "jpeg";

export function ExportarMeio({ semana }: { semana: string }) {
  const [aberto, setAberto] = useState(false);
  const [quantas, setQuantas] = useState(8);
  const [marcadas, setMarcadas] = useState<Set<string>>(
    () => new Set([0, 1, 2, 3].map((i) => deslocarSemana(semana, i))),
  );
  const [formato, setFormato] = useState<Formato>("pdf");
  const [previa, setPrevia] = useState<string | null>(null);
  const [folhas, setFolhas] = useState(0);
  const [folhaAtual, setFolhaAtual] = useState(0);
  const [preparando, setPreparando] = useState(false);
  const [baixando, setBaixando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const cache = useRef(new Map<string, SemanaExportada>());
  const congregacao = useRef("Congregação");

  const lista = useMemo(() => Array.from({ length: quantas }, (_, i) => deslocarSemana(semana, i)), [semana, quantas]);
  const escolhidas = useMemo(() => lista.filter((s) => marcadas.has(s)), [lista, marcadas]);
  const chave = escolhidas.join(",");

  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [aberto]);

  /** Garante os dados das semanas (busca só as que faltam) e devolve na ordem. */
  async function dadosDe(semanas: string[]): Promise<SemanaExportada[]> {
    const faltam = semanas.filter((s) => !cache.current.has(s));
    if (faltam.length > 0) {
      const r = await dadosExportacaoMeio(faltam);
      if (!r.ok) throw new Error(r.mensagem);
      congregacao.current = r.dados.congregacao;
      for (const s of r.dados.semanas) cache.current.set(s.semana, s);
    }
    return semanas.map((s) => cache.current.get(s)!).filter(Boolean);
  }

  // Prévia da folha escolhida (com um pequeno atraso ao marcar várias semanas).
  useEffect(() => {
    if (!aberto) return;
    let ativo = true;
    const temporizador = setTimeout(async () => {
      if (escolhidas.length === 0) {
        setPrevia(null);
        setFolhas(0);
        return;
      }
      setPreparando(true);
      setErro(null);
      try {
        const [dados, fontes] = await Promise.all([dadosDe(escolhidas), carregarFontes(), prepararMeioExportacao()]);
        if (!ativo) return;
        const todas = folhasMeio(dados);
        const indice = Math.min(folhaAtual, todas.length - 1);
        const canvas = document.createElement("canvas");
        desenharFolhaMeio(
          canvas,
          MODELO.dpiPrevia,
          fontes,
          congregacao.current,
          todas[indice],
          indice + 1,
          todas.length,
        );
        setPrevia(canvas.toDataURL("image/jpeg", 0.9));
        setFolhas(todas.length);
        if (indice !== folhaAtual) setFolhaAtual(indice);
      } catch (e) {
        if (ativo) setErro(e instanceof Error ? e.message : "Não foi possível montar a prévia.");
      } finally {
        if (ativo) setPreparando(false);
      }
    }, 300);
    return () => {
      ativo = false;
      clearTimeout(temporizador);
    };
    // dadosDe só usa refs; a prévia refaz quando as semanas ou a folha mudam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, chave, folhaAtual]);

  function alternar(s: string) {
    setMarcadas((atual) => {
      const novo = new Set(atual);
      if (novo.has(s)) novo.delete(s);
      else novo.add(s);
      return novo;
    });
    setFolhaAtual(0);
  }

  async function baixarArquivo() {
    if (escolhidas.length === 0) return;
    setErro(null);
    setBaixando("Preparando…");
    try {
      const [dados, fontes] = await Promise.all([dadosDe(escolhidas), carregarFontes()]);
      const jpegs = await gerarJpegsMeio(
        { congregacao: congregacao.current, semanas: dados },
        fontes,
        (feitas, total) => setBaixando(`Folha ${feitas} de ${total}…`),
      );
      const base = `designacoes-meio-de-semana-${escolhidas[0]}${escolhidas.length > 1 ? `-a-${escolhidas.at(-1)}` : ""}`;
      if (formato === "pdf") {
        setBaixando("Montando o PDF…");
        const pdf = await montarPdf(jpegs, `Designações do meio de semana — ${congregacao.current}`);
        baixar(`${base}.pdf`, pdf, "application/pdf");
      } else {
        const arquivo = empacotarJpegs(jpegs, base);
        baixar(arquivo.nome, arquivo.bytes, arquivo.tipo);
      }
    } catch (e) {
      console.error("Erro ao exportar:", e);
      setErro(e instanceof Error ? e.message : "Não foi possível exportar.");
    } finally {
      setBaixando(null);
    }
  }

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} className="btn-secondary h-11 shrink-0 px-3 text-sm">
        <Share className="size-4" />
        Exportar
      </button>

      {aberto && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Exportar reuniões do meio de semana"
            className="flex max-h-[95dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <h2 className="text-xl font-bold">Exportar reunião do meio de semana</h2>
              <button
                type="button"
                onClick={() => setAberto(false)}
                aria-label="Fechar"
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-[18rem_1fr]">
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="label">Semanas</p>
                    <span className="flex gap-3 text-xs font-medium text-primaria-700">
                      <button type="button" onClick={() => setMarcadas(new Set(lista))} className="hover:underline">
                        Marcar todas
                      </button>
                      <button type="button" onClick={() => setMarcadas(new Set())} className="hover:underline">
                        Limpar
                      </button>
                    </span>
                  </div>
                  <ul className="max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200">
                    {lista.map((s) => (
                      <li key={s}>
                        <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
                          <input
                            type="checkbox"
                            checked={marcadas.has(s)}
                            onChange={() => alternar(s)}
                            className="size-4 accent-[var(--color-primaria-600)]"
                          />
                          <span>Semana de {rotuloSemana(s)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => setQuantas((q) => q + 4)}
                    className="btn-secondary w-full py-1.5"
                  >
                    <Plus className="size-4" />
                    Exibir mais semanas
                  </button>
                  <p className="text-xs text-slate-500">
                    {escolhidas.length === 0
                      ? "Marque ao menos uma semana."
                      : `${escolhidas.length} ${escolhidas.length === 1 ? "semana" : "semanas"} · ${Math.ceil(escolhidas.length / 2)} ${Math.ceil(escolhidas.length / 2) === 1 ? "folha" : "folhas"} (duas reuniões por folha)`}
                  </p>
                </div>

                <fieldset className="space-y-2">
                  <legend className="label mb-1">Formato</legend>
                  {(
                    [
                      ["pdf", "PDF", FileText, "Uma folha A4 por página."],
                      ["jpeg", "JPEG", FileImage, "Uma imagem por folha (várias vão num .zip)."],
                    ] as const
                  ).map(([valor, nome, Icone, ajuda]) => (
                    <label
                      key={valor}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${
                        formato === valor ? "border-primaria-600 bg-primaria-50" : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="formato-exportacao"
                        checked={formato === valor}
                        onChange={() => setFormato(valor)}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="flex items-center gap-1.5 font-medium">
                          <Icone className="size-4" /> {nome}
                        </span>
                        <span className="text-xs text-slate-500">{ajuda}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              </div>

              <div className="min-w-0 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="label">Prévia</p>
                  {folhas > 1 && (
                    <span className="flex items-center gap-1 text-xs text-slate-600">
                      <button
                        type="button"
                        onClick={() => setFolhaAtual((f) => Math.max(0, f - 1))}
                        disabled={folhaAtual === 0}
                        aria-label="Folha anterior"
                        className="rounded p-1 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ChevronLeft className="size-4" />
                      </button>
                      Folha {folhaAtual + 1} de {folhas}
                      <button
                        type="button"
                        onClick={() => setFolhaAtual((f) => Math.min(folhas - 1, f + 1))}
                        disabled={folhaAtual >= folhas - 1}
                        aria-label="Próxima folha"
                        className="rounded p-1 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ChevronRight className="size-4" />
                      </button>
                    </span>
                  )}
                </div>
                <div className="relative flex min-h-64 items-start justify-center rounded-xl bg-slate-100 p-3">
                  {previa ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previa}
                      alt="Prévia da folha"
                      className="max-h-[60dvh] w-auto max-w-full rounded shadow-md"
                    />
                  ) : (
                    <p className="self-center text-sm text-slate-500">
                      {escolhidas.length === 0 ? "Marque semanas para ver a prévia." : "Montando a prévia…"}
                    </p>
                  )}
                  {preparando && previa && (
                    <LoaderCircle className="absolute top-4 right-4 size-5 animate-spin text-primaria-600" />
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
              <p className="min-w-0 text-xs text-slate-500">
                O arquivo é montado no seu aparelho. No PDF, o texto é imagem (não dá para selecionar).
              </p>
              <div className="flex items-center gap-3">
                {erro && (
                  <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
                    <CircleAlert className="size-4 shrink-0" />
                    {erro}
                  </p>
                )}
                <button
                  type="button"
                  onClick={baixarArquivo}
                  disabled={escolhidas.length === 0 || baixando !== null}
                  className="btn-primary"
                >
                  {baixando ? <LoaderCircle className="size-4 animate-spin" /> : <Share className="size-4" />}
                  {baixando ?? `Baixar ${formato === "pdf" ? "PDF" : "JPEG"}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
