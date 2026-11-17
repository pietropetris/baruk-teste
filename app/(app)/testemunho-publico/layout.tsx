import { AbasTP } from "./abas";

// Testemunho público (migração 053): horários, horários fixos, equipamentos e pontos.
export default function TestemunhoPublicoLayout({ children }: { children: React.ReactNode }) {
  return (
    // No celular, espaço para a barra de abas fixa no rodapé.
    <div className="space-y-6 pb-20 sm:pb-0">
      <AbasTP />
      {children}
    </div>
  );
}
