import { Suspense } from "react";
import type { Metadata } from "next";
import { COLUNAS_EVENTO, type Evento } from "@/lib/eventos";
import { dataAtual } from "@/lib/mes";
import { ehSecretario } from "@/lib/permissoes";
import { exigirLembretes } from "../_acesso";
import { carregarPreferencias } from "../_preferencias/dados";
import { AvisoEventos } from "../_preferencias/formularios";
import { AgendaEventos } from "./_componentes/agenda";

export const metadata: Metadata = { title: "Lembretes de eventos" };

// Aba Eventos: os eventos da congregação (o secretário cadastra) e a escolha
// de quando cada pessoa quer ser avisada (envio em lib/notificacoes/agenda.ts).
export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Eventos />
    </Suspense>
  );
}

async function Eventos() {
  const { supabase, pessoa } = await exigirLembretes();
  const prefs = await carregarPreferencias();
  const hoje = dataAtual();
  const { data, error } = await supabase
    .from("eventos_congregacao")
    .select(COLUNAS_EVENTO)
    .gte("data", hoje)
    .order("data")
    .order("hora")
    .limit(100)
    .overrideTypes<Evento[], { merge: false }>();
  if (error) console.error("Erro ao carregar os eventos:", error);

  return (
    <>
      {prefs && (
        <section className="card overflow-hidden rounded-3xl">
          <AvisoEventos inicial={prefs.eventos} />
        </section>
      )}
      <AgendaEventos eventos={data ?? []} hoje={hoje} podeEditar={ehSecretario(pessoa)} />
    </>
  );
}
