import { Suspense } from "react";
import { getAcessos } from "@/lib/permissoes";
import { AbasSecretario, AbasSecretarioEstaticas } from "./abas";

// O acesso é verificado em cada página (layouts não re-renderizam na navegação).
export default function SecretarioLayout({ children }: LayoutProps<"/secretario">) {
  return (
    // No celular, espaço para a barra de abas fixa no rodapé.
    <div className="space-y-6 pb-20 sm:pb-0">
      <Suspense fallback={<AbasSecretarioEstaticas />}>
        <Abas />
      </Suspense>
      {children}
    </div>
  );
}

/** Com as áreas próprias dos servos (Contas, Publicações) que o secretário ativou. */
async function Abas() {
  const { areasServo } = await getAcessos();
  return <AbasSecretario areas={areasServo} />;
}
