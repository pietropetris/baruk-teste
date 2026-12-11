import { Suspense } from "react";
import { Info } from "lucide-react";
import type { Metadata } from "next";
import { apoioRecente, getBaseDesignacoes, getSemana, type BaseDesignacoes } from "@/lib/designacoes/dados";
import { deslocarSemana, quantasSemanas, semanaDaUrl } from "@/lib/designacoes/semana";
import { ROTULO_EVENTO, semReuniao } from "@/lib/designacoes/tipos";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { Apoio } from "../_componentes/apoio";
import { BlocoSemana, listaSemanas, MaisSemanas } from "../_componentes/bloco-semana";
import { Cabecalho, RodapeAcoes } from "../_componentes/cabecalho";

export const metadata: Metadata = { title: "Indicadores e som" };

/** Semanas consideradas para alternar quem faz apoio. */
const SEMANAS_HISTORICO = 8;

const CAMINHO = "/designacoes/indicadores";

export default function IndicadoresPage({ searchParams }: PageProps<"/designacoes/indicadores">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {searchParams.then(({ semana, semanas }) => (
        <Conteudo semanaParam={semana} semanasParam={semanas} />
      ))}
    </Suspense>
  );
}

async function Conteudo({
  semanaParam,
  semanasParam,
}: {
  semanaParam: string | string[] | undefined;
  semanasParam: string | string[] | undefined;
}) {
  const base = await getBaseDesignacoes();
  if (!base) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  // Depois de carregar o cadastro (leitura dinâmica): a semana padrão usa a data de hoje.
  const semana = semanaDaUrl(semanaParam);
  const quantas = quantasSemanas(semanasParam);

  return (
    <div className="space-y-5">
      <Cabecalho titulo="Indicadores e som" caminho={CAMINHO} semana={semana} semanas={quantas} />
      {listaSemanas(semana, quantas).map((s) => (
        <Semana key={s} semana={s} varias={quantas > 1} base={base} />
      ))}
      {quantas > 1 && <MaisSemanas caminho={CAMINHO} semana={semana} quantas={quantas} />}
      <p className="flex items-start gap-3 rounded-2xl bg-slate-200/50 p-4 text-sm leading-relaxed text-slate-600">
        <Info className="mt-0.5 size-5 shrink-0" />
        <span>
          Indicadores: irmãos batizados. Som e microfone volante: batizados (irmãs com &quot;Incluir irmãs&quot;). A
          lista de cada vaga começa por quem não tem parte na reunião, depois por quem tem menos partes e menos minutos,
          e alterna com quem fez essas designações nas últimas {SEMANAS_HISTORICO} semanas.
        </span>
      </p>
      <RodapeAcoes
        caminho={CAMINHO}
        semana={semana}
        semanas={quantas}
        podeMultiplas={base.areas.has("indicadores") && quantas > 1}
      />
    </div>
  );
}

async function Semana({ semana, varias, base }: { semana: string; varias: boolean; base: BaseDesignacoes }) {
  const [dados, recente] = await Promise.all([
    getSemana(semana),
    apoioRecente(deslocarSemana(semana, -SEMANAS_HISTORICO), semana),
  ]);
  return (
    <BlocoSemana semana={semana} varias={varias}>
      {semReuniao(dados.evento) ? (
        <p className="card px-5 py-8 text-center text-sm text-slate-500">
          {ROTULO_EVENTO[dados.evento]}: não há reuniões na congregação nesta semana.
        </p>
      ) : (
        <Apoio
          key={semana}
          semana={semana}
          partes={dados.partes}
          pessoas={base.pessoas}
          podeEditar={base.areas.has("indicadores")}
          apoioRecente={Object.fromEntries(recente)}
          varias={varias}
        />
      )}
    </BlocoSemana>
  );
}
