import { Suspense } from "react";
import type { Metadata } from "next";
import { getBaseDesignacoes } from "@/lib/designacoes/dados";
import { semanaAtual } from "@/lib/designacoes/semana";
import { getBaseTP } from "@/lib/tp/dados";
import type { ProgramacaoTP } from "@/lib/tp/tipos";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { HorariosFixos } from "../_componentes/horarios-fixos";

export const metadata: Metadata = {
  title: "Horários fixos de testemunho público",
};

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
  const { data, error } = await tp.supabase.rpc("tp_programacao");
  if (error) console.error("Erro ao carregar os horários fixos:", error.message);
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  // Fixos fora de saída de campo (os de dentro de uma saída se editam na própria saída).
  const fixos = ((data ?? []) as ProgramacaoTP[]).filter((t) => t.fixo && t.saida_id === null);
  return (
    <div className="space-y-5">
      <HorariosFixos
        fixos={fixos}
        pontos={tp.pontos}
        equipamentos={tp.equipamentos}
        pessoas={base.pessoas}
        semana={semanaAtual()}
        hoje={hoje}
        podeDesignar={tp.perm.designar}
      />
    </div>
  );
}
