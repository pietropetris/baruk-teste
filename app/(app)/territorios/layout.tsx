import { Suspense } from "react";
import { AbasTerritorios } from "./abas";
import { getAcessoTerritorios } from "@/lib/territorios/acesso";

// Área Territórios: Usar em campo, Análise de territórios e Editar territórios.
// O acesso a cada página é conferido nela mesma (layouts não re-renderizam na navegação).
export default function TerritoriosLayout({ children }: { children: React.ReactNode }) {
  return <AreaTerritorios>{children}</AreaTerritorios>;
}

export function AreaTerritorios({ children }: { children: React.ReactNode }) {
  return (
    // No celular, espaço para a barra de abas fixa no rodapé.
    <div className="space-y-6 pb-20 sm:pb-0">
      <Suspense fallback={null}>
        <Abas />
      </Suspense>
      {children}
    </div>
  );
}

async function Abas() {
  return <AbasTerritorios acesso={await getAcessoTerritorios()} />;
}
