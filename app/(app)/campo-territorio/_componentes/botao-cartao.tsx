"use client";

import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { semanaAtual } from "@/lib/designacoes/semana";
import { gerarCartaoPdf } from "@/lib/territorios/cartao";
import type { ConfigMapa } from "@/lib/territorios/config";
import { carregarTerritorioCampo, type TerritorioCampo } from "../actions";

// Baixa o cartão do território em PDF (feito no navegador; ver lib/territorios/cartao.ts).
// Usa os dados já carregados, se houver; senão busca pelo território.

export function BotaoCartao({
  territorioId,
  config,
  dados,
  divisaoId = null,
  rotulo = "Cartão em PDF",
  className = "btn-secondary",
}: {
  territorioId: string;
  config: ConfigMapa;
  dados?: TerritorioCampo | null;
  divisaoId?: string | null;
  rotulo?: string;
  className?: string;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [satelite, setSatelite] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function baixar() {
    setErro(null);
    setOcupado(true);
    try {
      let t = dados ?? null;
      if (!t) {
        const r = await carregarTerritorioCampo(territorioId, 0, semanaAtual());
        if (r.erro || !r.territorio) throw new Error(r.erro ?? "Não foi possível carregar o território.");
        t = r.territorio;
      }
      const bytes = await gerarCartaoPdf(
        {
          numero: t.numero,
          nome: t.nome,
          tipo: t.tipo,
          limite: t.limite,
          divisoes: t.divisoes,
          casas: t.casas.map((c) => ({
            contorno: c.contorno,
            nao_visitar: c.nao_visitar,
            tipo: c.tipo,
            divisao_id: c.divisao_id,
          })),
        },
        { estilo: config.estilo, satelite: config.satelite, usarSatelite: satelite, divisaoId },
      );
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `territorio-${t.numero.replace(/[^\w-]+/g, "_")}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      console.error("Erro ao gerar o cartão:", e);
      setErro(e instanceof Error ? e.message : "Não foi possível gerar o cartão.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={baixar} disabled={ocupado} className={className}>
          {ocupado ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4" />}
          {rotulo}
        </button>
        {config.satelite && (
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={satelite} onChange={(e) => setSatelite(e.target.checked)} className="size-3.5" />
            Imagem aérea
          </label>
        )}
      </div>
      {erro && <p className="text-xs text-red-600">{erro}</p>}
    </div>
  );
}
