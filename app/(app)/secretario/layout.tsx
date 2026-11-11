import { Suspense } from "react";
import { AbasSecretario, AbasSecretarioEstaticas } from "./abas";

// O acesso é verificado em cada página (layouts não re-renderizam na navegação).
export default function SecretarioLayout({ children }: LayoutProps<"/secretario">) {
  return (
    // No celular, espaço para a barra de abas fixa no rodapé.
    <div className="space-y-6 pb-20 sm:pb-0">
      <Suspense fallback={<AbasSecretarioEstaticas />}>
        <AbasSecretario />
      </Suspense>
      {children}
    </div>
  );
}
