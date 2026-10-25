import { Suspense } from "react";
import type { Metadata } from "next";
import { History, Info, UserRound } from "lucide-react";
import { exigirCoordenador } from "@/lib/permissoes";
import { nomeDoGrupo } from "@/lib/grupos";
import { formatarData } from "@/lib/mes";
import { ROTULO_DESIGNACAO, ROTULO_FUNCAO, type Grupo, type Pessoa } from "@/lib/types";
import { designarFuncao, designarSuperintendenteGrupo } from "./actions";
import { Designacao, type OpcaoPessoa } from "./designacao";

export const metadata: Metadata = { title: "Administração" };

export default function AdministracaoPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Funcoes />
    </Suspense>
  );
}

type PessoaFuncao = Pick<Pessoa, "id" | "nome" | "designacao" | "funcoes" | "ativo">;

type Historico = {
  id: number;
  pessoa_nome: string;
  funcao: "secretario" | "coordenador" | "superintendente_servico" | "superintendente_grupo";
  grupo_nome: string | null;
  acao: "designado" | "removido";
  feito_por_nome: string | null;
  feito_em: string;
};

const NOME_FUNCAO: Record<Historico["funcao"], string> = {
  secretario: "secretário",
  coordenador: "coordenador",
  superintendente_servico: "superintendente de serviço",
  superintendente_grupo: "superintendente de grupo",
};

async function Funcoes() {
  const { supabase, pessoa } = await exigirCoordenador();
  const congregacao = pessoa.congregacao?.nome;

  const [pessoasRes, gruposRes, historicoRes] = await Promise.all([
    supabase
      .from("pessoas")
      .select("id, nome, designacao, funcoes, ativo")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<PessoaFuncao[], { merge: false }>(),
    supabase
      .from("grupos")
      .select("id, nome, superintendente_id")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<Grupo[], { merge: false }>(),
    supabase
      .from("historico_funcoes")
      .select("id, pessoa_nome, funcao, grupo_nome, acao, feito_por_nome, feito_em")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("feito_em", { ascending: false })
      .order("id", { ascending: false })
      .limit(30)
      .overrideTypes<Historico[], { merge: false }>(),
  ]);

  const erro = pessoasRes.error ?? gruposRes.error;
  if (erro) throw new Error(`Erro ao carregar a administração: ${erro.message}`);
  if (historicoRes.error) console.error("Erro ao carregar o histórico de funções:", historicoRes.error);

  const pessoas = pessoasRes.data ?? [];
  const grupos = gruposRes.data ?? [];
  const historico = historicoRes.data ?? [];
  const ativos = pessoas.filter((p) => p.ativo);
  const com = (funcao: Pessoa["funcoes"][number]) => ativos.find((p) => p.funcoes.includes(funcao)) ?? null;
  const secretario = com("secretario");
  const ss = com("superintendente_servico");

  // Secretário e SS: anciãos ativos (com as funções que já têm, para avisar do acúmulo).
  const anciaos: OpcaoPessoa[] = ativos
    .filter((p) => p.designacao === "anciao")
    .map((p) => ({ id: p.id, nome: p.nome, detalhe: p.funcoes.map((f) => ROTULO_FUNCAO[f]).join(", ") || undefined }));

  // Superintendente de grupo: anciãos e servos ativos; quem já é continua na lista.
  const designados = new Set(grupos.map((g) => g.superintendente_id));
  const superintendentes: OpcaoPessoa[] = pessoas
    .filter((p) => (p.ativo && p.designacao !== "publicador") || designados.has(p.id))
    .map((p) => ({ id: p.id, nome: p.nome, detalhe: ROTULO_DESIGNACAO[p.designacao] }));

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Administração</h1>
        <p className="mt-1 text-sm text-slate-500">
          {congregacao ? `${congregacao} · ` : ""}você é o coordenador da congregação.
        </p>
      </div>

      <section className="card space-y-5 p-5 sm:p-6">
        <h2 className="font-semibold">Funções da congregação</h2>

        <div className="space-y-1">
          <p className="label">Coordenador</p>
          <p className="flex items-center gap-2 text-sm text-slate-700">
            <UserRound className="size-4 shrink-0 text-slate-400" />
            {pessoa.nome}
          </p>
          <p className="text-xs text-slate-500">Definido pelo administrador da instalação.</p>
        </div>

        <Designacao
          id="funcao-secretario"
          rotulo="Secretário"
          acao={designarFuncao}
          ocultos={{ funcao: "secretario" }}
          atualId={secretario?.id ?? null}
          opcoes={anciaos}
        />
        <Designacao
          id="funcao-ss"
          rotulo="Superintendente de serviço"
          acao={designarFuncao}
          ocultos={{ funcao: "superintendente_servico" }}
          atualId={ss?.id ?? null}
          opcoes={anciaos}
          nenhum="Nenhum"
        />

        <p className="flex items-start gap-2 rounded-lg border border-primaria-100 bg-primaria-50/60 px-3 py-2.5 text-sm text-primaria-800">
          <Info className="mt-0.5 size-4 shrink-0" />
          Só anciãos aparecem na lista. Ao designar alguém, quem tinha a função deixa de tê-la.
        </p>
      </section>

      <section className="card space-y-5 p-5 sm:p-6">
        <div>
          <h2 className="font-semibold">Superintendentes de grupo</h2>
          <p className="mt-1 text-sm text-slate-500">O secretário também pode alterá-los na aba Grupos.</p>
        </div>
        {grupos.length === 0 ? (
          <p className="text-sm text-slate-500">
            Nenhum grupo cadastrado. O secretário cria os grupos na aba Grupos.
          </p>
        ) : (
          grupos.map((g) => (
            <Designacao
              key={g.id}
              id={`grupo-${g.id}`}
              rotulo={nomeDoGrupo(g.nome, grupos.length, congregacao)}
              acao={designarSuperintendenteGrupo}
              ocultos={{ grupo_id: String(g.id) }}
              atualId={g.superintendente_id}
              opcoes={superintendentes}
              nenhum="Sem superintendente"
            />
          ))
        )}
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-semibold">
          <History className="size-4 text-slate-400" />
          Histórico
        </h2>
        {historico.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Nenhuma alteração registrada ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {historico.map((h) => (
              <li key={h.id} className="py-2.5">
                <p className="text-slate-800">
                  <span className="font-medium">{h.pessoa_nome}</span>{" "}
                  {h.acao === "designado" ? "designado" : "deixou de ser"} {NOME_FUNCAO[h.funcao]}
                  {h.grupo_nome ? ` (${h.grupo_nome})` : ""}
                </p>
                <p className="text-xs text-slate-500">
                  {formatarData(h.feito_em)} · {h.feito_por_nome ? `por ${h.feito_por_nome}` : "direto no banco de dados"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
