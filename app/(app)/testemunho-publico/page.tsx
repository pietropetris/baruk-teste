import { Suspense } from "react";
import type { Metadata } from "next";
import { saidaValeNaSemana } from "@/lib/designacoes/campo";
import { getBaseDesignacoes, getSemana } from "@/lib/designacoes/dados";
import { semanaDaUrl, somarDias } from "@/lib/designacoes/semana";
import { getBaseTP } from "@/lib/tp/dados";
import type { TurnoTP } from "@/lib/tp/tipos";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../_visao/cadastro-indisponivel";
import { CabecalhoSemana } from "./_componentes/cabecalho-semana";
import { HorariosSemana } from "./_componentes/horarios-semana";

export const metadata: Metadata = { title: "Testemunho público" };

const CAMINHO = "/testemunho-publico";

export default function Pagina({ searchParams }: PageProps<"/testemunho-publico">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {searchParams.then(({ semana }) => (
        <Conteudo semanaParam={semana} />
      ))}
    </Suspense>
  );
}

async function Conteudo({ semanaParam }: { semanaParam: string | string[] | undefined }) {
  const [tp, base] = await Promise.all([getBaseTP(), getBaseDesignacoes()]);
  if (!tp || !base) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  const semana = semanaDaUrl(semanaParam);
  const fim = somarDias(semana, 6);
  const [turnosRes, saidasRes] = await Promise.all([
    tp.supabase.rpc("tp_turnos_periodo", { de: semana, ate: fim }),
    tp.supabase
      .from("saidas_campo")
      .select("id, dia_semana, horario, data")
      .eq("congregacao_id", tp.pessoa.congregacao_id)
      .order("dia_semana")
      .order("horario")
      .overrideTypes<
        {
          id: number;
          dia_semana: number;
          horario: string;
          data: string | null;
        }[],
        { merge: false }
      >(),
  ]);
  const dadosSemana = await getSemana(semana);
  const eventoDaSemana = {
    evento: dadosSemana.evento,
    assembleia_data: dadosSemana.assembleiaData,
  };
  if (turnosRes.error) console.error("Erro ao carregar os horários:", turnosRes.error.message);
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  return (
    <div className="space-y-5">
      <CabecalhoSemana titulo="Testemunho público" caminho={CAMINHO} semana={semana} />
      <HorariosSemana
        turnos={(turnosRes.data ?? []) as TurnoTP[]}
        dias={Array.from({ length: 7 }, (_, i) => somarDias(semana, i))}
        pontos={tp.pontos}
        equipamentos={tp.equipamentos}
        pessoas={base.pessoas}
        saidas={(saidasRes.data ?? []).filter((x) => saidaValeNaSemana(x, semana, eventoDaSemana))}
        semana={semana}
        hoje={hoje}
        podeDesignar={tp.perm.designar}
      />
    </div>
  );
}
