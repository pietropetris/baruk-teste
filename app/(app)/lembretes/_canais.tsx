import Link from "next/link";
import { ChevronRight, Mail, Smartphone, type LucideIcon } from "lucide-react";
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
      ? supabase
          .from("notificacoes_preferencias")
          .select("email")
          .eq("pessoa_id", pessoa.id)
          .maybeSingle<{ email: boolean }>()
      : null,
  ]);
  const quantidade = aparelhos?.count ?? 0;
  return {
    push: canais.push ? { ativo: quantidade > 0, quantidade } : null,
    email: canais.email ? { ativo: preferencia?.data?.email ?? false } : null,
  };
}

/** Onde os lembretes chegam, com o atalho para ativar. Cartão ao lado no computador e embaixo no celular. */
export async function CanaisResumo() {
  const c = await carregar();
  if (!c) return null;
  const algum = Boolean(c.push?.ativo || c.email?.ativo);

  return (
    <section className="card rounded-3xl p-6">
      <h2 className="text-xl font-bold text-slate-900">Onde você recebe</h2>
      <ul className="mt-4 space-y-4">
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
        {c.email && (
          <Linha icone={Mail} ativo={c.email.ativo} nome="E-mail" detalhe={c.email.ativo ? "Ativo" : "Desligado"} />
        )}
      </ul>
      {!algum && (
        <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Nenhum canal ativo: os lembretes não chegam até você.
        </p>
      )}
      <Link
        href="/configuracoes#notificacoes"
        className="mt-5 flex items-center justify-between gap-2 border-t border-slate-200 pt-5 text-base font-bold text-primaria-900 hover:text-primaria-700"
      >
        {algum ? "Gerenciar em Configurações" : "Ativar em Configurações"}
        <ChevronRight className="size-5" />
      </Link>
    </section>
  );
}

function Linha({
  icone: Icone,
  ativo,
  nome,
  detalhe,
}: {
  icone: LucideIcon;
  ativo: boolean;
  nome: string;
  detalhe: string;
}) {
  return (
    <li className="flex items-center gap-4">
      <span
        className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${
          ativo ? "bg-primaria-100 text-primaria-800" : "bg-slate-200/70 text-slate-600"
        }`}
      >
        <Icone className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg leading-tight font-bold text-slate-900">{nome}</span>
        <span className={`block text-base ${ativo ? "font-medium text-primaria-700" : "text-slate-500"}`}>
          {detalhe}
        </span>
      </span>
    </li>
  );
}
