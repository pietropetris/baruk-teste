import { Suspense } from "react";
import type { Metadata } from "next";
import { getBaseDesignacoes } from "@/lib/designacoes/dados";
import { semanaDaUrl, somarDias } from "@/lib/designacoes/semana";
import { getBaseTP } from "@/lib/tp/dados";
import type { TurnoTP } from "@/lib/tp/tipos";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../_visao/cadastro-indisponivel";
import { Cabecalho } from "../designacoes/_componentes/cabecalho";
import { HorariosDaSemana } from "./_componentes/painel-turnos";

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
      .select("id, dia_semana, horario")
      .eq("congregacao_id", tp.pessoa.congregacao_id)
      .order("dia_semana")
      .order("horario")
      .overrideTypes<{ id: number; dia_semana: number; horario: string }[], { merge: false }>(),
  ]);
  if (turnosRes.error) console.error("Erro ao carregar os horários:", turnosRes.error.message);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  return (
    <div className="space-y-5">
      <Cabecalho titulo="Testemunho público" caminho={CAMINHO} semana={semana} />
      <HorariosDaSemana
        turnos={(turnosRes.data ?? []) as TurnoTP[]}
        dias={Array.from({ length: 7 }, (_, i) => somarDias(semana, i))}
        pontos={tp.pontos}
        equipamentos={tp.equipamentos}
        pessoas={base.pessoas}
        saidas={saidasRes.data ?? []}
        semana={semana}
        hoje={hoje}
        podeDesignar={tp.perm.designar}
      />
    </div>
  );
}
