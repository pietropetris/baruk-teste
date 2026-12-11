"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, CircleAlert, Images, LoaderCircle, Sparkles, TriangleAlert, X } from "lucide-react";
import { REUNIOES, SEMANAS, type Reuniao } from "@/lib/assistencia";
import { chaveNome } from "@/lib/importacao/tipos";
import type { CelulaLida, LeituraFolha } from "@/lib/ia/folha-assistencia";
import type { Celula, ValoresMes } from "./actions";
import { lerFotoAssistencia } from "./ia-actions";

// Leitura da foto da folha de assistência (módulo opcional de IA): botão,
// redução da foto no navegador e painel de conferência antes de preencher.

/** Lado maior da foto enviada (suficiente para ler a folha; fica abaixo de 1 MB). */
const LADO_MAXIMO = 1568;
const NOTA_SEM_REUNIAO = "Não houve reunião";
/**
 * Tempo máximo de espera pela leitura no navegador. Acima do pior caso do
 * servidor (2 min, em lib/ia/provedor.ts), para nunca girar sem fim.
 */
const LIMITE_LEITURA_MS = 150_000;

class TempoEsgotado extends Error {}

/** Espera a promessa até o limite; depois disso, desiste (o resultado tardio é ignorado). */
function comLimite<T>(promessa: Promise<T>, ms: number): Promise<T> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, falha) => {
    relogio = setTimeout(() => falha(new TempoEsgotado()), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(relogio));
}

type Chave = keyof ValoresMes;

const ROTULO = Object.fromEntries(REUNIOES.map((r) => [r.valor, r.rotulo])) as Record<Reuniao, string>;
const rotuloCelula = (reuniao: Reuniao, semana: number) => `Semana ${semana} · ${ROTULO[reuniao]}`;
const exibir = (c: Celula) => (c.valor === "" ? "vazio" : c.modo === "nota" ? `nota "${c.valor}"` : c.valor);

/** O que a leitura propõe para a célula (null = nada a preencher). */
function propostaDa(c: CelulaLida): Celula | null {
  if ((c.tipo === "numero" || c.tipo === "incerto") && c.valor !== null && c.valor >= 0 && c.valor <= 9999) {
    return { modo: "numero", valor: String(c.valor) };
  }
  if (c.tipo === "sem_reuniao") return { modo: "nota", valor: NOTA_SEM_REUNIAO };
  return null;
}

const iguais = (a: Celula, b: Celula) => a.modo === b.modo && (a.modo === "nota" || a.valor.trim() === b.valor.trim());

export type Analise = {
  preencher: { chave: Chave; celula: Celula }[];
  divergencias: { chave: Chave; rotulo: string; atual: Celula; lida: Celula }[];
  /** Células em que a leitura teve dúvida (com palpite ou sem leitura). */
  incertas: { chave: Chave; rotulo: string; texto: string }[];
};

/** Compara a leitura com o formulário: vazias são preenchidas; diferentes, perguntadas. */
export function analisar(leitura: LeituraFolha, valores: ValoresMes): Analise {
  const a: Analise = { preencher: [], divergencias: [], incertas: [] };
  for (const s of leitura.semanas) {
    if (!SEMANAS.includes(s.semana as (typeof SEMANAS)[number])) continue;
    for (const { valor: reuniao } of REUNIOES) {
      const chave = `${reuniao}_${s.semana}` as Chave;
      const lida = s[reuniao];
      const proposta = propostaDa(lida);
      const rotulo = rotuloCelula(reuniao, s.semana);
      if (lida.tipo === "incerto") {
        a.incertas.push({
          chave,
          rotulo,
          texto: proposta
            ? `lido como ${proposta.valor} — confira`
            : `não deu para ler${lida.lido ? ` (${lida.lido})` : ""}`,
        });
      }
      if (!proposta) continue;
      const atual = valores[chave];
      if (atual.valor.trim() === "") a.preencher.push({ chave, celula: proposta });
      else if (!iguais(atual, proposta)) a.divergencias.push({ chave, rotulo, atual, lida: proposta });
    }
  }
  return a;
}

/** Reduz a foto (lado maior LADO_MAXIMO, JPEG) para enviar rápido e abaixo do limite. */
async function reduzir(arquivo: File): Promise<Blob> {
  const imagem = await createImageBitmap(arquivo, {
    imageOrientation: "from-image",
  });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(imagem.width * escala);
  canvas.height = Math.round(imagem.height * escala);
  canvas.getContext("2d")!.drawImage(imagem, 0, 0, canvas.width, canvas.height);
  imagem.close();
  return new Promise((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error("Falha ao converter a foto"))), "image/jpeg", 0.85),
  );
}

/**
 * Botão "Ler foto da folha": no celular, menu com "Tirar foto" (abre a câmera,
 * atributo capture) e "Escolher da galeria"; no computador, direto a galeria.
 * Envia a foto reduzida e devolve a leitura.
 */
export function BotaoLerFoto({
  onLida,
  desativado,
  larga = false,
}: {
  onLida: (leitura: LeituraFolha) => void;
  desativado?: boolean;
  /** Botão de contorno, em largura total no celular (usado na edição da assistência). */
  larga?: boolean;
}) {
  const galeria = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!menu) return;
    function fora(e: PointerEvent) {
      if (!raiz.current?.contains(e.target as Node)) setMenu(false);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") setMenu(false);
    }
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [menu]);

  function abrir() {
    // Tela de toque (celular/tablet): oferece a câmera; senão, só a galeria.
    if (window.matchMedia("(pointer: coarse)").matches) setMenu((m) => !m);
    else galeria.current?.click();
  }

  function escolherOrigem(origem: "camera" | "galeria") {
    setMenu(false);
    (origem === "camera" ? camera : galeria).current?.click();
  }

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = ""; // permite escolher a mesma foto de novo
    if (!arquivo) return;
    setErro(null);
    setLendo(true);
    try {
      let foto: Blob;
      try {
        foto = await reduzir(arquivo);
      } catch {
        setErro("Não foi possível abrir esta foto. Tente uma foto em JPEG ou PNG.");
        return;
      }
      const dados = new FormData();
      dados.set("imagem", new File([foto], "folha.jpg", { type: "image/jpeg" }));
      const r = await comLimite(lerFotoAssistencia(dados), LIMITE_LEITURA_MS);
      if (r.status === "erro") setErro(r.mensagem);
      else onLida(r.leitura);
    } catch (e) {
      setErro(
        e instanceof TempoEsgotado
          ? "A leitura demorou demais. Tente de novo."
          : "Não foi possível enviar a foto. Verifique a conexão.",
      );
    } finally {
      setLendo(false);
    }
  }

  const itemMenu =
    "flex w-full items-center gap-2.5 px-4 py-3 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-50";

  return (
    <>
      <input
        ref={galeria}
        type="file"
        accept="image/*"
        onChange={escolher}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
      />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={escolher}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
      />
      <div ref={raiz} className={`relative ${larga ? "w-full lg:w-auto" : ""}`}>
        <button
          type="button"
          onClick={abrir}
          disabled={lendo || desativado}
          aria-haspopup="menu"
          aria-expanded={menu}
          className={
            larga
              ? "inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-primaria-700 bg-white px-5 text-base font-bold text-primaria-900 transition hover:bg-primaria-50 disabled:cursor-not-allowed disabled:opacity-60 lg:w-auto"
              : "btn-secondary"
          }
        >
          {lendo ? <LoaderCircle className="size-4 animate-spin" /> : <Camera className="size-4" />}
          {lendo ? "Lendo a folha…" : "Ler foto da folha"}
        </button>
        {menu && (
          <div
            role="menu"
            className="absolute bottom-full left-0 z-20 mb-2 w-56 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
          >
            <button type="button" role="menuitem" onClick={() => escolherOrigem("camera")} className={itemMenu}>
              <Camera className="size-4" />
              Tirar foto
            </button>
            <button type="button" role="menuitem" onClick={() => escolherOrigem("galeria")} className={itemMenu}>
              <Images className="size-4" />
              Escolher da galeria
            </button>
          </div>
        )}
      </div>
      {erro && (
        <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </>
  );
}

/** Painel de conferência da leitura, antes de preencher o formulário. */
export function PainelLeitura({
  leitura,
  analise,
  nomeMes,
  onPreencher,
  onDescartar,
}: {
  leitura: LeituraFolha;
  analise: Analise;
  /** Nome do mês aberto ("junho"), para comparar com o da folha. */
  nomeMes: string;
  onPreencher: (substituir: Set<Chave>) => void;
  onDescartar: () => void;
}) {
  const [substituir, setSubstituir] = useState<Set<Chave>>(new Set());
  const mesDiferente = leitura.mes_escrito !== null && chaveNome(leitura.mes_escrito) !== chaveNome(nomeMes);
  const nada = analise.preencher.length === 0 && analise.divergencias.length === 0;

  function alternar(chave: Chave) {
    setSubstituir((s) => {
      const nova = new Set(s);
      if (nova.has(chave)) nova.delete(chave);
      else nova.add(chave);
      return nova;
    });
  }

  return (
    <section
      aria-label="Leitura da foto"
      className="space-y-3 border-b border-primaria-100 bg-primaria-50/60 px-4 py-4 text-sm sm:px-5"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-center gap-2 font-medium text-slate-900">
          <Sparkles className="size-4 text-primaria-600" />
          Leitura da foto
          <span className="font-normal text-slate-500">
            · {leitura.reserva ? "conferida por um modelo mais preciso" : "feita pela IA"}; confira antes de salvar
          </span>
        </p>
        <button
          type="button"
          onClick={onDescartar}
          aria-label="Descartar leitura"
          className="flex size-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-white hover:text-slate-700"
        >
          <X className="size-4" />
        </button>
      </div>

      {mesDiferente && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />A folha diz &ldquo;{leitura.mes_escrito}&rdquo;, mas o mês
          aberto é {nomeMes}. Confira se é a folha certa antes de preencher.
        </p>
      )}

      <p className="text-slate-700">
        {nada
          ? "A leitura não traz nada novo para este mês."
          : `${analise.preencher.length} ${analise.preencher.length === 1 ? "campo vazio será preenchido" : "campos vazios serão preenchidos"}.`}
      </p>

      {analise.divergencias.length > 0 && (
        <div className="space-y-1.5">
          <p className="font-medium text-slate-800">
            Valores diferentes do que já está no Baruk — marque os que quer substituir:
          </p>
          <ul className="space-y-1">
            {analise.divergencias.map((d) => (
              <li key={d.chave}>
                <label className="flex cursor-pointer items-center gap-2.5 text-slate-700">
                  <input
                    type="checkbox"
                    checked={substituir.has(d.chave)}
                    onChange={() => alternar(d.chave)}
                    className="size-4 accent-primaria-600"
                  />
                  {d.rotulo}: no Baruk {exibir(d.atual)} → na folha {exibir(d.lida)}
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}

      {analise.incertas.length > 0 && (
        <ul className="space-y-1 text-amber-800">
          {analise.incertas.map((i) => (
            <li key={i.chave} className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              {i.rotulo}: {i.texto}
            </li>
          ))}
        </ul>
      )}

      {leitura.avisos.length > 0 && (
        <details className="text-slate-600">
          <summary className="cursor-pointer text-xs font-medium text-slate-500">Observações da leitura</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
            {leitura.avisos.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onPreencher(substituir)} disabled={nada} className="btn-primary py-2">
          Preencher
        </button>
        <button type="button" onClick={onDescartar} className="btn-secondary py-2">
          Descartar
        </button>
      </div>
    </section>
  );
}
