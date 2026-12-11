"use client";

import { useRef, useState, useTransition } from "react";
import { CircleAlert, FileUp, LoaderCircle, Upload } from "lucide-react";
import { formatarData } from "@/lib/mes";
import { enviarModeloS88 } from "./actions";

const BOTAO_CONTORNO =
  "inline-flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-primaria-700 bg-white px-5 text-base font-bold text-primaria-900 transition hover:bg-primaria-50";

/**
 * Rodapé do card "Ano de serviço": exportar o S-88 em PDF. Na primeira vez,
 * pede o modelo oficial (S-88_T.pdf), que fica guardado para a congregação.
 */
export function ExportarS88({
  ano,
  modelo,
}: {
  ano: number;
  /** Modelo já enviado (nome e data), ou null. */
  modelo: { nome_arquivo: string | null; enviado_em: string } | null;
}) {
  const [enviando, setEnviando] = useState(false);
  const [pedindoModelo, setPedindoModelo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const arquivo = useRef<HTMLInputElement>(null);

  function enviar(f: File) {
    const dados = new FormData();
    dados.set("modelo", f);
    setErro(null);
    setEnviando(true);
    iniciar(async () => {
      const r = await enviarModeloS88(dados);
      setEnviando(false);
      if (r.ok) setPedindoModelo(false);
      else setErro(r.mensagem);
    });
  }

  const escolherArquivo = (
    <input
      ref={arquivo}
      type="file"
      accept="application/pdf,.pdf"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) enviar(f);
      }}
    />
  );

  return (
    <div className="space-y-3 p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {modelo ? (
          <a href={`/secretario/reunioes/exportar?ano=${ano}`} download className={BOTAO_CONTORNO}>
            <FileUp className="size-4" />
            Exportar S-88 (PDF)
          </a>
        ) : (
          <button type="button" onClick={() => setPedindoModelo(true)} className={BOTAO_CONTORNO}>
            <FileUp className="size-4" />
            Exportar S-88 (PDF)
          </button>
        )}
        {modelo && (
          <button
            type="button"
            onClick={() => arquivo.current?.click()}
            disabled={pendente}
            className="text-sm font-medium text-primaria-900 underline underline-offset-4 hover:text-primaria-700"
            title={`Modelo enviado em ${formatarData(modelo.enviado_em)}${modelo.nome_arquivo ? ` (${modelo.nome_arquivo})` : ""}`}
          >
            {enviando ? "Enviando modelo…" : "Trocar modelo do S-88"}
          </button>
        )}
      </div>

      {!modelo && pedindoModelo && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-sm text-slate-600">
          <p>
            Para exportar, envie uma vez o <strong>modelo oficial do S-88</strong> (o PDF preenchível,
            &quot;S-88_T.pdf&quot;). Ele fica guardado para a congregação; o Baruk não distribui formulários oficiais.
          </p>
          <button
            type="button"
            onClick={() => arquivo.current?.click()}
            disabled={pendente}
            className="btn-primary py-2"
          >
            {enviando ? <LoaderCircle className="size-4 animate-spin" /> : <Upload className="size-4" />}
            {enviando ? "Enviando…" : "Escolher o PDF do S-88"}
          </button>
        </div>
      )}

      {erro && (
        <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
      {escolherArquivo}
      <p className="text-xs text-slate-500">
        A folha leva este ano de serviço e o anterior (se tiver lançamentos). A média de cada mês e a do ano seguem as
        da aba Reuniões.
      </p>
    </div>
  );
}
