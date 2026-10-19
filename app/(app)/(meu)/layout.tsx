import { Suspense } from "react";
import { AbasMeuRelatorio, AbasMeuRelatorioEstaticas } from "./abas";

// Área "Meu Relatório" do cabeçalho: abas Registrar horas (/horas) e Meu
// relatório (/publicador). O grupo (meu) não muda os endereços.
export default function MeuRelatorioLayout({ children }: { children: React.ReactNode }) {
  return (
    // No celular, espaço para a barra de abas fixa no rodapé.
    <div className="space-y-6 pb-20 sm:pb-0">
      <Suspense fallback={<AbasMeuRelatorioEstaticas />}>
        <AbasMeuRelatorio />
      </Suspense>
      {children}
    </div>
  );
}
