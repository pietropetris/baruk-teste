import { Suspense } from "react";
import { getAreasDesignacoes } from "@/lib/designacoes/dados";
import { AbasDesignacoes, AbasDesignacoesEstaticas } from "./abas";

// Designações (migração 025): todos da congregação veem; cada página mostra
// os botões de edição a quem edita aquela área (minhas_areas_designacoes). A
// aba Sorteio só aparece para quem edita alguma área.
export default function DesignacoesLayout({ children }: { children: React.ReactNode }) {
  return (
    // No celular, espaço para a barra de abas fixa no rodapé.
    <div className="space-y-6 pb-20 sm:pb-0">
      <Suspense fallback={<AbasDesignacoesEstaticas />}>
        <Abas />
      </Suspense>
      {children}
    </div>
  );
}

async function Abas() {
  const areas = await getAreasDesignacoes();
  return <AbasDesignacoes sorteio={areas.size > 0} />;
}
