import { Suspense } from "react";
import type { Metadata } from "next";
import { getBaseDesignacoes, getSemana } from "@/lib/designacoes/dados";
import { semanaDaUrl } from "@/lib/designacoes/semana";
import { semReuniao } from "@/lib/designacoes/tipos";
import { CadastroIndisponivel } from "../_visao/cadastro-indisponivel";
import { getPessoa } from "@/lib/pessoa";
import { Cabecalho } from "./_componentes/cabecalho";
import { EventoSemana } from "./_componentes/evento";
import { ResumoApoio } from "./_componentes/resumo-apoio";
import { ReuniaoMeio } from "./_componentes/reuniao-meio";

export const metadata: Metadata = { title: "Reunião do meio de semana" };

export default function MeioDeSemanaPage({ searchParams }: PageProps<"/designacoes">) {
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
  const podeEditar = base.areas.has("meio_semana");

  return (
    <div className="space-y-5">
      <Cabecalho titulo="Reunião do meio de semana" caminho="/designacoes" semana={semana} />
      <EventoSemana
        key={semana}
        semana={semana}
        evento={dados.evento}
        superintendente={dados.superintendente}
        podeEditar={podeEditar || base.areas.has("fim_semana")}
      />
      {semReuniao(dados.evento) ? null : (
        <>
          <ReuniaoMeio
            key={`${semana}-${dados.evento}`}
            semana={semana}
            partes={dados.partes}
            pessoas={base.pessoas}
            podeEditar={podeEditar}
            visita={dados.evento === "visita_superintendente"}
            superintendente={dados.superintendente}
          />
          <ResumoApoio partes={dados.partes} pessoas={base.pessoas} reuniao="meio_semana" semana={semana} />
        </>
      )}
    </div>
  );
}
