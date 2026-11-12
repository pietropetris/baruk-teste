import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServos } from "@/lib/notificacoes/servos";
import { dataAtual } from "@/lib/mes";
import { exigirLembretes } from "../_acesso";
import { ListaManutencao, type Manutencao } from "./_componentes/lista";

export const metadata: Metadata = { title: "Lembretes de manutenção" };

// Aba Manutenção (só o Contato de Manutenção, migração 039): as manutenções
// semestrais que nascem dos congressos e as que o contato cria. Avisos em
// lib/notificacoes/manutencao.ts. Fichas de trabalho e grupos de manutenção
// ficam para uma etapa futura (docs/roadmap.md).
export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { supabase } = await exigirLembretes();
  if (!(await getServos()).includes("contato_manutencao")) redirect("/lembretes");

  // Traz os semestrais dos congressos já cadastrados (idempotente).
  const { error: erroSync } = await supabase.rpc("sincronizar_manutencao");
  if (erroSync) console.error("Erro ao sincronizar a manutenção:", erroSync.message);

  const { data, error } = await supabase
    .from("manutencao_lembretes")
    .select("id, origem, objeto, servico, vencimento, lembrar_em, concluido_em")
    .order("vencimento")
    .limit(200)
    .overrideTypes<Manutencao[], { merge: false }>();
  if (error) console.error("Erro ao carregar a manutenção:", error);

  return <ListaManutencao itens={data ?? []} hoje={dataAtual()} />;
}
