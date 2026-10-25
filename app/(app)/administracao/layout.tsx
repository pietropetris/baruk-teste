import { Suspense } from "react";
import { AbasAdministracao, AbasAdministracaoEstaticas } from "./abas";

// Administração da congregação (coordenador). O acesso é verificado em cada
// página (layouts não re-renderizam na navegação).
export default function AdministracaoLayout({ children }: { children: React.ReactNode }) {
  return (
    // No celular, espaço para a barra de abas fixa no rodapé.
    <div className="space-y-6 pb-20 sm:pb-0">
      <Suspense fallback={<AbasAdministracaoEstaticas />}>
        <AbasAdministracao />
      </Suspense>
      {children}
    </div>
  );
}
