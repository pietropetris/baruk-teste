import { Suspense } from "react";
import { getAreaLembretes } from "@/lib/notificacoes/servos";
import { AbasLembretes, AbasLembretesEstaticas } from "./abas";
import { CanaisResumo } from "./_canais";

// Área Lembretes (para todos): abas Relatório, Funções e Eventos. O acesso é
// conferido em cada página (layouts não re-renderizam na navegação).
//  - Computador: abas na barra lateral; cartão "Onde você recebe" ao lado.
//  - Celular/tablet: abas no rodapé (ou no topo, a partir de "sm"); um aviso
//    no topo só se nenhum canal estiver ativo.
export default function LembretesLayout({ children }: LayoutProps<"/lembretes">) {
  return (
    <div className="space-y-6 pb-20 sm:pb-0">
      <Suspense fallback={<AbasLembretesEstaticas />}>
        <Abas />
      </Suspense>
      <div className="mx-auto max-w-5xl gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
        <div className="min-w-0 space-y-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Lembretes</h1>
            <p className="mt-1 text-sm text-slate-500">
              Escolha o que o Baruk deve lembrar você e a que horas (horário de Brasília).
            </p>
          </div>
          <Suspense fallback={null}>
            <div className="lg:hidden">
              <CanaisResumo modo="aviso" />
            </div>
          </Suspense>
          {children}
        </div>
        <aside className="hidden lg:sticky lg:top-6 lg:block">
          <Suspense fallback={<div className="skeleton h-40 rounded-2xl" />}>
            <CanaisResumo modo="lateral" />
          </Suspense>
        </aside>
      </div>
    </div>
  );
}

async function Abas() {
  const area = await getAreaLembretes();
  return <AbasLembretes funcoes={area?.funcoes ?? false} manutencao={area?.manutencao ?? false} />;
}
