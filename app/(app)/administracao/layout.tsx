import { Suspense } from "react";
import { getAcessos } from "@/lib/permissoes";
import { AbasAdministracao, AbasAdministracaoEstaticas } from "./abas";

// Administração da congregação (coordenador; o SS vê só Funções, sem abas).
// O acesso é verificado em cada página (layouts não re-renderizam na navegação).
export default function AdministracaoLayout({ children }: { children: React.ReactNode }) {
  return (
    // No celular, espaço para a barra de abas fixa no rodapé.
    <div className="space-y-6 pb-20 sm:pb-0">
      <Suspense fallback={<AbasAdministracaoEstaticas />}>
        <Abas />
      </Suspense>
      {children}
    </div>
  );
}

async function Abas() {
  const { coordenador } = await getAcessos();
  return coordenador ? <AbasAdministracao /> : null;
}
