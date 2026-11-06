import { Suspense } from "react";
import { AbasDesignacoes, AbasDesignacoesEstaticas } from "./abas";

// Designações (migração 025): todos da congregação veem; cada página mostra
// os botões de edição a quem edita aquela área (minhas_areas_designacoes).
export default function DesignacoesLayout({ children }: { children: React.ReactNode }) {
  return (
    // No celular, espaço para a barra de abas fixa no rodapé.
    <div className="space-y-6 pb-20 sm:pb-0">
      <Suspense fallback={<AbasDesignacoesEstaticas />}>
        <AbasDesignacoes />
      </Suspense>
      {children}
    </div>
  );
}
