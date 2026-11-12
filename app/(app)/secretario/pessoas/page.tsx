import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookUser, ChevronRight, KeyRound, ShieldCheck, UserPlus, Users } from "lucide-react";
import { exigirSecretario } from "@/lib/permissoes";
import { nomeDoGrupo } from "@/lib/grupos";
import { SecaoAdministracao } from "../../_administracao/secao";
import {
  ROTULO_DESIGNACAO,
  ROTULO_FUNCAO,
  servicoIntegral,
  SIGLA_SERVICO,
  type Grupo,
  type Pessoa,
} from "@/lib/types";

export const metadata: Metadata = { title: "Pessoas da Congregação" };

export default function PessoasPage({ searchParams }: PageProps<"/secretario/pessoas">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <ListaPessoas searchParams={searchParams} />
    </Suspense>
  );
}

type PessoaLista = Pick<
  Pessoa,
  "id" | "nome" | "designacao" | "pioneiro_regular" | "pioneiro_especial" | "missionario_campo" | "funcoes" | "grupo_id" | "ativo"
> & { usuario_id: string | null };

async function ListaPessoas({
  searchParams,
}: {
  searchParams: PageProps<"/secretario/pessoas">["searchParams"];
}) {
  const { supabase, pessoa } = await exigirSecretario();
  const { inativos, agrupar } = await searchParams;
  const mostrarInativos = inativos === "1";
  const porFamilia = agrupar === "familias";
  const parametros = (extra: Record<string, string>) => {
    const p = new URLSearchParams(extra);
    return p.size ? `?${p}` : "";
  };

  let pessoasQuery = supabase
    .from("pessoas")
    .select(
      "id, nome, designacao, pioneiro_regular, pioneiro_especial, missionario_campo, funcoes, grupo_id, ativo, usuario_id",
    )
    .eq("congregacao_id", pessoa.congregacao_id)
    .order("nome");
  if (!mostrarInativos) pessoasQuery = pessoasQuery.eq("ativo", true);

  const [pessoasRes, gruposRes, familiasRes, membrosRes] = await Promise.all([
    pessoasQuery.overrideTypes<PessoaLista[], { merge: false }>(),
    supabase
      .from("grupos")
      .select("id, nome, superintendente_id")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<Grupo[], { merge: false }>(),
    porFamilia
      ? supabase
          .from("familias")
          .select("id, nome")
          .eq("congregacao_id", pessoa.congregacao_id)
          .overrideTypes<{ id: number; nome: string }[], { merge: false }>()
      : Promise.resolve({ data: [], error: null }),
    porFamilia
      ? supabase
          .from("familias_membros")
          .select("pessoa_id, familia_id")
          .overrideTypes<{ pessoa_id: string; familia_id: number }[], { merge: false }>()
      : Promise.resolve({ data: [], error: null }),
  ]);

  const erro = pessoasRes.error ?? gruposRes.error ?? familiasRes.error ?? membrosRes.error;
  if (erro) throw new Error(`Erro ao carregar pessoas: ${erro.message}`);

  const pessoas = pessoasRes.data ?? [];
  const grupos = gruposRes.data ?? [];
  const nomeGrupo = new Map(
    grupos.map((g) => [g.id, nomeDoGrupo(g.nome, grupos.length, pessoa.congregacao?.nome)]),
  );
  const superintendentes = new Set(grupos.map((g) => g.superintendente_id));
  const linha = (p: PessoaLista) => (
    <LinhaPessoa key={p.id} p={p} superintendentes={superintendentes} nomeGrupo={nomeGrupo} />
  );
  const blocos = porFamilia ? agruparPorFamilia(pessoas, familiasRes.data ?? [], membrosRes.data ?? []) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Pessoas da Congregação</h1>
          <p className="mt-1 text-sm text-slate-500">
            {pessoas.length} {mostrarInativos ? "cadastrados" : "ativos"} ·{" "}
            <Link
              href={`/secretario/pessoas${parametros({ ...(mostrarInativos ? {} : { inativos: "1" }), ...(porFamilia ? { agrupar: "familias" } : {}) })}`}
              className="font-medium text-primaria-600 hover:underline"
            >
              {mostrarInativos ? "Ocultar desativados" : "Mostrar desativados"}
            </Link>
          </p>
          <div className="mt-3 inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm" role="group" aria-label="Organizar a lista">
            <Link
              href={`/secretario/pessoas${parametros(mostrarInativos ? { inativos: "1" } : {})}`}
              aria-current={!porFamilia ? "true" : undefined}
              className={`rounded-md px-3 py-1 font-medium ${!porFamilia ? "bg-primaria-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
            >
              Por nome
            </Link>
            <Link
              href={`/secretario/pessoas${parametros({ ...(mostrarInativos ? { inativos: "1" } : {}), agrupar: "familias" })}`}
              aria-current={porFamilia ? "true" : undefined}
              className={`rounded-md px-3 py-1 font-medium ${porFamilia ? "bg-primaria-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
            >
              Por família
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* A lista pode ser longa: atalho para a administração, no fim da página. */}
          <a href="#administracao" className="btn-secondary">
            <ShieldCheck className="size-4" />
            Administração
          </a>
          <Link href="/secretario/pessoas/contatos" className="btn-secondary">
            <BookUser className="size-4" />
            Lista de contatos
          </Link>
          <Link href="/secretario/pessoas/familias" className="btn-secondary">
            <Users className="size-4" />
            Famílias
          </Link>
          <Link href="/secretario/pessoas/novo" className="btn-primary">
            <UserPlus className="size-4" />
            Nova pessoa
          </Link>
        </div>
      </div>

      {pessoas.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          Nenhuma pessoa cadastrada ainda.
        </div>
      ) : (
        porFamilia ? (
          <div className="space-y-4">
            {blocos.map((b) => (
              <section key={b.chave} className="card overflow-hidden">
                <h2 className="border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-sm font-semibold text-slate-700 sm:px-5">
                  {b.titulo}
                  <span className="ml-2 font-normal text-slate-500">{b.pessoas.length}</span>
                </h2>
                <ul className="divide-y divide-slate-100">{b.pessoas.map(linha)}</ul>
              </section>
            ))}
          </div>
        ) : (
          <ul className="card divide-y divide-slate-100 overflow-hidden">{pessoas.map(linha)}</ul>
        )
      )}

      <section id="administracao" className="scroll-mt-20 space-y-5 pt-4">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <ShieldCheck className="size-5 text-primaria-600" />
            Administração de Funções na Congregação
          </h2>
          <p className="mt-1 text-sm text-slate-500">Funções, superintendentes de grupo e histórico.</p>
        </div>
        <Suspense fallback={<div className="skeleton h-64 rounded-2xl" />}>
          <SecaoAdministracao supabase={supabase} pessoa={pessoa} />
        </Suspense>
      </section>
    </div>
  );
}

function Selo({ cor, children }: { cor: "primaria" | "violet" | "slate"; children: React.ReactNode }) {
  const cores = {
    primaria: "bg-primaria-50 text-primaria-700",
    violet: "bg-violet-50 text-violet-700",
    slate: "bg-slate-100 text-slate-600",
  }[cor];
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${cores}`}>{children}</span>
  );
}

type Nomes = Map<number, string>;

function LinhaPessoa({
  p,
  superintendentes,
  nomeGrupo,
}: {
  p: PessoaLista;
  superintendentes: Set<string | null>;
  nomeGrupo: Nomes;
}) {
  return (
    <li>
      <Link
        href={`/secretario/pessoas/${p.id}`}
        className={`flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50 sm:px-5 ${
          p.ativo ? "" : "opacity-60"
        }`}
      >
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
            {p.nome}
            {servicoIntegral(p) && <Selo cor="primaria">{SIGLA_SERVICO[servicoIntegral(p)!]}</Selo>}
            {p.funcoes.map((f) => (
              <Selo key={f} cor="violet">
                {ROTULO_FUNCAO[f]}
              </Selo>
            ))}
            {superintendentes.has(p.id) && <Selo cor="violet">Sup. de grupo</Selo>}
            {!p.ativo && <Selo cor="slate">Desativado</Selo>}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {ROTULO_DESIGNACAO[p.designacao]} ·{" "}
            {p.grupo_id ? (nomeGrupo.get(p.grupo_id) ?? "Grupo removido") : "Sem grupo"}
          </p>
        </div>
        <span
          title={p.usuario_id ? "Tem acesso ao app" : "Sem acesso ao app"}
          className={`flex items-center gap-1 text-xs ${
            p.usuario_id ? "text-emerald-700" : "text-slate-400"
          }`}
        >
          <KeyRound className="size-3.5" />
          <span className="hidden sm:inline">{p.usuario_id ? "Com acesso" : "Sem acesso"}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-slate-300" />
      </Link>
    </li>
  );
}

/** Último nome (sobrenome final) para ordenar famílias e pessoas. */
const sobrenomeFinal = (nome: string) => nome.trim().split(/s+/).at(-1) ?? nome;
const comparar = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });

/** Famílias em ordem alfabética pelo sobrenome final; quem não tem família vai no fim. */
function agruparPorFamilia(
  pessoas: PessoaLista[],
  familias: { id: number; nome: string }[],
  membros: { pessoa_id: string; familia_id: number }[],
) {
  const familiaDe = new Map(membros.map((m) => [m.pessoa_id, m.familia_id]));
  const porFamilia = Map.groupBy(
    pessoas.filter((p) => familiaDe.has(p.id)),
    (p) => familiaDe.get(p.id)!,
  );
  const blocos = familias
    .filter((f) => porFamilia.has(f.id))
    .map((f) => ({
      chave: `f${f.id}`,
      titulo: f.nome,
      ordem: sobrenomeFinal(f.nome),
      pessoas: [...porFamilia.get(f.id)!].sort((a, b) => comparar(sobrenomeFinal(a.nome), sobrenomeFinal(b.nome)) || comparar(a.nome, b.nome)),
    }))
    .sort((a, b) => comparar(a.ordem, b.ordem) || comparar(a.titulo, b.titulo));
  const sem = pessoas
    .filter((p) => !familiaDe.has(p.id))
    .sort((a, b) => comparar(sobrenomeFinal(a.nome), sobrenomeFinal(b.nome)) || comparar(a.nome, b.nome));
  if (sem.length > 0) blocos.push({ chave: "sem", titulo: "Sem família", ordem: "", pessoas: sem });
  return blocos;
}
