import { Suspense } from "react";
import { AbasSecretario, AbasSecretarioEstaticas } from "./abas";

// O acesso é verificado em cada página (layouts não re-renderizam na navegação).
export default function SecretarioLayout({ children }: LayoutProps<"/secretario">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<AbasSecretarioEstaticas />}>
        <AbasSecretario />
      </Suspense>
      {children}
    </div>
  );
}
