import { Suspense } from "react";
import type { Metadata } from "next";
import { getBaseDesignacoes, getSemana } from "@/lib/designacoes/dados";
import { semanaDaUrl } from "@/lib/designacoes/semana";
import { semReuniao } from "@/lib/designacoes/tipos";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { Cabecalho } from "../_componentes/cabecalho";
import { EventoSemana } from "../_componentes/evento";
import { ResumoApoio } from "../_componentes/resumo-apoio";
import { ReuniaoFim } from "../_componentes/reuniao-fim";

export const metadata: Metadata = { title: "Reunião do fim de semana" };

export default function FimDeSemanaPage({ searchParams }: PageProps<"/designacoes/fim-de-semana">) {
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
  const dados = await getSemana(semana);
  const podeEditar = base.areas.has("fim_semana");

  return (
    <div className="space-y-5">
      <Cabecalho titulo="Reunião do fim de semana" caminho="/designacoes/fim-de-semana" semana={semana} />
      <EventoSemana
        key={semana}
        semana={semana}
        evento={dados.evento}
        superintendente={dados.superintendente}
        podeEditar={podeEditar || base.areas.has("meio_semana")}
      />
      {semReuniao(dados.evento) ? null : (
        <>
          <ReuniaoFim
            key={`${semana}-${dados.evento}`}
            semana={semana}
            partes={dados.partes}
            pessoas={base.pessoas}
            podeEditar={podeEditar}
            visita={dados.evento === "visita_superintendente"}
            superintendente={dados.superintendente}
          />
          <ResumoApoio partes={dados.partes} pessoas={base.pessoas} reuniao="fim_semana" semana={semana} />
        </>
      )}
    </div>
  );
}
