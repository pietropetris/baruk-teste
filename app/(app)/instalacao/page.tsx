import { Suspense } from "react";
import type { Metadata } from "next";
import { Info, KeyRound, MailCheck, UserRound, Users } from "lucide-react";
import { exigirAdminInstalacao } from "@/lib/permissoes";
import { DefinirCoordenador, NovaCongregacao } from "./formularios";

export const metadata: Metadata = { title: "Instalação" };

export default function InstalacaoPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Instalacao />
    </Suspense>
  );
}

type CongregacaoInstalacao = {
  id: number;
  nome: string;
  coordenador_id: string | null;
  coordenador_nome: string | null;
  coordenador_email: string | null;
  coordenador_entrou: boolean | null;
  pessoas_ativas: number;
};

async function Instalacao() {
  const { supabase } = await exigirAdminInstalacao();
  const { data, error } = await supabase.rpc("congregacoes_da_instalacao");
  if (error) throw new Error(`Erro ao carregar as congregações: ${error.message}`);
  const congregacoes = (data ?? []) as CongregacaoInstalacao[];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Instalação</h1>
        <p className="mt-1 text-sm text-slate-500">
          {congregacoes.length} {congregacoes.length === 1 ? "congregação" : "congregações"} nesta instalação
        </p>
      </div>

      <p className="flex items-start gap-2 rounded-lg border border-primaria-100 bg-primaria-50/60 px-3 py-2.5 text-sm text-primaria-800">
        <Info className="mt-0.5 size-4 shrink-0" />
        Como administrador da instalação, você cria as congregações e define o coordenador de cada uma. Ele
        designa o secretário e as demais funções. Os dados das congregações não aparecem aqui.
      </p>

      {congregacoes.map((c) => (
        <section key={c.id} className="card space-y-4 p-5 sm:p-6">
          <div>
            <h2 className="font-semibold">{c.nome}</h2>
            <p className="text-sm text-slate-500">Nº {c.id}</p>
          </div>
          <dl className="space-y-1.5 text-sm text-slate-600">
            <div className="flex items-start gap-2">
              <dt className="sr-only">Coordenador</dt>
              <UserRound className="mt-0.5 size-4 shrink-0 text-slate-400" />
              <dd>
                {c.coordenador_nome ? (
                  <>
                    Coordenador: <span className="font-medium text-slate-800">{c.coordenador_nome}</span>
                    <SituacaoLogin email={c.coordenador_email} entrou={c.coordenador_entrou} />
                  </>
                ) : (
                  <span className="text-amber-700">Sem coordenador</span>
                )}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="sr-only">Pessoas</dt>
              <Users className="size-4 shrink-0 text-slate-400" />
              <dd>
                {c.pessoas_ativas} {c.pessoas_ativas === 1 ? "pessoa ativa" : "pessoas ativas"}
              </dd>
            </div>
          </dl>
          <DefinirCoordenador congregacao={c.id} temCoordenador={Boolean(c.coordenador_nome)} />
        </section>
      ))}

      <NovaCongregacao />
    </div>
  );
}

function SituacaoLogin({ email, entrou }: { email: string | null; entrou: boolean | null }) {
  if (!email) return <span className="block text-xs text-slate-400">Sem acesso ao app</span>;
  return (
    <span className={`flex items-center gap-1 text-xs ${entrou ? "text-emerald-700" : "text-amber-700"}`}>
      {entrou ? <KeyRound className="size-3.5" /> : <MailCheck className="size-3.5" />}
      {email} · {entrou ? "com acesso" : "convite pendente"}
    </span>
  );
}
