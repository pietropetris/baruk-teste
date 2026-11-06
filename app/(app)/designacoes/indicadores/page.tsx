import { Suspense } from "react";
import type { Metadata } from "next";
import { apoioRecente, getBaseDesignacoes, getSemana } from "@/lib/designacoes/dados";
import { deslocarSemana, semanaDaUrl } from "@/lib/designacoes/semana";
import { ROTULO_EVENTO, semReuniao } from "@/lib/designacoes/tipos";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { Apoio } from "../_componentes/apoio";
import { Cabecalho } from "../_componentes/cabecalho";

export const metadata: Metadata = { title: "Indicadores e som" };

/** Semanas consideradas para alternar quem faz apoio. */
const SEMANAS_HISTORICO = 8;

export default function IndicadoresPage({ searchParams }: PageProps<"/designacoes/indicadores">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {searchParams.then(({ semana }) => (
        <Conteudo semanaParam={semana} />
      ))}
    </Suspense>
  );
}

async function Conteudo({ semanaParam }: { semanaParam: string | string[] | undefined }) {
  const base = await getBaseDesignacoes();
  if (!base) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  // Depois de carregar o cadastro (leitura dinâmica): a semana padrão usa a data de hoje.
  const semana = semanaDaUrl(semanaParam);
  const [dados, recente] = await Promise.all([
    getSemana(semana),
    apoioRecente(deslocarSemana(semana, -SEMANAS_HISTORICO), semana),
  ]);

  return (
    <div className="space-y-5">
      <Cabecalho titulo="Indicadores e som" caminho="/designacoes/indicadores" semana={semana} />
      {semReuniao(dados.evento) ? (
        <p className="card px-5 py-8 text-center text-sm text-slate-500">
          {ROTULO_EVENTO[dados.evento]}: não há reuniões na congregação nesta semana.
        </p>
      ) : (
        <>
          <Apoio
            key={semana}
            semana={semana}
            partes={dados.partes}
            pessoas={base.pessoas}
            podeEditar={base.areas.has("indicadores")}
            apoioRecente={Object.fromEntries(recente)}
          />
          <p className="text-xs text-slate-500">
            Indicadores: irmãos batizados. Som e microfone volante: batizados (irmãs com &quot;Incluir irmãs&quot;). A
            lista de cada vaga começa por quem não tem parte na reunião, depois por quem tem menos partes e menos minutos,
            e alterna com quem fez essas designações nas últimas {SEMANAS_HISTORICO} semanas.
          </p>
        </>
      )}
    </div>
  );
}
