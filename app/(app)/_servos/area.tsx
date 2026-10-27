import { Suspense } from "react";
import { redirect } from "next/navigation";
import { CircleCheck, History } from "lucide-react";
import { formatarDataHora } from "@/lib/mes";
import { getServosEAreas } from "@/lib/notificacoes/areas";
import {
  LEMBRETES,
  areaDoServo,
  definicaoLembrete,
  rotuloCiclo,
  type ServoComArea,
  type TipoLembrete,
} from "@/lib/notificacoes/funcoes";
import { ehSecretario } from "@/lib/permissoes";
import { getPessoa } from "@/lib/pessoa";
import { carregarLembretes } from "../configuracoes/_lembretes/dados";
import { ListaLembretes } from "../configuracoes/_lembretes/gerenciar";

// Área própria dos lembretes de um servo (migração 024): /contas e
// /publicacoes no menu; para o secretário, /secretario/contas e
// /secretario/publicacoes (abas da Visão Congregacional). Só existe quando a
// pessoa ligou "Mostrar numa área própria" em Configurações (o interruptor
// fica só lá); senão, volta para Configurações.

export function AreaServo({ servo, abaDoSecretario }: { servo: ServoComArea; abaDoSecretario: boolean }) {
  return (
    <Suspense fallback={<div className="skeleton mx-auto h-96 max-w-2xl rounded-2xl" />}>
      <Area servo={servo} abaDoSecretario={abaDoSecretario} />
    </Suspense>
  );
}

type Concluido = { tipo: TipoLembrete; referencia: string; concluido_em: string };

async function Area({ servo, abaDoSecretario }: { servo: ServoComArea; abaDoSecretario: boolean }) {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) redirect("/");
  const area = areaDoServo(servo);
  const { areas } = await getServosEAreas();
  if (!areas.includes(servo)) redirect("/configuracoes#lembretes");
  const secretario = ehSecretario(pessoa);
  if (secretario !== abaDoSecretario) redirect(secretario ? area.hrefSecretario : area.href);

  const dados = await carregarLembretes();
  const itens = (dados?.itens ?? []).filter((i) => i.grupo === servo);
  const tipos = LEMBRETES.filter((l) => l.responsavel === servo).map((l) => l.tipo);
  const { data: concluidos, error } = await supabase
    .from("lembretes_ciclos")
    .select("tipo, referencia, concluido_em")
    .eq("pessoa_id", pessoa.id)
    .in("tipo", tipos)
    .not("concluido_em", "is", null)
    .order("concluido_em", { ascending: false })
    .limit(12)
    .overrideTypes<Concluido[], { merge: false }>();
  if (error) console.error("Erro ao carregar o histórico dos lembretes:", error);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{area.rotulo}</h1>
        <p className="mt-1 text-sm text-slate-500">{area.titulo} · lembretes da função</p>
      </div>

      <section className="card overflow-hidden">
        <div className="px-5 pt-5 sm:px-6">
          <h2 className="font-semibold">Lembretes</h2>
          <p className="mt-1 text-sm text-slate-500">
            Chegam pelos canais ativados em Configurações → Notificações (horário de Brasília).
          </p>
        </div>
        <div className="mt-4 border-t border-slate-100">
          <ListaLembretes itens={itens} />
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-semibold">
          <History className="size-4 text-slate-400" />
          Histórico
        </h2>
        {(concluidos ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Nada marcado como feito ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {(concluidos ?? []).map((c) => {
              const def = definicaoLembrete(c.tipo);
              return (
                <li key={`${c.tipo}-${c.referencia}`} className="flex items-start gap-2 py-2.5">
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  <span>
                    <span className="text-slate-800">
                      {def.rotulo} {rotuloCiclo({ tipo: c.tipo, referencia: c.referencia })}
                    </span>
                    <span className="block text-xs text-slate-500">{formatarDataHora(c.concluido_em)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <p className="text-center text-xs text-slate-500">
        Para trazer estes lembretes de volta, use Configurações → Lembretes da função.
      </p>
    </div>
  );
}
