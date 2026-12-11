import { Suspense } from "react";
import type { Metadata } from "next";
import { History, Mail, Smartphone } from "lucide-react";
import { TituloCartao } from "../../_administracao/titulo";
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

type Envio = {
  tipo: string;
  referencia: string;
  canal: "push" | "email";
  enviada_em: string;
};

const TIPOS_FUNCAO = new Set<string>(LEMBRETES.map((l) => l.tipo));

function rotulos(
  e: { tipo: string; referencia: string },
  eventos: Map<string, string>,
): { titulo: string; detalhe?: string } {
  const [ref] = e.referencia.split("@");
  switch (e.tipo) {
    case "lembrete_dia1":
      return {
        titulo: "Lembrete do relatório",
        detalhe: rotuloMes(e.referencia),
      };
    case "lembrete_dia5":
      return {
        titulo: "Último aviso do relatório",
        detalhe: rotuloMes(e.referencia),
      };
    case "resumo_secretario":
      return {
        titulo: "Resumo de pendências",
        detalhe: rotuloMes(e.referencia),
      };
    case "evento":
      return {
        titulo: "Evento",
        detalhe: eventos.get(e.referencia) ?? "Evento removido",
      };
    case "designacoes":
      return {
        titulo: "Resumo das designações",
        detalhe: `Semana de ${ref.split("-").reverse().slice(0, 2).join("/")}`,
      };
    default:
      if (TIPOS_FUNCAO.has(e.tipo)) {
        const tipo = e.tipo as TipoLembrete;
        return {
          titulo: definicaoLembrete(tipo).rotulo,
          detalhe: rotuloCiclo({ tipo, referencia: ref }),
        };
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
  const avisos: {
    chave: string;
    titulo: string;
    detalhe?: string;
    quando: string;
    canais: Set<string>;
  }[] = [];
  for (const e of data ?? []) {
    const chave = `${e.tipo}|${e.referencia}`;
    const existente = avisos.find((a) => a.chave === chave);
    if (existente) existente.canais.add(e.canal);
    else
      avisos.push({
        chave,
        ...rotulos(e, eventos),
        quando: e.enviada_em,
        canais: new Set([e.canal]),
      });
  }

  return (
    <section className="card overflow-hidden rounded-3xl">
      <div className="space-y-3 px-6 pt-6 pb-5">
        <TituloCartao icone={History}>Avisos que o Baruk enviou a você</TituloCartao>
        <p className="text-base text-slate-500">Os mais recentes primeiro. Útil para conferir se um lembrete saiu.</p>
      </div>
      {avisos.length === 0 ? (
        <p className="border-t border-slate-200 px-6 py-6 text-base text-slate-500">Nenhum aviso enviado ainda.</p>
      ) : (
        <ul className="divide-y divide-slate-200 border-t border-slate-200">
          {avisos.map((a) => (
            <li key={a.chave} className="flex items-start gap-3 px-6 py-4">
              <span className="min-w-0 flex-1 text-base">
                <span className="block text-lg font-bold text-slate-900">{a.titulo}</span>
                {a.detalhe && <span className="block truncate text-slate-500">{a.detalhe}</span>}
                <span className="block text-slate-500">{formatarDataHora(a.quando)}</span>
              </span>
              <span className="mt-1 flex shrink-0 gap-2 text-slate-500">
                {a.canais.has("push") && <Smartphone className="size-5" aria-label="Neste aparelho" />}
                {a.canais.has("email") && <Mail className="size-5" aria-label="E-mail" />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
