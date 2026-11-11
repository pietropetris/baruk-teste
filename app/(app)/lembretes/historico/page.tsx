import { Suspense } from "react";
import type { Metadata } from "next";
import { Mail, Smartphone } from "lucide-react";
import { nomeDoEvento, type Evento } from "@/lib/eventos";
import { formatarDataHora, rotuloMes } from "@/lib/mes";
import { LEMBRETES, definicaoLembrete, rotuloCiclo, type TipoLembrete } from "@/lib/notificacoes/funcoes";
import { exigirLembretes } from "../_acesso";

export const metadata: Metadata = { title: "Histórico dos lembretes" };

// Aba Histórico: os últimos avisos enviados à pessoa (notificacoes_enviadas,
// que ela lê pela policy da migração 036).
export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-72 rounded-2xl" />}>
      <Historico />
    </Suspense>
  );
}

type Envio = { tipo: string; referencia: string; canal: "push" | "email"; enviada_em: string };

const TIPOS_FUNCAO = new Set<string>(LEMBRETES.map((l) => l.tipo));

function rotulos(e: { tipo: string; referencia: string }, eventos: Map<string, string>): { titulo: string; detalhe?: string } {
  const [ref] = e.referencia.split("@");
  switch (e.tipo) {
    case "lembrete_dia1":
      return { titulo: "Lembrete do relatório", detalhe: rotuloMes(e.referencia) };
    case "lembrete_dia5":
      return { titulo: "Último aviso do relatório", detalhe: rotuloMes(e.referencia) };
    case "resumo_secretario":
      return { titulo: "Resumo de pendências", detalhe: rotuloMes(e.referencia) };
    case "evento":
      return { titulo: "Evento", detalhe: eventos.get(e.referencia) ?? "Evento removido" };
    case "designacoes":
      return { titulo: "Resumo das designações", detalhe: `Semana de ${ref.split("-").reverse().slice(0, 2).join("/")}` };
    default:
      if (TIPOS_FUNCAO.has(e.tipo)) {
        const tipo = e.tipo as TipoLembrete;
        return { titulo: definicaoLembrete(tipo).rotulo, detalhe: rotuloCiclo({ tipo, referencia: ref }) };
      }
      return { titulo: e.tipo };
  }
}

async function Historico() {
  const { supabase, pessoa } = await exigirLembretes();
  const { data, error } = await supabase
    .from("notificacoes_enviadas")
    .select("tipo, referencia, canal, enviada_em")
    .eq("pessoa_id", pessoa.id)
    .order("enviada_em", { ascending: false })
    .limit(80)
    .overrideTypes<Envio[], { merge: false }>();
  if (error) console.error("Erro ao carregar o histórico de avisos:", error);

  const ids = [...new Set((data ?? []).filter((e) => e.tipo === "evento").map((e) => Number(e.referencia)))];
  const eventos = new Map<string, string>();
  if (ids.length > 0) {
    const { data: lista } = await supabase
      .from("eventos_congregacao")
      .select("id, tipo, titulo")
      .in("id", ids)
      .overrideTypes<Pick<Evento, "id" | "tipo" | "titulo">[], { merge: false }>();
    for (const ev of lista ?? []) eventos.set(String(ev.id), nomeDoEvento(ev));
  }

  // Um item por aviso (o mesmo aviso por push e e-mail vira uma linha só).
  const avisos: { chave: string; titulo: string; detalhe?: string; quando: string; canais: Set<string> }[] = [];
  for (const e of data ?? []) {
    const chave = `${e.tipo}|${e.referencia}`;
    const existente = avisos.find((a) => a.chave === chave);
    if (existente) existente.canais.add(e.canal);
    else avisos.push({ chave, ...rotulos(e, eventos), quando: e.enviada_em, canais: new Set([e.canal]) });
  }

  return (
    <section className="card overflow-hidden">
      <div className="px-5 pt-5 pb-4 sm:px-6">
        <h2 className="font-semibold">Avisos que o Baruk enviou a você</h2>
        <p className="mt-1 text-sm text-slate-500">Os mais recentes primeiro. Útil para conferir se um lembrete saiu.</p>
      </div>
      {avisos.length === 0 ? (
        <p className="border-t border-slate-100 px-5 py-6 text-sm text-slate-500 sm:px-6">Nenhum aviso enviado ainda.</p>
      ) : (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {avisos.map((a) => (
            <li key={a.chave} className="flex items-start gap-3 px-5 py-3.5 sm:px-6">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-medium text-slate-900">{a.titulo}</span>
                {a.detalhe && <span className="block truncate text-slate-500">{a.detalhe}</span>}
                <span className="block text-xs text-slate-500">{formatarDataHora(a.quando)}</span>
              </span>
              <span className="mt-0.5 flex shrink-0 gap-1.5 text-slate-400">
                {a.canais.has("push") && <Smartphone className="size-4" aria-label="Neste aparelho" />}
                {a.canais.has("email") && <Mail className="size-4" aria-label="E-mail" />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
