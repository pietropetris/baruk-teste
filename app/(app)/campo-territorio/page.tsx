import type { Metadata } from "next";
import { Suspense } from "react";
import { getPessoa } from "@/lib/pessoa";
import { configMapa } from "@/lib/territorios/config";
import type { TerritorioOpcao } from "@/lib/territorios/tipos";
import type { PontoTP } from "@/lib/tp/tipos";
import type { LimiteTerritorio, SaidaEmCurso, TerritorioLista } from "./actions";
import { EditarCobertura } from "./_componentes/editar-cobertura";
import { VerTerritorios } from "./_componentes/ver-territorios";
import { TrabalhoCampo, type DesignacaoCampo } from "./_componentes/trabalho-campo";
import { FilaOffline } from "./_componentes/offline";
import { SemCampo, type SaidaDirigida } from "./_componentes/sem-campo";
import { TrabalhoCapitao, type CompartilhamentoCapitao } from "./_componentes/trabalho-capitao";

export const metadata: Metadata = { title: "Território do campo" };

// Território da saída de campo (migração 033): o dirigente vê o que foi
// designado, marca as casas e registra o que trabalhou. O acesso vem das
// funções do banco (só o dirigente da saída, na semana dela e na seguinte).
export default function Pagina() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Território do campo</h1>
        <p className="mt-1 text-sm text-slate-500">
          Veja os territórios da congregação e, se você dirige uma saída ou é capitão, registre o que foi trabalhado.
        </p>
      </div>
      <Suspense fallback={<div className="skeleton h-64 w-full rounded-xl" />}>
        <Conteudo />
      </Suspense>
    </div>
  );
}

async function Conteudo() {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return <p className="card p-5 text-sm text-slate-500">Seu cadastro não está ativo.</p>;

  const { data, error } = await supabase.rpc("meu_territorio_campo");
  if (error) {
    console.error("Erro ao carregar o território do campo:", error.code, error.message);
    return <p className="card p-5 text-sm text-red-600">Não foi possível carregar suas saídas.</p>;
  }
  const designacoes = (data ?? []) as DesignacaoCampo[];

  let territorios: TerritorioOpcao[] = [];
  if (designacoes.length > 0) {
    const r = await supabase.rpc("territorios_para_campo");
    if (r.error) console.error("Erro ao carregar a lista de territórios:", r.error.message);
    territorios = (r.data ?? []) as TerritorioOpcao[];
  }

  const { data: partes, error: erroPartes } = await supabase.rpc("meus_compartilhamentos");
  if (erroPartes) console.error("Erro ao carregar os compartilhamentos:", erroPartes.code, erroPartes.message);
  const comoCapitao = (partes ?? []) as CompartilhamentoCapitao[];
  const { data: saidasDirigidas, error: erroSaidas } = await supabase.rpc("minhas_saidas_campo");
  if (erroSaidas) console.error("Erro ao carregar as saídas do dirigente:", erroSaidas.code, erroSaidas.message);
  const config = configMapa();

  // Todos veem os territórios (só leitura); quem edita a cobertura (SS e servo de territórios) tem o botão.
  const [lista, editaCobertura, limitesRes, emCursoRes, pontosRes] = await Promise.all([
    supabase.rpc("territorios_leitura"),
    supabase.rpc("posso_editar_cobertura"),
    supabase.rpc("territorios_leitura_limites"),
    supabase.rpc("saida_em_curso"),
    supabase.rpc("tp_pontos_lista"),
  ]);
  const pontosTp = (pontosRes.data ?? []) as PontoTP[];
  if (limitesRes.error)
    console.error("Erro ao carregar os contornos:", limitesRes.error.code, limitesRes.error.message);
  if (emCursoRes.error)
    console.error("Erro ao conferir a saída em curso:", emCursoRes.error.code, emCursoRes.error.message);
  const limites = (limitesRes.data ?? []) as LimiteTerritorio[];
  // Várias saídas ao mesmo tempo: a do próprio dirigente primeiro.
  const emCursoLista = (emCursoRes.data ?? []) as SaidaEmCurso[];
  const minhas = new Set(designacoes.map((d) => `${d.saida_id}|${d.semana}`));
  const emCurso = emCursoLista.find((s) => minhas.has(`${s.saida_id}|${s.semana}`)) ?? emCursoLista[0] ?? null;
  if (lista.error) console.error("Erro ao carregar os territórios:", lista.error.code, lista.error.message);
  const territoriosLeitura = (lista.data ?? []) as TerritorioLista[];

  return (
    <div className="space-y-6">
      <FilaOffline />
      <SemCampo saidas={(saidasDirigidas ?? []) as SaidaDirigida[]} />
      {designacoes.length > 0 && (
        <TrabalhoCampo designacoes={designacoes} territorios={territorios} config={config} emCurso={emCurso} />
      )}
      <TrabalhoCapitao itens={comoCapitao} config={config} />
      <VerTerritorios
        semDesignacao={designacoes.length === 0 && comoCapitao.length === 0}
        lateral={
          designacoes.length === 0 && comoCapitao.length === 0 ? (
            <TrabalhoCampo designacoes={designacoes} territorios={territorios} config={config} emCurso={emCurso} />
          ) : undefined
        }
        territorios={territoriosLeitura}
        limites={limites}
        emCurso={emCurso}
        meuGrupoId={pessoa.grupo_id ?? null}
        pontosTp={pontosTp}
        config={config}
      />
      {editaCobertura.data === true && <EditarCobertura territorios={territoriosLeitura} />}
    </div>
  );
}
