import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getPessoa } from "@/lib/pessoa";
import { getAcessos } from "@/lib/permissoes";
import { configMapa, fontesCasas } from "@/lib/territorios/config";
import type { PontoTP } from "@/lib/tp/tipos";
import type { Territorio } from "@/lib/territorios/tipos";
import { MapaTerritorios, type LocalCongregacao } from "./_componentes/mapa-territorios";

export const metadata: Metadata = { title: "Territórios" };

// Territórios (migração 028; decisões em docs/territorios.md). Etapa 1: os
// limites no mapa, para a comissão de serviço e o servo de territórios.
export default function Pagina() {
  return (
    <div data-tela-cheia className="space-y-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Territórios</h1>
        <p className="mt-1 text-sm text-slate-500">Limites, quadras e casas de cada território no mapa.</p>
      </div>
      <Suspense fallback={<div className="skeleton h-[32rem] w-full rounded-xl" />}>
        <Conteudo />
      </Suspense>
    </div>
  );
}

async function Conteudo() {
  const { supabase, pessoa } = await getPessoa();
  const { territorios: temAcesso, territoriosEditar } = await getAcessos();
  if (!pessoa || !temAcesso) redirect("/");

  const [
    { data, error },
    { data: congregacao },
    { data: contagem },
    { data: podeNaoVisitar },
    gruposRes,
    gruposTerrRes,
    pontosTpRes,
  ] = await Promise.all([
    supabase.rpc("territorios_mapa"),
    supabase
      .from("congregacoes")
      .select("localizacao_nome, localizacao_lat, localizacao_lon, localizacao_caixa")
      .eq("id", pessoa.congregacao_id)
      .maybeSingle<{
        localizacao_nome: string | null;
        localizacao_lat: number | null;
        localizacao_lon: number | null;
        localizacao_caixa: number[] | null;
      }>(),
    supabase.rpc("contagem_imoveis"),
    supabase.rpc("posso_marcar_nao_visitar"),
    supabase.from("grupos").select("id, nome").eq("congregacao_id", pessoa.congregacao_id).order("nome"),
    supabase.rpc("grupos_dos_territorios"),
    supabase.rpc("tp_pontos_lista"),
  ]);
  const pontosTp = (pontosTpRes.data ?? []) as PontoTP[];
  const grupos = (gruposRes.data ?? []) as { id: number; nome: string }[];
  const grupoDosTerritorios = Object.fromEntries(
    (
      (gruposTerrRes.data ?? []) as {
        territorio_id: string;
        grupo_id: number;
      }[]
    ).map((g) => [g.territorio_id, g.grupo_id]),
  );
  const casasPorTerritorio = Object.fromEntries(
    ((contagem ?? []) as { territorio_id: string; casas: number }[]).map((c) => [c.territorio_id, c.casas]),
  );
  if (error) {
    console.error("Erro ao carregar territórios:", error.code, error.message);
    return <p className="card p-5 text-sm text-red-600">Não foi possível carregar os territórios.</p>;
  }

  const local: LocalCongregacao | null =
    congregacao?.localizacao_nome && congregacao.localizacao_lat != null && congregacao.localizacao_lon != null
      ? {
          nome: congregacao.localizacao_nome,
          lat: congregacao.localizacao_lat,
          lon: congregacao.localizacao_lon,
          caixa: congregacao.localizacao_caixa,
        }
      : null;

  // Quem só vê (dirigente de campo, SG) registra o trabalho pela própria saída.
  let temSaida = false;
  if (!territoriosEditar) {
    const r = await supabase.rpc("meu_territorio_campo");
    temSaida = ((r.data ?? []) as unknown[]).length > 0;
  }

  return (
    <>
      {temSaida && (
        <p className="rounded-lg bg-primaria-50 p-3 text-sm text-primaria-800">
          Você tem uma saída de campo com território designado.{" "}
          <Link href="/campo-territorio" className="font-medium underline">
            Registrar o trabalho
          </Link>
        </p>
      )}
      <MapaTerritorios
        territorios={(data ?? []) as Territorio[]}
        config={configMapa()}
        local={local}
        fontes={fontesCasas()}
        casasPorTerritorio={casasPorTerritorio}
        podeNaoVisitar={podeNaoVisitar === true}
        podeEditar={territoriosEditar}
        grupos={grupos}
        grupoDosTerritorios={grupoDosTerritorios}
        pontosTp={pontosTp}
      />
    </>
  );
}
