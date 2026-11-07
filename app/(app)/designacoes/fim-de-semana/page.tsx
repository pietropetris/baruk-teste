import { Suspense } from "react";
import type { Metadata } from "next";
import { getBaseDesignacoes, getSemana, type BaseDesignacoes } from "@/lib/designacoes/dados";
import { quantasSemanas, semanaDaUrl } from "@/lib/designacoes/semana";
import { semReuniao } from "@/lib/designacoes/tipos";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { BlocoSemana, listaSemanas, MaisSemanas } from "../_componentes/bloco-semana";
import { Cabecalho } from "../_componentes/cabecalho";
import { EventoSemana } from "../_componentes/evento";
import { ResumoApoio } from "../_componentes/resumo-apoio";
import { ReuniaoFim } from "../_componentes/reuniao-fim";

export const metadata: Metadata = { title: "Reunião do fim de semana" };

const CAMINHO = "/designacoes/fim-de-semana";

export default function FimDeSemanaPage({ searchParams }: PageProps<"/designacoes/fim-de-semana">) {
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
      <Cabecalho
        titulo="Reunião do fim de semana"
        caminho={CAMINHO}
        semana={semana}
        semanas={quantas}
        podeMultiplas={base.areas.has("fim_semana")}
      />
      {listaSemanas(semana, quantas).map((s) => (
        <Semana key={s} semana={s} varias={quantas > 1} base={base} />
      ))}
      {quantas > 1 && <MaisSemanas caminho={CAMINHO} semana={semana} quantas={quantas} />}
    </div>
  );
}

async function Semana({ semana, varias, base }: { semana: string; varias: boolean; base: BaseDesignacoes }) {
  const dados = await getSemana(semana);
  const podeEditar = base.areas.has("fim_semana");
  return (
    <BlocoSemana semana={semana} varias={varias}>
      <EventoSemana
        key={semana}
        semana={semana}
        evento={dados.evento}
        superintendente={dados.superintendente}
        podeEditar={podeEditar || base.areas.has("meio_semana")}
        horarioMeio={dados.horarioMeio}
        horarioFim={dados.horarioFim}
        editaMeio={base.areas.has("meio_semana")}
        editaFim={podeEditar}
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
    </BlocoSemana>
  );
}
