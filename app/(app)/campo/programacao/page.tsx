import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ordenarSaidas, type Saida } from "@/lib/designacoes/campo";
import { getBaseDesignacoes } from "@/lib/designacoes/dados";
import { semanaAtual } from "@/lib/designacoes/semana";
import { getBaseTP } from "@/lib/tp/dados";
import type { ProgramacaoTP } from "@/lib/tp/tipos";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { Programacao } from "../_componentes/programacao";

export const metadata: Metadata = { title: "Editar programação de campo" };

export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const [tp, base] = await Promise.all([getBaseTP(), getBaseDesignacoes()]);
  if (!tp || !base) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  const podeSaidas = base.areas.has("campo");
  const podeTP = tp.perm.designar;
  if (!podeSaidas && !podeTP) redirect("/campo/horarios");

  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [saidasRes, turnosRes] = await Promise.all([
    tp.supabase
      .from("saidas_campo")
      .select(
        "id, dia_semana, horario, duracao_minutos, local, alternancia_inicio, alternancia_local, dirigente_fixo_id, grupo_id, encontro_id, encontro_dirigente_fixo_id, data, descricao, visita",
      )
      .eq("congregacao_id", tp.pessoa.congregacao_id)
      .overrideTypes<Saida[], { merge: false }>(),
    tp.supabase.rpc("tp_programacao"),
  ]);
  if (saidasRes.error) throw new Error(`Erro ao carregar as saídas de campo: ${saidasRes.error.message}`);
  if (turnosRes.error) console.error("Erro ao carregar o testemunho público:", turnosRes.error.message);
  // Saídas avulsas já passadas saem da lista.
  const saidas = ordenarSaidas((saidasRes.data ?? []).filter((s) => !s.data || s.data >= hoje));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Editar programação de campo</h1>
        <p className="mt-1 text-sm text-slate-500">
          Saídas de campo e testemunho público, avulsos ou fixos (toda semana). O testemunho público também pode ficar
          dentro de uma saída.
        </p>
      </div>
      <Programacao
        saidas={saidas}
        grupos={tp.grupos}
        pessoas={base.pessoas}
        pontos={tp.pontos}
        equipamentos={tp.equipamentos}
        turnos={(turnosRes.data ?? []) as ProgramacaoTP[]}
        semana={semanaAtual()}
        hoje={hoje}
        podeSaidas={podeSaidas}
        podeTP={podeTP}
        podePontos={tp.perm.pontos}
      />
    </div>
  );
}
