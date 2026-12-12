import { Suspense } from "react";
import type { Metadata } from "next";
import { ChevronRight, Info, KeyRound, Mail, MailCheck, Plug, Trash2, UserRound, Users } from "lucide-react";
import Link from "next/link";
import { formatarData } from "@/lib/mes";
import { lerConfigEmail } from "@/lib/notificacoes/config";
import { exigirAdminInstalacao } from "@/lib/permissoes";
import { getPessoa } from "@/lib/pessoa";
import { DefinirCoordenador, NovaCongregacao, ReenviarConvite, UsarMeuLogin } from "./formularios";
import { ResponderPedido } from "./pedidos-exclusao";
import { SegurancaInstalacao } from "./seguranca-instalacao";
import { LocalizacaoCongregacao } from "../_localizacao/localizacao";
import { urlBuscaLugares } from "@/lib/territorios/config";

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
  localizacao_nome: string | null;
};

async function Instalacao() {
  const { supabase } = await exigirAdminInstalacao();
  const { pessoa: minhaPessoa } = await getPessoa();
  const { data, error } = await supabase.rpc("congregacoes_da_instalacao");
  if (error) throw new Error(`Erro ao carregar as congregações: ${error.message}`);
  const congregacoes = (data ?? []) as CongregacaoInstalacao[];
  const temEmail = (await lerConfigEmail()) !== null;
  // Só se cada congregação exige o 2FA (migração 045); nenhum dado dela.
  const { data: dados2fa } = await supabase.rpc("congregacoes_2fa");
  const exigem2fa = new Map(
    ((dados2fa ?? []) as { congregacao_id: number; exige: boolean }[]).map((x) => [x.congregacao_id, x.exige]),
  );

  // Pedidos de exclusão de dados (migração 021): pendentes e os últimos respondidos.
  const { data: pedidosData, error: erroPedidos } = await supabase
    .from("solicitacoes_exclusao")
    .select("id, congregacao_id, nome, email, abrangencia, mensagem, situacao, resposta, criada_em, respondida_em")
    .order("criada_em", { ascending: false })
    .limit(50)
    .overrideTypes<PedidoExclusao[], { merge: false }>();
  if (erroPedidos) console.error("Erro ao carregar pedidos de exclusão:", erroPedidos);
  const pedidos = pedidosData ?? [];
  const nomeCongregacao = new Map(congregacoes.map((c) => [c.id, c.nome]));

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Instalação</h1>
        <p className="mt-1 text-sm text-slate-500">
          {congregacoes.length} {congregacoes.length === 1 ? "congregação" : "congregações"} nesta instalação
        </p>
      </div>

      <p className="flex items-start gap-2 rounded-lg border border-primaria-100 bg-primaria-50/60 px-3 py-2.5 text-sm text-primaria-800">
        <Info className="mt-0.5 size-4 shrink-0" />
        Como administrador da instalação, você cria as congregações e define o coordenador de cada uma. Ele designa o
        secretário e as demais funções. Os dados das congregações não aparecem aqui.
      </p>

      {!temEmail && (
        <p className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <Mail className="mt-0.5 size-4 shrink-0" />
          <span>
            O e-mail ainda não está configurado: convites, redefinição de senha e lembretes não saem por e-mail.{" "}
            <Link href="/instalacao/integracoes" className="font-semibold underline">
              Configurar agora
            </Link>
          </span>
        </p>
      )}

      <Link
        href="/instalacao/integracoes"
        className="card flex items-center gap-3 p-4 text-sm font-medium text-primaria-700 transition hover:bg-primaria-50/40 sm:px-6"
      >
        <Plug className="size-5 shrink-0" />
        <span className="flex-1">Integrações: IA, WhatsApp e e-mail</span>
        <ChevronRight className="size-4 shrink-0 text-slate-300" />
      </Link>

      {congregacoes.map((c) => (
        <section key={c.id} className="card divide-y divide-slate-200">
          <div className="flex items-start justify-between gap-3 p-5 sm:px-6">
            <div>
              <h2 className="text-xl font-bold">{c.nome}</h2>
              <p className="text-sm text-slate-500">Nº {c.id}</p>
            </div>
            <span className="flex items-center gap-1.5 rounded-full bg-slate-200/70 px-3 py-1 text-xs font-medium text-slate-700">
              <Users className="size-3.5" />
              {c.pessoas_ativas} {c.pessoas_ativas === 1 ? "pessoa ativa" : "pessoas ativas"}
            </span>
          </div>
          <div className="p-5 sm:px-6">
            <DefinirCoordenador
              congregacao={c.id}
              temCoordenador={Boolean(c.coordenador_nome)}
              nomeAtual={c.coordenador_email ? undefined : (c.coordenador_nome ?? undefined)}
              cabecalho={
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-primaria-800">
                    <UserRound className="size-5" />
                  </span>
                  <div className="min-w-0 text-sm">
                    <p className="text-xs text-slate-500">Coordenador</p>
                    {c.coordenador_nome ? (
                      <>
                        <p className="truncate font-medium text-slate-900">{c.coordenador_nome}</p>
                        <SituacaoLogin email={c.coordenador_email} entrou={c.coordenador_entrou} />
                      </>
                    ) : (
                      <p className="font-medium text-amber-700">Sem coordenador</p>
                    )}
                  </div>
                </div>
              }
            />
            {c.coordenador_email && !c.coordenador_entrou && <ReenviarConvite congregacao={c.id} />}
            {c.coordenador_id && !c.coordenador_email && !minhaPessoa && <UsarMeuLogin congregacao={c.id} />}
          </div>
          <div className="p-5 sm:px-6">
            <LocalizacaoCongregacao
              congregacao={c.id}
              atual={c.localizacao_nome}
              urlBusca={urlBuscaLugares()}
              podeEditar
              compacto
            />
          </div>
          <div className="p-5 sm:px-6">
            <SegurancaInstalacao
              congregacao={c.id}
              exigido={exigem2fa.get(c.id) ?? false}
              temCoordenador={Boolean(c.coordenador_nome)}
            />
          </div>
        </section>
      ))}

      <NovaCongregacao />

      <section className="card divide-y divide-slate-200">
        <div className="p-5 sm:px-6">
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <Trash2 className="size-4 text-slate-400" />
            Pedidos de exclusão de dados
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Feitos em Configurações → Privacidade. Combine com o secretário da congregação o que excluir e registre a
            resposta: a pessoa a vê no app.
          </p>
        </div>
        {pedidos.length === 0 ? (
          <p className="p-5 text-sm text-slate-500 sm:px-6">Nenhum pedido até agora.</p>
        ) : (
          pedidos.map((p) => (
            <div key={p.id} className="space-y-2 p-5 text-sm sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-slate-900">
                  {p.nome}
                  {p.email && <span className="font-normal text-slate-500"> · {p.email}</span>}
                </p>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    p.situacao === "pendente"
                      ? "bg-amber-50 text-amber-800"
                      : p.situacao === "concluida"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {p.situacao === "pendente" ? "Pendente" : p.situacao === "concluida" ? "Concluído" : "Recusado"}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {(p.congregacao_id && nomeCongregacao.get(p.congregacao_id)) ?? "Sem congregação"} · pedido em{" "}
                {formatarData(p.criada_em)}
                {p.respondida_em && ` · respondido em ${formatarData(p.respondida_em)}`}
              </p>
              <p className="text-slate-700">
                {p.abrangencia === "todos" ? "Excluir todos os dados" : "Excluir só o acesso ao app"}
                {p.mensagem && <span className="text-slate-500"> — “{p.mensagem}”</span>}
              </p>
              {p.resposta && <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">{p.resposta}</p>}
              {p.situacao === "pendente" && <ResponderPedido id={p.id} />}
            </div>
          ))
        )}
      </section>
    </div>
  );
}

type PedidoExclusao = {
  id: number;
  congregacao_id: number | null;
  nome: string;
  email: string | null;
  abrangencia: "todos" | "acesso";
  mensagem: string | null;
  situacao: "pendente" | "concluida" | "recusada";
  resposta: string | null;
  criada_em: string;
  respondida_em: string | null;
};

function SituacaoLogin({ email, entrou }: { email: string | null; entrou: boolean | null }) {
  if (!email) return <span className="block text-xs text-slate-400">Sem acesso ao app</span>;
  return (
    <span className={`flex items-center gap-1 break-all text-xs ${entrou ? "text-emerald-700" : "text-amber-700"}`}>
      {entrou ? <KeyRound className="size-3.5 shrink-0" /> : <MailCheck className="size-3.5 shrink-0" />}
      {email} · {entrou ? "com acesso" : "convite pendente"}
    </span>
  );
}
