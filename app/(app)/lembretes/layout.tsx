import { Suspense } from "react";
import { getAreaLembretes } from "@/lib/notificacoes/servos";
import { AbasLembretes, AbasLembretesEstaticas } from "./abas";
import { CanaisResumo } from "./_canais";

// Área Lembretes (para todos): abas em pílulas no topo. O acesso é conferido
// em cada página (layouts não re-renderizam na navegação). O cartão "Onde
// você recebe" fica ao lado no computador e embaixo no celular.
export default function LembretesLayout({ children }: LayoutProps<"/lembretes">) {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Lembretes</h1>
        <p className="mt-1 text-base text-slate-500">Escolha o que o Baruk deve lembrar você e a que horas.</p>
      </div>
      <Suspense fallback={<AbasLembretesEstaticas />}>
        <Abas />
      </Suspense>
      <div className="gap-5 space-y-5 lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:space-y-0">
        <div className="min-w-0 space-y-5">{children}</div>
        <aside className="lg:sticky lg:top-6">
          <Suspense fallback={<div className="skeleton h-40 rounded-3xl" />}>
            <CanaisResumo />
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
