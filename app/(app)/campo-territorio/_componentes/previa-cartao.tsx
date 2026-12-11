"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, FileDown, Image as IconeImagem, Loader2 } from "lucide-react";
import {
  desenharMapaCartao,
  gerarCartaoPdf,
  gerarMapaJpeg,
  legendaCartao,
  textosCartao,
  type DadosCartao,
  type ItemLegenda,
  type OpcoesCartao,
} from "@/lib/territorios/cartao";
import type { ConfigMapa } from "@/lib/territorios/config";

// Tela cheia com a pré-visualização do cartão (mesmo desenho do PDF) e as opções
// de mostrar/esconder cada elemento. "Baixar PDF" gera o arquivo com as mesmas opções.

type Previa = {
  imagem: string;
  rotulos: { texto: string; x: number; y: number }[];
  legenda: ItemLegenda[];
};

export function PreviaCartao({
  dados,
  config,
  divisaoId,
  nomeArquivo,
  aoFechar,
}: {
  dados: DadosCartao;
  config: ConfigMapa;
  divisaoId: string | null;
  nomeArquivo: string;
  aoFechar: () => void;
}) {
  // Padrão: só o esmaecido fora do território; as demais opções começam desmarcadas.
  const [contorno, setContorno] = useState(false);
  const [quadras, setQuadras] = useState(false);
  const [nomes, setNomes] = useState(false);
  const [esmaecer, setEsmaecer] = useState(true);
  const [construcoes, setConstrucoes] = useState(false);
  const [casas, setCasas] = useState(false);
  const [naoVisitar, setNaoVisitar] = useState(false);
  const [irmaos, setIrmaos] = useState(false);
  const [girar, setGirar] = useState(false);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [gerando, setGerando] = useState(true);
  const [baixando, setBaixando] = useState(false);
  const [baixandoJpeg, setBaixandoJpeg] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const sequencia = useRef(0);

  const opcoes: OpcoesCartao = {
    estilo: config.estilo,
    divisaoId,
    mostrarCasas: casas,
    mostrarConstrucoes: construcoes,
    mostrarNaoVisitar: naoVisitar,
    mostrarIrmaos: irmaos,
    mostrarContorno: contorno,
    girarMapa: girar,
    mostrarQuadras: quadras,
    mostrarNomesQuadras: nomes,
    esmaecerFora: esmaecer,
  };
  const chave = JSON.stringify([girar, contorno, casas, construcoes, naoVisitar, irmaos, quadras, nomes, esmaecer]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    const minha = ++sequencia.current;
    const espera = setTimeout(async () => {
      setGerando(true);
      setErro(null);
      try {
        const r = await desenharMapaCartao(dados, opcoes);
        if (minha !== sequencia.current) return;
        setPrevia({
          imagem: r.imagem,
          rotulos: r.rotulos,
          legenda: legendaCartao(r.casas),
        });
      } catch (e) {
        if (minha !== sequencia.current) return;
        console.error("Erro na pré-visualização:", e);
        setErro(e instanceof Error ? e.message : "Não foi possível montar a pré-visualização.");
      } finally {
        if (minha === sequencia.current) setGerando(false);
      }
    }, 150);
    return () => clearTimeout(espera);
    // opcoes deriva do estado em `chave`; dados e config não mudam enquanto a tela está aberta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  async function baixarJpeg() {
    setBaixandoJpeg(true);
    setErro(null);
    try {
      const blob = await gerarMapaJpeg(dados, opcoes);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nomeArquivo.replace(/\.pdf$/, "-mapa.jpg");
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      console.error("Erro ao gerar o JPEG:", e);
      setErro(e instanceof Error ? e.message : "Não foi possível gerar o JPEG.");
    } finally {
      setBaixandoJpeg(false);
    }
  }

  async function baixar() {
    setBaixando(true);
    setErro(null);
    try {
      const bytes = await gerarCartaoPdf(dados, opcoes);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = nomeArquivo;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      console.error("Erro ao gerar o cartão:", e);
      setErro(e instanceof Error ? e.message : "Não foi possível gerar o cartão.");
    } finally {
      setBaixando(false);
    }
  }

  const { titulo, subtitulo } = textosCartao(dados, opcoes);

  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-marfim">
      <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <button type="button" onClick={aoFechar} className="btn-secondary" aria-label="Voltar">
          <ArrowLeft className="size-4" />
          Voltar
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900">Pré-visualização do cartão</p>
          <p className="truncate text-xs text-slate-500">{titulo}</p>
        </div>
        <button
          type="button"
          onClick={baixarJpeg}
          disabled={baixandoJpeg || gerando || !previa}
          className="btn-secondary"
          title="Só o mapa, sem título nem legenda, para colar nos cartões"
        >
          {baixandoJpeg ? <Loader2 className="size-4 animate-spin" /> : <IconeImagem className="size-4" />}
          JPEG do mapa
        </button>
        <button type="button" onClick={baixar} disabled={baixando || gerando || !previa} className="btn-primary">
          {baixando ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4" />}
          Baixar PDF
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:flex-row">
        <div className="min-w-0 flex-1">
          <div className="relative mx-auto max-w-4xl rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
            <p className="text-base font-bold text-primaria-600">{titulo}</p>
            <p className="mb-2 text-xs text-slate-500">{subtitulo}</p>
            <div className="relative aspect-[14/9] w-full overflow-hidden border border-primaria-600 bg-slate-100">
              {previa && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previa.imagem} alt="Pré-visualização do mapa do cartão" className="size-full" />
              )}
              {previa?.rotulos.map((r) => (
                <span
                  key={r.texto}
                  className="absolute -translate-x-1/2 -translate-y-1/2 rounded bg-white/80 px-1 text-[10px] font-bold text-primaria-600"
                  style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%` }}
                >
                  {r.texto}
                </span>
              ))}
              {gerando && (
                <div className="absolute inset-0 grid place-items-center bg-white/50">
                  <Loader2 className="size-6 animate-spin text-primaria-600" />
                </div>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
              {previa?.legenda.map((l) => (
                <span key={l.texto} className="flex items-center gap-1">
                  <span className="inline-block size-2.5" style={{ background: l.cor }} />
                  {l.texto}
                </span>
              ))}
            </div>
          </div>
          {erro && <p className="mt-2 text-center text-sm text-red-600">{erro}</p>}
        </div>

        <aside className="w-full shrink-0 space-y-2 rounded-lg border border-slate-200 bg-white p-4 lg:w-72">
          <p className="text-sm font-semibold text-slate-900">Mostrar no cartão</p>
          {!divisaoId && <Opcao marcado={contorno} aoMudar={setContorno} texto="Contorno do território" />}
          {!divisaoId && dados.divisoes.length > 0 && (
            <>
              <Opcao marcado={quadras} aoMudar={setQuadras} texto="Quadras" />
              <Opcao marcado={nomes} aoMudar={setNomes} texto="Nomes das quadras" />
            </>
          )}
          <Opcao marcado={esmaecer} aoMudar={setEsmaecer} texto="Esmaecer o mapa fora do território" />
          <Opcao marcado={girar} aoMudar={setGirar} texto="Girar o mapa para preencher o cartão (ignora o norte)" />
          <Opcao marcado={construcoes} aoMudar={setConstrucoes} texto="Construções do mapa (escolas, hospitais…)" />
          <Opcao marcado={casas} aoMudar={setCasas} texto="Casas" />
          {casas && (
            <div className="space-y-2 pl-5">
              <Opcao marcado={naoVisitar} aoMudar={setNaoVisitar} texto="Não visitar (em vermelho)" />
              <Opcao marcado={irmaos} aoMudar={setIrmaos} texto="Casas de irmãos" />
            </div>
          )}
        </aside>
      </div>
    </div>,
    document.body,
  );
}

function Opcao({ marcado, aoMudar, texto }: { marcado: boolean; aoMudar: (v: boolean) => void; texto: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" checked={marcado} onChange={(e) => aoMudar(e.target.checked)} className="size-4" />
      {texto}
    </label>
  );
}
