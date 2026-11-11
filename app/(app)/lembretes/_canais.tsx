import Link from "next/link";
import { BellOff, Mail, Smartphone, type LucideIcon } from "lucide-react";
import { canaisNotificacao } from "@/lib/notificacoes/config";
import { getPessoa } from "@/lib/pessoa";

async function carregar() {
  const canais = canaisNotificacao();
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return null;
  const [aparelhos, preferencia] = await Promise.all([
    canais.push
      ? supabase.from("push_inscricoes").select("id", { count: "exact", head: true }).eq("pessoa_id", pessoa.id)
      : null,
    canais.email
      ? supabase.from("notificacoes_preferencias").select("email").eq("pessoa_id", pessoa.id).maybeSingle<{ email: boolean }>()
      : null,
  ]);
  const quantidade = aparelhos?.count ?? 0;
  return {
    push: canais.push ? { ativo: quantidade > 0, quantidade } : null,
    email: canais.email ? { ativo: preferencia?.data?.email ?? false } : null,
  };
}

/**
 * Onde os lembretes chegam, com o atalho para ativar. No computador é um
 * cartão na coluna lateral; no celular só aparece (como aviso no topo) quando
 * nenhum canal está ativo, para a pessoa não configurar lembretes que não chegam.
 */
export async function CanaisResumo({ modo }: { modo: "lateral" | "aviso" }) {
  const c = await carregar();
  if (!c) return null;
  const algum = Boolean(c.push?.ativo || c.email?.ativo);

  if (modo === "aviso") {
    if (algum) return null;
    return (
      <Link
        href="/configuracoes#notificacoes"
        className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
      >
        <BellOff className="mt-0.5 size-4 shrink-0" />
        <span>
          Seus lembretes ainda não chegam a lugar nenhum.{" "}
          <span className="font-medium underline">Ativar em Configurações</span>
        </span>
      </Link>
    );
  }

  return (
    <section className="card p-5">
      <h2 className="text-sm font-semibold">Onde você recebe</h2>
      <ul className="mt-3 space-y-3 text-sm">
        {c.push && (
          <Linha
            icone={Smartphone}
            ativo={c.push.ativo}
            nome="Neste aparelho"
            detalhe={
              c.push.ativo
                ? `${c.push.quantidade} ${c.push.quantidade === 1 ? "aparelho ativo" : "aparelhos ativos"}`
                : "Desligado"
            }
          />
        )}
        {c.email && <Linha icone={Mail} ativo={c.email.ativo} nome="E-mail" detalhe={c.email.ativo ? "Ativo" : "Desligado"} />}
      </ul>
      {!algum && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Nenhum canal ativo: os lembretes não chegam até você.
        </p>
      )}
      <Link href="/configuracoes#notificacoes" className="mt-4 inline-block text-sm font-medium text-primaria-700 hover:underline">
        {algum ? "Gerenciar em Configurações" : "Ativar em Configurações"}
      </Link>
    </section>
  );
}

function Linha({ icone: Icone, ativo, nome, detalhe }: { icone: LucideIcon; ativo: boolean; nome: string; detalhe: string }) {
  return (
    <li className="flex items-center gap-3">
      <Icone className={`size-4 shrink-0 ${ativo ? "text-primaria-600" : "text-slate-400"}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-slate-800">{nome}</span>
        <span className={`block text-xs ${ativo ? "text-emerald-700" : "text-slate-500"}`}>{detalhe}</span>
      </span>
    </li>
  );
}
