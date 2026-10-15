import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getPessoa } from "@/lib/pessoa";
import { getAcessos, getGruposSupervisionados } from "@/lib/permissoes";
import { nomeDoGrupo } from "@/lib/grupos";
import { paraData, rotuloMes, ultimoMesFechado } from "@/lib/mes";
import { ROTULO_DESIGNACAO, type Grupo, type Pessoa, type TipoServico } from "@/lib/types";
import { CadastroIndisponivel } from "../_visao/cadastro-indisponivel";
import { AlternadorModo, modoDaUrl, type ModoVisao } from "../_visao/visao-relatorios";

type PessoaRegistro = Pick<
  Pessoa,
  "id" | "nome" | "designacao" | "pioneiro_regular" | "grupo_id" | "ativo"
> & { tipo: TipoServico };

const CATEGORIAS: { tipo: TipoServico; titulo: string }[] = [
  { tipo: "pioneiro_regular", titulo: "Pioneiros regulares" },
  { tipo: "pioneiro_auxiliar", titulo: "Pioneiros auxiliares" },
  { tipo: "publicador", titulo: "Publicadores" },
];

// Lista dos Registros de Publicador. Usada em /registros (coordenador, SS,
// superintendentes) e em /secretario/registros (aba da área do secretário).
export async function ListaRegistros({
  searchParams,
  base,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  /** Rota da lista; as fichas ficam em `${base}/[id]`. */
  base: string;
}) {
  const { supabase, userId, pessoa, erroPessoa } = await getPessoa();
  if (erroPessoa || !pessoa) {
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }

  // Quem só pode ver o próprio registro vai direto para ele.
  const { registros } = await getAcessos();
  if (registros === "proprio") redirect(`/registros/${pessoa.id}`);

  const params = await searchParams;
  const modo = modoDaUrl(params.modo);
  const mostrarInativos = params.inativos === "1";
  const supervisionados = registros === "grupo" ? await getGruposSupervisionados() : null;

  // Categoria (PR/PA/publicador) pelo último mês fechado, como nos relatórios.
  const mesReferencia = ultimoMesFechado();

  let pessoasQuery = supabase
    .from("pessoas")
    .select("id, nome, designacao, pioneiro_regular, grupo_id, ativo")
    .eq("congregacao_id", pessoa.congregacao_id)
    .order("nome");
  if (!mostrarInativos) pessoasQuery = pessoasQuery.eq("ativo", true);
  if (supervisionados) pessoasQuery = pessoasQuery.in("grupo_id", supervisionados.map((g) => g.id));

  const [gruposRes, pessoasRes, relatoriosRes] = await Promise.all([
    supabase
      .from("grupos")
      .select("id, nome, superintendente_id")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<Grupo[], { merge: false }>(),
    pessoasQuery.overrideTypes<Omit<PessoaRegistro, "tipo">[], { merge: false }>(),
    supabase
      .from("relatorios")
      .select("publicador_id, tipo_servico")
      .eq("congregacao_id", pessoa.congregacao_id)
      .eq("mes", paraData(mesReferencia))
      .overrideTypes<{ publicador_id: string; tipo_servico: TipoServico }[], { merge: false }>(),
  ]);

  const erro = gruposRes.error ?? pessoasRes.error ?? relatoriosRes.error;
  if (erro) throw new Error(`Erro ao carregar registros: ${erro.message}`);

  const todosGrupos = gruposRes.data ?? [];
  const tipoNoMes = new Map((relatoriosRes.data ?? []).map((r) => [r.publicador_id, r.tipo_servico]));
  const pessoas: PessoaRegistro[] = (pessoasRes.data ?? []).map((p) => ({
    ...p,
    tipo: tipoNoMes.get(p.id) ?? (p.pioneiro_regular ? "pioneiro_regular" : "publicador"),
  }));

  const idsVisiveis = supervisionados && new Set(supervisionados.map((g) => g.id));
  const gruposExibidos = idsVisiveis
    ? todosGrupos.filter((g) => idsVisiveis.has(g.id))
    : todosGrupos;
  const secoes = gruposExibidos.map((g) => ({
    id: g.id as number | null,
    nome: nomeDoGrupo(g.nome, todosGrupos.length, pessoa.congregacao?.nome),
    pessoas: pessoas.filter((p) => p.grupo_id === g.id),
  }));
  const idsGrupos = new Set(gruposExibidos.map((g) => g.id));
  const semGrupo = pessoas.filter((p) => p.grupo_id === null || !idsGrupos.has(p.grupo_id));
  if (semGrupo.length > 0) secoes.push({ id: null, nome: "Sem grupo", pessoas: semGrupo });

  const url = (m: ModoVisao, inativos: boolean) => {
    const q = new URLSearchParams();
    if (m === "categoria") q.set("modo", "categoria");
    if (inativos) q.set("inativos", "1");
    const texto = q.toString();
    return texto ? `${base}?${texto}` : base;
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-slate-500">
          {registros === "grupo" ? secoes.map((s) => s.nome).join(" · ") : "Congregação"}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          Registros de Publicador
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {pessoas.length} {mostrarInativos ? "pessoas" : "ativos"} ·{" "}
          <Link
            href={url(modo, !mostrarInativos)}
            className="font-medium text-indigo-600 hover:underline"
          >
            {mostrarInativos ? "Ocultar inativos" : "Mostrar inativos"}
          </Link>
        </p>
      </div>

      <div className="space-y-5">
        <AlternadorModo
          modo={modo}
          hrefs={{ geral: url("geral", mostrarInativos), categoria: url("categoria", mostrarInativos) }}
        />
        {modo === "categoria" && (
          <p className="text-xs text-slate-500">
            Pioneiros auxiliares conforme o relatório de {rotuloMes(mesReferencia)}.
          </p>
        )}

        {secoes.length === 0 ? (
          <div className="card p-10 text-center text-sm text-slate-500">
            Nenhum publicador cadastrado ainda.
          </div>
        ) : (
          secoes.map((s) => (
            <section key={s.id ?? "sem-grupo"} className="card overflow-hidden">
              <header className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-3 sm:px-5">
                <h2 className="font-semibold">{s.nome}</h2>
                <span className="text-xs text-slate-500">
                  {s.pessoas.length} {s.pessoas.length === 1 ? "pessoa" : "pessoas"}
                </span>
              </header>

              {s.pessoas.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-slate-500">
                  Nenhum publicador neste grupo.
                </p>
              ) : modo === "geral" ? (
                <ListaPessoas pessoas={s.pessoas} mostrarSigla base={base} />
              ) : (
                <div className="space-y-4 p-2 sm:p-3">
                  {CATEGORIAS.map((c) => {
                    const lista = s.pessoas.filter((p) => p.tipo === c.tipo);
                    return (
                      <div key={c.tipo} className="border border-slate-200 bg-white">
                        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 sm:px-5">
                          <h3 className="text-xs font-semibold tracking-wide text-slate-800 uppercase">
                            {c.titulo}
                          </h3>
                          <span className="text-xs text-slate-500">{lista.length}</span>
                        </div>
                        {lista.length === 0 ? (
                          <p className="px-4 py-3 text-sm text-slate-400 sm:px-5">Nenhum.</p>
                        ) : (
                          <ListaPessoas pessoas={lista} mostrarSigla={false} base={base} />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ))
        )}
      </div>
    </div>
  );
}

const SIGLA: Partial<Record<TipoServico, string>> = {
  pioneiro_regular: "PR",
  pioneiro_auxiliar: "PA",
};

function ListaPessoas({
  pessoas,
  mostrarSigla,
  base,
}: {
  pessoas: PessoaRegistro[];
  mostrarSigla: boolean;
  base: string;
}) {
  return (
    <ul className="divide-y divide-slate-100">
      {pessoas.map((p) => (
        <li key={p.id}>
          <Link
            href={`${base}/${p.id}`}
            className={`flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50 sm:px-5 ${
              p.ativo ? "" : "opacity-60"
            }`}
          >
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
                {p.nome}
                {mostrarSigla && SIGLA[p.tipo] && (
                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                    {SIGLA[p.tipo]}
                  </span>
                )}
                {!p.ativo && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    Inativo
                  </span>
                )}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">{ROTULO_DESIGNACAO[p.designacao]}</p>
            </div>
            <ChevronRight className="size-4 shrink-0 text-slate-300" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
