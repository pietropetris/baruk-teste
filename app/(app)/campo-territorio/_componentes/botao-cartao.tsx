"use client";

import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";
import { semanaAtual } from "@/lib/designacoes/semana";
import type { DadosCartao } from "@/lib/territorios/cartao";
import type { ConfigMapa } from "@/lib/territorios/config";
import { carregarTerritorioCampo, type TerritorioCampo } from "../actions";
import { PreviaCartao } from "./previa-cartao";

// Abre a tela de pré-visualização do cartão do território (feito no navegador;
// ver lib/territorios/cartao.ts). Usa os dados já carregados, se houver; senão
// busca pelo território.

export function BotaoCartao({
  territorioId,
  config,
  dados,
  divisaoId = null,
  rotulo = "Exportar Cartão de Território",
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
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<TerritorioCampo | null>(null);

  async function abrir() {
    setErro(null);
    setOcupado(true);
    try {
      let t = dados ?? null;
      if (!t) {
        const r = await carregarTerritorioCampo(territorioId, 0, semanaAtual());
        if (r.erro || !r.territorio) throw new Error(r.erro ?? "Não foi possível carregar o território.");
        t = r.territorio;
      }
      setAberto(t);
    } catch (e) {
      console.error("Erro ao abrir o cartão:", e);
      setErro(e instanceof Error ? e.message : "Não foi possível abrir o cartão.");
    } finally {
      setOcupado(false);
    }
  }

  const dadosCartao: DadosCartao | null = aberto && {
    numero: aberto.numero,
    nome: aberto.nome,
    tipo: aberto.tipo,
    limite: aberto.limite,
    divisoes: aberto.divisoes,
    casas: aberto.casas.map((c) => ({
      contorno: c.contorno,
      nao_visitar: c.nao_visitar,
      tipo: c.tipo,
      divisao_id: c.divisao_id,
    })),
  };

  return (
    <div className="space-y-1.5">
      <button type="button" onClick={abrir} disabled={ocupado} className={className}>
        {ocupado ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4" />}
        {rotulo}
      </button>
      {erro && <p className="text-xs text-red-600">{erro}</p>}
      {aberto && dadosCartao && (
        <PreviaCartao
          dados={dadosCartao}
          config={config}
          divisaoId={divisaoId}
          nomeArquivo={`territorio-${aberto.numero.replace(/[^\w-]+/g, "_")}.pdf`}
          aoFechar={() => setAberto(null)}
        />
      )}
    </div>
  );
}
