import { Suspense } from "react";
import type { Metadata } from "next";
import type { MultiPolygon } from "geojson";
import { getBaseTP } from "@/lib/tp/dados";
import { configMapa } from "@/lib/territorios/config";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { MapaPontos } from "../../campo/_componentes/mapa-pontos";

export const metadata: Metadata = { title: "Pontos de testemunho público" };

export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const tp = await getBaseTP();
  if (!tp) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  const { data } = await tp.supabase.rpc("territorios_leitura_limites");
  const limites = ((data ?? []) as { id: string; limite: MultiPolygon }[]).map((l) => ({ id: l.id, limite: l.limite }));
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Pontos de testemunho público</h1>
        <p className="mt-1 text-sm text-slate-500">
          Onde ficam os carrinhos, displays e mesas. Aparecem em azul nos mapas dos territórios.
          {tp.perm.pontos
            ? ""
            : " O superintendente de serviço, o servo de territórios e os superintendentes de grupo editam."}
        </p>
      </div>
      <MapaPontos config={configMapa()} pontos={tp.pontos} limites={limites} podeEditar={tp.perm.pontos} />
    </div>
  );
}
