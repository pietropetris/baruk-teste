import { Suspense } from "react";
import type { Metadata } from "next";
import { getBaseDesignacoes } from "@/lib/designacoes/dados";
import { semanaAtual } from "@/lib/designacoes/semana";
import { getBaseTP } from "@/lib/tp/dados";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { HorariosFixos, type FixoTP } from "../_componentes/painel-turnos";

export const metadata: Metadata = { title: "Horários fixos de testemunho público" };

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
  const { data, error } = await tp.supabase.rpc("tp_fixos");
  if (error) console.error("Erro ao carregar os horários fixos:", error.message);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Horários fixos</h1>
        <p className="mt-1 text-sm text-slate-500">
          Dupla, ponto e ferramenta que se repetem toda semana (por exemplo, toda segunda das 18h às 19h).
        </p>
      </div>
      <HorariosFixos
        fixos={(data ?? []) as FixoTP[]}
        pontos={tp.pontos}
        equipamentos={tp.equipamentos}
        pessoas={base.pessoas}
        saidas={[]}
        semana={semanaAtual()}
        hoje={hoje}
        podeDesignar={tp.perm.designar}
      />
    </div>
  );
}
