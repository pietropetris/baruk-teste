import "server-only";
import { cache } from "react";
import { getAcessos } from "@/lib/permissoes";
import { getPessoa } from "@/lib/pessoa";
import type { AcessoTerritorios } from "@/app/(app)/territorios/abas";

/** O login dirige uma saída com território designado ainda sem trabalho concluído, ou é capitão de uma parte. */
export const temTerritorioParaRegistrar = cache(async (): Promise<boolean> => {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return false;
  const [dirigente, capitao] = await Promise.all([
    supabase.rpc("meu_territorio_campo"),
    supabase.rpc("meus_compartilhamentos"),
  ]);
  const comoDirigente =
    !dirigente.error &&
    ((dirigente.data ?? []) as { trabalho: { concluida?: boolean } | null; sem_campo?: boolean }[]).some(
      (d) => !d.trabalho?.concluida && !d.sem_campo,
    );
  return comoDirigente || (!capitao.error && (capitao.data ?? []).length > 0);
});

/**
 * Abas da área Territórios que o login vê. Análise: comissão de serviço, servo de territórios e
 * superintendentes de grupo (quem só vê a lista de territórios, como o dirigente, não).
 */
export const getAcessoTerritorios = cache(async (): Promise<AcessoTerritorios> => {
  const acessos = await getAcessos();
  const { pessoa } = await getPessoa();
  return {
    // Todo publicador com cadastro vê os territórios em "Usar em campo" (só leitura).
    campo: Boolean(pessoa),
    analise: acessos.territoriosEditar || acessos.superintendente,
    editar: acessos.territoriosEditar,
    mapa: acessos.territorios,
  };
});
